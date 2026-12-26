-- =============================================================================
-- LeadTrack — Phase 2: Data Integrity
-- =============================================================================
-- Single transaction. Safe and idempotent. Does not delete existing data.
-- Covers:
--   1. TC16: block deleting lead_stages in use by leads or lead_stage_history
--   2. Block changing a stage's classification while any lead uses that stage
--   3. Block deactivating a DO with ANY assigned agent (active OR inactive),
--      and block assigning an agent to an inactive owner
--   4. Derive stage_classification from stage_id in BEFORE INSERT OR UPDATE,
--      enforce positive premium_amount + policy_issued_at when WON, and clear
--      actual policy fields when leaving WON (expected_premium never cleared)
--   5. TC14: lead_stage_history is strictly trigger-only (no client I/U/D)
-- =============================================================================

BEGIN;

-- 1. TC16: Block deleting a lead_stages row used by leads OR lead_stage_history
ALTER TABLE public.leads
  DROP CONSTRAINT IF EXISTS leads_stage_id_fkey;
ALTER TABLE public.leads
  ADD CONSTRAINT leads_stage_id_fkey
  FOREIGN KEY (stage_id) REFERENCES public.lead_stages(id) ON DELETE RESTRICT;

CREATE OR REPLACE FUNCTION public.prevent_delete_stage_in_use()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.leads WHERE stage_id = OLD.id) THEN
    RAISE EXCEPTION 'Cannot delete stage "%" because one or more leads are currently in this stage.', OLD.name
      USING ERRCODE = '23503';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.lead_stage_history
    WHERE previous_stage_id = OLD.id OR new_stage_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'Cannot delete stage "%" because it is referenced in lead stage history. Deactivate it instead.', OLD.name
      USING ERRCODE = '23503';
  END IF;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_lead_stages_prevent_delete_in_use ON public.lead_stages;
CREATE TRIGGER trg_lead_stages_prevent_delete_in_use
  BEFORE DELETE ON public.lead_stages
  FOR EACH ROW EXECUTE FUNCTION public.prevent_delete_stage_in_use();

-- 2. Block changing a stage's classification while any lead uses that stage
CREATE OR REPLACE FUNCTION public.prevent_stage_classification_change_in_use()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.classification IS DISTINCT FROM OLD.classification THEN
    IF EXISTS (SELECT 1 FROM public.leads WHERE stage_id = OLD.id) THEN
      RAISE EXCEPTION 'Cannot change classification of stage "%" from % to % while leads are using it.', OLD.name, OLD.classification, NEW.classification
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lead_stages_prevent_class_change ON public.lead_stages;
CREATE TRIGGER trg_lead_stages_prevent_class_change
  BEFORE UPDATE OF classification ON public.lead_stages
  FOR EACH ROW EXECUTE FUNCTION public.prevent_stage_classification_change_in_use();

-- 3. Block deactivating a DO if ANY agent is assigned (active OR inactive)
--    AND block assigning an agent to an inactive owner
CREATE OR REPLACE FUNCTION public.enforce_profile_owner_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_agent_count integer;
  v_owner_status text;
  v_owner_role text;
BEGIN
  -- Block deactivating a DO with ANY assigned agent (active or inactive)
  IF TG_OP = 'UPDATE'
     AND OLD.role = 'development_officer'
     AND OLD.status = 'active'
     AND NEW.status = 'inactive' THEN
    SELECT count(*) INTO v_agent_count
    FROM public.profiles
    WHERE role = 'agent'
      AND assigned_do_id = OLD.id;

    IF v_agent_count > 0 THEN
      RAISE EXCEPTION 'Cannot deactivate Development Officer while % agent(s) are assigned (active or inactive). Reassign them first.', v_agent_count
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- Block assigning an agent to an inactive or invalid owner
  IF NEW.role = 'agent' AND NEW.assigned_do_id IS NOT NULL THEN
    IF TG_OP = 'INSERT' OR NEW.assigned_do_id IS DISTINCT FROM OLD.assigned_do_id THEN
      SELECT status, role INTO v_owner_status, v_owner_role
      FROM public.profiles
      WHERE id = NEW.assigned_do_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Assigned owner profile does not exist.'
          USING ERRCODE = '23503';
      END IF;

      IF v_owner_status <> 'active' THEN
        RAISE EXCEPTION 'Cannot assign an agent to an inactive owner.'
          USING ERRCODE = 'P0001';
      END IF;

      IF v_owner_role NOT IN ('development_officer', 'master_admin') THEN
        RAISE EXCEPTION 'Agent owner must be an active Development Officer or Master Admin.'
          USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_prevent_deactivate_do ON public.profiles;
DROP TRIGGER IF EXISTS trg_profiles_owner_integrity ON public.profiles;
CREATE TRIGGER trg_profiles_owner_integrity
  BEFORE INSERT OR UPDATE OF status, assigned_do_id, role ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_profile_owner_integrity();

-- 4. Derive stage_classification from stage_id, enforce WON requirements,
--    and clear actual policy fields when leaving WON (expected_premium never cleared)
CREATE OR REPLACE FUNCTION public.sync_lead_stage_and_won_cleanup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_stage_class text;
BEGIN
  IF NEW.stage_id IS NULL THEN
    RAISE EXCEPTION 'stage_id is required on leads.'
      USING ERRCODE = '23502';
  END IF;

  SELECT classification INTO v_stage_class
  FROM public.lead_stages
  WHERE id = NEW.stage_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected lead stage (%) does not exist.', NEW.stage_id
      USING ERRCODE = '23503';
  END IF;

  -- Always derive stage_classification from stage_id (ignore caller-supplied value)
  NEW.stage_classification := v_stage_class;

  -- Enforce WON requirements: must have policy_issued_at AND positive actual premium_amount
  IF NEW.stage_classification = 'WON' THEN
    IF NEW.policy_issued_at IS NULL THEN
      RAISE EXCEPTION 'A policy_issued_at timestamp is required when a lead is in a WON stage.'
        USING ERRCODE = '23514';
    END IF;
    IF COALESCE(NEW.premium_amount, 0) <= 0 THEN
      RAISE EXCEPTION 'A positive actual premium_amount (> 0) is required when a lead is in a WON stage.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  -- Clear actual policy fields when leaving WON; keep expected_premium intact
  IF TG_OP = 'UPDATE'
     AND OLD.stage_classification = 'WON'
     AND NEW.stage_classification <> 'WON' THEN
    NEW.policy_number := NULL;
    NEW.premium_amount := 0;
    NEW.policy_issued_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_leads_cleanup_won_exit ON public.leads;
DROP TRIGGER IF EXISTS trg_leads_sync_stage_and_won_cleanup ON public.leads;
CREATE TRIGGER trg_leads_sync_stage_and_won_cleanup
  BEFORE INSERT OR UPDATE OF stage_id, stage_classification, premium_amount, policy_issued_at ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.sync_lead_stage_and_won_cleanup();

-- 5. TC14: Trigger-only lead_stage_history (no app.stage_change_note, no client I/U/D)
CREATE OR REPLACE FUNCTION public.log_lead_stage_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev_name text;
  v_new_name text;
  v_actor uuid;
  v_note text;
BEGIN
  v_actor := COALESCE(auth.uid(), NEW.agent_id);

  SELECT name INTO v_new_name FROM public.lead_stages WHERE id = NEW.stage_id;
  v_new_name := COALESCE(v_new_name, NEW.stage_classification);

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.lead_stage_history (
      lead_id, agent_id, do_id,
      previous_stage_id, previous_stage_name,
      new_stage_id, new_stage_name,
      changed_by, notes
    )
    VALUES (
      NEW.id, NEW.agent_id, NEW.do_id,
      NULL, NULL,
      NEW.stage_id, v_new_name,
      v_actor, 'Initial lead stage on creation'
    );
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.stage_id IS DISTINCT FROM OLD.stage_id THEN
    SELECT name INTO v_prev_name FROM public.lead_stages WHERE id = OLD.stage_id;

    IF OLD.stage_classification = 'WON' AND NEW.stage_classification <> 'WON' THEN
      v_note := trim(concat_ws(' | ',
        CASE WHEN OLD.policy_number IS NOT NULL THEN 'Previous policy reverted: ' || OLD.policy_number ELSE NULL END,
        CASE WHEN OLD.premium_amount > 0 THEN 'Previous actual premium: ' || OLD.premium_amount::text ELSE NULL END
      ));
    ELSIF NEW.stage_classification = 'LOST' THEN
      v_note := COALESCE(NULLIF(trim(NEW.lost_reason_notes), ''), NULLIF(trim(NEW.lost_reason), ''));
    ELSE
      v_note := NULL;
    END IF;

    INSERT INTO public.lead_stage_history (
      lead_id, agent_id, do_id,
      previous_stage_id, previous_stage_name,
      new_stage_id, new_stage_name,
      changed_by, notes
    )
    VALUES (
      NEW.id, NEW.agent_id, NEW.do_id,
      OLD.stage_id, v_prev_name,
      NEW.stage_id, v_new_name,
      v_actor, NULLIF(v_note, '')
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_leads_stage_history_insert ON public.leads;
CREATE TRIGGER trg_leads_stage_history_insert
  AFTER INSERT ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.log_lead_stage_history();

DROP TRIGGER IF EXISTS trg_leads_stage_history_update ON public.leads;
CREATE TRIGGER trg_leads_stage_history_update
  AFTER UPDATE OF stage_id ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.log_lead_stage_history();

-- Lock down lead_stage_history: strictly SELECT for authenticated users, no client I/U/D
DROP POLICY IF EXISTS lead_stage_history_insert_policy ON public.lead_stage_history;
DROP POLICY IF EXISTS lead_stage_history_update_policy ON public.lead_stage_history;
DROP POLICY IF EXISTS lead_stage_history_delete_policy ON public.lead_stage_history;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.lead_stage_history FROM anon, authenticated;

COMMIT;
