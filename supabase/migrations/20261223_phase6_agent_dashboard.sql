-- =============================================================================
-- LeadTrack — Phase 6: Agent Dashboard & Customer Lead Management Migration
-- =============================================================================
-- Safe, idempotent migration designed to extend Phase 5 WITHOUT duplicating
-- or deleting existing tables/records.
--
-- Reused tables:
--   - public.profiles
--   - public.products
--   - public.lead_stages
--   - public.leads
--   - public.monthly_targets
--   - public.meeting_requests
--
-- New tables:
--   - public.follow_ups
--   - public.lead_stage_history
--   - public.activity_logs
--
-- IMPORTANT:
-- 1. Review against your existing Supabase schema BEFORE running in SQL Editor.
-- 2. Apply AFTER 20261223_phase5_do_dashboard.sql.
-- 3. Never expose SUPABASE_SERVICE_ROLE_KEY in frontend code.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Extend public.leads with complete customer & lifecycle fields
-- -----------------------------------------------------------------------------
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS mobile_number text NOT NULL DEFAULT '';
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS email text NULL;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS address text NULL;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS city text NULL;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS state text NULL;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS pin_code text NULL;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS lead_source text NOT NULL DEFAULT 'Other';
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS expected_premium numeric(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS date_of_birth date NULL;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS notes text NULL;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS lost_reason text NULL;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS lost_reason_notes text NULL;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS proposal_submitted_at timestamptz NULL;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS policy_number text NULL;

-- Safe CHECK constraints (only add if missing)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_leads_lead_source'
  ) THEN
    ALTER TABLE public.leads
      ADD CONSTRAINT chk_leads_lead_source
      CHECK (lead_source IN ('Referral', 'Website', 'Social Media', 'Walk-in', 'Existing Customer', 'Other'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_leads_expected_premium_non_negative'
  ) THEN
    ALTER TABLE public.leads
      ADD CONSTRAINT chk_leads_expected_premium_non_negative
      CHECK (expected_premium >= 0);
  END IF;
END $$;

-- Unique policy number (case-insensitive, only when populated)
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_policy_number_unique
  ON public.leads (lower(trim(policy_number)))
  WHERE policy_number IS NOT NULL AND length(trim(policy_number)) > 0;

-- Fast duplicate mobile check per agent
CREATE INDEX IF NOT EXISTS idx_leads_agent_mobile
  ON public.leads (agent_id, mobile_number);

CREATE INDEX IF NOT EXISTS idx_leads_stage_id
  ON public.leads (stage_id);

-- -----------------------------------------------------------------------------
-- 2. Seed default 8 Phase 4 Lead Stages ONLY if table is currently empty
-- -----------------------------------------------------------------------------
INSERT INTO public.lead_stages (name, stage_order, classification, status)
SELECT v.name, v.stage_order, v.classification, 'active'
FROM (
  VALUES
    ('New', 1, 'OPEN'),
    ('Contacted', 2, 'OPEN'),
    ('Met', 3, 'OPEN'),
    ('Canvassing', 4, 'OPEN'),
    ('DO Meeting', 5, 'OPEN'),
    ('Proposal Submitted', 6, 'OPEN'),
    ('Policy Issued', 7, 'WON'),
    ('Lost', 8, 'LOST')
) AS v(name, stage_order, classification)
WHERE NOT EXISTS (SELECT 1 FROM public.lead_stages);

-- -----------------------------------------------------------------------------
-- 3. Follow-ups table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.follow_ups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  do_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  follow_up_date date NOT NULL,
  follow_up_time time NOT NULL,
  purpose text NOT NULL,
  notes text NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'completed', 'cancelled')),
  completed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_follow_ups_agent_date_status
  ON public.follow_ups (agent_id, follow_up_date ASC, status);

CREATE INDEX IF NOT EXISTS idx_follow_ups_lead_id
  ON public.follow_ups (lead_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_follow_ups_do_id
  ON public.follow_ups (do_id, follow_up_date ASC);

DROP TRIGGER IF EXISTS trg_follow_ups_updated_at ON public.follow_ups;
CREATE TRIGGER trg_follow_ups_updated_at
  BEFORE UPDATE ON public.follow_ups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Lead Stage History table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lead_stage_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  do_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  previous_stage_id uuid NULL REFERENCES public.lead_stages(id) ON DELETE SET NULL,
  previous_stage_name text NULL,
  new_stage_id uuid NULL REFERENCES public.lead_stages(id) ON DELETE SET NULL,
  new_stage_name text NOT NULL,
  changed_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  notes text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lead_stage_history_lead_id
  ON public.lead_stage_history (lead_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lead_stage_history_agent_id
  ON public.lead_stage_history (agent_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 5. Activity Logs table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  do_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  activity_type text NOT NULL CHECK (activity_type IN (
    'customer_created',
    'customer_updated',
    'stage_changed',
    'follow_up_created',
    'follow_up_completed',
    'follow_up_cancelled',
    'meeting_requested',
    'meeting_status_changed',
    'proposal_submitted',
    'policy_issued',
    'lead_lost'
  )),
  title text NOT NULL,
  notes text NULL,
  metadata jsonb NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_agent_created
  ON public.activity_logs (agent_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_lead_created
  ON public.activity_logs (lead_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_do_created
  ON public.activity_logs (do_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 6. Guard triggers: prevent unauthorized reassignment of agent_id / do_id
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_lead_ownership_guards()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_master_admin() THEN
    RETURN NEW;
  END IF;

  IF public.current_user_role() = 'agent' THEN
    IF NEW.agent_id IS DISTINCT FROM OLD.agent_id THEN
      RAISE EXCEPTION 'Agents cannot reassign a lead to another agent.';
    END IF;
    IF NEW.do_id IS DISTINCT FROM OLD.do_id THEN
      RAISE EXCEPTION 'Agents cannot change the assigned Development Officer on a lead.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_leads_ownership_guards ON public.leads;
CREATE TRIGGER trg_leads_ownership_guards
  BEFORE UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.enforce_lead_ownership_guards();

-- -----------------------------------------------------------------------------
-- 7. Row Level Security (RLS) for new tables
-- -----------------------------------------------------------------------------
ALTER TABLE public.follow_ups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_stage_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- FOLLOW UPS
DROP POLICY IF EXISTS follow_ups_select_policy ON public.follow_ups;
CREATE POLICY follow_ups_select_policy ON public.follow_ups
  FOR SELECT USING (
    public.is_master_admin()
    OR do_id = auth.uid()
    OR agent_id = auth.uid()
  );

DROP POLICY IF EXISTS follow_ups_insert_policy ON public.follow_ups;
CREATE POLICY follow_ups_insert_policy ON public.follow_ups
  FOR INSERT WITH CHECK (
    public.is_master_admin()
    OR (
      agent_id = auth.uid()
      AND do_id = public.current_user_assigned_do_id()
    )
  );

DROP POLICY IF EXISTS follow_ups_update_policy ON public.follow_ups;
CREATE POLICY follow_ups_update_policy ON public.follow_ups
  FOR UPDATE USING (
    public.is_master_admin()
    OR (public.current_user_role() = 'development_officer' AND do_id = auth.uid())
    OR agent_id = auth.uid()
  )
  WITH CHECK (
    public.is_master_admin()
    OR (public.current_user_role() = 'development_officer' AND do_id = auth.uid() AND public.is_do_of_agent(agent_id))
    OR (agent_id = auth.uid() AND do_id = public.current_user_assigned_do_id())
  );

-- LEAD STAGE HISTORY (append-only audit trail for agents & DOs)
DROP POLICY IF EXISTS lead_stage_history_select_policy ON public.lead_stage_history;
CREATE POLICY lead_stage_history_select_policy ON public.lead_stage_history
  FOR SELECT USING (
    public.is_master_admin()
    OR do_id = auth.uid()
    OR agent_id = auth.uid()
  );

DROP POLICY IF EXISTS lead_stage_history_insert_policy ON public.lead_stage_history;
CREATE POLICY lead_stage_history_insert_policy ON public.lead_stage_history
  FOR INSERT WITH CHECK (
    public.is_master_admin()
    OR (
      changed_by = auth.uid()
      AND (
        (agent_id = auth.uid() AND do_id = public.current_user_assigned_do_id())
        OR (public.current_user_role() = 'development_officer' AND do_id = auth.uid() AND public.is_do_of_agent(agent_id))
      )
    )
  );

-- ACTIVITY LOGS (append-only audit trail)
DROP POLICY IF EXISTS activity_logs_select_policy ON public.activity_logs;
CREATE POLICY activity_logs_select_policy ON public.activity_logs
  FOR SELECT USING (
    public.is_master_admin()
    OR do_id = auth.uid()
    OR agent_id = auth.uid()
  );

DROP POLICY IF EXISTS activity_logs_insert_policy ON public.activity_logs;
CREATE POLICY activity_logs_insert_policy ON public.activity_logs
  FOR INSERT WITH CHECK (
    public.is_master_admin()
    OR (
      actor_id = auth.uid()
      AND (
        (agent_id = auth.uid() AND do_id = public.current_user_assigned_do_id())
        OR (public.current_user_role() = 'development_officer' AND do_id = auth.uid() AND public.is_do_of_agent(agent_id))
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 8. Grants for Authenticated Users (RLS still enforces row-level isolation)
-- -----------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON TABLE public.follow_ups TO authenticated;
GRANT SELECT, INSERT ON TABLE public.lead_stage_history TO authenticated;
GRANT SELECT, INSERT ON TABLE public.activity_logs TO authenticated;
