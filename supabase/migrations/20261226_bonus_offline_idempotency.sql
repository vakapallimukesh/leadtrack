-- =============================================================================
-- LeadTrack — Bonus: Exactly-Once Offline Lead & Follow-up Sync (TC25)
-- =============================================================================
-- Approved with refinements:
-- 1. Unique partial index on (agent_id, client_request_id) for leads.
-- 2. Unique partial index on (agent_id, client_request_id) for follow_ups.
-- 3. Atomic SECURITY INVOKER RPC public.sync_offline_lead() creates the lead
--    and optional initial follow-up in a single transaction, checking
--    client_request_id idempotency before reporting duplicate mobile.
-- All RLS policies, active-user guards, and triggers execute as the caller.
-- =============================================================================

BEGIN;

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS client_request_id uuid NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_leads_agent_client_request_id
  ON public.leads (agent_id, client_request_id)
  WHERE client_request_id IS NOT NULL;

ALTER TABLE public.follow_ups
  ADD COLUMN IF NOT EXISTS client_request_id uuid NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_follow_ups_agent_client_request_id
  ON public.follow_ups (agent_id, client_request_id)
  WHERE client_request_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.sync_offline_lead(
  p_client_request_id uuid,
  p_prospect_name text,
  p_mobile_number text,
  p_product_id uuid,
  p_stage_id uuid,
  p_email text DEFAULT NULL,
  p_occupation text DEFAULT NULL,
  p_area text DEFAULT NULL,
  p_address text DEFAULT NULL,
  p_city text DEFAULT NULL,
  p_state text DEFAULT NULL,
  p_pin_code text DEFAULT NULL,
  p_lead_source text DEFAULT 'Referral',
  p_expected_premium numeric DEFAULT 0,
  p_date_of_birth date DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_follow_up_date date DEFAULT NULL,
  p_follow_up_time time DEFAULT '10:00:00'::time
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_do_id uuid;
  v_existing_lead_id uuid;
  v_lead_id uuid;
  v_follow_up_id uuid;
  v_constraint text;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF p_client_request_id IS NULL THEN
    RAISE EXCEPTION 'client_request_id is required.' USING ERRCODE = '22023';
  END IF;

  IF NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Account is inactive.' USING ERRCODE = '42501';
  END IF;

  SELECT assigned_do_id INTO v_do_id
  FROM public.profiles
  WHERE id = v_caller AND status = 'active';

  IF v_do_id IS NULL THEN
    RAISE EXCEPTION 'No active Development Officer or Master Admin assigned.' USING ERRCODE = 'P0001';
  END IF;

  -- Idempotency pre-check: if this agent already synced this exact request ID, return success
  SELECT id INTO v_existing_lead_id
  FROM public.leads
  WHERE agent_id = v_caller AND client_request_id = p_client_request_id
  LIMIT 1;

  IF v_existing_lead_id IS NOT NULL THEN
    IF p_follow_up_date IS NOT NULL THEN
      SELECT id INTO v_follow_up_id
      FROM public.follow_ups
      WHERE agent_id = v_caller AND client_request_id = p_client_request_id
      LIMIT 1;

      IF v_follow_up_id IS NULL THEN
        INSERT INTO public.follow_ups (
          lead_id, agent_id, do_id, follow_up_date, follow_up_time, purpose, notes, status, client_request_id
        ) VALUES (
          v_existing_lead_id, v_caller, v_do_id, p_follow_up_date,
          COALESCE(p_follow_up_time, '10:00:00'::time),
          'Initial follow-up', 'Scheduled when lead was created.', 'pending', p_client_request_id
        )
        ON CONFLICT (agent_id, client_request_id) WHERE client_request_id IS NOT NULL DO NOTHING
        RETURNING id INTO v_follow_up_id;
      END IF;
    END IF;

    RETURN jsonb_build_object(
      'status', 'already_synced',
      'lead_id', v_existing_lead_id,
      'follow_up_id', v_follow_up_id
    );
  END IF;

  -- Atomic insert of lead + optional initial follow-up in a single transaction
  BEGIN
    INSERT INTO public.leads (
      prospect_name, mobile_number, email, occupation, area, address, city, state, pin_code,
      lead_source, product_id, stage_id, expected_premium, premium_amount, date_of_birth, notes,
      agent_id, do_id, client_request_id
    ) VALUES (
      trim(p_prospect_name),
      trim(p_mobile_number),
      NULLIF(trim(COALESCE(p_email, '')), ''),
      NULLIF(trim(COALESCE(p_occupation, '')), ''),
      NULLIF(trim(COALESCE(p_area, '')), ''),
      NULLIF(trim(COALESCE(p_address, '')), ''),
      NULLIF(trim(COALESCE(p_city, '')), ''),
      NULLIF(trim(COALESCE(p_state, '')), ''),
      NULLIF(trim(COALESCE(p_pin_code, '')), ''),
      COALESCE(NULLIF(trim(p_lead_source), ''), 'Referral'),
      p_product_id,
      p_stage_id,
      GREATEST(0, COALESCE(p_expected_premium, 0)),
      0,
      p_date_of_birth,
      NULLIF(trim(COALESCE(p_notes, '')), ''),
      v_caller,
      v_do_id,
      p_client_request_id
    )
    RETURNING id INTO v_lead_id;

    IF p_follow_up_date IS NOT NULL THEN
      INSERT INTO public.follow_ups (
        lead_id, agent_id, do_id, follow_up_date, follow_up_time, purpose, notes, status, client_request_id
      ) VALUES (
        v_lead_id, v_caller, v_do_id, p_follow_up_date,
        COALESCE(p_follow_up_time, '10:00:00'::time),
        'Initial follow-up', 'Scheduled when lead was created.', 'pending', p_client_request_id
      )
      RETURNING id INTO v_follow_up_id;
    END IF;
  EXCEPTION
    WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
      -- On ANY 23505, check first whether this agent already owns a lead with this client_request_id
      SELECT id INTO v_existing_lead_id
      FROM public.leads
      WHERE agent_id = v_caller AND client_request_id = p_client_request_id
      LIMIT 1;

      IF v_existing_lead_id IS NOT NULL THEN
        RETURN jsonb_build_object(
          'status', 'already_synced',
          'lead_id', v_existing_lead_id,
          'constraint', v_constraint
        );
      END IF;

      RETURN jsonb_build_object(
        'status', 'duplicate_mobile',
        'message', 'A lead with this mobile number already exists in your DO team.'
      );
  END;

  RETURN jsonb_build_object(
    'status', 'synced',
    'lead_id', v_lead_id,
    'follow_up_id', v_follow_up_id
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.sync_offline_lead(
  uuid, text, text, uuid, uuid, text, text, text, text, text, text, text, text, numeric, date, text, date, time
) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.sync_offline_lead(
  uuid, text, text, uuid, uuid, text, text, text, text, text, text, text, text, numeric, date, text, date, time
) TO authenticated, service_role;

COMMIT;
