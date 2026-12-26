-- =============================================================================
-- LeadTrack — Phase 3: Lead Fields, Lead Sources, Customer Visits & Stale Leads
-- =============================================================================
-- Single transaction. Safe and idempotent. Does not delete existing data.
-- All new tables include AS RESTRICTIVE active-user policies (is_active_user).
-- =============================================================================

BEGIN;

-- 1. Add occupation, area, and server-controlled last_activity_at to public.leads
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS occupation text NULL;

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS area text NULL;

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS last_activity_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_leads_stale_lookup
  ON public.leads (stage_classification, last_activity_at)
  WHERE stage_classification = 'OPEN';

CREATE INDEX IF NOT EXISTS idx_leads_area_source
  ON public.leads (lead_source, area);

-- 2. Admin-managed lead_sources table (replaces hardcoded chk_leads_lead_source)
CREATE TABLE IF NOT EXISTS public.lead_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_lead_sources_name_lower
  ON public.lead_sources (lower(trim(name)));

DROP TRIGGER IF EXISTS trg_lead_sources_updated_at ON public.lead_sources;
CREATE TRIGGER trg_lead_sources_updated_at
  BEFORE UPDATE ON public.lead_sources
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.lead_sources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lead_sources_active_only_restrictive ON public.lead_sources;
CREATE POLICY lead_sources_active_only_restrictive ON public.lead_sources
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.is_active_user())
  WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS lead_sources_select_auth ON public.lead_sources;
CREATE POLICY lead_sources_select_auth ON public.lead_sources
  FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS lead_sources_admin_all ON public.lead_sources;
CREATE POLICY lead_sources_admin_all ON public.lead_sources
  FOR ALL TO authenticated
  USING (public.is_master_admin())
  WITH CHECK (public.is_master_admin());

INSERT INTO public.lead_sources (name, status)
VALUES
  ('Referral', 'active'),
  ('Website', 'active'),
  ('Social Media', 'active'),
  ('Walk-in', 'active'),
  ('Existing Customer', 'active'),
  ('Other', 'active')
ON CONFLICT ((lower(trim(name)))) DO NOTHING;

-- Confirmed live constraint name: chk_leads_lead_source
ALTER TABLE public.leads
  DROP CONSTRAINT IF EXISTS chk_leads_lead_source;

CREATE OR REPLACE FUNCTION public.validate_lead_source_ref()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text;
BEGIN
  IF TG_OP = 'INSERT' OR NEW.lead_source IS DISTINCT FROM OLD.lead_source THEN
    SELECT status INTO v_status
    FROM public.lead_sources
    WHERE lower(trim(name)) = lower(trim(NEW.lead_source));

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Lead source "%" does not exist.', NEW.lead_source
        USING ERRCODE = '23503';
    END IF;

    IF v_status <> 'active' THEN
      RAISE EXCEPTION 'Lead source "%" is inactive.', NEW.lead_source
        USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_leads_validate_source ON public.leads;
CREATE TRIGGER trg_leads_validate_source
  BEFORE INSERT OR UPDATE OF lead_source ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.validate_lead_source_ref();

CREATE OR REPLACE FUNCTION public.protect_lead_source_in_use()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM public.leads WHERE lower(trim(lead_source)) = lower(trim(OLD.name))) THEN
      RAISE EXCEPTION 'Cannot delete lead source "%" because it is used by existing leads. Deactivate it instead.', OLD.name
        USING ERRCODE = '23503';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND lower(trim(NEW.name)) IS DISTINCT FROM lower(trim(OLD.name)) THEN
    IF EXISTS (SELECT 1 FROM public.leads WHERE lower(trim(lead_source)) = lower(trim(OLD.name))) THEN
      RAISE EXCEPTION 'Cannot rename lead source "%" while leads reference it.', OLD.name
        USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lead_sources_protect_in_use ON public.lead_sources;
CREATE TRIGGER trg_lead_sources_protect_in_use
  BEFORE UPDATE OF name OR DELETE ON public.lead_sources
  FOR EACH ROW EXECUTE FUNCTION public.protect_lead_source_in_use();

-- 3. Customer visits table (counts toward "meetings held" = visits + completed owner meetings)
CREATE TABLE IF NOT EXISTS public.customer_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  do_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  visited_at timestamptz NOT NULL DEFAULT now(),
  location text NULL,
  summary text NOT NULL,
  next_step text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_visits_lead ON public.customer_visits (lead_id, visited_at DESC);
CREATE INDEX IF NOT EXISTS idx_customer_visits_agent_visited ON public.customer_visits (agent_id, visited_at DESC);
CREATE INDEX IF NOT EXISTS idx_customer_visits_do_visited ON public.customer_visits (do_id, visited_at DESC);

DROP TRIGGER IF EXISTS trg_customer_visits_updated_at ON public.customer_visits;
CREATE TRIGGER trg_customer_visits_updated_at
  BEFORE UPDATE ON public.customer_visits
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Guards on customer_visits: no future visited_at, immutable lead_id/agent_id,
-- and do_id only changeable inside reassign_agent_owner().
CREATE OR REPLACE FUNCTION public.enforce_customer_visit_guards()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.visited_at > now() THEN
    RAISE EXCEPTION 'Visit timestamp cannot be in the future.'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.lead_id IS DISTINCT FROM OLD.lead_id THEN
      RAISE EXCEPTION 'Cannot change lead_id on a customer visit.'
        USING ERRCODE = 'P0001';
    END IF;
    IF NEW.agent_id IS DISTINCT FROM OLD.agent_id THEN
      RAISE EXCEPTION 'Cannot change agent_id on a customer visit.'
        USING ERRCODE = 'P0001';
    END IF;
    IF NEW.do_id IS DISTINCT FROM OLD.do_id
       AND auth.uid() IS NOT NULL
       AND current_setting('app.allow_agent_owner_move', true) IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'Cannot change do_id on a customer visit directly.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_customer_visits_guards ON public.customer_visits;
CREATE TRIGGER trg_customer_visits_guards
  BEFORE INSERT OR UPDATE ON public.customer_visits
  FOR EACH ROW EXECUTE FUNCTION public.enforce_customer_visit_guards();

ALTER TABLE public.customer_visits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS customer_visits_active_only_restrictive ON public.customer_visits;
CREATE POLICY customer_visits_active_only_restrictive ON public.customer_visits
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.is_active_user())
  WITH CHECK (public.is_active_user());

-- Reads follow the lead's CURRENT owner
DROP POLICY IF EXISTS customer_visits_select_policy ON public.customer_visits;
CREATE POLICY customer_visits_select_policy ON public.customer_visits
  FOR SELECT TO authenticated
  USING (
    public.is_master_admin()
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = customer_visits.lead_id
        AND (l.do_id = auth.uid() OR l.agent_id = auth.uid())
    )
  );

-- Only the lead's agent can log or edit customer visits
DROP POLICY IF EXISTS customer_visits_insert_policy ON public.customer_visits;
CREATE POLICY customer_visits_insert_policy ON public.customer_visits
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = customer_visits.lead_id
        AND l.agent_id = auth.uid()
        AND customer_visits.agent_id = auth.uid()
        AND customer_visits.do_id = l.do_id
    )
  );

DROP POLICY IF EXISTS customer_visits_update_policy ON public.customer_visits;
CREATE POLICY customer_visits_update_policy ON public.customer_visits
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = customer_visits.lead_id
        AND l.agent_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = customer_visits.lead_id
        AND l.agent_id = auth.uid()
        AND customer_visits.agent_id = l.agent_id
        AND customer_visits.do_id = l.do_id
    )
  );

-- 4. Server-controlled leads.last_activity_at
--    - On INSERT: always now() (ignores client-supplied value)
--    - On UPDATE: ALWAYS resets to OLD.last_activity_at unless stage_id or notes changed
--      (so client edits to last_activity_at and do_id/agent_id moves NEVER change it).
--      Note: allow postgres/service_role (auth.uid() IS NULL) to set during migrations/tests
--      via explicit GUC app.allow_test_last_activity = 'true'.
CREATE OR REPLACE FUNCTION public.touch_lead_last_activity_on_lead()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL
     AND current_setting('app.allow_test_last_activity', true) = 'true' THEN
    RETURN NEW;
  END IF;

  IF current_setting('app.internal_touch_last_activity', true) = 'true' THEN
    NEW.last_activity_at := GREATEST(OLD.last_activity_at, now());
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.last_activity_at := now();
    RETURN NEW;
  END IF;

  -- Preserve OLD value by default (blocks direct client edits & ignores do_id/agent_id moves)
  IF NEW.stage_id IS DISTINCT FROM OLD.stage_id
     OR NEW.notes IS DISTINCT FROM OLD.notes THEN
    NEW.last_activity_at := now();
  ELSE
    NEW.last_activity_at := OLD.last_activity_at;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_leads_touch_last_activity ON public.leads;
CREATE TRIGGER trg_leads_touch_last_activity
  BEFORE INSERT OR UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.touch_lead_last_activity_on_lead();

-- Child trigger helper: bumps leads.last_activity_at ONLY on real content changes
-- (never during agent owner move, never when only do_id/agent_id changes)
CREATE OR REPLACE FUNCTION public.touch_lead_last_activity_from_child()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('app.allow_agent_owner_move', true) = 'true' THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'follow_ups' AND TG_OP = 'UPDATE' THEN
    IF NOT (
      NEW.follow_up_date IS DISTINCT FROM OLD.follow_up_date
      OR NEW.follow_up_time IS DISTINCT FROM OLD.follow_up_time
      OR NEW.purpose IS DISTINCT FROM OLD.purpose
      OR NEW.notes IS DISTINCT FROM OLD.notes
      OR NEW.status IS DISTINCT FROM OLD.status
    ) THEN
      RETURN NEW;
    END IF;
  ELSIF TG_TABLE_NAME = 'customer_visits' AND TG_OP = 'UPDATE' THEN
    IF NOT (
      NEW.visited_at IS DISTINCT FROM OLD.visited_at
      OR NEW.location IS DISTINCT FROM OLD.location
      OR NEW.summary IS DISTINCT FROM OLD.summary
      OR NEW.next_step IS DISTINCT FROM OLD.next_step
    ) THEN
      RETURN NEW;
    END IF;
  ELSIF TG_TABLE_NAME = 'activity_logs' THEN
    IF NEW.activity_type IN ('lead_assigned', 'lead_reassigned', 'customer_created')
       OR (NEW.notes IS NULL AND NEW.activity_type <> 'note_added') THEN
      RETURN NEW;
    END IF;
  END IF;

  IF NEW.lead_id IS NOT NULL THEN
    PERFORM set_config('app.internal_touch_last_activity', 'true', true);
    UPDATE public.leads
    SET last_activity_at = GREATEST(last_activity_at, now())
    WHERE id = NEW.lead_id;
    PERFORM set_config('app.internal_touch_last_activity', 'false', true);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_stage_history_touch_lead ON public.lead_stage_history;
CREATE TRIGGER trg_stage_history_touch_lead
  AFTER INSERT ON public.lead_stage_history
  FOR EACH ROW EXECUTE FUNCTION public.touch_lead_last_activity_from_child();

DROP TRIGGER IF EXISTS trg_visits_touch_lead ON public.customer_visits;
CREATE TRIGGER trg_visits_touch_lead
  AFTER INSERT OR UPDATE ON public.customer_visits
  FOR EACH ROW EXECUTE FUNCTION public.touch_lead_last_activity_from_child();

DROP TRIGGER IF EXISTS trg_follow_ups_touch_lead ON public.follow_ups;
CREATE TRIGGER trg_follow_ups_touch_lead
  AFTER INSERT OR UPDATE ON public.follow_ups
  FOR EACH ROW EXECUTE FUNCTION public.touch_lead_last_activity_from_child();

DROP TRIGGER IF EXISTS trg_activity_logs_touch_lead ON public.activity_logs;
CREATE TRIGGER trg_activity_logs_touch_lead
  AFTER INSERT ON public.activity_logs
  FOR EACH ROW EXECUTE FUNCTION public.touch_lead_last_activity_from_child();

-- 5. reassign_agent_owner: exact diff vs live = ONLY v_visits_moved,
--    UPDATE public.customer_visits, and 'visits_moved' in return JSON.
CREATE OR REPLACE FUNCTION public.reassign_agent_owner(
  p_agent_id uuid,
  p_new_owner_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_agent public.profiles%ROWTYPE;
  v_new_owner public.profiles%ROWTYPE;
  v_current_ist_month date := date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))::date;
  v_conflicts jsonb;
  v_leads_moved int := 0;
  v_followups_moved int := 0;
  v_visits_moved int := 0;
  v_meetings_moved int := 0;
  v_targets_moved int := 0;
BEGIN
  IF v_caller IS NULL OR NOT public.is_master_admin() THEN
    RAISE EXCEPTION 'Only an active Master Admin can reassign an agent to a new owner.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_agent FROM public.profiles WHERE id = p_agent_id AND role = 'agent';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agent profile not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_new_owner
  FROM public.profiles
  WHERE id = p_new_owner_id
    AND role IN ('development_officer', 'master_admin')
    AND status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target owner must be an active Development Officer or Master Admin.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_agent.assigned_do_id = p_new_owner_id THEN
    RETURN jsonb_build_object('ok', true, 'changed', false, 'message', 'Agent already belongs to this owner.');
  END IF;

  -- Check normalized mobile clashes BEFORE modifying anything
  SELECT jsonb_agg(
    jsonb_build_object(
      'lead_id', a.id,
      'prospect_name', a.prospect_name,
      'normalized_mobile', public.normalize_mobile(a.mobile_number)
    )
  ) INTO v_conflicts
  FROM public.leads a
  JOIN public.leads b
    ON b.do_id = p_new_owner_id
   AND b.agent_id <> p_agent_id
   AND length(public.normalize_mobile(a.mobile_number)) = 10
   AND public.normalize_mobile(b.mobile_number) = public.normalize_mobile(a.mobile_number)
  WHERE a.agent_id = p_agent_id;

  IF v_conflicts IS NOT NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'Cannot move agent: duplicate mobile number(s) exist in the target owner team.',
      'conflicts', v_conflicts
    );
  END IF;

  PERFORM set_config('app.allow_agent_owner_move', 'true', true);

  UPDATE public.profiles
  SET assigned_do_id = p_new_owner_id, updated_at = now()
  WHERE id = p_agent_id;

  UPDATE public.leads
  SET do_id = p_new_owner_id, updated_at = now()
  WHERE agent_id = p_agent_id;
  GET DIAGNOSTICS v_leads_moved = ROW_COUNT;

  UPDATE public.follow_ups
  SET do_id = p_new_owner_id, updated_at = now()
  WHERE agent_id = p_agent_id AND status = 'pending';
  GET DIAGNOSTICS v_followups_moved = ROW_COUNT;

  UPDATE public.customer_visits
  SET do_id = p_new_owner_id, updated_at = now()
  WHERE agent_id = p_agent_id;
  GET DIAGNOSTICS v_visits_moved = ROW_COUNT;

  -- Open DO meetings only; Master Admin requests stay addressed to Master Admin!
  -- Completed/declined keep original record (completed follows current owner via RLS).
  UPDATE public.meeting_requests
  SET
    requested_to_role = CASE WHEN v_new_owner.role = 'master_admin' THEN 'master_admin' ELSE 'development_officer' END,
    do_id = CASE WHEN v_new_owner.role = 'master_admin' THEN NULL ELSE p_new_owner_id END,
    updated_at = now()
  WHERE agent_id = p_agent_id
    AND requested_to_role = 'development_officer'
    AND status IN ('pending', 'accepted', 'rescheduled');
  GET DIAGNOSTICS v_meetings_moved = ROW_COUNT;

  -- Current & future IST months only; past targets stay with the old DO
  UPDATE public.monthly_targets
  SET do_id = p_new_owner_id, updated_at = now()
  WHERE agent_id = p_agent_id
    AND target_month >= v_current_ist_month;
  GET DIAGNOSTICS v_targets_moved = ROW_COUNT;

  -- Reset move guard flag before returning so subsequent ops in same tx are unaffected
  PERFORM set_config('app.allow_agent_owner_move', 'false', true);

  PERFORM public.emit_notification(
    p_agent_id,
    'Team Reassignment',
    'Your account has been moved under ' || v_new_owner.full_name ||
      COALESCE(' (' || NULLIF(trim(p_reason), '') || ')', '') || '.',
    'ACCOUNT',
    p_agent_id,
    NULL
  );

  RETURN jsonb_build_object(
    'ok', true,
    'changed', true,
    'leads_moved', v_leads_moved,
    'follow_ups_moved', v_followups_moved,
    'visits_moved', v_visits_moved,
    'open_meetings_moved', v_meetings_moved,
    'targets_moved', v_targets_moved
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reassign_agent_owner(uuid, uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.reassign_agent_owner(uuid, uuid, text) TO authenticated, service_role;

-- Allow 'note_added' and 'visit_logged' in activity_logs
ALTER TABLE public.activity_logs
  DROP CONSTRAINT IF EXISTS activity_logs_activity_type_check;
ALTER TABLE public.activity_logs
  ADD CONSTRAINT activity_logs_activity_type_check
  CHECK (activity_type = ANY (ARRAY[
    'customer_created', 'customer_updated', 'stage_changed',
    'follow_up_created', 'follow_up_completed', 'follow_up_cancelled',
    'meeting_requested', 'meeting_status_changed', 'meeting_accepted', 'meeting_declined',
    'proposal_submitted', 'policy_issued', 'lead_lost',
    'lead_assigned', 'lead_reassigned', 'user_activated', 'user_deactivated',
    'note_added', 'visit_logged'
  ]));

-- Explicit table grants for newly created tables (RLS enforces row-level authorization)
GRANT ALL PRIVILEGES ON TABLE public.lead_sources TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.lead_sources TO authenticated;

GRANT ALL PRIVILEGES ON TABLE public.customer_visits TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.customer_visits TO authenticated;

COMMIT;
