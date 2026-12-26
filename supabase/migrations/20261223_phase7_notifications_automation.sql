-- =============================================================================
-- LeadTrack — Phase 7: Notifications, Automation & Advanced CRM Migration
-- =============================================================================
-- Safe, idempotent migration extending Phases 4–6 WITHOUT duplicating or
-- deleting existing tables or records.
--
-- Reused tables:
--   - public.profiles
--   - public.products
--   - public.lead_stages
--   - public.leads
--   - public.follow_ups
--   - public.meeting_requests
--   - public.monthly_targets
--   - public.activity_logs
--
-- New tables:
--   - public.notifications
--   - public.notification_preferences
--   - public.lead_assignment_history
--
-- IMPORTANT:
-- 1. Apply AFTER 20261223_phase5_do_dashboard.sql and 20261223_phase6_agent_dashboard.sql.
-- 2. Never expose SUPABASE_SERVICE_ROLE_KEY in frontend code.
-- =============================================================================-- =============================================================================
-- LeadTrack — Phase 7: Notifications, Automation & Advanced CRM Migration
-- =============================================================================
-- Safe, idempotent migration extending Phases 4–6 WITHOUT duplicating or
-- deleting existing tables or records.
--
-- Reused tables:
--   - public.profiles
--   - public.products
--   - public.lead_stages
--   - public.leads
--   - public.follow_ups
--   - public.meeting_requests
--   - public.monthly_targets
--   - public.activity_logs
--
-- New tables:
--   - public.notifications
--   - public.notification_preferences
--   - public.lead_assignment_history
--
-- IMPORTANT:
-- 1. Apply AFTER 20261223_phase5_do_dashboard.sql and 20261223_phase6_agent_dashboard.sql.
-- 2. Never expose SUPABASE_SERVICE_ROLE_KEY in frontend code.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Extend activity_logs activity_type check constraint for Phase 7 events
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.activity_logs'::regclass
      AND conname = 'activity_logs_activity_type_check'
  ) THEN
    ALTER TABLE public.activity_logs DROP CONSTRAINT activity_logs_activity_type_check;
  END IF;

  ALTER TABLE public.activity_logs
    ADD CONSTRAINT activity_logs_activity_type_check
    CHECK (activity_type IN (
      'customer_created',
      'customer_updated',
      'stage_changed',
      'follow_up_created',
      'follow_up_completed',
      'follow_up_cancelled',
      'meeting_requested',
      'meeting_status_changed',
      'meeting_accepted',
      'meeting_declined',
      'proposal_submitted',
      'policy_issued',
      'lead_lost',
      'lead_assigned',
      'lead_reassigned',
      'user_activated',
      'user_deactivated'
    ));
END $$;

-- -----------------------------------------------------------------------------
-- 2. Notification Preferences table (per-user opt-in/out)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  follow_up_reminders boolean NOT NULL DEFAULT true,
  meeting_notifications boolean NOT NULL DEFAULT true,
  lead_updates boolean NOT NULL DEFAULT true,
  target_notifications boolean NOT NULL DEFAULT true,
  system_notifications boolean NOT NULL DEFAULT true,
  email_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_notification_preferences_updated_at ON public.notification_preferences;
CREATE TRIGGER trg_notification_preferences_updated_at
  BEFORE UPDATE ON public.notification_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. Centralized Notifications table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text NOT NULL,
  notification_type text NOT NULL CHECK (notification_type IN (
    'SYSTEM',
    'LEAD',
    'FOLLOW_UP',
    'MEETING',
    'TARGET',
    'PERFORMANCE',
    'ACCOUNT'
  )),
  related_record_id uuid NULL,
  dedupe_key text NULL,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created
  ON public.notifications (recipient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread
  ON public.notifications (recipient_id, is_read)
  WHERE is_read = false;

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe_key
  ON public.notifications (dedupe_key)
  WHERE dedupe_key IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 4. Lead Assignment History table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lead_assignment_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  previous_agent_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  new_agent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  previous_do_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  new_do_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  assigned_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reason text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lead_assignment_history_lead
  ON public.lead_assignment_history (lead_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lead_assignment_history_new_agent
  ON public.lead_assignment_history (new_agent_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lead_assignment_history_dos
  ON public.lead_assignment_history (new_do_id, previous_do_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 5. Helper: Check user notification preferences (default true if no row)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.wants_notification(
  target_user_id uuid,
  category text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT CASE category
        WHEN 'FOLLOW_UP' THEN follow_up_reminders
        WHEN 'MEETING' THEN meeting_notifications
        WHEN 'LEAD' THEN lead_updates
        WHEN 'TARGET' THEN target_notifications
        WHEN 'PERFORMANCE' THEN target_notifications
        WHEN 'SYSTEM' THEN system_notifications
        WHEN 'ACCOUNT' THEN system_notifications
        ELSE true
      END
      FROM public.notification_preferences
      WHERE user_id = target_user_id
    ),
    true
  );
$$;

-- Safe notification emitter helper
CREATE OR REPLACE FUNCTION public.emit_notification(
  p_recipient_id uuid,
  p_title text,
  p_message text,
  p_type text,
  p_related_id uuid DEFAULT NULL,
  p_dedupe_key text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_recipient_id IS NULL THEN
    RETURN;
  END IF;

  IF NOT public.wants_notification(p_recipient_id, p_type) THEN
    RETURN;
  END IF;

  INSERT INTO public.notifications (
    recipient_id,
    title,
    message,
    notification_type,
    related_record_id,
    dedupe_key
  )
  VALUES (
    p_recipient_id,
    p_title,
    p_message,
    p_type,
    p_related_id,
    p_dedupe_key
  )
  ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Automated Triggers: Profiles, Meeting Requests, Lead Reassignment
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_profile_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  admin_rec record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.role IN ('development_officer', 'agent') THEN
      FOR admin_rec IN
        SELECT id FROM public.profiles
        WHERE role = 'master_admin' AND status = 'active' AND id <> NEW.id
      LOOP
        PERFORM public.emit_notification(
          admin_rec.id,
          CASE WHEN NEW.role = 'development_officer'
            THEN 'New Development Officer Created'
            ELSE 'New Agent Created'
          END,
          NEW.full_name || ' (' || NEW.email || ') was added to LeadTrack.',
          'ACCOUNT',
          NEW.id,
          NULL
        );
      END LOOP;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    FOR admin_rec IN
      SELECT id FROM public.profiles
      WHERE role = 'master_admin' AND status = 'active'
    LOOP
      PERFORM public.emit_notification(
        admin_rec.id,
        'Account Status Changed',
        NEW.full_name || ' account is now ' || upper(NEW.status) || '.',
        'ACCOUNT',
        NEW.id,
        NULL
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_notifications ON public.profiles;
CREATE TRIGGER trg_profiles_notifications
  AFTER INSERT OR UPDATE OF status ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_profile_notifications();

CREATE OR REPLACE FUNCTION public.handle_meeting_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  agent_name text;
  act_type text;
BEGIN
  SELECT full_name INTO agent_name FROM public.profiles WHERE id = NEW.agent_id;

  IF TG_OP = 'INSERT' THEN
    PERFORM public.emit_notification(
      NEW.do_id,
      'New Meeting Request',
      COALESCE(agent_name, 'An agent') || ' requested a meeting: ' || NEW.title,
      'MEETING',
      NEW.id,
      NULL
    );
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status IN ('accepted', 'declined', 'rescheduled', 'completed') THEN
      PERFORM public.emit_notification(
        NEW.agent_id,
        'Meeting ' || initcap(NEW.status),
        'Your meeting "' || NEW.title || '" was marked ' || NEW.status ||
          CASE WHEN NEW.status = 'declined' AND NEW.decline_reason IS NOT NULL
            THEN ' (' || NEW.decline_reason || ').'
            ELSE '.'
          END,
        'MEETING',
        NEW.id,
        NULL
      );
    END IF;

    IF NEW.status = 'rescheduled' THEN
      PERFORM public.emit_notification(
        NEW.do_id,
        'Meeting Rescheduled',
        'Meeting "' || NEW.title || '" with ' || COALESCE(agent_name, 'agent') || ' was rescheduled.',
        'MEETING',
        NEW.id,
        NULL
      );
    END IF;

    act_type := CASE NEW.status
      WHEN 'accepted' THEN 'meeting_accepted'
      WHEN 'declined' THEN 'meeting_declined'
      ELSE 'meeting_status_changed'
    END;

    IF auth.uid() IS NOT NULL THEN
      INSERT INTO public.activity_logs (
        lead_id, agent_id, do_id, actor_id, activity_type, title, notes
      )
      VALUES (
        NEW.lead_id,
        NEW.agent_id,
        NEW.do_id,
        auth.uid(),
        act_type,
        'Meeting ' || NEW.status || ': ' || NEW.title,
        COALESCE(NEW.outcome, NEW.decline_reason)
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_meetings_notifications ON public.meeting_requests;
CREATE TRIGGER trg_meetings_notifications
  AFTER INSERT OR UPDATE OF status ON public.meeting_requests
  FOR EACH ROW EXECUTE FUNCTION public.handle_meeting_notifications();

CREATE OR REPLACE FUNCTION public.handle_lead_assignment_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND (
    NEW.agent_id IS DISTINCT FROM OLD.agent_id
    OR NEW.do_id IS DISTINCT FROM OLD.do_id
  ) THEN
    actor := COALESCE(auth.uid(), NEW.agent_id);

    PERFORM public.emit_notification(
      NEW.agent_id,
      'Lead Assigned to You',
      'Customer lead "' || NEW.prospect_name || '" has been assigned to you.',
      'LEAD',
      NEW.id,
      NULL
    );

    IF OLD.agent_id IS DISTINCT FROM NEW.agent_id THEN
      PERFORM public.emit_notification(
        OLD.agent_id,
        'Lead Reassigned',
        'Customer lead "' || NEW.prospect_name || '" was reassigned to another agent.',
        'LEAD',
        NEW.id,
        NULL
      );
    END IF;

    INSERT INTO public.activity_logs (
      lead_id, agent_id, do_id, actor_id, activity_type, title, notes
    )
    VALUES (
      NEW.id,
      NEW.agent_id,
      NEW.do_id,
      actor,
      CASE WHEN OLD.agent_id IS NULL THEN 'lead_assigned' ELSE 'lead_reassigned' END,
      CASE WHEN OLD.agent_id IS NULL
        THEN 'Lead assigned: ' || NEW.prospect_name
        ELSE 'Lead reassigned: ' || NEW.prospect_name
      END,
      NULL
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_leads_assignment_events ON public.leads;
CREATE TRIGGER trg_leads_assignment_events
  AFTER UPDATE OF agent_id, do_id ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.handle_lead_assignment_events();

-- -----------------------------------------------------------------------------
-- 7. Scheduled Follow-up Reminder Generator (IST / Asia/Kolkata)
--    Invoked by Edge Function `follow-up-reminders` or pg_cron.
--    Deduplicates strictly via notifications.dedupe_key.
--    NEVER marks follow-ups as completed.
-- -----------------------------------------------------------------------------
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
    WHERE f.status = 'pending'
      AND f.follow_up_date <= today_ist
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

-- -----------------------------------------------------------------------------
-- 8. Row Level Security (RLS) for Phase 7 tables
-- -----------------------------------------------------------------------------
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_assignment_history ENABLE ROW LEVEL SECURITY;

-- NOTIFICATIONS: Strictly recipient-only
DROP POLICY IF EXISTS notifications_select_own ON public.notifications;
CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT USING (recipient_id = auth.uid());

DROP POLICY IF EXISTS notifications_update_own ON public.notifications;
CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE USING (recipient_id = auth.uid())
  WITH CHECK (recipient_id = auth.uid());

-- NOTIFICATION PREFERENCES: Strictly self-only
DROP POLICY IF EXISTS notif_prefs_select_own ON public.notification_preferences;
CREATE POLICY notif_prefs_select_own ON public.notification_preferences
  FOR SELECT USING (user_id = auth.uid());

DROP POLICY IF EXISTS notif_prefs_insert_own ON public.notification_preferences;
CREATE POLICY notif_prefs_insert_own ON public.notification_preferences
  FOR INSERT WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS notif_prefs_update_own ON public.notification_preferences;
CREATE POLICY notif_prefs_update_own ON public.notification_preferences
  FOR UPDATE USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- LEAD ASSIGNMENT HISTORY
DROP POLICY IF EXISTS lead_assignment_history_select ON public.lead_assignment_history;
CREATE POLICY lead_assignment_history_select ON public.lead_assignment_history
  FOR SELECT USING (
    public.is_master_admin()
    OR previous_do_id = auth.uid()
    OR new_do_id = auth.uid()
    OR previous_agent_id = auth.uid()
    OR new_agent_id = auth.uid()
  );

DROP POLICY IF EXISTS lead_assignment_history_insert ON public.lead_assignment_history;
CREATE POLICY lead_assignment_history_insert ON public.lead_assignment_history
  FOR INSERT WITH CHECK (
    assigned_by = auth.uid()
    AND (
      public.is_master_admin()
      OR (
        public.current_user_role() = 'development_officer'
        AND new_do_id = auth.uid()
        AND public.is_do_of_agent(new_agent_id)
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 9. Grants
-- -----------------------------------------------------------------------------
GRANT SELECT, UPDATE ON TABLE public.notifications TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.notification_preferences TO authenticated;
GRANT SELECT, INSERT ON TABLE public.lead_assignment_history TO authenticated;
-- Only Master Admin / service_role should invoke reminder batch RPC via Edge Function
REVOKE EXECUTE ON FUNCTION public.generate_follow_up_reminders() FROM public;
GRANT EXECUTE ON FUNCTION public.generate_follow_up_reminders() TO service_role;


CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Extend activity_logs activity_type check constraint for Phase 7 events
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.activity_logs'::regclass
      AND conname = 'activity_logs_activity_type_check'
  ) THEN
    ALTER TABLE public.activity_logs DROP CONSTRAINT activity_logs_activity_type_check;
  END IF;

  ALTER TABLE public.activity_logs
    ADD CONSTRAINT activity_logs_activity_type_check
    CHECK (activity_type IN (
      'customer_created',
      'customer_updated',
      'stage_changed',
      'follow_up_created',
      'follow_up_completed',
      'follow_up_cancelled',
      'meeting_requested',
      'meeting_status_changed',
      'meeting_accepted',
      'meeting_declined',
      'proposal_submitted',
      'policy_issued',
      'lead_lost',
      'lead_assigned',
      'lead_reassigned',
      'user_activated',
      'user_deactivated'
    ));
END $$;

-- -----------------------------------------------------------------------------
-- 2. Notification Preferences table (per-user opt-in/out)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  follow_up_reminders boolean NOT NULL DEFAULT true,
  meeting_notifications boolean NOT NULL DEFAULT true,
  lead_updates boolean NOT NULL DEFAULT true,
  target_notifications boolean NOT NULL DEFAULT true,
  system_notifications boolean NOT NULL DEFAULT true,
  email_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_notification_preferences_updated_at ON public.notification_preferences;
CREATE TRIGGER trg_notification_preferences_updated_at
  BEFORE UPDATE ON public.notification_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. Centralized Notifications table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text NOT NULL,
  notification_type text NOT NULL CHECK (notification_type IN (
    'SYSTEM',
    'LEAD',
    'FOLLOW_UP',
    'MEETING',
    'TARGET',
    'PERFORMANCE',
    'ACCOUNT'
  )),
  related_record_id uuid NULL,
  dedupe_key text NULL,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created
  ON public.notifications (recipient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread
  ON public.notifications (recipient_id, is_read)
  WHERE is_read = false;

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe_key
  ON public.notifications (dedupe_key)
  WHERE dedupe_key IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 4. Lead Assignment History table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lead_assignment_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  previous_agent_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  new_agent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  previous_do_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  new_do_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  assigned_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reason text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lead_assignment_history_lead
  ON public.lead_assignment_history (lead_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lead_assignment_history_new_agent
  ON public.lead_assignment_history (new_agent_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lead_assignment_history_dos
  ON public.lead_assignment_history (new_do_id, previous_do_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 5. Helper: Check user notification preferences (default true if no row)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.wants_notification(
  target_user_id uuid,
  category text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT CASE category
        WHEN 'FOLLOW_UP' THEN follow_up_reminders
        WHEN 'MEETING' THEN meeting_notifications
        WHEN 'LEAD' THEN lead_updates
        WHEN 'TARGET' THEN target_notifications
        WHEN 'PERFORMANCE' THEN target_notifications
        WHEN 'SYSTEM' THEN system_notifications
        WHEN 'ACCOUNT' THEN system_notifications
        ELSE true
      END
      FROM public.notification_preferences
      WHERE user_id = target_user_id
    ),
    true
  );
$$;

-- Safe notification emitter helper
CREATE OR REPLACE FUNCTION public.emit_notification(
  p_recipient_id uuid,
  p_title text,
  p_message text,
  p_type text,
  p_related_id uuid DEFAULT NULL,
  p_dedupe_key text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_recipient_id IS NULL THEN
    RETURN;
  END IF;

  IF NOT public.wants_notification(p_recipient_id, p_type) THEN
    RETURN;
  END IF;

  INSERT INTO public.notifications (
    recipient_id,
    title,
    message,
    notification_type,
    related_record_id,
    dedupe_key
  )
  VALUES (
    p_recipient_id,
    p_title,
    p_message,
    p_type,
    p_related_id,
    p_dedupe_key
  )
  ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Automated Triggers: Profiles, Meeting Requests, Lead Reassignment
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_profile_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  admin_rec record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.role IN ('development_officer', 'agent') THEN
      FOR admin_rec IN
        SELECT id FROM public.profiles
        WHERE role = 'master_admin' AND status = 'active' AND id <> NEW.id
      LOOP
        PERFORM public.emit_notification(
          admin_rec.id,
          CASE WHEN NEW.role = 'development_officer'
            THEN 'New Development Officer Created'
            ELSE 'New Agent Created'
          END,
          NEW.full_name || ' (' || NEW.email || ') was added to LeadTrack.',
          'ACCOUNT',
          NEW.id,
          NULL
        );
      END LOOP;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    FOR admin_rec IN
      SELECT id FROM public.profiles
      WHERE role = 'master_admin' AND status = 'active'
    LOOP
      PERFORM public.emit_notification(
        admin_rec.id,
        'Account Status Changed',
        NEW.full_name || ' account is now ' || upper(NEW.status) || '.',
        'ACCOUNT',
        NEW.id,
        NULL
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_notifications ON public.profiles;
CREATE TRIGGER trg_profiles_notifications
  AFTER INSERT OR UPDATE OF status ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_profile_notifications();

CREATE OR REPLACE FUNCTION public.handle_meeting_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  agent_name text;
  act_type text;
BEGIN
  SELECT full_name INTO agent_name FROM public.profiles WHERE id = NEW.agent_id;

  IF TG_OP = 'INSERT' THEN
    PERFORM public.emit_notification(
      NEW.do_id,
      'New Meeting Request',
      COALESCE(agent_name, 'An agent') || ' requested a meeting: ' || NEW.title,
      'MEETING',
      NEW.id,
      NULL
    );
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status IN ('accepted', 'declined', 'rescheduled', 'completed') THEN
      PERFORM public.emit_notification(
        NEW.agent_id,
        'Meeting ' || initcap(NEW.status),
        'Your meeting "' || NEW.title || '" was marked ' || NEW.status ||
          CASE WHEN NEW.status = 'declined' AND NEW.decline_reason IS NOT NULL
            THEN ' (' || NEW.decline_reason || ').'
            ELSE '.'
          END,
        'MEETING',
        NEW.id,
        NULL
      );
    END IF;

    IF NEW.status = 'rescheduled' THEN
      PERFORM public.emit_notification(
        NEW.do_id,
        'Meeting Rescheduled',
        'Meeting "' || NEW.title || '" with ' || COALESCE(agent_name, 'agent') || ' was rescheduled.',
        'MEETING',
        NEW.id,
        NULL
      );
    END IF;

    act_type := CASE NEW.status
      WHEN 'accepted' THEN 'meeting_accepted'
      WHEN 'declined' THEN 'meeting_declined'
      ELSE 'meeting_status_changed'
    END;

    IF auth.uid() IS NOT NULL THEN
      INSERT INTO public.activity_logs (
        lead_id, agent_id, do_id, actor_id, activity_type, title, notes
      )
      VALUES (
        NEW.lead_id,
        NEW.agent_id,
        NEW.do_id,
        auth.uid(),
        act_type,
        'Meeting ' || NEW.status || ': ' || NEW.title,
        COALESCE(NEW.outcome, NEW.decline_reason)
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_meetings_notifications ON public.meeting_requests;
CREATE TRIGGER trg_meetings_notifications
  AFTER INSERT OR UPDATE OF status ON public.meeting_requests
  FOR EACH ROW EXECUTE FUNCTION public.handle_meeting_notifications();

CREATE OR REPLACE FUNCTION public.handle_lead_assignment_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND (
    NEW.agent_id IS DISTINCT FROM OLD.agent_id
    OR NEW.do_id IS DISTINCT FROM OLD.do_id
  ) THEN
    actor := COALESCE(auth.uid(), NEW.agent_id);

    PERFORM public.emit_notification(
      NEW.agent_id,
      'Lead Assigned to You',
      'Customer lead "' || NEW.prospect_name || '" has been assigned to you.',
      'LEAD',
      NEW.id,
      NULL
    );

    IF OLD.agent_id IS DISTINCT FROM NEW.agent_id THEN
      PERFORM public.emit_notification(
        OLD.agent_id,
        'Lead Reassigned',
        'Customer lead "' || NEW.prospect_name || '" was reassigned to another agent.',
        'LEAD',
        NEW.id,
        NULL
      );
    END IF;

    INSERT INTO public.activity_logs (
      lead_id, agent_id, do_id, actor_id, activity_type, title, notes
    )
    VALUES (
      NEW.id,
      NEW.agent_id,
      NEW.do_id,
      actor,
      CASE WHEN OLD.agent_id IS NULL THEN 'lead_assigned' ELSE 'lead_reassigned' END,
      CASE WHEN OLD.agent_id IS NULL
        THEN 'Lead assigned: ' || NEW.prospect_name
        ELSE 'Lead reassigned: ' || NEW.prospect_name
      END,
      NULL
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_leads_assignment_events ON public.leads;
CREATE TRIGGER trg_leads_assignment_events
  AFTER UPDATE OF agent_id, do_id ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.handle_lead_assignment_events();

-- -----------------------------------------------------------------------------
-- 7. Scheduled Follow-up Reminder Generator (IST / Asia/Kolkata)
--    Invoked by Edge Function `follow-up-reminders` or pg_cron.
--    Deduplicates strictly via notifications.dedupe_key.
--    NEVER marks follow-ups as completed.
-- -----------------------------------------------------------------------------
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
    WHERE f.status = 'pending'
      AND f.follow_up_date <= today_ist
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

-- -----------------------------------------------------------------------------
-- 8. Row Level Security (RLS) for Phase 7 tables
-- -----------------------------------------------------------------------------
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_assignment_history ENABLE ROW LEVEL SECURITY;

-- NOTIFICATIONS: Strictly recipient-only
DROP POLICY IF EXISTS notifications_select_own ON public.notifications;
CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT USING (recipient_id = auth.uid());

DROP POLICY IF EXISTS notifications_update_own ON public.notifications;
CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE USING (recipient_id = auth.uid())
  WITH CHECK (recipient_id = auth.uid());

-- NOTIFICATION PREFERENCES: Strictly self-only
DROP POLICY IF EXISTS notif_prefs_select_own ON public.notification_preferences;
CREATE POLICY notif_prefs_select_own ON public.notification_preferences
  FOR SELECT USING (user_id = auth.uid());

DROP POLICY IF EXISTS notif_prefs_insert_own ON public.notification_preferences;
CREATE POLICY notif_prefs_insert_own ON public.notification_preferences
  FOR INSERT WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS notif_prefs_update_own ON public.notification_preferences;
CREATE POLICY notif_prefs_update_own ON public.notification_preferences
  FOR UPDATE USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- LEAD ASSIGNMENT HISTORY
DROP POLICY IF EXISTS lead_assignment_history_select ON public.lead_assignment_history;
CREATE POLICY lead_assignment_history_select ON public.lead_assignment_history
  FOR SELECT USING (
    public.is_master_admin()
    OR previous_do_id = auth.uid()
    OR new_do_id = auth.uid()
    OR previous_agent_id = auth.uid()
    OR new_agent_id = auth.uid()
  );

DROP POLICY IF EXISTS lead_assignment_history_insert ON public.lead_assignment_history;
CREATE POLICY lead_assignment_history_insert ON public.lead_assignment_history
  FOR INSERT WITH CHECK (
    assigned_by = auth.uid()
    AND (
      public.is_master_admin()
      OR (
        public.current_user_role() = 'development_officer'
        AND new_do_id = auth.uid()
        AND public.is_do_of_agent(new_agent_id)
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 9. Grants
-- -----------------------------------------------------------------------------
GRANT SELECT, UPDATE ON TABLE public.notifications TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.notification_preferences TO authenticated;
GRANT SELECT, INSERT ON TABLE public.lead_assignment_history TO authenticated;
-- Only Master Admin / service_role should invoke reminder batch RPC via Edge Function
REVOKE EXECUTE ON FUNCTION public.generate_follow_up_reminders() FROM public;
GRANT EXECUTE ON FUNCTION public.generate_follow_up_reminders() TO service_role;
