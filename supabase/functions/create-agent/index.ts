// Supabase Edge Function: create-agent
// Deploy: npx supabase functions deploy create-agent
// STRICT AUTHORIZATION:
// - Active Master Admin OR active Development Officer can create Agents.
// - Agents and inactive accounts are rejected (403).
// - When caller is a Development Officer: assigned_do_id is ALWAYS forced to callerProfile.id
//   (any assignedDoId passed by the client is ignored).
// - When caller is Master Admin: assignedDoId may be an active Development Officer or the
//   Master Admin's own id (defaults to callerProfile.id if omitted).
// - Creates an Agent with a temporary password and sets must_change_password = true.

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

    if (callerProfileError || !callerProfile || callerProfile.status !== 'active') {
      return jsonResponse(
        { error: 'Forbidden: An active Development Officer or Master Admin account is required to create agents.' },
        403
      );
    }

    if (
      callerProfile.role !== 'development_officer' &&
      callerProfile.role !== 'master_admin'
    ) {
      return jsonResponse(
        { error: 'Forbidden: Only an active Master Admin or Development Officer can create Agents.' },
        403
      );
    }

    const body = await req.json();
    const fullName = String(body.fullName ?? '').trim();
    const email = String(body.email ?? '').trim().toLowerCase();
    const mobileNumber = String(body.mobileNumber ?? '').trim();
    const employeeId = String(body.employeeId ?? '').trim() || null;
    const temporaryPassword = String(body.temporaryPassword ?? '');
    const status = body.status === 'inactive' ? 'inactive' : 'active';

    // DO callers are ALWAYS forced to their own id.
    // Master Admin may specify an active DO or own the agent directly (defaults to self).
    let assignedDoId = callerProfile.id;
    if (callerProfile.role === 'master_admin') {
      const requestedOwnerId = String(body.assignedDoId ?? '').trim();
      if (requestedOwnerId) {
        const { data: ownerProfile } = await adminClient
          .from('profiles')
          .select('id, role, status')
          .eq('id', requestedOwnerId)
          .maybeSingle();

        if (
          !ownerProfile ||
          ownerProfile.status !== 'active' ||
          (ownerProfile.role !== 'development_officer' && ownerProfile.role !== 'master_admin')
        ) {
          return jsonResponse(
            { error: 'Selected owner must be an active Development Officer or Master Admin.' },
            400
          );
        }
        assignedDoId = ownerProfile.id;
      }
    }

    if (!fullName || !email || !mobileNumber) {
      return jsonResponse({ error: 'Full Name, Email Address, and Mobile Number are required.' }, 400);
    }
    if (temporaryPassword.length < 8) {
      return jsonResponse({ error: 'Temporary password must be at least 8 characters.' }, 400);
    }

    const { data: existingEmail } = await adminClient
      .from('profiles')
      .select('id')
      .ilike('email', email)
      .maybeSingle();
    if (existingEmail) {
      return jsonResponse({ error: `An account with email "${email}" already exists.` }, 409);
    }

    if (employeeId) {
      const { data: existingEmp } = await adminClient
        .from('profiles')
        .select('id')
        .ilike('employee_id', employeeId)
        .maybeSingle();
      if (existingEmp) {
        return jsonResponse({ error: `Employee ID "${employeeId}" is already assigned.` }, 409);
      }
    }

    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password: temporaryPassword,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        role: 'agent',
        assigned_do_id: assignedDoId,
      },
    });

    if (createError || !created.user) {
      return jsonResponse(
        { error: createError?.message ?? 'Failed to create Auth user.' },
        400
      );
    }

    const { data: profile, error: insertError } = await adminClient
      .from('profiles')
      .insert({
        id: created.user.id,
        full_name: fullName,
        email,
        mobile_number: mobileNumber,
        employee_id: employeeId,
        role: 'agent',
        assigned_do_id: assignedDoId,
        status,
        must_change_password: true,
        invitation_status: 'pending',
      })
      .select(
        'id, full_name, email, mobile_number, employee_id, role, assigned_do_id, status, must_change_password, created_at, updated_at'
      )
      .single();

    if (insertError) {
      await adminClient.auth.admin.deleteUser(created.user.id);
      return jsonResponse(
        { error: `Profile creation failed (Auth user rolled back): ${insertError.message}` },
        400
      );
    }

    return jsonResponse({ profile }, 201);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected server error.' },
      500
    );
  }
});
