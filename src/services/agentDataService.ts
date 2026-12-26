import type {
  ActivityType,
  AgentActivityLog,
  AgentDashboardMetrics,
  AgentDataService,
  AgentFollowUp,
  AgentLead,
  AgentLeadSource,
  AgentLeadStage,
  AgentMeetingRequest,
  AgentMonthlyTarget,
  AgentPerformanceSummary,
  AgentProduct,
  AgentProfile,
  AgentServiceResult,
  AgentSnapshot,
  ChangeLeadStageInput,
  CreateFollowUpInput,
  CreateLeadInput,
  CreateMeetingRequestInput,
  CreateVisitInput,
  CustomerVisit,
  FollowUpStatus,
  LeadSource,
  LeadStageHistoryEntry,
  UpdateAgentProfileInput,
  UpdateFollowUpInput,
  UpdateLeadInput,
} from '../types/agent';
import type { AccountStatus, MeetingStatus, MetricProgress } from '../types/do';
import { getSupabaseConfig, supabaseRestRequest } from '../lib/supabaseConfig';
import {
  combineIstDateTimeToUtcIso,
  getCurrentIstDateKey,
  getIstMonthUtcBounds,
  isLeadStale,
} from '../utils/istDate';
import { isValidEmail, isValidMobileNumber, normalizeEmail } from '../utils/validation';

interface DbProfileRow {
  id: string;
  full_name: string;
  email: string;
  mobile_number: string | null;
  role: string;
  assigned_do_id: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

interface DbProductRow {
  id: string;
  name: string;
  description: string | null;
  status: string;
}

interface DbLeadStageRow {
  id: string;
  name: string;
  stage_order: number;
  classification: string;
  status: string;
}

interface DbLeadRow {
  id: string;
  prospect_name: string;
  mobile_number?: string | null;
  email?: string | null;
  address?: string | null;
  area?: string | null;
  occupation?: string | null;
  city?: string | null;
  state?: string | null;
  pin_code?: string | null;
  lead_source?: string | null;
  product_id: string | null;
  stage_id: string | null;
  stage_classification: string;
  expected_premium?: number | string | null;
  premium_amount: number | string | null;
  date_of_birth?: string | null;
  notes?: string | null;
  lost_reason?: string | null;
  lost_reason_notes?: string | null;
  proposal_submitted_at?: string | null;
  policy_number?: string | null;
  policy_issued_at: string | null;
  last_activity_at?: string | null;
  agent_id: string;
  do_id: string;
  created_at: string;
  updated_at: string;
}

interface DbStageHistoryRow {
  id: string;
  lead_id: string;
  agent_id: string;
  do_id: string;
  previous_stage_id: string | null;
  previous_stage_name: string | null;
  new_stage_id: string | null;
  new_stage_name: string;
  changed_by: string;
  notes: string | null;
  created_at: string;
}

interface DbFollowUpRow {
  id: string;
  lead_id: string;
  agent_id: string;
  do_id: string;
  follow_up_date: string;
  follow_up_time: string;
  purpose: string;
  notes: string | null;
  status: string;
  completed_at: string | null;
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

interface DbVisitRow {
  id: string;
  lead_id: string;
  agent_id: string;
  do_id: string;
  visited_at: string;
  location: string | null;
  summary: string;
  next_step: string | null;
  created_at: string;
  updated_at: string;
}

interface DbLeadSourceRow {
  id: string;
  name: string;
  status: string;
}

interface DbActivityRow {
  id: string;
  lead_id: string | null;
  agent_id: string;
  do_id: string;
  actor_id: string;
  activity_type: string;
  title: string;
  notes: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

function toAccountStatus(value: string): AccountStatus {
  return value === 'inactive' ? 'inactive' : 'active';
}

function toLeadSource(value: string | null | undefined): LeadSource {
  return value?.trim() || 'Other';
}

function toStageClassification(value: string): 'OPEN' | 'WON' | 'LOST' {
  if (value === 'WON' || value === 'LOST') return value;
  return 'OPEN';
}

function toFollowUpStatus(value: string): FollowUpStatus {
  if (value === 'completed' || value === 'cancelled') return value;
  return 'pending';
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

function mapProduct(row: DbProductRow): AgentProduct {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    status: toAccountStatus(row.status),
  };
}

function mapStage(row: DbLeadStageRow): AgentLeadStage {
  return {
    id: row.id,
    name: row.name,
    stageOrder: Number(row.stage_order) || 0,
    classification: toStageClassification(row.classification),
    status: toAccountStatus(row.status),
  };
}

function mapLead(row: DbLeadRow): AgentLead {
  return {
    id: row.id,
    prospectName: row.prospect_name,
    mobileNumber: row.mobile_number ?? '',
    email: row.email ?? null,
    address: row.address ?? null,
    area: row.area ?? null,
    occupation: row.occupation ?? null,
    city: row.city ?? null,
    state: row.state ?? null,
    pinCode: row.pin_code ?? null,
    leadSource: toLeadSource(row.lead_source),
    productId: row.product_id,
    stageId: row.stage_id,
    stageClassification: toStageClassification(row.stage_classification),
    expectedPremium: Number(row.expected_premium ?? 0) || 0,
    premiumAmount: Number(row.premium_amount ?? 0) || 0,
    dateOfBirth: row.date_of_birth ?? null,
    notes: row.notes ?? null,
    lostReason: row.lost_reason ?? null,
    lostReasonNotes: row.lost_reason_notes ?? null,
    proposalSubmittedAt: row.proposal_submitted_at ?? null,
    policyNumber: row.policy_number ?? null,
    policyIssuedAt: row.policy_issued_at ?? null,
    lastActivityAt: row.last_activity_at ?? row.created_at,
    agentId: row.agent_id,
    doId: row.do_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapStageHistory(row: DbStageHistoryRow): LeadStageHistoryEntry {
  return {
    id: row.id,
    leadId: row.lead_id,
    agentId: row.agent_id,
    doId: row.do_id,
    previousStageId: row.previous_stage_id,
    previousStageName: row.previous_stage_name,
    newStageId: row.new_stage_id,
    newStageName: row.new_stage_name,
    changedBy: row.changed_by,
    notes: row.notes,
    createdAt: row.created_at,
  };
}

function mapFollowUp(row: DbFollowUpRow): AgentFollowUp {
  return {
    id: row.id,
    leadId: row.lead_id,
    agentId: row.agent_id,
    doId: row.do_id,
    followUpDate: row.follow_up_date,
    followUpTime: row.follow_up_time.slice(0, 5),
    purpose: row.purpose,
    notes: row.notes,
    status: toFollowUpStatus(row.status),
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMeeting(row: DbMeetingRow): AgentMeetingRequest {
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

function mapTarget(row: DbTargetRow): AgentMonthlyTarget {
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

function mapVisit(row: DbVisitRow): CustomerVisit {
  return {
    id: row.id,
    leadId: row.lead_id,
    agentId: row.agent_id,
    doId: row.do_id,
    visitedAt: row.visited_at,
    location: row.location,
    summary: row.summary,
    nextStep: row.next_step,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapLeadSource(row: DbLeadSourceRow): AgentLeadSource {
  return {
    id: row.id,
    name: row.name,
    status: toAccountStatus(row.status),
  };
}

function mapActivity(row: DbActivityRow): AgentActivityLog {
  return {
    id: row.id,
    leadId: row.lead_id,
    agentId: row.agent_id,
    doId: row.do_id,
    actorId: row.actor_id,
    activityType: row.activity_type as ActivityType,
    title: row.title,
    notes: row.notes,
    metadata: row.metadata,
    createdAt: row.created_at,
  };
}

function computeProgress(target: number, actual: number): MetricProgress {
  const safeTarget = Math.max(0, target);
  const safeActual = Math.max(0, actual);
  const remaining = Math.max(0, safeTarget - safeActual);
  const achievementPct =
    safeTarget > 0
      ? Math.round((safeActual / safeTarget) * 100)
      : safeActual > 0
        ? 100
        : 0;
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

function computeMetricsAndPerformance(
  leads: readonly AgentLead[],
  stages: readonly AgentLeadStage[],
  followUps: readonly AgentFollowUp[],
  meetings: readonly AgentMeetingRequest[],
  visits: readonly CustomerVisit[],
  targets: readonly AgentMonthlyTarget[],
  monthKey: string
): { metrics: AgentDashboardMetrics; performance: AgentPerformanceSummary } {
  const { startIso, endIso } = getIstMonthUtcBounds(monthKey);
  const stageById = new Map(stages.map((s) => [s.id, s]));
  const todayKey = getCurrentIstDateKey();

  const stageNameOf = (lead: AgentLead): string => {
    const s = lead.stageId ? stageById.get(lead.stageId) : undefined;
    return (s?.name ?? '').trim().toLowerCase();
  };

  const newLeads = leads.filter(
    (l) => l.stageClassification === 'OPEN' && stageNameOf(l) === 'new'
  ).length;
  const proposalsSubmitted = leads.filter(
    (l) =>
      stageNameOf(l).includes('proposal') ||
      (Boolean(l.proposalSubmittedAt) && l.stageClassification === 'OPEN')
  ).length;
  const policiesIssuedAll = leads.filter((l) => l.stageClassification === 'WON');
  const lostLeads = leads.filter((l) => l.stageClassification === 'LOST').length;
  const leadsInProgress = leads.filter(
    (l) => l.stageClassification === 'OPEN' && stageNameOf(l) !== 'new'
  ).length;
  const leadsContacted = leads.filter((l) => {
    const n = stageNameOf(l);
    return l.stageClassification !== 'OPEN' || (n !== 'new' && n !== '');
  }).length;

  const policiesInMonth = policiesIssuedAll.filter((l) =>
    isInMonthBounds(l.policyIssuedAt ?? l.updatedAt ?? l.createdAt, startIso, endIso)
  );
  const monthlyPremium = policiesInMonth.reduce((sum, l) => sum + l.premiumAmount, 0);
  const totalPremiumAllTime = policiesIssuedAll.reduce((sum, l) => sum + l.premiumAmount, 0);

  const leadsInMonth = leads.filter((l) => isInMonthBounds(l.createdAt, startIso, endIso)).length;
  const visitsInMonth = visits.filter((v) => isInMonthBounds(v.visitedAt, startIso, endIso)).length;
  const meetingsCompletedInMonth = meetings.filter(
    (m) =>
      m.status === 'completed' &&
      isInMonthBounds(m.completedAt ?? m.scheduledAt ?? m.updatedAt, startIso, endIso)
  ).length;
  const staleLeadsCount = leads.filter((l) => isLeadStale(l.stageClassification, l.lastActivityAt)).length;
  const meetingsScheduled = meetings.filter(
    (m) =>
      m.status === 'pending' ||
      m.status === 'accepted' ||
      m.status === 'rescheduled'
  ).length;
  const meetingsCompleted = meetings.filter((m) => m.status === 'completed').length;

  const pendingFollowUps = followUps.filter((f) => f.status === 'pending');
  let todayFollowUpsCount = 0;
  let overdueFollowUpsCount = 0;
  for (const f of pendingFollowUps) {
    if (f.followUpDate < todayKey) {
      overdueFollowUpsCount += 1;
    } else if (f.followUpDate === todayKey) {
      const targetIso = combineIstDateTimeToUtcIso(f.followUpDate, f.followUpTime);
      if (targetIso && Date.parse(targetIso) < Date.now()) {
        overdueFollowUpsCount += 1;
      } else {
        todayFollowUpsCount += 1;
      }
    }
  }

  const monthTarget = targets.find((t) => t.targetMonth === monthKey) ?? null;

  return {
    metrics: {
      totalLeads: leads.length,
      newLeads,
      leadsInProgress,
      meetingsScheduled,
      proposalsSubmitted,
      policiesIssued: policiesIssuedAll.length,
      lostLeads,
      monthlyPremium,
      totalPremiumAllTime,
      leadsContacted,
      meetingsCompleted,
      todayFollowUpsCount,
      overdueFollowUpsCount,
      staleLeadsCount,
      visitsThisMonth: visitsInMonth,
    },
    performance: {
      target: monthTarget,
      leads: computeProgress(monthTarget?.leadsTarget ?? 0, leadsInMonth),
      meetings: computeProgress(monthTarget?.meetingsTarget ?? 0, visitsInMonth + meetingsCompletedInMonth),
      policies: computeProgress(monthTarget?.policiesTarget ?? 0, policiesInMonth.length),
      premium: computeProgress(monthTarget?.expectedPremiumTarget ?? 0, monthlyPremium),
    },
  };
}

function emptySnapshot(
  monthKey: string,
  isConfigured: boolean,
  error: string | null
): AgentSnapshot {
  const emptyProgress: MetricProgress = {
    target: 0,
    actual: 0,
    remaining: 0,
    achievementPct: 0,
  };
  return {
    monthKey,
    isConfigured,
    error,
    warnings: [],
    profile: null,
    products: [],
    stages: [],
    leadSources: [],
    leads: [],
    visits: [],
    stageHistory: [],
    followUps: [],
    meetings: [],
    targets: [],
    activities: [],
    metrics: {
      totalLeads: 0,
      newLeads: 0,
      leadsInProgress: 0,
      meetingsScheduled: 0,
      proposalsSubmitted: 0,
      policiesIssued: 0,
      lostLeads: 0,
      monthlyPremium: 0,
      totalPremiumAllTime: 0,
      leadsContacted: 0,
      meetingsCompleted: 0,
      todayFollowUpsCount: 0,
      overdueFollowUpsCount: 0,
      staleLeadsCount: 0,
      visitsThisMonth: 0,
    },
    performance: {
      target: null,
      leads: emptyProgress,
      meetings: emptyProgress,
      policies: emptyProgress,
      premium: emptyProgress,
    },
    loadedAt: new Date().toISOString(),
  };
}

async function logActivitySafe(payload: {
  leadId: string | null;
  agentId: string;
  doId: string;
  actorId: string;
  activityType: ActivityType;
  title: string;
  notes?: string | null;
  metadata?: Record<string, unknown> | null;
}): Promise<void> {
  await supabaseRestRequest<unknown>('activity_logs', {
    method: 'POST',
    prefer: 'return=minimal',
    body: {
      lead_id: payload.leadId,
      agent_id: payload.agentId,
      do_id: payload.doId,
      actor_id: payload.actorId,
      activity_type: payload.activityType,
      title: payload.title,
      notes: payload.notes ?? null,
      metadata: payload.metadata ?? null,
    },
  });
}

function isMissingTableOrColumnError(code?: string, status?: number): boolean {
  return code === '42P01' || code === 'PGRST205' || code === '42703' || status === 404;
}

export const agentDataService: AgentDataService = {
  async loadSnapshot(agentId: string, monthKey: string): Promise<AgentSnapshot> {
    const config = getSupabaseConfig();
    if (!config.isConfigured) {
      return emptySnapshot(
        monthKey,
        false,
        'Supabase environment variables (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY) are not configured yet. Add them to LeadTrack/.env.local.'
      );
    }

    const [
      profileRes,
      productsRes,
      stagesRes,
      sourcesRes,
      leadsRes,
      visitsRes,
      meetingsRes,
      targetsRes,
      followUpsRes,
      historyRes,
      activitiesRes,
    ] = await Promise.all([
      supabaseRestRequest<DbProfileRow[]>(
        `profiles?id=eq.${encodeURIComponent(agentId)}&select=id,full_name,email,mobile_number,role,assigned_do_id,status,created_at,updated_at`
      ),
      supabaseRestRequest<DbProductRow[]>(
        'products?select=id,name,description,status&order=name.asc'
      ),
      supabaseRestRequest<DbLeadStageRow[]>(
        'lead_stages?select=id,name,stage_order,classification,status&order=stage_order.asc'
      ),
      supabaseRestRequest<DbLeadSourceRow[]>(
        'lead_sources?select=id,name,status&order=name.asc'
      ),
      supabaseRestRequest<DbLeadRow[]>(
        `leads?agent_id=eq.${encodeURIComponent(agentId)}&select=*&order=created_at.desc`
      ),
      supabaseRestRequest<DbVisitRow[]>(
        `customer_visits?agent_id=eq.${encodeURIComponent(agentId)}&select=*&order=visited_at.desc`
      ),
      supabaseRestRequest<DbMeetingRow[]>(
        `meeting_requests?agent_id=eq.${encodeURIComponent(agentId)}&select=id,agent_id,do_id,requested_to_role,lead_id,title,description,requested_at,scheduled_at,status,decline_reason,response_reason,outcome,completed_at,created_at,updated_at&order=requested_at.desc`
      ),
      supabaseRestRequest<DbTargetRow[]>(
        `monthly_targets?agent_id=eq.${encodeURIComponent(agentId)}&select=id,agent_id,do_id,target_month,leads_target,meetings_target,policies_target,expected_premium_target,created_at,updated_at&order=target_month.desc`
      ),
      supabaseRestRequest<DbFollowUpRow[]>(
        `follow_ups?agent_id=eq.${encodeURIComponent(agentId)}&select=*&order=follow_up_date.asc,follow_up_time.asc`
      ),
      supabaseRestRequest<DbStageHistoryRow[]>(
        `lead_stage_history?agent_id=eq.${encodeURIComponent(agentId)}&select=*&order=created_at.desc&limit=200`
      ),
      supabaseRestRequest<DbActivityRow[]>(
        `activity_logs?agent_id=eq.${encodeURIComponent(agentId)}&select=*&order=created_at.desc&limit=100`
      ),
    ]);

    if (!profileRes.ok) {
      return emptySnapshot(monthKey, true, profileRes.error.message);
    }

    const warnings: string[] = [];
    const profileRow = profileRes.data[0] ?? null;

    let assignedDoName: string | null = null;
    if (profileRow?.assigned_do_id) {
      const doRes = await supabaseRestRequest<{ id: string; full_name: string }[]>(
        `profiles?id=eq.${encodeURIComponent(profileRow.assigned_do_id)}&select=id,full_name`
      );
      if (doRes.ok && doRes.data[0]) {
        assignedDoName = doRes.data[0].full_name;
      }
    }

    const profile: AgentProfile | null = profileRow
      ? {
          id: profileRow.id,
          fullName: profileRow.full_name,
          email: profileRow.email,
          mobileNumber: profileRow.mobile_number ?? '',
          role: 'agent',
          assignedDoId: profileRow.assigned_do_id,
          assignedDoName,
          status: toAccountStatus(profileRow.status),
          createdAt: profileRow.created_at,
          updatedAt: profileRow.updated_at,
        }
      : null;

    if (!leadsRes.ok) {
      return emptySnapshot(monthKey, true, leadsRes.error.message);
    }

    if (!productsRes.ok) warnings.push(`Products unavailable: ${productsRes.error.message}`);
    if (!stagesRes.ok) warnings.push(`Lead stages unavailable: ${stagesRes.error.message}`);
    if (!meetingsRes.ok) warnings.push(`Meetings unavailable: ${meetingsRes.error.message}`);
    if (!targetsRes.ok) warnings.push(`Monthly targets unavailable: ${targetsRes.error.message}`);

    if (!followUpsRes.ok) {
      if (isMissingTableOrColumnError(followUpsRes.error.code, followUpsRes.error.status)) {
        warnings.push('Follow-ups table not found yet. Apply 20261223_phase6_agent_dashboard.sql in Supabase.');
      } else {
        warnings.push(`Follow-ups unavailable: ${followUpsRes.error.message}`);
      }
    }
    if (!historyRes.ok && !isMissingTableOrColumnError(historyRes.error.code, historyRes.error.status)) {
      warnings.push(`Stage history unavailable: ${historyRes.error.message}`);
    }
    if (!activitiesRes.ok && !isMissingTableOrColumnError(activitiesRes.error.code, activitiesRes.error.status)) {
      warnings.push(`Activity logs unavailable: ${activitiesRes.error.message}`);
    }

    const products = productsRes.ok ? productsRes.data.map(mapProduct) : [];
    const stages = stagesRes.ok ? stagesRes.data.map(mapStage) : [];
    const leadSources = sourcesRes.ok ? sourcesRes.data.map(mapLeadSource) : [];
    const leads = leadsRes.ok ? leadsRes.data.map(mapLead) : [];
    const visits = visitsRes.ok ? visitsRes.data.map(mapVisit) : [];
    const meetings = meetingsRes.ok ? meetingsRes.data.map(mapMeeting) : [];
    const targets = targetsRes.ok ? targetsRes.data.map(mapTarget) : [];
    const followUps = followUpsRes.ok ? followUpsRes.data.map(mapFollowUp) : [];
    const stageHistory = historyRes.ok ? historyRes.data.map(mapStageHistory) : [];
    const activities = activitiesRes.ok ? activitiesRes.data.map(mapActivity) : [];

    const { metrics, performance } = computeMetricsAndPerformance(
      leads,
      stages,
      followUps,
      meetings,
      visits,
      targets,
      monthKey
    );

    return {
      monthKey,
      isConfigured: true,
      error: null,
      warnings,
      profile,
      products,
      stages,
      leadSources,
      leads,
      visits,
      stageHistory,
      followUps,
      meetings,
      targets,
      activities,
      metrics,
      performance,
      loadedAt: new Date().toISOString(),
    };
  },

  async createLead(
    agentId: string,
    doId: string,
    stages: readonly AgentLeadStage[],
    input: CreateLeadInput
  ): Promise<AgentServiceResult<AgentLead>> {
    const prospectName = input.prospectName.trim();
    const mobileNumber = input.mobileNumber.trim();
    const email = input.email?.trim() ? normalizeEmail(input.email) : null;

    if (!prospectName) return { ok: false, error: 'Customer full name is required.' };
    if (!isValidMobileNumber(mobileNumber)) {
      return { ok: false, error: 'Enter a valid mobile number (10–15 digits).' };
    }
    if (email && !isValidEmail(email)) {
      return { ok: false, error: 'Enter a valid email address.' };
    }
    if (!input.productId) return { ok: false, error: 'Please select a product.' };
    if (!input.stageId) return { ok: false, error: 'Please select a lead stage.' };
    if (!Number.isFinite(input.expectedPremium) || input.expectedPremium < 0) {
      return { ok: false, error: 'Expected premium must be 0 or greater.' };
    }
    if (!doId) {
      return {
        ok: false,
        error: 'No Development Officer is assigned to your account. Contact Master Admin.',
      };
    }

    const stage = stages.find((s) => s.id === input.stageId);
    const stageClassification = stage?.classification ?? 'OPEN';

    const res = await supabaseRestRequest<DbLeadRow[]>('leads', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        prospect_name: prospectName,
        mobile_number: mobileNumber,
        email,
        address: input.address?.trim() || null,
        area: input.area?.trim() || null,
        occupation: input.occupation?.trim() || null,
        city: input.city?.trim() || null,
        state: input.state?.trim() || null,
        pin_code: input.pinCode?.trim() || null,
        lead_source: input.leadSource,
        product_id: input.productId,
        stage_id: input.stageId,
        stage_classification: stageClassification,
        expected_premium: input.expectedPremium,
        premium_amount: 0,
        date_of_birth: input.dateOfBirth?.trim() || null,
        notes: input.notes?.trim() || null,
        agent_id: agentId,
        do_id: doId,
      },
    });

    if (!res.ok) {
      if (res.error.code === '23505') {
        return {
          ok: false,
          error: "A lead with this mobile number already exists in your DO's team.",
        };
      }
      return { ok: false, error: res.error.message };
    }
    const createdRow = res.data[0];
    if (!createdRow) return { ok: false, error: 'Lead was not returned by Supabase.' };

    const lead = mapLead(createdRow);

    // lead_stage_history is inserted strictly by DB trigger (trg_leads_stage_history_insert).
    await logActivitySafe({
      leadId: lead.id,
      agentId,
      doId,
      actorId: agentId,
      activityType: 'customer_created',
      title: `Customer lead created: ${lead.prospectName}`,
      notes: `Stage: ${stage?.name ?? 'New'} · Source: ${lead.leadSource}`,
    });

    return { ok: true, data: lead, message: 'Customer lead created successfully.' };
  },

  async updateLead(
    agentId: string,
    doId: string,
    leadId: string,
    input: UpdateLeadInput
  ): Promise<AgentServiceResult<AgentLead>> {
    const prospectName = input.prospectName.trim();
    const mobileNumber = input.mobileNumber.trim();
    const email = input.email?.trim() ? normalizeEmail(input.email) : null;

    if (!prospectName) return { ok: false, error: 'Customer full name is required.' };
    if (!isValidMobileNumber(mobileNumber)) {
      return { ok: false, error: 'Enter a valid mobile number (10–15 digits).' };
    }
    if (email && !isValidEmail(email)) {
      return { ok: false, error: 'Enter a valid email address.' };
    }
    if (!input.productId) return { ok: false, error: 'Please select a product.' };
    if (!Number.isFinite(input.expectedPremium) || input.expectedPremium < 0) {
      return { ok: false, error: 'Expected premium must be 0 or greater.' };
    }

    const res = await supabaseRestRequest<DbLeadRow[]>(
      `leads?id=eq.${encodeURIComponent(leadId)}&agent_id=eq.${encodeURIComponent(agentId)}`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          prospect_name: prospectName,
          mobile_number: mobileNumber,
          email,
          address: input.address?.trim() || null,
          area: input.area?.trim() || null,
          occupation: input.occupation?.trim() || null,
          city: input.city?.trim() || null,
          state: input.state?.trim() || null,
          pin_code: input.pinCode?.trim() || null,
          lead_source: input.leadSource,
          product_id: input.productId,
          expected_premium: input.expectedPremium,
          date_of_birth: input.dateOfBirth?.trim() || null,
          notes: input.notes?.trim() || null,
        },
      }
    );

    if (!res.ok) {
      if (res.error.code === '23505') {
        return {
          ok: false,
          error: "A lead with this mobile number already exists in your DO's team.",
        };
      }
      return { ok: false, error: res.error.message };
    }
    const updatedRow = res.data[0];
    if (!updatedRow) return { ok: false, error: 'Lead not found or update blocked by RLS.' };

    const lead = mapLead(updatedRow);
    await logActivitySafe({
      leadId: lead.id,
      agentId,
      doId,
      actorId: agentId,
      activityType: 'customer_updated',
      title: `Customer details updated: ${lead.prospectName}`,
      notes: input.notes?.trim() || null,
    });

    return { ok: true, data: lead, message: 'Customer details updated.' };
  },

  async changeLeadStage(
    agentId: string,
    doId: string,
    lead: AgentLead,
    stages: readonly AgentLeadStage[],
    input: ChangeLeadStageInput
  ): Promise<AgentServiceResult<AgentLead>> {
    const newStage = stages.find((s) => s.id === input.newStageId);
    if (!newStage) return { ok: false, error: 'Selected lead stage not found.' };

    const prevStage = lead.stageId ? stages.find((s) => s.id === lead.stageId) : undefined;
    const isWon = newStage.classification === 'WON';
    const isLost = newStage.classification === 'LOST';
    const isProposal = newStage.name.toLowerCase().includes('proposal');

    const patchBody: Record<string, unknown> = {
      stage_id: newStage.id,
      stage_classification: newStage.classification,
    };

    if (isWon) {
      const policyNumber = input.policyNumber?.trim() ?? '';
      const premiumAmount = Number(input.premiumAmount ?? 0);
      const policyIssueDate = input.policyIssueDate?.trim() ?? '';

      if (!policyNumber) {
        return { ok: false, error: 'Policy number is required when issuing a policy.' };
      }
      if (!Number.isFinite(premiumAmount) || premiumAmount <= 0) {
        return { ok: false, error: 'Enter a valid policy premium amount greater than 0.' };
      }
      if (!policyIssueDate) {
        return { ok: false, error: 'Policy issue date is required.' };
      }

      patchBody.policy_number = policyNumber;
      patchBody.premium_amount = premiumAmount;
      patchBody.policy_issued_at =
        combineIstDateTimeToUtcIso(policyIssueDate, '12:00') ?? new Date().toISOString();
    }

    if (isLost) {
      const reason = input.lostReason?.trim() ?? '';
      if (!reason) {
        return { ok: false, error: 'Please select a reason for marking the lead as lost.' };
      }
      patchBody.lost_reason = reason;
      patchBody.lost_reason_notes = input.lostReasonNotes?.trim() || null;
    }

    // Clear actual policy fields when leaving WON (expected_premium is never cleared)
    if (lead.stageClassification === 'WON' && !isWon) {
      patchBody.policy_number = null;
      patchBody.premium_amount = 0;
      patchBody.policy_issued_at = null;
    }

    if (isProposal && !lead.proposalSubmittedAt) {
      patchBody.proposal_submitted_at = new Date().toISOString();
    }

    const res = await supabaseRestRequest<DbLeadRow[]>(
      `leads?id=eq.${encodeURIComponent(lead.id)}&agent_id=eq.${encodeURIComponent(agentId)}`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: patchBody,
      }
    );

    if (!res.ok) {
      if (res.error.code === '23505') {
        return {
          ok: false,
          error: 'That policy number already exists. Policy numbers must be unique.',
        };
      }
      return { ok: false, error: res.error.message };
    }

    const updatedRow = res.data[0];
    if (!updatedRow) return { ok: false, error: 'Could not update lead stage.' };

    const updatedLead = mapLead(updatedRow);
    const activityType: ActivityType = isWon
      ? 'policy_issued'
      : isLost
        ? 'lead_lost'
        : isProposal
          ? 'proposal_submitted'
          : 'stage_changed';

    const activityTitle = isWon
      ? `Policy issued (${updatedLead.policyNumber}): ${updatedLead.prospectName}`
      : isLost
        ? `Lead marked Lost (${input.lostReason}): ${updatedLead.prospectName}`
        : `Stage changed: ${prevStage?.name ?? 'Unknown'} → ${newStage.name}`;

    // lead_stage_history is inserted strictly by DB trigger (trg_leads_stage_history_update).
    await logActivitySafe({
      leadId: lead.id,
      agentId,
      doId,
      actorId: agentId,
      activityType,
      title: activityTitle,
      notes: input.notes?.trim() || (isLost ? input.lostReasonNotes?.trim() || null : null),
    });

    return { ok: true, data: updatedLead, message: `Lead moved to ${newStage.name}.` };
  },

  async createFollowUp(
    agentId: string,
    doId: string,
    input: CreateFollowUpInput
  ): Promise<AgentServiceResult<AgentFollowUp>> {
    if (!input.leadId) return { ok: false, error: 'Please select a customer lead.' };
    if (!input.followUpDate) return { ok: false, error: 'Follow-up date is required.' };
    if (!input.followUpTime) return { ok: false, error: 'Follow-up time is required.' };
    if (!input.purpose.trim()) return { ok: false, error: 'Follow-up purpose is required.' };

    const res = await supabaseRestRequest<DbFollowUpRow[]>('follow_ups', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        lead_id: input.leadId,
        agent_id: agentId,
        do_id: doId,
        follow_up_date: input.followUpDate,
        follow_up_time: input.followUpTime,
        purpose: input.purpose.trim(),
        notes: input.notes?.trim() || null,
        status: 'pending',
      },
    });

    if (!res.ok) return { ok: false, error: res.error.message };
    const row = res.data[0];
    if (!row) return { ok: false, error: 'Follow-up was not returned by Supabase.' };

    await logActivitySafe({
      leadId: input.leadId,
      agentId,
      doId,
      actorId: agentId,
      activityType: 'follow_up_created',
      title: `Follow-up scheduled: ${input.purpose.trim()}`,
      notes: `${input.followUpDate} at ${input.followUpTime} IST${input.notes?.trim() ? ` · ${input.notes.trim()}` : ''}`,
    });

    return { ok: true, data: mapFollowUp(row), message: 'Follow-up scheduled.' };
  },

  async updateFollowUp(
    agentId: string,
    followUpId: string,
    input: UpdateFollowUpInput
  ): Promise<AgentServiceResult<AgentFollowUp>> {
    if (!input.followUpDate || !input.followUpTime || !input.purpose.trim()) {
      return { ok: false, error: 'Date, time, and purpose are required.' };
    }

    const res = await supabaseRestRequest<DbFollowUpRow[]>(
      `follow_ups?id=eq.${encodeURIComponent(followUpId)}&agent_id=eq.${encodeURIComponent(agentId)}`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          follow_up_date: input.followUpDate,
          follow_up_time: input.followUpTime,
          purpose: input.purpose.trim(),
          notes: input.notes?.trim() || null,
        },
      }
    );

    if (!res.ok) return { ok: false, error: res.error.message };
    const row = res.data[0];
    if (!row) return { ok: false, error: 'Follow-up not found or update denied.' };

    return { ok: true, data: mapFollowUp(row), message: 'Follow-up updated.' };
  },

  async setFollowUpStatus(
    agentId: string,
    doId: string,
    followUp: AgentFollowUp,
    status: FollowUpStatus,
    notes?: string
  ): Promise<AgentServiceResult<AgentFollowUp>> {
    const res = await supabaseRestRequest<DbFollowUpRow[]>(
      `follow_ups?id=eq.${encodeURIComponent(followUp.id)}&agent_id=eq.${encodeURIComponent(agentId)}`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          status,
          completed_at: status === 'completed' ? new Date().toISOString() : null,
          notes: notes !== undefined ? notes.trim() || null : followUp.notes,
        },
      }
    );

    if (!res.ok) return { ok: false, error: res.error.message };
    const row = res.data[0];
    if (!row) return { ok: false, error: 'Could not update follow-up status.' };

    if (status === 'completed' || status === 'cancelled') {
      await logActivitySafe({
        leadId: followUp.leadId,
        agentId,
        doId,
        actorId: agentId,
        activityType:
          status === 'completed' ? 'follow_up_completed' : 'follow_up_cancelled',
        title: `Follow-up ${status}: ${followUp.purpose}`,
        notes: notes?.trim() || followUp.notes,
      });
    }

    return {
      ok: true,
      data: mapFollowUp(row),
      message: `Follow-up marked ${status}.`,
    };
  },

  async requestMeeting(
    agentId: string,
    doId: string,
    input: CreateMeetingRequestInput
  ): Promise<AgentServiceResult<AgentMeetingRequest>> {
    const requestedToRole = input.requestedToRole ?? 'development_officer';
    if (requestedToRole === 'development_officer' && !doId) {
      return {
        ok: false,
        error: 'No Development Officer is assigned to your profile.',
      };
    }
    if (!input.title.trim()) {
      return { ok: false, error: 'Meeting subject / title is required.' };
    }
    const scheduledIso = combineIstDateTimeToUtcIso(
      input.preferredDate,
      input.preferredTime
    );
    if (!scheduledIso) {
      return { ok: false, error: 'Select a valid preferred date and time.' };
    }

    const res = await supabaseRestRequest<DbMeetingRow[]>('meeting_requests', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        agent_id: agentId,
        do_id: requestedToRole === 'development_officer' ? doId : null,
        requested_to_role: requestedToRole,
        lead_id: input.leadId || null,
        title: input.title.trim(),
        description: input.description?.trim() || null,
        requested_at: new Date().toISOString(),
        scheduled_at: scheduledIso,
        status: 'pending',
      },
    });

    if (!res.ok) return { ok: false, error: res.error.message };
    const row = res.data[0];
    if (!row) return { ok: false, error: 'Meeting request was not returned by Supabase.' };

    if (requestedToRole === 'development_officer' && doId) {
      await logActivitySafe({
        leadId: input.leadId || null,
        agentId,
        doId,
        actorId: agentId,
        activityType: 'meeting_requested',
        title: `DO meeting requested: ${input.title.trim()}`,
        notes: `Preferred: ${input.preferredDate} ${input.preferredTime} IST`,
      });
    }

    return {
      ok: true,
      data: mapMeeting(row),
      message: 'Meeting request sent to your Development Officer.',
    };
  },

  async updateProfile(
    agentId: string,
    input: UpdateAgentProfileInput
  ): Promise<AgentServiceResult<AgentProfile>> {
    const fullName = input.fullName.trim();
    const mobileNumber = input.mobileNumber.trim();
    if (!fullName) return { ok: false, error: 'Full name is required.' };
    if (mobileNumber && !isValidMobileNumber(mobileNumber)) {
      return { ok: false, error: 'Enter a valid mobile number (10–15 digits).' };
    }

    // Only update safe self-service fields — role & assigned_do_id are never sent.
    const res = await supabaseRestRequest<DbProfileRow[]>(
      `profiles?id=eq.${encodeURIComponent(agentId)}`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          full_name: fullName,
          mobile_number: mobileNumber,
        },
      }
    );

    if (!res.ok) return { ok: false, error: res.error.message };
    const row = res.data[0];
    if (!row) return { ok: false, error: 'Profile update was not applied.' };

    return {
      ok: true,
      data: {
        id: row.id,
        fullName: row.full_name,
        email: row.email,
        mobileNumber: row.mobile_number ?? '',
        role: 'agent',
        assignedDoId: row.assigned_do_id,
        assignedDoName: null,
        status: toAccountStatus(row.status),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
      message: 'Profile updated successfully.',
    };
  },

  async logVisit(
    agentId: string,
    doId: string,
    input: CreateVisitInput
  ): Promise<AgentServiceResult<CustomerVisit>> {
    if (!input.leadId) return { ok: false, error: 'Select a customer lead.' };
    if (!input.summary.trim()) return { ok: false, error: 'Visit summary is required.' };
    const visitedMs = Date.parse(input.visitedAt);
    if (Number.isNaN(visitedMs)) return { ok: false, error: 'Select a valid visit date and time.' };
    if (visitedMs > Date.now()) return { ok: false, error: 'Visit timestamp cannot be in the future.' };

    const res = await supabaseRestRequest<DbVisitRow[]>('customer_visits', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        lead_id: input.leadId,
        agent_id: agentId,
        do_id: doId,
        visited_at: new Date(visitedMs).toISOString(),
        location: input.location?.trim() || null,
        summary: input.summary.trim(),
        next_step: input.nextStep?.trim() || null,
      },
    });

    if (!res.ok) return { ok: false, error: res.error.message };
    const row = res.data[0];
    if (!row) return { ok: false, error: 'Visit was not returned by Supabase.' };

    await logActivitySafe({
      leadId: input.leadId,
      agentId,
      doId,
      actorId: agentId,
      activityType: 'visit_logged',
      title: 'Customer visit logged',
      notes: input.summary.trim(),
    });

    return { ok: true, data: mapVisit(row), message: 'Customer visit logged.' };
  },
};
