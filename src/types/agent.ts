import type { AccountStatus, MeetingStatus, MetricProgress } from './do';

export const LEAD_SOURCES = [
  'Referral',
  'Website',
  'Social Media',
  'Walk-in',
  'Existing Customer',
  'Other',
] as const;

export type LeadSource = string;

export const LOST_REASONS = [
  'Customer not interested',
  'Premium too high',
  'Competitor selected',
  'Not eligible',
  'Unable to contact',
  'Other',
] as const;

export type LostReason = (typeof LOST_REASONS)[number];

export type FollowUpStatus = 'pending' | 'completed' | 'cancelled';

export type ActivityType =
  | 'customer_created'
  | 'customer_updated'
  | 'stage_changed'
  | 'follow_up_created'
  | 'follow_up_completed'
  | 'follow_up_cancelled'
  | 'meeting_requested'
  | 'meeting_status_changed'
  | 'proposal_submitted'
  | 'policy_issued'
  | 'lead_lost'
  | 'note_added'
  | 'visit_logged';

export interface AgentProfile {
  readonly id: string;
  readonly fullName: string;
  readonly email: string;
  readonly mobileNumber: string;
  readonly role: 'agent';
  readonly assignedDoId: string | null;
  readonly assignedDoName: string | null;
  readonly status: AccountStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AgentProduct {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly status: AccountStatus;
}

export interface AgentLeadStage {
  readonly id: string;
  readonly name: string;
  readonly stageOrder: number;
  readonly classification: 'OPEN' | 'WON' | 'LOST';
  readonly status: AccountStatus;
}

export interface AgentLead {
  readonly id: string;
  readonly prospectName: string;
  readonly mobileNumber: string;
  readonly email: string | null;
  readonly address: string | null;
  readonly area: string | null;
  readonly occupation: string | null;
  readonly city: string | null;
  readonly state: string | null;
  readonly pinCode: string | null;
  readonly leadSource: LeadSource;
  readonly productId: string | null;
  readonly stageId: string | null;
  readonly stageClassification: 'OPEN' | 'WON' | 'LOST';
  readonly expectedPremium: number;
  readonly premiumAmount: number;
  readonly dateOfBirth: string | null;
  readonly notes: string | null;
  readonly lostReason: string | null;
  readonly lostReasonNotes: string | null;
  readonly proposalSubmittedAt: string | null;
  readonly policyNumber: string | null;
  readonly policyIssuedAt: string | null;
  readonly lastActivityAt: string;
  readonly agentId: string;
  readonly doId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AgentLeadSource {
  readonly id: string;
  readonly name: string;
  readonly status: AccountStatus;
}

export interface CustomerVisit {
  readonly id: string;
  readonly leadId: string;
  readonly agentId: string;
  readonly doId: string;
  readonly visitedAt: string;
  readonly location: string | null;
  readonly summary: string;
  readonly nextStep: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateVisitInput {
  readonly leadId: string;
  readonly visitedAt: string; // ISO UTC
  readonly location?: string;
  readonly summary: string;
  readonly nextStep?: string;
}

export interface LeadStageHistoryEntry {
  readonly id: string;
  readonly leadId: string;
  readonly agentId: string;
  readonly doId: string;
  readonly previousStageId: string | null;
  readonly previousStageName: string | null;
  readonly newStageId: string | null;
  readonly newStageName: string;
  readonly changedBy: string;
  readonly notes: string | null;
  readonly createdAt: string;
}

export interface AgentFollowUp {
  readonly id: string;
  readonly leadId: string;
  readonly agentId: string;
  readonly doId: string;
  readonly followUpDate: string; // YYYY-MM-DD
  readonly followUpTime: string; // HH:mm
  readonly purpose: string;
  readonly notes: string | null;
  readonly status: FollowUpStatus;
  readonly completedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AgentMeetingRequest {
  readonly id: string;
  readonly agentId: string;
  readonly doId: string | null;
  readonly requestedToRole?: 'development_officer' | 'master_admin';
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

export interface AgentMonthlyTarget {
  readonly id: string;
  readonly agentId: string;
  readonly doId: string;
  readonly targetMonth: string; // YYYY-MM
  readonly leadsTarget: number;
  readonly meetingsTarget: number;
  readonly policiesTarget: number;
  readonly expectedPremiumTarget: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AgentActivityLog {
  readonly id: string;
  readonly leadId: string | null;
  readonly agentId: string;
  readonly doId: string;
  readonly actorId: string;
  readonly activityType: ActivityType;
  readonly title: string;
  readonly notes: string | null;
  readonly metadata: Record<string, unknown> | null;
  readonly createdAt: string;
}

export interface AgentDashboardMetrics {
  readonly totalLeads: number;
  readonly newLeads: number;
  readonly leadsInProgress: number;
  readonly meetingsScheduled: number;
  readonly proposalsSubmitted: number;
  readonly policiesIssued: number;
  readonly lostLeads: number;
  readonly monthlyPremium: number;
  readonly totalPremiumAllTime: number;
  readonly leadsContacted: number;
  readonly meetingsCompleted: number;
  readonly todayFollowUpsCount: number;
  readonly overdueFollowUpsCount: number;
  readonly staleLeadsCount: number;
  readonly visitsThisMonth: number;
}

export interface AgentPerformanceSummary {
  readonly target: AgentMonthlyTarget | null;
  readonly leads: MetricProgress;
  readonly meetings: MetricProgress;
  readonly policies: MetricProgress;
  readonly premium: MetricProgress;
}

export interface AgentSnapshot {
  readonly monthKey: string;
  readonly isConfigured: boolean;
  readonly error: string | null;
  readonly warnings: readonly string[];
  readonly profile: AgentProfile | null;
  readonly products: readonly AgentProduct[];
  readonly stages: readonly AgentLeadStage[];
  readonly leadSources: readonly AgentLeadSource[];
  readonly leads: readonly AgentLead[];
  readonly visits: readonly CustomerVisit[];
  readonly stageHistory: readonly LeadStageHistoryEntry[];
  readonly followUps: readonly AgentFollowUp[];
  readonly meetings: readonly AgentMeetingRequest[];
  readonly targets: readonly AgentMonthlyTarget[];
  readonly activities: readonly AgentActivityLog[];
  readonly metrics: AgentDashboardMetrics;
  readonly performance: AgentPerformanceSummary;
  readonly loadedAt: string;
}

export interface CreateLeadInput {
  readonly prospectName: string;
  readonly mobileNumber: string;
  readonly productId: string;
  readonly stageId: string;
  readonly email?: string;
  readonly address?: string;
  readonly area?: string;
  readonly occupation?: string;
  readonly city?: string;
  readonly state?: string;
  readonly pinCode?: string;
  readonly leadSource: LeadSource;
  readonly expectedPremium: number;
  readonly dateOfBirth?: string;
  readonly notes?: string;
}

export interface UpdateLeadInput {
  readonly prospectName: string;
  readonly mobileNumber: string;
  readonly productId: string;
  readonly email?: string;
  readonly address?: string;
  readonly area?: string;
  readonly occupation?: string;
  readonly city?: string;
  readonly state?: string;
  readonly pinCode?: string;
  readonly leadSource: LeadSource;
  readonly expectedPremium: number;
  readonly dateOfBirth?: string;
  readonly notes?: string;
}

export interface ChangeLeadStageInput {
  readonly newStageId: string;
  readonly notes?: string;
  // Required when moving to Policy Issued (WON)
  readonly policyNumber?: string;
  readonly premiumAmount?: number;
  readonly policyIssueDate?: string; // YYYY-MM-DD
  // Required when moving to Lost (LOST)
  readonly lostReason?: LostReason | string;
  readonly lostReasonNotes?: string;
}

export interface CreateFollowUpInput {
  readonly leadId: string;
  readonly followUpDate: string; // YYYY-MM-DD
  readonly followUpTime: string; // HH:mm
  readonly purpose: string;
  readonly notes?: string;
}

export interface UpdateFollowUpInput {
  readonly followUpDate: string;
  readonly followUpTime: string;
  readonly purpose: string;
  readonly notes?: string;
}

export interface CreateMeetingRequestInput {
  readonly requestedToRole?: 'development_officer' | 'master_admin';
  readonly leadId?: string | null;
  readonly title: string;
  readonly preferredDate: string; // YYYY-MM-DD
  readonly preferredTime: string; // HH:mm
  readonly description?: string;
}

export interface UpdateAgentProfileInput {
  readonly fullName: string;
  readonly mobileNumber: string;
}

export type AgentServiceResult<T> =
  | { readonly ok: true; readonly data: T; readonly message?: string }
  | { readonly ok: false; readonly error: string };

export interface AgentDataService {
  loadSnapshot(agentId: string, monthKey: string): Promise<AgentSnapshot>;
  createLead(
    agentId: string,
    doId: string,
    stages: readonly AgentLeadStage[],
    input: CreateLeadInput
  ): Promise<AgentServiceResult<AgentLead>>;
  updateLead(
    agentId: string,
    doId: string,
    leadId: string,
    input: UpdateLeadInput
  ): Promise<AgentServiceResult<AgentLead>>;
  changeLeadStage(
    agentId: string,
    doId: string,
    lead: AgentLead,
    stages: readonly AgentLeadStage[],
    input: ChangeLeadStageInput
  ): Promise<AgentServiceResult<AgentLead>>;
  createFollowUp(
    agentId: string,
    doId: string,
    input: CreateFollowUpInput
  ): Promise<AgentServiceResult<AgentFollowUp>>;
  updateFollowUp(
    agentId: string,
    followUpId: string,
    input: UpdateFollowUpInput
  ): Promise<AgentServiceResult<AgentFollowUp>>;
  setFollowUpStatus(
    agentId: string,
    doId: string,
    followUp: AgentFollowUp,
    status: FollowUpStatus,
    notes?: string
  ): Promise<AgentServiceResult<AgentFollowUp>>;
  requestMeeting(
    agentId: string,
    doId: string,
    input: CreateMeetingRequestInput
  ): Promise<AgentServiceResult<AgentMeetingRequest>>;
  updateProfile(
    agentId: string,
    input: UpdateAgentProfileInput
  ): Promise<AgentServiceResult<AgentProfile>>;
  logVisit(
    agentId: string,
    doId: string,
    input: CreateVisitInput
  ): Promise<AgentServiceResult<CustomerVisit>>;
}
