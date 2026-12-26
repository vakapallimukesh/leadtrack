-- =============================================================================
-- LeadTrack — Phase 1: Security Hardening (TC04, TC13, anon lockdown, RPCs)
-- =============================================================================
-- Safe, idempotent migration wrapped in a single transaction.
-- Does NOT delete existing accounts or records.
--
-- NOTE FOR FUTURE MIGRATIONS:
-- Every new table created in public MUST include an AS RESTRICTIVE active-user
-- RLS policy using public.is_active_user() so deactivated users with open JWT
-- sessions are blocked consistently.
-- =============================================================================

BEGIN;

-- 1. Active-user helper for RESTRICTIVE RLS policies and guards
CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND status = 'active'
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_active_user() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_active_user() TO authenticated, service_role;

-- 2. Harden existing role/team helpers to require status = 'active'
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles
  WHERE id = auth.uid() AND status = 'active';
$$;

CREATE OR REPLACE FUNCTION public.current_user_assigned_do_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT assigned_do_id FROM public.profiles
  WHERE id = auth.uid() AND status = 'active';
$$;

CREATE OR REPLACE FUNCTION public.is_do_of_agent(target_agent_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles do_p
    JOIN public.profiles ag_p ON ag_p.assigned_do_id = do_p.id
    WHERE do_p.id = auth.uid()
      AND do_p.role = 'development_officer'
      AND do_p.status = 'active'
      AND ag_p.id = target_agent_id
      AND ag_p.role = 'agent'
  );
$$;

-- 3. Lock down internal helper RPC execute grants
--    Verified before revoke: all callers are SECURITY DEFINER owned by postgres.
REVOKE EXECUTE ON FUNCTION public.emit_notification(uuid, text, text, text, uuid, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.emit_notification(uuid, text, text, text, uuid, text) TO service_role;

REVOKE EXECUTE ON FUNCTION public.wants_notification(uuid, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wants_notification(uuid, text) TO service_role;

-- 4. Skip inactive agents in generate_follow_up_reminders()
--    Diff vs live: ONLY added JOIN public.profiles p ON p.id = f.agent_id and AND p.status = 'active'.
CREATE OR REPLACE FUNCTION public.generate_follow_up_reminders()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  now_ist timestamp := now() AT TIME ZONE 'Asia/Kolkata';
  today_ist date := now_ist::date;
  rec record;
  lead_name text;
  scheduled_ist timestamp;
  reminder_kind text;
  dedupe text;
  title_txt text;
  msg_txt text;
  created_count integer := 0;
BEGIN
  FOR rec IN
    SELECT f.id, f.lead_id, f.agent_id, f.do_id, f.follow_up_date, f.follow_up_time, f.purpose
    FROM public.follow_ups f
    JOIN public.profiles p ON p.id = f.agent_id
    WHERE f.status = 'pending'
      AND f.follow_up_date <= today_ist
      AND p.status = 'active'
  LOOP
    scheduled_ist := (rec.follow_up_date + rec.follow_up_time)::timestamp;
    reminder_kind := NULL;

    IF rec.follow_up_date < (today_ist - 1) THEN
      reminder_kind := 'missed';
    ELSIF scheduled_ist < now_ist THEN
      reminder_kind := 'overdue';
    ELSIF scheduled_ist <= (now_ist + interval '60 minutes') THEN
      reminder_kind := 'approaching';
    ELSIF rec.follow_up_date = today_ist THEN
      reminder_kind := 'due_today';
    END IF;

    IF reminder_kind IS NOT NULL THEN
      dedupe := 'fu:' || rec.id::text || ':' || reminder_kind || ':' || today_ist::text;
      SELECT prospect_name INTO lead_name FROM public.leads WHERE id = rec.lead_id;

      title_txt := CASE reminder_kind
        WHEN 'missed' THEN 'Missed Follow-up Reminder'
        WHEN 'overdue' THEN 'Overdue Follow-up'
        WHEN 'approaching' THEN 'Follow-up Approaching (within 1 hr)'
        ELSE 'Follow-up Due Today'
      END;

      msg_txt := COALESCE(lead_name, 'Customer') || ' — ' || rec.purpose ||
        ' (' || to_char(rec.follow_up_date, 'DD Mon YYYY') || ' at ' ||
        to_char(rec.follow_up_time, 'HH12:MI AM') || ' IST)';

      IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE dedupe_key = dedupe)
         AND public.wants_notification(rec.agent_id, 'FOLLOW_UP') THEN
        INSERT INTO public.notifications (
          recipient_id, title, message, notification_type, related_record_id, dedupe_key
        )
        VALUES (
          rec.agent_id, title_txt, msg_txt, 'FOLLOW_UP', rec.id, dedupe
        )
        ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;

        created_count := created_count + 1;
      END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'timezone', 'Asia/Kolkata',
    'checked_at_ist', to_char(now_ist, 'YYYY-MM-DD HH24:MI:SS'),
    'reminders_created', created_count
  );
END;
$$;

-- 5. TC04: RESTRICTIVE active-user policies across ALL 12 public tables
--    profiles allows a deactivated user to read ONLY their own row so login
--    can show "account inactive", while blocking all other reads and all writes.
DROP POLICY IF EXISTS profiles_active_select_restrictive ON public.profiles;
CREATE POLICY profiles_active_select_restrictive ON public.profiles
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.is_active_user() OR id = auth.uid());

DROP POLICY IF EXISTS profiles_active_insert_restrictive ON public.profiles;
CREATE POLICY profiles_active_insert_restrictive ON public.profiles
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS profiles_active_update_restrictive ON public.profiles;
CREATE POLICY profiles_active_update_restrictive ON public.profiles
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.is_active_user())
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS profiles_active_delete_restrictive ON public.profiles;
CREATE POLICY profiles_active_delete_restrictive ON public.profiles
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.is_active_user());

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'activity_logs',
    'follow_ups',
    'lead_assignment_history',
    'lead_stage_history',
    'lead_stages',
    'leads',
    'meeting_requests',
    'monthly_targets',
    'notification_preferences',
    'notifications',
    'products'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_active_only_restrictive', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.is_active_user()) WITH CHECK (public.is_active_user());',
      tbl || '_active_only_restrictive',
      tbl
    );
  END LOOP;
END $$;

-- 6. Limit products and lead_stages SELECT to authenticated users (block anon)
DROP POLICY IF EXISTS products_select_auth ON public.products;
CREATE POLICY products_select_auth ON public.products
  FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS lead_stages_select_auth ON public.lead_stages;
CREATE POLICY lead_stages_select_auth ON public.lead_stages
  FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL);

-- 7. TC13: Race-safe unique normalized mobile per DO team (no data leak)
CREATE OR REPLACE FUNCTION public.normalize_mobile(raw text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT right(regexp_replace(COALESCE(raw, ''), '\D', '', 'g'), 10);
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_leads_do_normalized_mobile
  ON public.leads (do_id, public.normalize_mobile(mobile_number))
  WHERE length(public.normalize_mobile(mobile_number)) = 10;

COMMIT;
