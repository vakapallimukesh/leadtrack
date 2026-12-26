-- =============================================================================
-- LeadTrack — Phase 8B: Admin-Created Temporary Passwords & Forced Change
-- =============================================================================
-- Safe, idempotent migration. Does NOT delete existing accounts or data.
-- Existing accounts keep must_change_password = false.
-- NEVER store plaintext passwords in PostgreSQL.
-- =============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_profiles_must_change_password
  ON public.profiles (must_change_password)
  WHERE must_change_password = true;

-- -----------------------------------------------------------------------------
-- Secure RPC: complete_forced_password_change()
-- Called ONLY by the authenticated user after updating their own password via
-- Supabase Auth (PUT /auth/v1/user). Clears must_change_password for auth.uid().
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.complete_forced_password_change()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication session required.';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile record not found.';
  END IF;

  IF v_profile.status <> 'active' THEN
    RAISE EXCEPTION 'This account is inactive. Contact your administrator.';
  END IF;

  -- Allow the BEFORE UPDATE guard trigger to clear must_change_password
  -- inside this trusted SECURITY DEFINER transaction only.
  PERFORM set_config('app.allow_password_flag_update', 'true', true);

  UPDATE public.profiles
  SET
    must_change_password = false,
    invitation_status = 'activated',
    activated_at = COALESCE(activated_at, now()),
    updated_at = now()
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'role', v_profile.role,
    'must_change_password', false
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.complete_forced_password_change() FROM public;
GRANT EXECUTE ON FUNCTION public.complete_forced_password_change() TO authenticated;

-- -----------------------------------------------------------------------------
-- Guard trigger: prevent non-admins from directly toggling must_change_password
-- via PostgREST PATCH calls.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_profile_update_guards()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Service role / Edge Functions / SECURITY DEFINER RPCs
  IF auth.uid() IS NULL OR public.is_master_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Only Master Admin can change account roles.';
  END IF;

  IF NEW.assigned_do_id IS DISTINCT FROM OLD.assigned_do_id THEN
    RAISE EXCEPTION 'Only Master Admin can reassign agents to a different Development Officer.';
  END IF;

  IF OLD.id = auth.uid() AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'You cannot change your own account status.';
  END IF;

  IF NEW.must_change_password IS DISTINCT FROM OLD.must_change_password THEN
    RAISE EXCEPTION 'Password change status can only be updated by server workflows.';
  END IF;

  RETURN NEW;
END;
$$;
