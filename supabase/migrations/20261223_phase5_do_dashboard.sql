-- =============================================================================
-- LeadTrack — Phase 5: Development Officer Dashboard Migration (Safe / Idempotent)
-- =============================================================================
-- IMPORTANT:
-- 1. Review against your existing Supabase schema BEFORE running in SQL Editor.
-- 2. All statements use IF NOT EXISTS / safe guards to preserve existing data.
-- 3. Never expose your SUPABASE_SERVICE_ROLE_KEY in frontend code.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Core user profiles table (linked 1:1 with auth.users)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  email text NOT NULL,
  mobile_number text NOT NULL DEFAULT '',
  role text NOT NULL CHECK (role IN ('master_admin', 'development_officer', 'agent')),
  assigned_do_id uuid NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Ensure required columns exist if profiles already existed in an earlier phase
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS mobile_number text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS assigned_do_id uuid NULL REFERENCES public.profiles(id) ON DELETE RESTRICT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_email_lower
  ON public.profiles (lower(email));

CREATE INDEX IF NOT EXISTS idx_profiles_assigned_do_id
  ON public.profiles (assigned_do_id);

CREATE INDEX IF NOT EXISTS idx_profiles_role_status
  ON public.profiles (role, status);

-- -----------------------------------------------------------------------------
-- 2. Products & Lead Stages (referenced by leads)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lead_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  stage_order integer NOT NULL,
  classification text NOT NULL DEFAULT 'OPEN' CHECK (classification IN ('OPEN', 'WON', 'LOST')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 3. Leads table (source of truth for DO KPIs, premiums & reports)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_name text NOT NULL,
  agent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  do_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  product_id uuid NULL REFERENCES public.products(id) ON DELETE SET NULL,
  stage_id uuid NULL REFERENCES public.lead_stages(id) ON DELETE SET NULL,
  stage_classification text NOT NULL DEFAULT 'OPEN' CHECK (stage_classification IN ('OPEN', 'WON', 'LOST')),
  premium_amount numeric(14, 2) NOT NULL DEFAULT 0 CHECK (premium_amount >= 0),
  policy_issued_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS do_id uuid NULL REFERENCES public.profiles(id) ON DELETE RESTRICT;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS stage_classification text NOT NULL DEFAULT 'OPEN';
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS premium_amount numeric(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS policy_issued_at timestamptz NULL;

CREATE INDEX IF NOT EXISTS idx_leads_do_id_created_at
  ON public.leads (do_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_leads_agent_id_created_at
  ON public.leads (agent_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_leads_policy_issued_at
  ON public.leads (policy_issued_at)
  WHERE stage_classification = 'WON';

-- -----------------------------------------------------------------------------
-- 4. Monthly Targets table (IST reporting month stored as YYYY-MM-01)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.monthly_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  do_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  target_month date NOT NULL CHECK (extract(day FROM target_month) = 1),
  leads_target integer NOT NULL DEFAULT 0 CHECK (leads_target >= 0),
  meetings_target integer NOT NULL DEFAULT 0 CHECK (meetings_target >= 0),
  policies_target integer NOT NULL DEFAULT 0 CHECK (policies_target >= 0),
  expected_premium_target numeric(14, 2) NOT NULL DEFAULT 0 CHECK (expected_premium_target >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_monthly_targets_agent_month UNIQUE (agent_id, target_month)
);

CREATE INDEX IF NOT EXISTS idx_monthly_targets_do_month
  ON public.monthly_targets (do_id, target_month DESC);

-- -----------------------------------------------------------------------------
-- 5. Meeting Requests table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.meeting_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  do_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  lead_id uuid NULL REFERENCES public.leads(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  scheduled_at timestamptz NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'rescheduled', 'declined', 'completed')),
  decline_reason text NULL,
  outcome text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meeting_requests_do_status
  ON public.meeting_requests (do_id, status, scheduled_at DESC);

CREATE INDEX IF NOT EXISTS idx_meeting_requests_agent
  ON public.meeting_requests (agent_id, requested_at DESC);

-- -----------------------------------------------------------------------------
-- 6. Automatic updated_at trigger helper
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_leads_updated_at ON public.leads;
CREATE TRIGGER trg_leads_updated_at
  BEFORE UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_monthly_targets_updated_at ON public.monthly_targets;
CREATE TRIGGER trg_monthly_targets_updated_at
  BEFORE UPDATE ON public.monthly_targets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_meeting_requests_updated_at ON public.meeting_requests;
CREATE TRIGGER trg_meeting_requests_updated_at
  BEFORE UPDATE ON public.meeting_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 7. Security helper functions (SECURITY DEFINER avoids recursive RLS checks)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_master_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'master_admin' AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_do_of_agent(target_agent_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = target_agent_id
      AND role = 'agent'
      AND assigned_do_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_assigned_do_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT assigned_do_id FROM public.profiles WHERE id = auth.uid();
$$;

-- Prevent non-admin users from escalating their own role/status or reassigning
-- agents across Development Officers via direct PostgREST PATCH calls.
CREATE OR REPLACE FUNCTION public.enforce_profile_update_guards()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Service role / SQL editor migrations have no auth.uid()
  IF auth.uid() IS NULL OR public.is_master_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Only Master Admin can change account roles.';
  END IF;

  IF NEW.assigned_do_id IS DISTINCT FROM OLD.assigned_do_id THEN
    RAISE EXCEPTION 'Only Master Admin can reassign agents to a different Development Officer.';
  END IF;

  -- Users cannot reactivate/deactivate their own account
  IF OLD.id = auth.uid() AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'You cannot change your own account status.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_update_guards ON public.profiles;
CREATE TRIGGER trg_profiles_update_guards
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_profile_update_guards();

-- -----------------------------------------------------------------------------
-- 8. Row Level Security (RLS) Enablement & Policies
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_requests ENABLE ROW LEVEL SECURITY;

-- PROFILES
DROP POLICY IF EXISTS profiles_select_policy ON public.profiles;
CREATE POLICY profiles_select_policy ON public.profiles
  FOR SELECT USING (
    id = auth.uid()
    OR public.is_master_admin()
    OR (public.current_user_role() = 'development_officer' AND assigned_do_id = auth.uid())
  );

DROP POLICY IF EXISTS profiles_insert_admin_policy ON public.profiles;
CREATE POLICY profiles_insert_admin_policy ON public.profiles
  FOR INSERT WITH CHECK (
    public.is_master_admin()
  );

DROP POLICY IF EXISTS profiles_update_policy ON public.profiles;
CREATE POLICY profiles_update_policy ON public.profiles
  FOR UPDATE USING (
    public.is_master_admin()
    OR (public.current_user_role() = 'development_officer' AND role = 'agent' AND assigned_do_id = auth.uid())
    OR id = auth.uid()
  )
  WITH CHECK (
    public.is_master_admin()
    OR (public.current_user_role() = 'development_officer' AND role = 'agent' AND assigned_do_id = auth.uid())
    OR id = auth.uid()
  );

-- PRODUCTS (read by all authenticated users, managed by master_admin)
DROP POLICY IF EXISTS products_select_auth ON public.products;
CREATE POLICY products_select_auth ON public.products
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS products_admin_all ON public.products;
CREATE POLICY products_admin_all ON public.products
  FOR ALL USING (public.is_master_admin()) WITH CHECK (public.is_master_admin());

-- LEAD STAGES (read by all authenticated users, managed by master_admin)
DROP POLICY IF EXISTS lead_stages_select_auth ON public.lead_stages;
CREATE POLICY lead_stages_select_auth ON public.lead_stages
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS lead_stages_admin_all ON public.lead_stages;
CREATE POLICY lead_stages_admin_all ON public.lead_stages
  FOR ALL USING (public.is_master_admin()) WITH CHECK (public.is_master_admin());

-- LEADS
DROP POLICY IF EXISTS leads_select_policy ON public.leads;
CREATE POLICY leads_select_policy ON public.leads
  FOR SELECT USING (
    public.is_master_admin()
    OR do_id = auth.uid()
    OR agent_id = auth.uid()
  );

DROP POLICY IF EXISTS leads_insert_policy ON public.leads;
CREATE POLICY leads_insert_policy ON public.leads
  FOR INSERT WITH CHECK (
    public.is_master_admin()
    OR (
      agent_id = auth.uid()
      AND do_id = public.current_user_assigned_do_id()
    )
  );

DROP POLICY IF EXISTS leads_update_policy ON public.leads;
CREATE POLICY leads_update_policy ON public.leads
  FOR UPDATE USING (
    public.is_master_admin()
    OR (public.current_user_role() = 'development_officer' AND do_id = auth.uid())
    OR agent_id = auth.uid()
  )
  WITH CHECK (
    public.is_master_admin()
    OR (
      public.current_user_role() = 'development_officer'
      AND do_id = auth.uid()
      AND public.is_do_of_agent(agent_id)
    )
    OR (
      agent_id = auth.uid()
      AND do_id = public.current_user_assigned_do_id()
    )
  );

-- MONTHLY TARGETS
DROP POLICY IF EXISTS monthly_targets_select_policy ON public.monthly_targets;
CREATE POLICY monthly_targets_select_policy ON public.monthly_targets
  FOR SELECT USING (
    public.is_master_admin()
    OR do_id = auth.uid()
    OR agent_id = auth.uid()
  );

DROP POLICY IF EXISTS monthly_targets_insert_policy ON public.monthly_targets;
CREATE POLICY monthly_targets_insert_policy ON public.monthly_targets
  FOR INSERT WITH CHECK (
    public.is_master_admin()
    OR (
      public.current_user_role() = 'development_officer'
      AND do_id = auth.uid()
      AND public.is_do_of_agent(agent_id)
    )
  );

DROP POLICY IF EXISTS monthly_targets_update_policy ON public.monthly_targets;
CREATE POLICY monthly_targets_update_policy ON public.monthly_targets
  FOR UPDATE USING (
    public.is_master_admin()
    OR (public.current_user_role() = 'development_officer' AND do_id = auth.uid())
  )
  WITH CHECK (
    public.is_master_admin()
    OR (
      public.current_user_role() = 'development_officer'
      AND do_id = auth.uid()
      AND public.is_do_of_agent(agent_id)
    )
  );

-- MEETING REQUESTS
DROP POLICY IF EXISTS meeting_requests_select_policy ON public.meeting_requests;
CREATE POLICY meeting_requests_select_policy ON public.meeting_requests
  FOR SELECT USING (
    public.is_master_admin()
    OR do_id = auth.uid()
    OR agent_id = auth.uid()
  );

DROP POLICY IF EXISTS meeting_requests_insert_policy ON public.meeting_requests;
CREATE POLICY meeting_requests_insert_policy ON public.meeting_requests
  FOR INSERT WITH CHECK (
    public.is_master_admin()
    OR (
      agent_id = auth.uid()
      AND do_id = public.current_user_assigned_do_id()
    )
  );

DROP POLICY IF EXISTS meeting_requests_update_policy ON public.meeting_requests;
CREATE POLICY meeting_requests_update_policy ON public.meeting_requests
  FOR UPDATE USING (
    public.is_master_admin()
    OR (public.current_user_role() = 'development_officer' AND do_id = auth.uid())
    OR (agent_id = auth.uid() AND status = 'pending')
  )
  WITH CHECK (
    public.is_master_admin()
    OR (
      public.current_user_role() = 'development_officer'
      AND do_id = auth.uid()
      AND public.is_do_of_agent(agent_id)
    )
    OR (
      agent_id = auth.uid()
      AND do_id = public.current_user_assigned_do_id()
      AND status = 'pending'
    )
  );

-- -----------------------------------------------------------------------------
-- 9. Table & Schema Grants for Authenticated Users (RLS still enforces access)
-- -----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.profiles,
  public.products,
  public.lead_stages,
  public.leads,
  public.monthly_targets,
  public.meeting_requests
TO authenticated;

GRANT EXECUTE ON FUNCTION
  public.current_user_role(),
  public.is_master_admin(),
  public.is_do_of_agent(uuid),
  public.current_user_assigned_do_id()
TO authenticated;
