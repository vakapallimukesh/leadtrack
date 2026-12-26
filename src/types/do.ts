export type AccountStatus = 'active' | 'inactive';

export type MeetingStatus =
  | 'pending'
  | 'accepted'
  | 'rescheduled'
  | 'declined'
  | 'completed';

export interface DoProfile {
  readonly id: string;
  readonly fullName: string;
  readonly email: string;
  readonly mobileNumber: string;
  readonly employeeId?: string;
  readonly temporaryPassword?: string;
  readonly status: AccountStatus;
}

export interface DoAgent {
  readonly id: string;
  readonly fullName: string;
  readonly email: string;
  readonly mobileNumber: string;
  readonly assignedDoId: string;
  readonly status: AccountStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface DoLeadRecord {
  readonly id: string;
  readonly agentId: string;
  readonly prospectName: string;
  readonly stageClassification: 'OPEN' | 'WON' | 'LOST';
  readonly premiumAmount: number;
  readonly policyIssuedAt: string | null;
  readonly lastActivityAt: string;
  readonly createdAt: string;
}

export interface DoCustomerVisit {
  readonly id: string;
  readonly leadId: string;
  readonly agentId: string;
  readonly visitedAt: string;
}

export interface DoMonthlyTarget {
  readonly id: string;
  readonly agentId: string;
  readonly doId: string;
  readonly targetMonth: string; // "YYYY-MM"
  readonly leadsTarget: number;
  readonly meetingsTarget: number;
  readonly policiesTarget: number;
  readonly expectedPremiumTarget: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type MeetingRecipientRole = 'development_officer' | 'master_admin';

export interface DoMeetingRequest {
  readonly id: string;
  readonly agentId: string;
  readonly doId: string | null;
  readonly requestedToRole?: MeetingRecipientRole;
  readonly leadId: string | null;
  readonly title: string;
  readonly description: string | null;
  readonly requestedAt: string;
  readonly scheduledAt: string | null;
  readonly status: MeetingStatus;
  readonly declineReason: string | null;
  readonly responseReason?: string | null;
  readonly outcome: string | null;
  readonly completedAt?: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface MetricProgress {
  readonly target: number;
  readonly actual: number;
  readonly remaining: number;
  readonly achievementPct: number;
}

export interface AgentMonthlyPerformance {
  readonly agent: DoAgent;
  readonly target: DoMonthlyTarget | null;
  readonly leads: MetricProgress;
  readonly meetings: MetricProgress;
  readonly policies: MetricProgress;
  readonly premium: MetricProgress;
}

export interface DoDashboardMetrics {
  readonly totalAgents: number;
  readonly activeAgents: number;
  readonly totalLeads: number;
  readonly policiesIssued: number;
  readonly monthlyPremium: number;
  readonly pendingMeetingRequests: number;
  readonly meetingsHeldThisMonth: number;
  readonly staleLeadsCount: number;
}

export interface DoSnapshot {
  readonly monthKey: string;
  readonly isConfigured: boolean;
  readonly error: string | null;
  readonly agents: readonly DoAgent[];
  readonly leads: readonly DoLeadRecord[];
  readonly targets: readonly DoMonthlyTarget[];
  readonly meetings: readonly DoMeetingRequest[];
  readonly metrics: DoDashboardMetrics;
  readonly performance: readonly AgentMonthlyPerformance[];
  readonly loadedAt: string;
}

export interface CreateDoAgentInput {
  readonly fullName: string;
  readonly email: string;
  readonly mobileNumber: string;
  readonly employeeId?: string;
  readonly temporaryPassword?: string;
  readonly status: AccountStatus;
}

export interface UpdateDoAgentInput {
  readonly fullName: string;
  readonly email: string;
  readonly mobileNumber: string;
  readonly employeeId?: string;
  readonly temporaryPassword?: string;
  readonly status: AccountStatus;
}

export interface UpsertTargetInput {
  readonly agentId: string;
  readonly targetMonth: string; // "YYYY-MM"
  readonly leadsTarget: number;
  readonly meetingsTarget: number;
  readonly policiesTarget: number;
  readonly expectedPremiumTarget: number;
}

export interface UpdateMeetingInput {
  readonly status: MeetingStatus;
  readonly scheduledAt?: string | null;
  readonly declineReason?: string | null;
  readonly responseReason?: string | null;
  readonly outcome?: string | null;
}

export type DoServiceResult<T> =
  | { readonly ok: true; readonly data: T; readonly message?: string }
  | { readonly ok: false; readonly error: string };

/**
 * Contract for Development Officer backend data operations.
 * Implemented against Supabase PostgREST + Edge Functions (RLS enforced).
 */
export interface DoDataService {
  loadSnapshot(doId: string, monthKey: string): Promise<DoSnapshot>;
  createAgent(doId: string, input: CreateDoAgentInput): Promise<DoServiceResult<DoAgent>>;
  updateAgent(
    doId: string,
    agentId: string,
    input: UpdateDoAgentInput
  ): Promise<DoServiceResult<DoAgent>>;
  setAgentStatus(
    doId: string,
    agentId: string,
    status: AccountStatus
  ): Promise<DoServiceResult<DoAgent>>;
  resetAgentPassword(
    agentId: string,
    temporaryPassword: string
  ): Promise<DoServiceResult<{ ok: boolean; message?: string }>>;
  upsertTarget(
    doId: string,
    input: UpsertTargetInput,
    existingTargetId?: string
  ): Promise<DoServiceResult<DoMonthlyTarget>>;
  updateMeeting(
    doId: string,
    meetingId: string,
    input: UpdateMeetingInput
  ): Promise<DoServiceResult<DoMeetingRequest>>;
}
