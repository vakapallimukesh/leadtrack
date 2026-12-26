// Supabase Edge Function: resend-invitation
// Deploy with: supabase functions deploy resend-invitation
//
// SECURITY:
// - Master Admin can resend invitations for DOs and Agents.
// - Development Officer can ONLY resend invitations for Agents assigned to them.
// - Enforces a 60-second cooldown per user to prevent spam/duplicates.
// - Never logs or returns invitation tokens.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const COOLDOWN_MS = 60 * 1000;

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const siteUrl = (Deno.env.get('SITE_URL') ?? req.headers.get('origin') ?? 'http://localhost:5173').replace(/\/+$/, '');
    const authHeader = req.headers.get('Authorization') ?? '';

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      return jsonResponse({ error: 'Server environment is not configured.' }, 500);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user: caller },
      error: authError,
    } = await userClient.auth.getUser();

    if (authError || !caller) {
      return jsonResponse({ error: 'Unauthorized request.' }, 401);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: callerProfile } = await adminClient
      .from('profiles')
      .select('id, role, status')
      .eq('id', caller.id)
      .single();

    if (
      !callerProfile ||
      callerProfile.status !== 'active' ||
      (callerProfile.role !== 'master_admin' && callerProfile.role !== 'development_officer')
    ) {
      return jsonResponse({ error: 'Forbidden.' }, 403);
    }

    const body = await req.json();
    const targetUserId = String(body.userId ?? '').trim();
    if (!targetUserId) {
      return jsonResponse({ error: 'Target userId is required.' }, 400);
    }

    const { data: target, error: targetError } = await adminClient
      .from('profiles')
      .select('id, full_name, email, role, assigned_do_id, status, invitation_status, invitation_sent_at, invitation_resend_count')
      .eq('id', targetUserId)
      .single();

    if (targetError || !target) {
      return jsonResponse({ error: 'Target account not found.' }, 404);
    }

    // Scope enforcement: DO can ONLY resend to their own agents
    if (
      callerProfile.role === 'development_officer' &&
      (target.role !== 'agent' || target.assigned_do_id !== caller.id)
    ) {
      return jsonResponse(
        { error: 'Forbidden: Development Officers can only resend invitations for agents in their own team.' },
        403
      );
    }

    if (target.status !== 'active') {
      return jsonResponse({ error: 'Cannot invite a deactivated account. Activate it first.' }, 400);
    }

    if (target.invitation_status === 'activated') {
      return jsonResponse(
        { error: 'This account is already activated. The user can sign in or use password reset.' },
        400
      );
    }

    if (target.invitation_sent_at) {
      const elapsed = Date.now() - Date.parse(target.invitation_sent_at);
      if (Number.isFinite(elapsed) && elapsed < COOLDOWN_MS) {
        const waitSec = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
        return jsonResponse(
          { error: `Please wait ${waitSec}s before resending another invitation.` },
          429
        );
      }
    }

    const redirectTo = `${siteUrl}/setup-password`;
    const { error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(
      target.email,
      {
        redirectTo,
        data: {
          full_name: target.full_name,
          role: target.role,
          assigned_do_id: target.assigned_do_id,
        },
      }
    );

    if (inviteError) {
      await adminClient
        .from('profiles')
        .update({
          invitation_status: 'failed',
          last_invitation_error: inviteError.message,
        })
        .eq('id', target.id);

      return jsonResponse({ error: `Invitation email failed: ${inviteError.message}` }, 502);
    }

    const nowIso = new Date().toISOString();
    await adminClient
      .from('profiles')
      .update({
        invitation_status: 'sent',
        invitation_sent_at: nowIso,
        invitation_resend_count: (Number(target.invitation_resend_count) || 0) + 1,
        last_invitation_error: null,
      })
      .eq('id', target.id);

    return jsonResponse(
      {
        ok: true,
        invitationStatus: 'sent',
        message: `Invitation email sent to ${target.email}.`,
      },
      200
    );
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected server error.' },
      500
    );
  }
});
