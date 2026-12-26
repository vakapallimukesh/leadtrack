-- =============================================================================
-- LeadTrack — Master Admin Direct Agents & Atomic Agent Owner Reassignment
-- =============================================================================
-- Single transaction. Safe and idempotent. Does not delete existing data.
-- All Phase 1 RESTRICTIVE is_active_user() policies remain active.
-- =============================================================================

BEGIN;

-- 1. is_do_of_agent: allow active Master Admin or DO (only role check changed)
CREATE OR REPLACE FUNCTION public.is_do_of_agent(target_agent_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles owner_p
    JOIN public.profiles ag_p ON ag_p.assigned_do_id = owner_p.id
    WHERE owner_p.id = auth.uid()
      AND owner_p.role IN ('development_officer', 'master_admin')
      AND owner_p.status = 'active'
      AND ag_p.id = target_agent_id
      AND ag_p.role = 'agent'
  );
$$;

-- 2. enforce_profile_update_guards: block ALL direct assigned_do_id changes
--    (even by Master Admin); only reassign_agent_owner() may change it.
CREATE OR REPLACE FUNCTION public.enforce_profile_update_guards()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.assigned_do_id IS DISTINCT FROM OLD.assigned_do_id
     AND current_setting('app.allow_agent_owner_move', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Direct changes to assigned_do_id are blocked. Use reassign_agent_owner().';
  END IF;

  IF public.is_master_admin() THEN
    IF NEW.must_change_password IS DISTINCT FROM OLD.must_change_password
       AND current_setting('app.allow_password_flag_update', true) IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'Password change status can only be updated by server workflows.';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Only Master Admin can change account roles.';
  END IF;

  IF OLD.id = auth.uid() AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'You cannot change your own account status.';
  END IF;

  IF NEW.must_change_password IS DISTINCT FROM OLD.must_change_password
     AND current_setting('app.allow_password_flag_update', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Password change status can only be updated by server workflows.';
  END IF;

  IF OLD.id <> auth.uid() THEN
    IF NOT (
      public.current_user_role() = 'development_officer'
      AND OLD.role = 'agent'
      AND OLD.assigned_do_id = auth.uid()
    ) THEN
      RAISE EXCEPTION 'You do not have permission to update this profile.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 3. enforce_meeting_request_update_guards: allow requested_to_role/do_id move
--    ONLY inside reassign_agent_owner().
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

  IF (NEW.requested_to_role IS DISTINCT FROM OLD.requested_to_role OR NEW.do_id IS DISTINCT FROM OLD.do_id)
     AND current_setting('app.allow_agent_owner_move', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Cannot change meeting request target role or assigned DO.';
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

-- 4. handle_lead_assignment_events: skip per-lead notifications during bulk agent move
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

    IF current_setting('app.allow_agent_owner_move', true) IS DISTINCT FROM 'true' THEN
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

-- 5. Follow-up RLS follows the lead's CURRENT owner
DROP POLICY IF EXISTS follow_ups_select_policy ON public.follow_ups;
CREATE POLICY follow_ups_select_policy ON public.follow_ups
  FOR SELECT TO authenticated
  USING (
    public.is_master_admin()
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = follow_ups.lead_id
        AND (l.do_id = auth.uid() OR l.agent_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS follow_ups_update_policy ON public.follow_ups;
CREATE POLICY follow_ups_update_policy ON public.follow_ups
  FOR UPDATE TO authenticated
  USING (
    public.is_master_admin()
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = follow_ups.lead_id
        AND (
          (public.current_user_role() = 'development_officer' AND l.do_id = auth.uid())
          OR l.agent_id = auth.uid()
        )
    )
  )
  WITH CHECK (
    public.is_master_admin()
    OR (public.current_user_role() = 'development_officer' AND do_id = auth.uid() AND public.is_do_of_agent(agent_id))
    OR (agent_id = auth.uid() AND do_id = public.current_user_assigned_do_id())
  );

-- 6. Meeting requests RLS:
--    - Requests sent to Master Admin stay hidden from DOs.
--    - Completed DO meetings follow the agent's CURRENT owner (is_do_of_agent).
--    - Non-completed DO meetings follow do_id (updated atomically on agent move).
DROP POLICY IF EXISTS meeting_requests_select_policy ON public.meeting_requests;
CREATE POLICY meeting_requests_select_policy ON public.meeting_requests
  FOR SELECT TO authenticated
  USING (
    public.is_master_admin()
    OR agent_id = auth.uid()
    OR (
      public.current_user_role() = 'development_officer'
      AND requested_to_role = 'development_officer'
      AND (
        (status = 'completed' AND public.is_do_of_agent(agent_id))
        OR (status <> 'completed' AND do_id = auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS meeting_requests_update_policy ON public.meeting_requests;
CREATE POLICY meeting_requests_update_policy ON public.meeting_requests
  FOR UPDATE TO authenticated
  USING (
    public.is_master_admin()
    OR (
      public.current_user_role() = 'development_officer'
      AND requested_to_role = 'development_officer'
      AND do_id = auth.uid()
      AND public.is_do_of_agent(agent_id)
    )
    OR (agent_id = auth.uid() AND status = 'pending')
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

-- 7. History RLS follows the lead's CURRENT owner
DROP POLICY IF EXISTS lead_stage_history_select_policy ON public.lead_stage_history;
CREATE POLICY lead_stage_history_select_policy ON public.lead_stage_history
  FOR SELECT TO authenticated
  USING (
    public.is_master_admin()
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = lead_stage_history.lead_id
        AND (l.do_id = auth.uid() OR l.agent_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS activity_logs_select_policy ON public.activity_logs;
CREATE POLICY activity_logs_select_policy ON public.activity_logs
  FOR SELECT TO authenticated
  USING (
    public.is_master_admin()
    OR (
      activity_logs.lead_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.leads l
        WHERE l.id = activity_logs.lead_id
          AND (l.do_id = auth.uid() OR l.agent_id = auth.uid())
      )
    )
    OR (
      activity_logs.lead_id IS NULL
      AND (activity_logs.do_id = auth.uid() OR activity_logs.agent_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS lead_assignment_history_select ON public.lead_assignment_history;
CREATE POLICY lead_assignment_history_select ON public.lead_assignment_history
  FOR SELECT TO authenticated
  USING (
    public.is_master_admin()
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = lead_assignment_history.lead_id
        AND (l.do_id = auth.uid() OR l.agent_id = auth.uid())
    )
  );

-- 8. Atomic RPC: reassign_agent_owner(agent_id, new_owner_id, reason)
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
    'open_meetings_moved', v_meetings_moved,
    'targets_moved', v_targets_moved
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reassign_agent_owner(uuid, uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.reassign_agent_owner(uuid, uuid, text) TO authenticated, service_role;

COMMIT;
