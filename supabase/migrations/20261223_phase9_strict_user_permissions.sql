-- =============================================================================
-- LeadTrack — Phase 9: Strict User Creation Permissions & Hierarchy Enforcement
-- =============================================================================
-- Safe, idempotent migration. Does NOT delete existing accounts or data.
--
-- Hierarchy enforced:
--   - Master Admin: ONLY role allowed to create Development Officers.
--                   CANNOT create Agents directly.
--   - Development Officer: ONLY role allowed to create Agents.
--                   New Agents are ALWAYS bound to the calling DO's id.
--                   CANNOT create DOs or Master Admins.
--                   CANNOT reassign Agents or access other DOs' Agents.
--   - Agent:        CANNOT create any user.
--                   CANNOT change role or assigned_do_id.
--                   CANNOT access other Agents' private records.
--
-- Note: LeadTrack stores Master Admins, Development Officers, and Agents in
--       public.profiles (there are no separate development_officers / agents tables).
-- =============================================================================

-- 1. Role <-> assigned_do_id integrity constraint (NOT VALID protects legacy rows
--    while enforcing all new INSERT/UPDATE statements).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_profiles_assigned_do_by_role'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_assigned_do_by_role
      CHECK (
        (role IN ('master_admin', 'development_officer') AND assigned_do_id IS NULL)
        OR (role = 'agent' AND assigned_do_id IS NOT NULL)
      ) NOT VALID;
  END IF;
END;
$$;

-- 2. BEFORE INSERT guard trigger on public.profiles
CREATE OR REPLACE FUNCTION public.enforce_profile_insert_guards()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Service role (Edge Functions) / SQL migrations have auth.uid() IS NULL
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  -- Direct client inserts by Master Admin may ONLY create Development Officers
  IF public.is_master_admin() THEN
    IF NEW.role <> 'development_officer' THEN
      RAISE EXCEPTION 'Master Admin cannot create % accounts directly. Only Development Officers can create Agents.', NEW.role;
    END IF;
    IF NEW.assigned_do_id IS NOT NULL THEN
      RAISE EXCEPTION 'Development Officers cannot have an assigned_do_id.';
    END IF;
    RETURN NEW;
  END IF;

  -- DOs and Agents must NEVER insert profiles directly via PostgREST
  RAISE EXCEPTION 'Direct profile creation is not permitted. Use the authorized server Edge Function.';
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_insert_guards ON public.profiles;
CREATE TRIGGER trg_profiles_insert_guards
  BEFORE INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_profile_insert_guards();

-- 3. Strengthen BEFORE UPDATE guard trigger on public.profiles
CREATE OR REPLACE FUNCTION public.enforce_profile_update_guards()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Service role / Edge Functions / SECURITY DEFINER RPCs
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF public.is_master_admin() THEN
    -- Prevent accidentally flipping must_change_password directly via PostgREST
    IF NEW.must_change_password IS DISTINCT FROM OLD.must_change_password
       AND current_setting('app.allow_password_flag_update', true) IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'Password change status can only be updated by server workflows.';
    END IF;
    RETURN NEW;
  END IF;

  -- Non-admins (DOs and Agents) cannot change role, assigned_do_id, or must_change_password
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Only Master Admin can change account roles.';
  END IF;

  IF NEW.assigned_do_id IS DISTINCT FROM OLD.assigned_do_id THEN
    RAISE EXCEPTION 'You are not allowed to change assigned_do_id.';
  END IF;

  IF OLD.id = auth.uid() AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'You cannot change your own account status.';
  END IF;

  IF NEW.must_change_password IS DISTINCT FROM OLD.must_change_password
     AND current_setting('app.allow_password_flag_update', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Password change status can only be updated by server workflows.';
  END IF;

  -- DOs may only update themselves or their own Agents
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

DROP TRIGGER IF EXISTS trg_profiles_update_guards ON public.profiles;
CREATE TRIGGER trg_profiles_update_guards
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_profile_update_guards();

-- 5. Ensure service_role and authenticated roles have required table privileges
--    (RLS policies above still enforce strict row-level isolation for authenticated users).
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON TABLE public.profiles TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.profiles TO authenticated;

-- 4. Tighten RLS policies on public.profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_select_policy ON public.profiles;
CREATE POLICY profiles_select_policy ON public.profiles
  FOR SELECT USING (
    id = auth.uid()
    OR public.is_master_admin()
    OR (
      public.current_user_role() = 'development_officer'
      AND role = 'agent'
      AND assigned_do_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS profiles_insert_admin_policy ON public.profiles;
CREATE POLICY profiles_insert_admin_policy ON public.profiles
  FOR INSERT WITH CHECK (
    public.is_master_admin()
    AND role = 'development_officer'
    AND assigned_do_id IS NULL
  );

DROP POLICY IF EXISTS profiles_update_policy ON public.profiles;
CREATE POLICY profiles_update_policy ON public.profiles
  FOR UPDATE USING (
    public.is_master_admin()
    OR (
      public.current_user_role() = 'development_officer'
      AND role = 'agent'
      AND assigned_do_id = auth.uid()
    )
    OR id = auth.uid()
  )
  WITH CHECK (
    public.is_master_admin()
    OR (
      public.current_user_role() = 'development_officer'
      AND role = 'agent'
      AND assigned_do_id = auth.uid()
    )
    OR id = auth.uid()
  );
