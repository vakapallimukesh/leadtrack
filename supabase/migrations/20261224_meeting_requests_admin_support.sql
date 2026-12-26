-- =============================================================================
-- LeadTrack — Meeting Requests: Master Admin Support, RLS Guards & Notifications
-- =============================================================================
-- Safe, idempotent migration extending the existing public.meeting_requests table.
-- Preserves all existing meeting requests and Phase 5–9 functionality.
-- =============================================================================

-- 1. Extend public.meeting_requests columns
ALTER TABLE public.meeting_requests
  ALTER COLUMN do_id DROP NOT NULL;

ALTER TABLE public.meeting_requests
  ADD COLUMN IF NOT EXISTS requested_to_role text NOT NULL DEFAULT 'development_officer';

ALTER TABLE public.meeting_requests
  ADD COLUMN IF NOT EXISTS response_reason text NULL;

ALTER TABLE public.meeting_requests
  ADD COLUMN IF NOT EXISTS completed_at timestamptz NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.meeting_requests'::regclass
      AND conname = 'chk_meeting_requests_requested_to_role'
  ) THEN
    ALTER TABLE public.meeting_requests
      ADD CONSTRAINT chk_meeting_requests_requested_to_role
      CHECK (requested_to_role IN ('development_officer', 'master_admin'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.meeting_requests'::regclass
      AND conname = 'chk_meeting_requests_target_by_role'
  ) THEN
    ALTER TABLE public.meeting_requests
      ADD CONSTRAINT chk_meeting_requests_target_by_role
      CHECK (
        (requested_to_role = 'development_officer' AND do_id IS NOT NULL)
        OR (requested_to_role = 'master_admin' AND do_id IS NULL)
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_meeting_requests_recipient_status
  ON public.meeting_requests (requested_to_role, status, requested_at DESC);

CREATE INDEX IF NOT EXISTS idx_meeting_requests_status_requested_at
  ON public.meeting_requests (status, requested_at DESC);

-- 2. BEFORE UPDATE guard trigger: prevent ownership tampering and self-approval
CREATE OR REPLACE FUNCTION public.enforce_meeting_request_update_guards()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Keep response_reason and decline_reason aligned for backwards compatibility
  IF NEW.response_reason IS NOT NULL AND NEW.decline_reason IS NULL AND NEW.status = 'declined' THEN
    NEW.decline_reason := NEW.response_reason;
  ELSIF NEW.decline_reason IS NOT NULL AND NEW.response_reason IS NULL THEN
    NEW.response_reason := NEW.decline_reason;
  END IF;

  -- Stamp completed_at automatically when marked completed
  IF NEW.status = 'completed' AND NEW.completed_at IS NULL THEN
    NEW.completed_at := now();
  END IF;

  -- Allow service role / SQL migrations
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  -- Prevent anyone from tampering with ownership or target role
  IF NEW.agent_id IS DISTINCT FROM OLD.agent_id THEN
    RAISE EXCEPTION 'Cannot change meeting request owner (agent_id).';
  END IF;

  IF NEW.requested_to_role IS DISTINCT FROM OLD.requested_to_role THEN
    RAISE EXCEPTION 'Cannot change meeting request target role.';
  END IF;

  IF NEW.do_id IS DISTINCT FROM OLD.do_id THEN
    RAISE EXCEPTION 'Cannot change meeting request assigned DO.';
  END IF;

  -- Agents cannot approve, reschedule, decline, or complete their own meetings
  IF public.current_user_role() = 'agent' AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Agents cannot modify meeting request approval status.';
  END IF;

  -- Only the intended recipient (DO for DO meetings, Master Admin for Admin meetings) can respond
  IF public.current_user_role() = 'development_officer' THEN
    IF OLD.requested_to_role <> 'development_officer' OR OLD.do_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'Only the assigned Development Officer can update this meeting request.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_meeting_requests_update_guards ON public.meeting_requests;
CREATE TRIGGER trg_meeting_requests_update_guards
  BEFORE UPDATE ON public.meeting_requests
  FOR EACH ROW EXECUTE FUNCTION public.enforce_meeting_request_update_guards();

-- 3. Update Row Level Security (RLS) policies on public.meeting_requests
ALTER TABLE public.meeting_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS meeting_requests_select_policy ON public.meeting_requests;
CREATE POLICY meeting_requests_select_policy ON public.meeting_requests
  FOR SELECT USING (
    public.is_master_admin()
    OR agent_id = auth.uid()
    OR (
      public.current_user_role() = 'development_officer'
      AND requested_to_role = 'development_officer'
      AND do_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS meeting_requests_insert_policy ON public.meeting_requests;
CREATE POLICY meeting_requests_insert_policy ON public.meeting_requests
  FOR INSERT WITH CHECK (
    public.is_master_admin()
    OR (
      agent_id = auth.uid()
      AND status = 'pending'
      AND (
        (
          requested_to_role = 'development_officer'
          AND do_id = public.current_user_assigned_do_id()
        )
        OR (
          requested_to_role = 'master_admin'
          AND do_id IS NULL
        )
      )
    )
  );

DROP POLICY IF EXISTS meeting_requests_update_policy ON public.meeting_requests;
CREATE POLICY meeting_requests_update_policy ON public.meeting_requests
  FOR UPDATE USING (
    public.is_master_admin()
    OR (
      public.current_user_role() = 'development_officer'
      AND requested_to_role = 'development_officer'
      AND do_id = auth.uid()
    )
    OR (
      agent_id = auth.uid()
      AND status = 'pending'
    )
  )
  WITH CHECK (
    public.is_master_admin()
    OR (
      public.current_user_role() = 'development_officer'
      AND requested_to_role = 'development_officer'
      AND do_id = auth.uid()
      AND public.is_do_of_agent(agent_id)
    )
    OR (
      agent_id = auth.uid()
      AND status = 'pending'
      AND (
        (requested_to_role = 'development_officer' AND do_id = public.current_user_assigned_do_id())
        OR (requested_to_role = 'master_admin' AND do_id IS NULL)
      )
    )
  );

-- 4. Update notification trigger for both DO and Master Admin meeting requests
CREATE OR REPLACE FUNCTION public.handle_meeting_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  agent_name text;
  admin_rec record;
  act_type text;
  reason_text text;
BEGIN
  SELECT full_name INTO agent_name FROM public.profiles WHERE id = NEW.agent_id;

  IF TG_OP = 'INSERT' THEN
    IF NEW.requested_to_role = 'master_admin' OR NEW.do_id IS NULL THEN
      FOR admin_rec IN
        SELECT id FROM public.profiles
        WHERE role = 'master_admin' AND status = 'active'
      LOOP
        PERFORM public.emit_notification(
          admin_rec.id,
          'New Meeting Request (Admin)',
          COALESCE(agent_name, 'An agent') || ' requested a meeting with Master Admin: ' || NEW.title,
          'MEETING',
          NEW.id,
          NULL
        );
      END LOOP;
    ELSE
      PERFORM public.emit_notification(
        NEW.do_id,
        'New Meeting Request',
        COALESCE(agent_name, 'An agent') || ' requested a meeting: ' || NEW.title,
        'MEETING',
        NEW.id,
        NULL
      );
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    reason_text := COALESCE(NULLIF(trim(NEW.response_reason), ''), NULLIF(trim(NEW.decline_reason), ''));

    IF NEW.status IN ('accepted', 'declined', 'rescheduled', 'completed') THEN
      PERFORM public.emit_notification(
        NEW.agent_id,
        'Meeting ' || initcap(NEW.status),
        'Your meeting "' || NEW.title || '" was marked ' || NEW.status ||
          CASE
            WHEN NEW.status IN ('declined', 'rescheduled') AND reason_text IS NOT NULL
              THEN ' (' || reason_text || ').'
            WHEN NEW.status = 'completed' AND NEW.outcome IS NOT NULL
              THEN ' — Outcome: ' || NEW.outcome
            ELSE '.'
          END,
        'MEETING',
        NEW.id,
        NULL
      );
    END IF;

    IF NEW.status = 'rescheduled' AND NEW.do_id IS NOT NULL THEN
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

    IF auth.uid() IS NOT NULL AND NEW.do_id IS NOT NULL THEN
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
        COALESCE(NEW.outcome, reason_text)
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
