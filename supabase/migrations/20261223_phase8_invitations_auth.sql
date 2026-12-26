-- =============================================================================
-- LeadTrack — Phase 8: Unified Account Creation, Invitations & Auth Migration
-- =============================================================================
-- Safe, idempotent migration extending public.profiles without duplicating
-- tables or deleting any existing accounts/records.
--
-- IMPORTANT:
-- 1. Apply AFTER Phases 5, 6, and 7 migrations.
-- 2. Never store plaintext passwords in PostgreSQL.
-- 3. Never expose SUPABASE_SERVICE_ROLE_KEY in frontend code.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Extend public.profiles with employee_id and invitation tracking columns
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS employee_id text NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS invitation_status text NOT NULL DEFAULT 'pending';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS invited_at timestamptz NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS invitation_sent_at timestamptz NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS activated_at timestamptz NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_invitation_error text NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS invitation_resend_count integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'chk_profiles_invitation_status'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_invitation_status
      CHECK (invitation_status IN ('pending', 'sent', 'activated', 'expired', 'failed'));
  END IF;
END $$;

-- Unique employee_id (case-insensitive, only when populated)
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_employee_id_unique
  ON public.profiles (lower(trim(employee_id)))
  WHERE employee_id IS NOT NULL AND length(trim(employee_id)) > 0;

CREATE INDEX IF NOT EXISTS idx_profiles_invitation_status
  ON public.profiles (invitation_status);

-- Safely mark pre-existing active accounts (created before invitation tracking)
-- as 'activated' so existing logins continue seamlessly.
UPDATE public.profiles
SET
  invitation_status = 'activated',
  activated_at = COALESCE(activated_at, created_at)
WHERE status = 'active'
  AND invitation_status = 'pending'
  AND invited_at IS NULL;

-- -----------------------------------------------------------------------------
-- 2. Secure RPC: complete_password_setup()
--    Called by the newly invited user immediately after setting their password
--    via Supabase Auth updateUser. Updates ONLY the caller's own row.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.complete_password_setup()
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
    RAISE EXCEPTION 'Authentication session required to complete account setup.';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile record not found for this authenticated user.';
  END IF;

  IF v_profile.status <> 'active' THEN
    RAISE EXCEPTION 'This account is inactive. Contact your Master Admin or Development Officer.';
  END IF;

  UPDATE public.profiles
  SET
    invitation_status = 'activated',
    activated_at = COALESCE(activated_at, now()),
    last_invitation_error = NULL,
    updated_at = now()
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'ok', true,
    'role', v_profile.role,
    'full_name', v_profile.full_name,
    'email', v_profile.email,
    'invitation_status', 'activated'
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.complete_password_setup() FROM public;
GRANT EXECUTE ON FUNCTION public.complete_password_setup() TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. Strengthen profile update guard trigger
--    Prevent non-admins from tampering with role, assigned_do_id, or
--    invitation_status directly via PostgREST PATCH.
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

  IF NEW.invitation_status IS DISTINCT FROM OLD.invitation_status THEN
    RAISE EXCEPTION 'Invitation status can only be updated by server-side workflows.';
  END IF;

  RETURN NEW;
END;
$$;
