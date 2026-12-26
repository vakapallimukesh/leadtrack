-- =============================================================================
-- LeadTrack — Phase 5 Fix: Trigger-backed lead_assignment_history (TC05)
-- =============================================================================
-- Ensures every lead reassignment (UI or direct API PATCH) and agent-owner move
-- automatically records an immutable row in public.lead_assignment_history, and
-- prevents clients from forging history rows directly.
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.handle_lead_assignment_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  actor uuid;
  v_reason text;
BEGIN
  IF TG_OP = 'UPDATE' AND (
    NEW.agent_id IS DISTINCT FROM OLD.agent_id
    OR NEW.do_id IS DISTINCT FROM OLD.do_id
  ) THEN
    actor := COALESCE(auth.uid(), NEW.agent_id);
    v_reason := CASE
      WHEN current_setting('app.allow_agent_owner_move', true) = 'true'
        THEN 'Agent moved to new owner'
      ELSE NULL
    END;

    INSERT INTO public.lead_assignment_history (
      lead_id, previous_agent_id, new_agent_id, previous_do_id, new_do_id, assigned_by, reason
    )
    VALUES (
      NEW.id, OLD.agent_id, NEW.agent_id, OLD.do_id, NEW.do_id, actor, v_reason
    );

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
$function$;

DROP POLICY IF EXISTS lead_assignment_history_insert ON public.lead_assignment_history;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.lead_assignment_history FROM anon, authenticated;

COMMIT;
