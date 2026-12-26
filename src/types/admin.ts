export type EntityStatus = 'active' | 'inactive';

export type InvitationStatus = 'pending' | 'sent' | 'activated' | 'expired' | 'failed';

export type LeadStageClassification = 'OPEN' | 'WON' | 'LOST';

export interface DevelopmentOfficer {
  readonly id: string;
  readonly fullName: string;
  readonly email: string;
  readonly mobileNumber: string;
  readonly employeeId?: string | null;
  readonly status: EntityStatus;
  readonly mustChangePassword?: boolean;
  readonly invitationStatus?: InvitationStatus;
  readonly invitedAt?: string | null;
  readonly invitationSentAt?: string | null;
  readonly activatedAt?: string | null;
  readonly lastInvitationError?: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface Agent {
  readonly id: string;
  readonly fullName: string;
  readonly email: string;
  readonly mobileNumber: string;
  readonly employeeId?: string | null;
  readonly assignedDoId: string;
  readonly status: EntityStatus;
  readonly mustChangePassword?: boolean;
  readonly invitationStatus?: InvitationStatus;
  readonly invitedAt?: string | null;
  readonly invitationSentAt?: string | null;
  readonly activatedAt?: string | null;
  readonly lastInvitationError?: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface Product {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly status: EntityStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface LeadStage {
  readonly id: string;
  readonly name: string;
  readonly order: number;
  readonly classification: LeadStageClassification;
  readonly status: EntityStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SampleLead {
  readonly id: string;
  readonly prospectName: string;
  readonly agentId: string;
  readonly productId: string;
  readonly stageId: string;
  readonly stageClassification: LeadStageClassification;
  readonly lastActivityAt: string;
  readonly createdAt: string;
}

export type AdminActivityCategory =
  | 'do'
  | 'agent'
  | 'product'
  | 'stage'
  | 'system';

export interface AdminActivity {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly timestamp: string;
  readonly category: AdminActivityCategory;
}

export interface AdminStoreSnapshot {
  readonly developmentOfficers: readonly DevelopmentOfficer[];
  readonly agents: readonly Agent[];
  readonly products: readonly Product[];
  readonly leadStages: readonly LeadStage[];
  readonly sampleLeads: readonly SampleLead[];
  readonly activities: readonly AdminActivity[];
  readonly lastResetAt: string;
}

export interface DevelopmentOfficerInput {
  readonly fullName: string;
  readonly email: string;
  readonly mobileNumber: string;
  readonly employeeId?: string;
  readonly temporaryPassword?: string;
  readonly status: EntityStatus;
}

export interface AgentInput {
  readonly fullName: string;
  readonly email: string;
  readonly mobileNumber: string;
  readonly employeeId?: string;
  readonly temporaryPassword?: string;
  readonly assignedDoId: string;
  readonly status: EntityStatus;
}

export interface ProductInput {
  readonly name: string;
  readonly description: string;
  readonly status: EntityStatus;
}

export interface LeadStageInput {
  readonly name: string;
  readonly classification: LeadStageClassification;
  readonly status: EntityStatus;
}

export type ServiceResult<T> =
  | { readonly ok: true; readonly data: T; readonly message?: string }
  | { readonly ok: false; readonly error: string };

/**
 * Contract for Master Admin data persistence (backed by Supabase).
 */
export interface ReassignOwnerConflict {
  readonly lead_id: string;
  readonly prospect_name: string;
  readonly normalized_mobile: string;
}

export type ReassignAgentOwnerResult =
  | {
      readonly ok: true;
      readonly data: AdminStoreSnapshot;
      readonly message: string;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly conflicts?: readonly ReassignOwnerConflict[];
    };

export interface AdminDataService {
  loadSnapshot(): Promise<AdminStoreSnapshot>;
  createDo(input: DevelopmentOfficerInput): Promise<ServiceResult<AdminStoreSnapshot>>;
  updateDo(id: string, input: DevelopmentOfficerInput): Promise<ServiceResult<AdminStoreSnapshot>>;
  setDoStatus(id: string, status: EntityStatus): Promise<ServiceResult<AdminStoreSnapshot>>;
  createAgent(input: AgentInput): Promise<ServiceResult<AdminStoreSnapshot>>;
  updateAgent(id: string, input: AgentInput): Promise<ServiceResult<AdminStoreSnapshot>>;
  reassignAgentOwner(
    agentId: string,
    newOwnerId: string,
    reason?: string
  ): Promise<ReassignAgentOwnerResult>;
  setAgentStatus(id: string, status: EntityStatus): Promise<ServiceResult<AdminStoreSnapshot>>;
  resendInvitation(userId: string): Promise<ServiceResult<AdminStoreSnapshot>>;
  resetUserPassword(userId: string, temporaryPassword: string): Promise<ServiceResult<AdminStoreSnapshot>>;
  createProduct(input: ProductInput): Promise<ServiceResult<AdminStoreSnapshot>>;
  updateProduct(id: string, input: ProductInput): Promise<ServiceResult<AdminStoreSnapshot>>;
  setProductStatus(id: string, status: EntityStatus): Promise<ServiceResult<AdminStoreSnapshot>>;
  createLeadStage(input: LeadStageInput): Promise<ServiceResult<AdminStoreSnapshot>>;
  updateLeadStage(id: string, input: LeadStageInput): Promise<ServiceResult<AdminStoreSnapshot>>;
  setLeadStageStatus(id: string, status: EntityStatus): Promise<ServiceResult<AdminStoreSnapshot>>;
  moveLeadStage(id: string, direction: 'up' | 'down'): Promise<ServiceResult<AdminStoreSnapshot>>;
  deleteLeadStage(id: string): Promise<ServiceResult<AdminStoreSnapshot>>;
  resetSampleData(): Promise<ServiceResult<AdminStoreSnapshot>>;
}
