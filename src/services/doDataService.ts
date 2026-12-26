import type {
  AccountStatus,
  AgentMonthlyPerformance,
  CreateDoAgentInput,
  DoAgent,
  DoCustomerVisit,
  DoDashboardMetrics,
  DoDataService,
  DoLeadRecord,
  DoMeetingRequest,
  DoMonthlyTarget,
  DoServiceResult,
  DoSnapshot,
  MeetingStatus,
  MetricProgress,
  UpdateDoAgentInput,
  UpdateMeetingInput,
  UpsertTargetInput,
} from '../types/do';
import {
  getSupabaseConfig,
  supabaseInvokeFunction,
  supabaseRestRequest,
} from '../lib/supabaseConfig';
import {
  getIstMonthUtcBounds,
  isLeadStale,
  monthKeyToDbDate,
} from '../utils/istDate';
import {
  isValidEmail,
  isValidMobileNumber,
  normalizeEmail,
} from '../utils/validation';

interface DbProfileRow {
  id: string;
  full_name: string;
  email: string;
  mobile_number: string;
  assigned_do_id: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

interface DbLeadRow {
  id: string;
  agent_id: string;
  prospect_name: string;
  stage_classification: string;
  premium_amount: number | string | null;
  policy_issued_at: string | null;
  last_activity_at?: string | null;
  created_at: string;
}

interface DbVisitRow {
  id: string;
  lead_id: string;
  agent_id: string;
  visited_at: string;
}

interface DbTargetRow {
  id: string;
  agent_id: string;
  do_id: string;
  target_month: string;
  leads_target: number;
  meetings_target: number;
  policies_target: number;
  expected_premium_target: number | string;
  created_at: string;
  updated_at: string;
}

interface DbMeetingRow {
  id: string;
  agent_id: string;
  do_id: string | null;
  requested_to_role?: string | null;
  lead_id: string | null;
  title: string;
  description: string | null;
  requested_at: string;
  scheduled_at: string | null;
  status: string;
  decline_reason: string | null;
  response_reason?: string | null;
  outcome: string | null;
  completed_at?: string | null;
  created_at: string;
  updated_at: string;
}

function toAccountStatus(value: string): AccountStatus {
  return value === 'inactive' ? 'inactive' : 'active';
}

function toMeetingStatus(value: string): MeetingStatus {
  if (
    value === 'accepted' ||
    value === 'rescheduled' ||
    value === 'declined' ||
    value === 'completed'
  ) {
    return value;
  }
  return 'pending';
}

function mapAgent(row: DbProfileRow): DoAgent {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    mobileNumber: row.mobile_number,
    assignedDoId: row.assigned_do_id ?? '',
    status: toAccountStatus(row.status),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapLead(row: DbLeadRow): DoLeadRecord {
  const cls =
    row.stage_classification === 'WON' || row.stage_classification === 'LOST'
      ? row.stage_classification
      : 'OPEN';
  return {
    id: row.id,
    agentId: row.agent_id,
    prospectName: row.prospect_name,
    stageClassification: cls,
    premiumAmount: Number(row.premium_amount ?? 0) || 0,
    policyIssuedAt: row.policy_issued_at,
    lastActivityAt: row.last_activity_at ?? row.created_at,
    createdAt: row.created_at,
  };
}

function mapVisit(row: DbVisitRow): DoCustomerVisit {
  return {
    id: row.id,
    leadId: row.lead_id,
    agentId: row.agent_id,
    visitedAt: row.visited_at,
  };
}

function mapTarget(row: DbTargetRow): DoMonthlyTarget {
  return {
    id: row.id,
    agentId: row.agent_id,
    doId: row.do_id,
    targetMonth: row.target_month.slice(0, 7),
    leadsTarget: Number(row.leads_target) || 0,
    meetingsTarget: Number(row.meetings_target) || 0,
    policiesTarget: Number(row.policies_target) || 0,
    expectedPremiumTarget: Number(row.expected_premium_target) || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMeeting(row: DbMeetingRow): DoMeetingRequest {
  const requestedToRole =
    row.requested_to_role === 'master_admin' ? 'master_admin' : 'development_officer';
  return {
    id: row.id,
    agentId: row.agent_id,
    doId: row.do_id,
    requestedToRole,
    leadId: row.lead_id,
    title: row.title,
    description: row.description,
    requestedAt: row.requested_at,
    scheduledAt: row.scheduled_at,
    status: toMeetingStatus(row.status),
    declineReason: row.decline_reason,
    responseReason: row.response_reason ?? row.decline_reason ?? null,
    outcome: row.outcome,
    completedAt: row.completed_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function computeProgress(target: number, actual: number): MetricProgress {
  const safeTarget = Math.max(0, target);
  const safeActual = Math.max(0, actual);
  const remaining = Math.max(0, safeTarget - safeActual);
  const achievementPct =
    safeTarget > 0 ? Math.round((safeActual / safeTarget) * 100) : safeActual > 0 ? 100 : 0;
  return { target: safeTarget, actual: safeActual, remaining, achievementPct };
}

function isInMonthBounds(
  iso: string | null | undefined,
  startIso: string,
  endIso: string
): boolean {
  if (!iso) return false;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return false;
  return ts >= Date.parse(startIso) && ts < Date.parse(endIso);
}

function computeSnapshotMetricsAndPerformance(
  agents: readonly DoAgent[],
  leads: readonly DoLeadRecord[],
  targets: readonly DoMonthlyTarget[],
  meetings: readonly DoMeetingRequest[],
  visits: readonly DoCustomerVisit[],
  monthKey: string
): {
  metrics: DoDashboardMetrics;
  performance: AgentMonthlyPerformance[];
} {
  const { startIso, endIso } = getIstMonthUtcBounds(monthKey);
  const targetByAgent = new Map(targets.map((t) => [t.agentId, t]));

  const leadsInMonth = leads.filter((l) => isInMonthBounds(l.createdAt, startIso, endIso));
  const policiesInMonth = leads.filter(
    (l) =>
      l.stageClassification === 'WON' &&
      isInMonthBounds(l.policyIssuedAt ?? l.createdAt, startIso, endIso)
  );
  const visitsInMonth = visits.filter((v) => isInMonthBounds(v.visitedAt, startIso, endIso));
  const completedMeetingsInMonth = meetings.filter(
    (m) =>
      m.status === 'completed' &&
      isInMonthBounds(m.completedAt ?? m.scheduledAt ?? m.updatedAt, startIso, endIso)
  );

  const monthlyPremium = policiesInMonth.reduce((sum, l) => sum + l.premiumAmount, 0);
  const pendingMeetingRequests = meetings.filter((m) => m.status === 'pending').length;
  const staleLeadsCount = leads.filter((l) => isLeadStale(l.stageClassification, l.lastActivityAt)).length;

  const performance: AgentMonthlyPerformance[] = agents.map((agent) => {
    const t = targetByAgent.get(agent.id) ?? null;
    const agentLeads = leadsInMonth.filter((l) => l.agentId === agent.id).length;
    const agentVisits = visitsInMonth.filter((v) => v.agentId === agent.id).length;
    const agentMeetings =
      agentVisits + completedMeetingsInMonth.filter((m) => m.agentId === agent.id).length;
    const agentPoliciesList = policiesInMonth.filter((l) => l.agentId === agent.id);
    const agentPolicies = agentPoliciesList.length;
    const agentPremium = agentPoliciesList.reduce((sum, l) => sum + l.premiumAmount, 0);

    return {
      agent,
      target: t,
      leads: computeProgress(t?.leadsTarget ?? 0, agentLeads),
      meetings: computeProgress(t?.meetingsTarget ?? 0, agentMeetings),
      policies: computeProgress(t?.policiesTarget ?? 0, agentPolicies),
      premium: computeProgress(t?.expectedPremiumTarget ?? 0, agentPremium),
    };
  });

  const metrics: DoDashboardMetrics = {
    totalAgents: agents.length,
    activeAgents: agents.filter((a) => a.status === 'active').length,
    totalLeads: leads.length,
    policiesIssued: policiesInMonth.length,
    monthlyPremium,
    pendingMeetingRequests,
    meetingsHeldThisMonth: visitsInMonth.length + completedMeetingsInMonth.length,
    staleLeadsCount,
  };

  return { metrics, performance };
}

function emptySnapshot(
  monthKey: string,
  isConfigured: boolean,
  error: string | null
): DoSnapshot {
  return {
    monthKey,
    isConfigured,
    error,
    agents: [],
    leads: [],
    targets: [],
    meetings: [],
    metrics: {
      totalAgents: 0,
      activeAgents: 0,
      totalLeads: 0,
      policiesIssued: 0,
      monthlyPremium: 0,
      pendingMeetingRequests: 0,
      meetingsHeldThisMonth: 0,
      staleLeadsCount: 0,
    },
    performance: [],
    loadedAt: new Date().toISOString(),
  };
}

function validateAgentFields(
  fullName: string,
  email: string,
  mobileNumber: string
): string | null {
  if (!fullName.trim() || fullName.trim().length < 2) {
    return 'Full name is required (at least 2 characters).';
  }
  if (!isValidEmail(email)) {
    return 'Please enter a valid email address.';
  }
  if (!isValidMobileNumber(mobileNumber)) {
    return 'Please enter a valid mobile number (10 to 15 digits).';
  }
  return null;
}

export class SupabaseDoDataService implements DoDataService {
  async loadSnapshot(doId: string, monthKey: string): Promise<DoSnapshot> {
    const config = getSupabaseConfig();
    if (!config.isConfigured) {
      return emptySnapshot(
        monthKey,
        false,
        'Supabase is not configured in this workspace yet. Copy .env.example to .env.local, add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, and apply the Phase 5 SQL migration.'
      );
    }

    const encodedDoId = encodeURIComponent(doId);
    const dbMonth = encodeURIComponent(monthKeyToDbDate(monthKey));

    const [agentsRes, leadsRes, targetsRes, meetingsRes, visitsRes] = await Promise.all([
      supabaseRestRequest<DbProfileRow[]>(
        `profiles?role=eq.agent&assigned_do_id=eq.${encodedDoId}&order=created_at.desc`
      ),
      supabaseRestRequest<DbLeadRow[]>(
        `leads?do_id=eq.${encodedDoId}&order=created_at.desc`
      ),
      supabaseRestRequest<DbTargetRow[]>(
        `monthly_targets?do_id=eq.${encodedDoId}&target_month=eq.${dbMonth}`
      ),
      supabaseRestRequest<DbMeetingRow[]>(
        'meeting_requests?requested_to_role=eq.development_officer&order=requested_at.desc'
      ),
      supabaseRestRequest<DbVisitRow[]>(
        `customer_visits?do_id=eq.${encodedDoId}&select=id,lead_id,agent_id,visited_at`
      ),
    ]);

    const firstError = [agentsRes, leadsRes, targetsRes, meetingsRes].find((r) => !r.ok);
    if (firstError && !firstError.ok) {
      return emptySnapshot(monthKey, true, firstError.error.message);
    }

    const agents = agentsRes.ok ? agentsRes.data.map(mapAgent) : [];
    const leads = leadsRes.ok ? leadsRes.data.map(mapLead) : [];
    const targets = targetsRes.ok ? targetsRes.data.map(mapTarget) : [];
    const meetings = meetingsRes.ok ? meetingsRes.data.map(mapMeeting) : [];
    const visits = visitsRes.ok ? visitsRes.data.map(mapVisit) : [];

    const { metrics, performance } = computeSnapshotMetricsAndPerformance(
      agents,
      leads,
      targets,
      meetings,
      visits,
      monthKey
    );

    return {
      monthKey,
      isConfigured: true,
      error: null,
      agents,
      leads,
      targets,
      meetings,
      metrics,
      performance,
      loadedAt: new Date().toISOString(),
    };
  }

  async createAgent(
    _doId: string,
    input: CreateDoAgentInput
  ): Promise<DoServiceResult<DoAgent>> {
    const validationError = validateAgentFields(
      input.fullName,
      input.email,
      input.mobileNumber
    );
    if (validationError) {
      return { ok: false, error: validationError };
    }

    const temporaryPassword = input.temporaryPassword ?? '';
    if (temporaryPassword.length < 8) {
      return { ok: false, error: 'Temporary password must be at least 8 characters.' };
    }

    const email = normalizeEmail(input.email);

    // Invoke server-side Edge Function. NEVER send assignedDoId from the browser:
    // the server strictly derives assigned_do_id from the authenticated DO's profile.
    const response = await supabaseInvokeFunction<{ profile?: DbProfileRow } | DbProfileRow>(
      'create-agent',
      {
        fullName: input.fullName.trim(),
        email,
        mobileNumber: input.mobileNumber.trim(),
        employeeId: input.employeeId?.trim() || undefined,
        temporaryPassword,
        status: input.status,
      }
    );

    if (!response.ok) {
      return { ok: false, error: response.error.message };
    }

    const profileRow =
      'profile' in response.data && response.data.profile
        ? response.data.profile
        : (response.data as DbProfileRow);

    return {
      ok: true,
      data: mapAgent(profileRow),
      message: `Agent "${input.fullName.trim()}" created. They must change their temporary password at first login.`,
    };
  }

  async resetAgentPassword(
    agentId: string,
    temporaryPassword: string
  ): Promise<DoServiceResult<{ ok: boolean; message?: string }>> {
    if (temporaryPassword.length < 8) {
      return { ok: false, error: 'Temporary password must be at least 8 characters.' };
    }
    const response = await supabaseInvokeFunction<{ ok?: boolean; message?: string }>(
      'reset-user-password',
      { userId: agentId, temporaryPassword }
    );
    if (!response.ok) {
      return { ok: false, error: response.error.message };
    }
    return {
      ok: true,
      data: { ok: true, message: response.data?.message },
      message: response.data?.message ?? 'Temporary password reset successfully.',
    };
  }

  async updateAgent(
    doId: string,
    agentId: string,
    input: UpdateDoAgentInput
  ): Promise<DoServiceResult<DoAgent>> {
    const validationError = validateAgentFields(
      input.fullName,
      input.email,
      input.mobileNumber
    );
    if (validationError) {
      return { ok: false, error: validationError };
    }

    const email = normalizeEmail(input.email);
    const res = await supabaseRestRequest<DbProfileRow[]>(
      `profiles?id=eq.${encodeURIComponent(agentId)}&assigned_do_id=eq.${encodeURIComponent(doId)}&role=eq.agent`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          full_name: input.fullName.trim(),
          email,
          mobile_number: input.mobileNumber.trim(),
          status: input.status,
        },
      }
    );

    if (!res.ok) {
      if (res.error.code === '23505') {
        return {
          ok: false,
          error: `An account with email "${email}" already exists.`,
        };
      }
      return { ok: false, error: res.error.message };
    }

    const updated = res.data[0];
    if (!updated) {
      return { ok: false, error: 'Agent record not found or access denied by RLS.' };
    }

    return {
      ok: true,
      data: mapAgent(updated),
      message: `Updated agent "${updated.full_name}".`,
    };
  }

  async setAgentStatus(
    doId: string,
    agentId: string,
    status: AccountStatus
  ): Promise<DoServiceResult<DoAgent>> {
    const res = await supabaseRestRequest<DbProfileRow[]>(
      `profiles?id=eq.${encodeURIComponent(agentId)}&assigned_do_id=eq.${encodeURIComponent(doId)}&role=eq.agent`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: { status },
      }
    );

    if (!res.ok) {
      return { ok: false, error: res.error.message };
    }

    const updated = res.data[0];
    if (!updated) {
      return { ok: false, error: 'Agent record not found or access denied by RLS.' };
    }

    return {
      ok: true,
      data: mapAgent(updated),
      message: `${updated.full_name} marked as ${status}.`,
    };
  }

  async upsertTarget(
    doId: string,
    input: UpsertTargetInput,
    existingTargetId?: string
  ): Promise<DoServiceResult<DoMonthlyTarget>> {
    if (!input.agentId) {
      return { ok: false, error: 'Please select an agent.' };
    }
    if (
      input.leadsTarget < 0 ||
      input.meetingsTarget < 0 ||
      input.policiesTarget < 0 ||
      input.expectedPremiumTarget < 0
    ) {
      return { ok: false, error: 'Target values cannot be negative.' };
    }

    const dbMonth = monthKeyToDbDate(input.targetMonth);
    const payload = {
      agent_id: input.agentId,
      do_id: doId,
      target_month: dbMonth,
      leads_target: Math.round(input.leadsTarget),
      meetings_target: Math.round(input.meetingsTarget),
      policies_target: Math.round(input.policiesTarget),
      expected_premium_target: Number(input.expectedPremiumTarget),
    };

    const res = existingTargetId
      ? await supabaseRestRequest<DbTargetRow[]>(
          `monthly_targets?id=eq.${encodeURIComponent(existingTargetId)}&do_id=eq.${encodeURIComponent(doId)}`,
          {
            method: 'PATCH',
            prefer: 'return=representation',
            body: {
              leads_target: payload.leads_target,
              meetings_target: payload.meetings_target,
              policies_target: payload.policies_target,
              expected_premium_target: payload.expected_premium_target,
            },
          }
        )
      : await supabaseRestRequest<DbTargetRow[]>('monthly_targets', {
          method: 'POST',
          prefer: 'return=representation',
          body: payload,
        });

    if (!res.ok) {
      if (res.error.code === '23505') {
        return {
          ok: false,
          error: `A target already exists for this agent in ${input.targetMonth}. Edit the existing target instead.`,
        };
      }
      return { ok: false, error: res.error.message };
    }

    const saved = res.data[0];
    if (!saved) {
      return { ok: false, error: 'Target could not be saved. Verify RLS policies.' };
    }

    return {
      ok: true,
      data: mapTarget(saved),
      message: existingTargetId
        ? 'Monthly target updated.'
        : 'Monthly target created.',
    };
  }

  async updateMeeting(
    doId: string,
    meetingId: string,
    input: UpdateMeetingInput
  ): Promise<DoServiceResult<DoMeetingRequest>> {
    if (input.status === 'declined' && !input.declineReason?.trim()) {
      return { ok: false, error: 'A decline reason is required.' };
    }
    if (input.status === 'rescheduled' && !input.scheduledAt) {
      return { ok: false, error: 'Please select a new date and time.' };
    }

    const body: Record<string, unknown> = { status: input.status };
    if (input.scheduledAt !== undefined) body.scheduled_at = input.scheduledAt;
    if (input.declineReason !== undefined) body.decline_reason = input.declineReason;
    if (input.responseReason !== undefined) body.response_reason = input.responseReason;
    if (input.outcome !== undefined) body.outcome = input.outcome;
    if (input.status === 'completed') body.completed_at = new Date().toISOString();

    const res = await supabaseRestRequest<DbMeetingRow[]>(
      `meeting_requests?id=eq.${encodeURIComponent(meetingId)}&do_id=eq.${encodeURIComponent(doId)}&requested_to_role=eq.development_officer`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body,
      }
    );

    if (!res.ok) {
      return { ok: false, error: res.error.message };
    }

    const updated = res.data[0];
    if (!updated) {
      return { ok: false, error: 'Meeting request not found or access denied by RLS.' };
    }

    return {
      ok: true,
      data: mapMeeting(updated),
      message: `Meeting marked as ${input.status}.`,
    };
  }
}

export const doDataService: DoDataService = new SupabaseDoDataService();
