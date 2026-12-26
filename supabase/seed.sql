-- =============================================================================
-- LeadTrack — Idempotent Dummy Seed Script (No passwords, no secrets, no deletes)
-- =============================================================================
-- Safe to run multiple times against a migrated Supabase database.
-- Uses ONLY dummy data (no real customer data, no LIC branding).
--
-- Part 1 seeds reference lookup tables (lead_stages, lead_sources, products).
-- Part 2 optionally seeds sample leads, visits, follow-ups, meetings, and
--        monthly targets IF at least one active agent (with an owner) exists
--        in public.profiles.
--
-- To create users, follow README.md ("First Master Admin" and Edge Functions).
-- Never store passwords or service_role keys in SQL files committed to git.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Reference lookup tables (safe & idempotent)
-- -----------------------------------------------------------------------------

INSERT INTO public.lead_stages (name, stage_order, classification, status)
SELECT v.name, v.stage_order, v.classification, 'active'
FROM (VALUES
  ('New', 1, 'OPEN'),
  ('Contacted', 2, 'OPEN'),
  ('Met', 3, 'OPEN'),
  ('Canvassing', 4, 'OPEN'),
  ('DO Meeting', 5, 'OPEN'),
  ('Proposal Submitted', 6, 'OPEN'),
  ('Policy Issued', 7, 'WON'),
  ('Lost', 8, 'LOST')
) AS v(name, stage_order, classification)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.lead_stages s
  WHERE lower(trim(s.name)) = lower(trim(v.name))
);

INSERT INTO public.lead_sources (name, status)
VALUES
  ('Referral', 'active'),
  ('Website', 'active'),
  ('Social Media', 'active'),
  ('Walk-in', 'active'),
  ('Existing Customer', 'active'),
  ('Other', 'active')
ON CONFLICT ((lower(trim(name)))) DO NOTHING;

INSERT INTO public.products (name, description, status)
SELECT v.name, v.description, 'active'
FROM (VALUES
  ('Term Shield Plan', 'Pure term protection plan with flexible coverage terms.'),
  ('Family Health Plus', 'Comprehensive hospitalization coverage for families.'),
  ('Retirement Growth Plan', 'Long-term savings and pension accumulation plan.'),
  ('Child Education Fund', 'Goal-based endowment savings for higher education.'),
  ('Wealth Accumulator Plan', 'Balanced protection and long-term wealth creation.')
) AS v(name, description)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.products p
  WHERE lower(trim(p.name)) = lower(trim(v.name))
);

-- -----------------------------------------------------------------------------
-- 2. Optional dummy transactional data (runs ONLY when an active agent exists)
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_agent_id uuid;
  v_owner_id uuid;
  v_stage_new uuid;
  v_stage_contacted uuid;
  v_stage_won uuid;
  v_stage_lost uuid;
  v_prod_term uuid;
  v_prod_health uuid;
  v_prod_retire uuid;
  v_lead_fresh uuid;
  v_lead_stale uuid;
  v_lead_won uuid;
  v_lead_lost uuid;
  v_month_start date := date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))::date;
BEGIN
  SELECT p.id, p.assigned_do_id
    INTO v_agent_id, v_owner_id
  FROM public.profiles p
  WHERE p.role = 'agent'
    AND p.status = 'active'
    AND p.assigned_do_id IS NOT NULL
  ORDER BY p.created_at ASC
  LIMIT 1;

  IF v_agent_id IS NULL OR v_owner_id IS NULL THEN
    RAISE NOTICE 'LeadTrack seed: no active agent with assigned owner found; seeded reference tables only.';
    RETURN;
  END IF;

  SELECT id INTO v_stage_new FROM public.lead_stages WHERE lower(trim(name)) = 'new' LIMIT 1;
  SELECT id INTO v_stage_contacted FROM public.lead_stages WHERE lower(trim(name)) = 'contacted' LIMIT 1;
  SELECT id INTO v_stage_won FROM public.lead_stages WHERE classification = 'WON' AND status = 'active' ORDER BY stage_order ASC LIMIT 1;
  SELECT id INTO v_stage_lost FROM public.lead_stages WHERE classification = 'LOST' AND status = 'active' ORDER BY stage_order ASC LIMIT 1;

  SELECT id INTO v_prod_term FROM public.products WHERE lower(trim(name)) = 'term shield plan' LIMIT 1;
  SELECT id INTO v_prod_health FROM public.products WHERE lower(trim(name)) = 'family health plus' LIMIT 1;
  SELECT id INTO v_prod_retire FROM public.products WHERE lower(trim(name)) = 'retirement growth plan' LIMIT 1;

  -- Dummy Lead 1: Fresh OPEN lead
  SELECT id INTO v_lead_fresh
  FROM public.leads
  WHERE do_id = v_owner_id AND public.normalize_mobile(mobile_number) = '9000000101'
  LIMIT 1;

  IF v_lead_fresh IS NULL AND v_stage_new IS NOT NULL THEN
    INSERT INTO public.leads (
      prospect_name, mobile_number, email, occupation, area, city,
      lead_source, product_id, stage_id, expected_premium, premium_amount,
      notes, agent_id, do_id
    ) VALUES (
      'Demo Prospect Aarav', '9000000101', 'aarav.demo@example.test',
      'Software Engineer', 'Indiranagar', 'Bengaluru',
      'Referral', v_prod_term, v_stage_new, 24000, 0,
      'Interested in 20-year term coverage.', v_agent_id, v_owner_id
    ) RETURNING id INTO v_lead_fresh;
  END IF;

  -- Dummy Lead 2: Stale OPEN lead (20 days since last activity)
  SELECT id INTO v_lead_stale
  FROM public.leads
  WHERE do_id = v_owner_id AND public.normalize_mobile(mobile_number) = '9000000102'
  LIMIT 1;

  IF v_lead_stale IS NULL AND v_stage_contacted IS NOT NULL THEN
    PERFORM set_config('app.allow_test_last_activity', 'true', true);
    INSERT INTO public.leads (
      prospect_name, mobile_number, email, occupation, area, city,
      lead_source, product_id, stage_id, expected_premium, premium_amount,
      notes, last_activity_at, agent_id, do_id
    ) VALUES (
      'Demo Prospect Meera', '9000000102', 'meera.demo@example.test',
      'Architect', 'Koramangala', 'Bengaluru',
      'Website', v_prod_health, v_stage_contacted, 36000, 0,
      'Initial call done; pending follow-up.', now() - interval '20 days',
      v_agent_id, v_owner_id
    ) RETURNING id INTO v_lead_stale;
    PERFORM set_config('app.allow_test_last_activity', 'false', true);
  END IF;

  -- Dummy Lead 3: WON policy issued this IST month
  SELECT id INTO v_lead_won
  FROM public.leads
  WHERE do_id = v_owner_id AND public.normalize_mobile(mobile_number) = '9000000103'
  LIMIT 1;

  IF v_lead_won IS NULL AND v_stage_won IS NOT NULL THEN
    INSERT INTO public.leads (
      prospect_name, mobile_number, email, occupation, area, city,
      lead_source, product_id, stage_id, expected_premium, premium_amount,
      policy_number, policy_issued_at, notes, agent_id, do_id
    ) VALUES (
      'Demo Prospect Rohan', '9000000103', 'rohan.demo@example.test',
      'Business Owner', 'Jayanagar', 'Bengaluru',
      'Existing Customer', v_prod_retire, v_stage_won, 50000, 50000,
      'DEMO-POL-2026-001', now() - interval '2 days',
      'Dummy issued policy for testing reports.', v_agent_id, v_owner_id
    ) RETURNING id INTO v_lead_won;
  END IF;

  -- Dummy Lead 4: LOST lead (retained for analytics)
  SELECT id INTO v_lead_lost
  FROM public.leads
  WHERE do_id = v_owner_id AND public.normalize_mobile(mobile_number) = '9000000104'
  LIMIT 1;

  IF v_lead_lost IS NULL AND v_stage_lost IS NOT NULL THEN
    INSERT INTO public.leads (
      prospect_name, mobile_number, email, occupation, area, city,
      lead_source, product_id, stage_id, expected_premium, premium_amount,
      lost_reason, notes, agent_id, do_id
    ) VALUES (
      'Demo Prospect Kavya', '9000000104', 'kavya.demo@example.test',
      'Teacher', 'Whitefield', 'Bengaluru',
      'Walk-in', v_prod_term, v_stage_lost, 18000, 0,
      'Budget constraints', 'Dummy lost lead retained in history.',
      v_agent_id, v_owner_id
    ) RETURNING id INTO v_lead_lost;
  END IF;

  -- Sample customer visit on fresh lead (does not affect stale lead)
  IF v_lead_fresh IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.customer_visits
    WHERE lead_id = v_lead_fresh AND summary = 'Demo introductory home visit'
  ) THEN
    INSERT INTO public.customer_visits (lead_id, agent_id, do_id, visited_at, summary, location)
    VALUES (
      v_lead_fresh, v_agent_id, v_owner_id,
      now() - interval '1 day',
      'Demo introductory home visit',
      'Indiranagar, Bengaluru'
    );
  END IF;

  -- Sample follow-up on fresh lead
  IF v_lead_fresh IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.follow_ups
    WHERE lead_id = v_lead_fresh AND purpose = 'Demo proposal review call'
  ) THEN
    INSERT INTO public.follow_ups (
      lead_id, agent_id, do_id, follow_up_date, follow_up_time, purpose, notes, status
    ) VALUES (
      v_lead_fresh, v_agent_id, v_owner_id,
      (now() AT TIME ZONE 'Asia/Kolkata')::date + 1,
      '11:00:00',
      'Demo proposal review call',
      'Walk through coverage options.',
      'pending'
    );
  END IF;

  -- Sample meeting request for the agent's owner
  IF NOT EXISTS (
    SELECT 1 FROM public.meeting_requests
    WHERE agent_id = v_agent_id AND title = 'Demo monthly pipeline review'
  ) THEN
    INSERT INTO public.meeting_requests (
      agent_id, do_id, requested_to_role, lead_id, title, description, requested_at, status
    ) VALUES (
      v_agent_id,
      v_owner_id,
      CASE
        WHEN EXISTS (SELECT 1 FROM public.profiles WHERE id = v_owner_id AND role = 'master_admin')
          THEN 'master_admin'
        ELSE 'development_officer'
      END,
      v_lead_fresh,
      'Demo monthly pipeline review',
      'Review active leads and targets for the current IST month.',
      now() + interval '1 day',
      'pending'
    );
  END IF;

  -- Sample monthly target for the current IST month
  INSERT INTO public.monthly_targets (
    agent_id, do_id, target_month, leads_target, meetings_target, policies_target, expected_premium_target
  ) VALUES (
    v_agent_id, v_owner_id, v_month_start, 20, 10, 4, 200000
  )
  ON CONFLICT (agent_id, target_month) DO NOTHING;

  RAISE NOTICE 'LeadTrack seed: dummy sample records ensured for agent %.', v_agent_id;
END;
$$;

COMMIT;
