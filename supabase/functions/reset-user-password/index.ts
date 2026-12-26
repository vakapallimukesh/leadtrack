// Supabase Edge Function: reset-user-password
// Deploy: npx supabase functions deploy reset-user-password
//
// SECURITY:
// - Active Master Admin can reset Development Officer or Agent temporary passwords
//   (cannot reset another Master Admin via this endpoint).
// - Active Development Officer can reset temporary passwords for their OWN Agents ONLY.
// - Agents cannot reset any user's password via this endpoint.
// - Updates Supabase Auth password using Admin API.
// - Sets must_change_password = true so the user must change password at next login.
// - NEVER logs or stores plaintext passwords in PostgreSQL.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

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
    const { data: callerProfile, error: callerProfileError } = await adminClient
      .from('profiles')
      .select('id, role, status')
      .eq('id', caller.id)
      .single();

    if (
      callerProfileError ||
      !callerProfile ||
      callerProfile.status !== 'active' ||
      (callerProfile.role !== 'master_admin' && callerProfile.role !== 'development_officer')
    ) {
      return jsonResponse(
        { error: 'Forbidden: Only an active Master Admin or Development Officer can reset temporary passwords.' },
        403
      );
    }

    const body = await req.json();
    const targetUserId = String(body.userId ?? '').trim();
    const temporaryPassword = String(body.temporaryPassword ?? '');

    if (!targetUserId) {
      return jsonResponse({ error: 'Target userId is required.' }, 400);
    }
    if (temporaryPassword.length < 8) {
      return jsonResponse({ error: 'Temporary password must be at least 8 characters.' }, 400);
    }

    const { data: targetProfile } = await adminClient
      .from('profiles')
      .select('id, full_name, email, role, assigned_do_id')
      .eq('id', targetUserId)
      .single();

    if (!targetProfile) {
      return jsonResponse({ error: 'Target user profile not found.' }, 404);
    }

    if (
      callerProfile.role === 'master_admin' &&
      targetProfile.role !== 'development_officer' &&
      targetProfile.role !== 'agent'
    ) {
      return jsonResponse(
        { error: 'Forbidden: Master Admin can reset temporary passwords for Development Officers and Agents only.' },
        403
      );
    }

    if (
      callerProfile.role === 'development_officer' &&
      (targetProfile.role !== 'agent' || targetProfile.assigned_do_id !== callerProfile.id)
    ) {
      return jsonResponse(
        { error: 'Forbidden: Development Officers can only reset temporary passwords for Agents assigned to their own team.' },
        403
      );
    }

    const { error: updateAuthError } = await adminClient.auth.admin.updateUserById(
      targetUserId,
      { password: temporaryPassword }
    );

    if (updateAuthError) {
      return jsonResponse({ error: updateAuthError.message }, 400);
    }

    const { error: flagError } = await adminClient
      .from('profiles')
      .update({ must_change_password: true })
      .eq('id', targetUserId);

    if (flagError) {
      return jsonResponse(
        { error: `Password updated, but failed to set must_change_password flag: ${flagError.message}` },
        500
      );
    }

    return jsonResponse(
      {
        ok: true,
        message: `Temporary password reset for ${targetProfile.full_name}. They must change it at next login.`,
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
