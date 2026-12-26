import type {
  AdminDataService,
  AdminStoreSnapshot,
  Agent,
  AgentInput,
  DevelopmentOfficer,
  DevelopmentOfficerInput,
  EntityStatus,
  InvitationStatus,
  LeadStage,
  LeadStageClassification,
  LeadStageInput,
  Product,
  ProductInput,
  ReassignAgentOwnerResult,
  ReassignOwnerConflict,
  SampleLead,
  ServiceResult,
} from '../types/admin';
import {
  getSupabaseAccessToken,
  getSupabaseConfig,
  supabaseInvokeFunction,
  supabaseRestRequest,
} from '../lib/supabaseConfig';
import { clearLegacyLeadTrackStorage } from './authService';
import {
  isValidEmail,
  isValidMobileNumber,
  normalizeEmail,
} from '../utils/validation';

/**
 * Clean Supabase-backed Master Admin data service.
 * Zero localStorage data storage, zero hardcoded seed/demo records.
 * Reads and writes directly to PostgreSQL tables via Supabase PostgREST
 * protected by Row Level Security (RLS).
 */

interface DbProfileRow {
  id: string;
  full_name: string;
  email: string;
  mobile_number: string;
  employee_id?: string | null;
  role: string;
  assigned_do_id: string | null;
  status: string;
  must_change_password?: boolean;
  invitation_status?: string | null;
  invited_at?: string | null;
  invitation_sent_at?: string | null;
  activated_at?: string | null;
  last_invitation_error?: string | null;
  created_at: string;
  updated_at: string;
}

interface DbProductRow {
  id: string;
  name: string;
  description: string;
  status: string;
  created_at: string;
  updated_at: string;
}

interface DbLeadStageRow {
  id: string;
  name: string;
  stage_order: number;
  classification: string;
  status: string;
  created_at: string;
  updated_at: string;
}

interface DbLeadRow {
  id: string;
  prospect_name: string;
  agent_id: string;
  product_id: string | null;
  stage_id: string | null;
  stage_classification?: string | null;
  last_activity_at?: string | null;
  created_at: string;
}

function toStatus(value: string): EntityStatus {
  return value === 'inactive' ? 'inactive' : 'active';
}

function toClassification(value: string): LeadStageClassification {
  if (value === 'WON' || value === 'LOST') return value;
  return 'OPEN';
}

function toInvitationStatus(value: string | null | undefined): InvitationStatus {
  if (
    value === 'sent' ||
    value === 'activated' ||
    value === 'expired' ||
    value === 'failed'
  ) {
    return value;
  }
  return 'pending';
}

function mapDo(row: DbProfileRow): DevelopmentOfficer {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    mobileNumber: row.mobile_number,
    employeeId: row.employee_id ?? null,
    status: toStatus(row.status),
    mustChangePassword: Boolean(row.must_change_password),
    invitationStatus: toInvitationStatus(row.invitation_status),
    invitedAt: row.invited_at ?? null,
    invitationSentAt: row.invitation_sent_at ?? null,
    activatedAt: row.activated_at ?? null,
    lastInvitationError: row.last_invitation_error ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAgent(row: DbProfileRow): Agent {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    mobileNumber: row.mobile_number,
    employeeId: row.employee_id ?? null,
    assignedDoId: row.assigned_do_id ?? '',
    status: toStatus(row.status),
    mustChangePassword: Boolean(row.must_change_password),
    invitationStatus: toInvitationStatus(row.invitation_status),
    invitedAt: row.invited_at ?? null,
    invitationSentAt: row.invitation_sent_at ?? null,
    activatedAt: row.activated_at ?? null,
    lastInvitationError: row.last_invitation_error ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapProduct(row: DbProductRow): Product {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    status: toStatus(row.status),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapLeadStage(row: DbLeadStageRow): LeadStage {
  return {
    id: row.id,
    name: row.name,
    order: Number(row.stage_order) || 0,
    classification: toClassification(row.classification),
    status: toStatus(row.status),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapLead(row: DbLeadRow): SampleLead {
  return {
    id: row.id,
    prospectName: row.prospect_name,
    agentId: row.agent_id,
    productId: row.product_id ?? '',
    stageId: row.stage_id ?? '',
    stageClassification: toClassification(row.stage_classification ?? 'OPEN'),
    lastActivityAt: row.last_activity_at ?? row.created_at,
    createdAt: row.created_at,
  };
}

function emptySnapshot(): AdminStoreSnapshot {
  return {
    developmentOfficers: [],
    agents: [],
    products: [],
    leadStages: [],
    sampleLeads: [],
    activities: [],
    lastResetAt: '',
  };
}

function validatePerson(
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

class SupabaseAdminDataService implements AdminDataService {
  async loadSnapshot(): Promise<AdminStoreSnapshot> {
    clearLegacyLeadTrackStorage();
    const config = getSupabaseConfig();
    const token = getSupabaseAccessToken();
    if (!config.isConfigured || !token) {
      return emptySnapshot();
    }

    const [dosRes, agentsRes, productsRes, stagesRes, leadsRes] =
      await Promise.all([
        supabaseRestRequest<DbProfileRow[]>(
          'profiles?role=eq.development_officer&order=created_at.desc'
        ),
        supabaseRestRequest<DbProfileRow[]>(
          'profiles?role=eq.agent&order=created_at.desc'
        ),
        supabaseRestRequest<DbProductRow[]>('products?order=created_at.desc'),
        supabaseRestRequest<DbLeadStageRow[]>(
          'lead_stages?order=stage_order.asc'
        ),
        supabaseRestRequest<DbLeadRow[]>('leads?order=created_at.desc'),
      ]);

    return {
      developmentOfficers: dosRes.ok ? dosRes.data.map(mapDo) : [],
      agents: agentsRes.ok ? agentsRes.data.map(mapAgent) : [],
      products: productsRes.ok ? productsRes.data.map(mapProduct) : [],
      leadStages: stagesRes.ok ? stagesRes.data.map(mapLeadStage) : [],
      sampleLeads: leadsRes.ok ? leadsRes.data.map(mapLead) : [],
      activities: [],
      lastResetAt: new Date().toISOString(),
    };
  }

  async createDo(
    input: DevelopmentOfficerInput
  ): Promise<ServiceResult<AdminStoreSnapshot>> {
    const err = validatePerson(input.fullName, input.email, input.mobileNumber);
    if (err) return { ok: false, error: err };

    const temporaryPassword = input.temporaryPassword ?? '';
    if (temporaryPassword.length < 8) {
      return { ok: false, error: 'Temporary password must be at least 8 characters.' };
    }

    const res = await supabaseInvokeFunction<{ profile?: DbProfileRow }>(
      'create-do',
      {
        fullName: input.fullName.trim(),
        email: normalizeEmail(input.email),
        mobileNumber: input.mobileNumber.trim(),
        employeeId: input.employeeId?.trim() || undefined,
        temporaryPassword,
        status: input.status,
      }
    );

    if (!res.ok) {
      const hint =
        res.error.status === 404 || res.error.code === 'NETWORK_ERROR'
          ? ' Deploy the create-do Edge Function (npx supabase functions deploy create-do).'
          : '';
      return { ok: false, error: `${res.error.message}${hint}` };
    }

    return {
      ok: true,
      data: await this.loadSnapshot(),
      message: `${input.fullName.trim()} created. They must change their temporary password at first login.`,
    };
  }

  async updateDo(
    id: string,
    input: DevelopmentOfficerInput
  ): Promise<ServiceResult<AdminStoreSnapshot>> {
    const err = validatePerson(input.fullName, input.email, input.mobileNumber);
    if (err) return { ok: false, error: err };

    const res = await supabaseRestRequest<DbProfileRow[]>(
      `profiles?id=eq.${encodeURIComponent(id)}&role=eq.development_officer`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          full_name: input.fullName.trim(),
          email: normalizeEmail(input.email),
          mobile_number: input.mobileNumber.trim(),
          status: input.status,
        },
      }
    );
    if (!res.ok) return { ok: false, error: res.error.message };
    if (!res.data.length) {
      return { ok: false, error: 'Development Officer not found or denied by RLS.' };
    }
    return {
      ok: true,
      data: await this.loadSnapshot(),
      message: `Updated Development Officer "${input.fullName.trim()}".`,
    };
  }

  async setDoStatus(
    id: string,
    status: EntityStatus
  ): Promise<ServiceResult<AdminStoreSnapshot>> {
    const res = await supabaseRestRequest<DbProfileRow[]>(
      `profiles?id=eq.${encodeURIComponent(id)}&role=eq.development_officer`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: { status },
      }
    );
    if (!res.ok) return { ok: false, error: res.error.message };
    if (!res.data.length) {
      return { ok: false, error: 'Development Officer not found or denied by RLS.' };
    }
    return {
      ok: true,
      data: await this.loadSnapshot(),
      message: `Development Officer marked as ${status}.`,
    };
  }

  async resetUserPassword(
    userId: string,
    temporaryPassword: string
  ): Promise<ServiceResult<AdminStoreSnapshot>> {
    if (temporaryPassword.length < 8) {
      return { ok: false, error: 'Temporary password must be at least 8 characters.' };
    }
    const res = await supabaseInvokeFunction<{ ok?: boolean; message?: string }>(
      'reset-user-password',
      { userId, temporaryPassword }
    );
    if (!res.ok) {
      const hint =
        res.error.status === 404 || res.error.code === 'NETWORK_ERROR'
          ? ' Deploy the reset-user-password Edge Function (npx supabase functions deploy reset-user-password).'
          : '';
      return { ok: false, error: `${res.error.message}${hint}` };
    }
    return {
      ok: true,
      data: await this.loadSnapshot(),
      message: res.data?.message ?? 'Temporary password reset successfully.',
    };
  }

  async resendInvitation(
    userId: string
  ): Promise<ServiceResult<AdminStoreSnapshot>> {
    const res = await supabaseInvokeFunction<{ ok?: boolean; message?: string }>(
      'resend-invitation',
      { userId }
    );
    if (!res.ok) {
      const hint =
        res.error.status === 404 || res.error.code === 'NETWORK_ERROR'
          ? ' Deploy the resend-invitation Edge Function first.'
          : '';
      return { ok: false, error: `${res.error.message}${hint}` };
    }
    return {
      ok: true,
      data: await this.loadSnapshot(),
      message: res.data?.message ?? 'Invitation email resent.',
    };
  }

  async createAgent(
    input: AgentInput
  ): Promise<ServiceResult<AdminStoreSnapshot>> {
    const err = validatePerson(input.fullName, input.email, input.mobileNumber);
    if (err) return { ok: false, error: err };

    const temporaryPassword = input.temporaryPassword ?? '';
    if (temporaryPassword.length < 8) {
      return { ok: false, error: 'Temporary password must be at least 8 characters.' };
    }

    const res = await supabaseInvokeFunction<{ profile?: DbProfileRow }>(
      'create-agent',
      {
        fullName: input.fullName.trim(),
        email: normalizeEmail(input.email),
        mobileNumber: input.mobileNumber.trim(),
        employeeId: input.employeeId?.trim() || undefined,
        temporaryPassword,
        assignedDoId: input.assignedDoId || undefined,
        status: input.status,
      }
    );

    if (!res.ok) {
      return { ok: false, error: res.error.message };
    }

    return {
      ok: true,
      data: await this.loadSnapshot(),
      message: `${input.fullName.trim()} created. They must change their temporary password at first login.`,
    };
  }

  async reassignAgentOwner(
    agentId: string,
    newOwnerId: string,
    reason?: string
  ): Promise<ReassignAgentOwnerResult> {
    const res = await supabaseRestRequest<{
      ok?: boolean;
      changed?: boolean;
      error?: string;
      message?: string;
      conflicts?: ReassignOwnerConflict[];
      leads_moved?: number;
      follow_ups_moved?: number;
      open_meetings_moved?: number;
      targets_moved?: number;
    }>('rpc/reassign_agent_owner', {
      method: 'POST',
      body: {
        p_agent_id: agentId,
        p_new_owner_id: newOwnerId,
        p_reason: reason?.trim() || null,
      },
    });

    if (!res.ok) {
      return { ok: false, error: res.error.message };
    }

    if (!res.data?.ok) {
      return {
        ok: false,
        error: res.data?.error ?? 'Could not move agent to the selected owner.',
        conflicts: res.data?.conflicts ?? [],
      };
    }

    const movedSummary = res.data.changed
      ? `Moved ${res.data.leads_moved ?? 0} lead(s), ${res.data.follow_ups_moved ?? 0} pending follow-up(s), ${res.data.open_meetings_moved ?? 0} open meeting(s), and ${res.data.targets_moved ?? 0} target(s).`
      : (res.data.message ?? 'Agent already belongs to this owner.');

    return {
      ok: true,
      data: await this.loadSnapshot(),
      message: movedSummary,
    };
  }

  async updateAgent(
    id: string,
    input: AgentInput
  ): Promise<ServiceResult<AdminStoreSnapshot>> {
    const err = validatePerson(input.fullName, input.email, input.mobileNumber);
    if (err) return { ok: false, error: err };

    // assigned_do_id is intentionally omitted — DB blocks direct updates; use reassignAgentOwner().
    const res = await supabaseRestRequest<DbProfileRow[]>(
      `profiles?id=eq.${encodeURIComponent(id)}&role=eq.agent`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          full_name: input.fullName.trim(),
          email: normalizeEmail(input.email),
          mobile_number: input.mobileNumber.trim(),
          status: input.status,
        },
      }
    );
    if (!res.ok) return { ok: false, error: res.error.message };
    if (!res.data.length) {
      return { ok: false, error: 'Agent not found or denied by RLS.' };
    }
    return {
      ok: true,
      data: await this.loadSnapshot(),
      message: `Updated agent "${input.fullName.trim()}".`,
    };
  }

  async setAgentStatus(
    id: string,
    status: EntityStatus
  ): Promise<ServiceResult<AdminStoreSnapshot>> {
    const res = await supabaseRestRequest<DbProfileRow[]>(
      `profiles?id=eq.${encodeURIComponent(id)}&role=eq.agent`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: { status },
      }
    );
    if (!res.ok) return { ok: false, error: res.error.message };
    if (!res.data.length) {
      return { ok: false, error: 'Agent not found or denied by RLS.' };
    }
    return {
      ok: true,
      data: await this.loadSnapshot(),
      message: `Agent marked as ${status}.`,
    };
  }

  async createProduct(
    input: ProductInput
  ): Promise<ServiceResult<AdminStoreSnapshot>> {
    if (!input.name.trim()) {
      return { ok: false, error: 'Product name is required.' };
    }
    const res = await supabaseRestRequest<DbProductRow[]>('products', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        name: input.name.trim(),
        description: input.description.trim(),
        status: input.status,
      },
    });
    if (!res.ok) return { ok: false, error: res.error.message };
    return {
      ok: true,
      data: await this.loadSnapshot(),
      message: `Created product "${input.name.trim()}".`,
    };
  }

  async updateProduct(
    id: string,
    input: ProductInput
  ): Promise<ServiceResult<AdminStoreSnapshot>> {
    if (!input.name.trim()) {
      return { ok: false, error: 'Product name is required.' };
    }
    const res = await supabaseRestRequest<DbProductRow[]>(
      `products?id=eq.${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          name: input.name.trim(),
          description: input.description.trim(),
          status: input.status,
        },
      }
    );
    if (!res.ok) return { ok: false, error: res.error.message };
    if (!res.data.length) {
      return { ok: false, error: 'Product not found or denied by RLS.' };
    }
    return {
      ok: true,
      data: await this.loadSnapshot(),
      message: `Updated product "${input.name.trim()}".`,
    };
  }

  async setProductStatus(
    id: string,
    status: EntityStatus
  ): Promise<ServiceResult<AdminStoreSnapshot>> {
    const res = await supabaseRestRequest<DbProductRow[]>(
      `products?id=eq.${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: { status },
      }
    );
    if (!res.ok) return { ok: false, error: res.error.message };
    return {
      ok: true,
      data: await this.loadSnapshot(),
      message: `Product marked as ${status}.`,
    };
  }

  async createLeadStage(
    input: LeadStageInput
  ): Promise<ServiceResult<AdminStoreSnapshot>> {
    if (!input.name.trim()) {
      return { ok: false, error: 'Stage name is required.' };
    }
    const current = await this.loadSnapshot();
    const maxOrder = current.leadStages.reduce(
      (max, s) => Math.max(max, s.order),
      0
    );
    const res = await supabaseRestRequest<DbLeadStageRow[]>('lead_stages', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        name: input.name.trim(),
        stage_order: maxOrder + 1,
        classification: input.classification,
        status: input.status,
      },
    });
    if (!res.ok) return { ok: false, error: res.error.message };
    return {
      ok: true,
      data: await this.loadSnapshot(),
      message: `Created lead stage "${input.name.trim()}".`,
    };
  }

  async updateLeadStage(
    id: string,
    input: LeadStageInput
  ): Promise<ServiceResult<AdminStoreSnapshot>> {
    if (!input.name.trim()) {
      return { ok: false, error: 'Stage name is required.' };
    }
    const res = await supabaseRestRequest<DbLeadStageRow[]>(
      `lead_stages?id=eq.${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          name: input.name.trim(),
          classification: input.classification,
          status: input.status,
        },
      }
    );
    if (!res.ok) return { ok: false, error: res.error.message };
    return {
      ok: true,
      data: await this.loadSnapshot(),
      message: `Updated lead stage "${input.name.trim()}".`,
    };
  }

  async setLeadStageStatus(
    id: string,
    status: EntityStatus
  ): Promise<ServiceResult<AdminStoreSnapshot>> {
    const res = await supabaseRestRequest<DbLeadStageRow[]>(
      `lead_stages?id=eq.${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: { status },
      }
    );
    if (!res.ok) return { ok: false, error: res.error.message };
    return {
      ok: true,
      data: await this.loadSnapshot(),
      message: `Lead stage marked as ${status}.`,
    };
  }

  async moveLeadStage(
    id: string,
    direction: 'up' | 'down'
  ): Promise<ServiceResult<AdminStoreSnapshot>> {
    const current = await this.loadSnapshot();
    const sorted = [...current.leadStages].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex((s) => s.id === id);
    if (idx === -1) return { ok: false, error: 'Lead stage not found.' };
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= sorted.length) {
      return { ok: true, data: current };
    }

    const a = sorted[idx];
    const b = sorted[swapIdx];
    if (!a || !b) {
      return { ok: true, data: current };
    }
    const [r1, r2] = await Promise.all([
      supabaseRestRequest<DbLeadStageRow[]>(
        `lead_stages?id=eq.${encodeURIComponent(a.id)}`,
        { method: 'PATCH', body: { stage_order: b.order } }
      ),
      supabaseRestRequest<DbLeadStageRow[]>(
        `lead_stages?id=eq.${encodeURIComponent(b.id)}`,
        { method: 'PATCH', body: { stage_order: a.order } }
      ),
    ]);
    if (!r1.ok) return { ok: false, error: r1.error.message };
    if (!r2.ok) return { ok: false, error: r2.error.message };
    return {
      ok: true,
      data: await this.loadSnapshot(),
      message: `Reordered "${a.name}".`,
    };
  }

  async deleteLeadStage(
    id: string
  ): Promise<ServiceResult<AdminStoreSnapshot>> {
    const res = await supabaseRestRequest<unknown>(
      `lead_stages?id=eq.${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    if (!res.ok) {
      if (res.error.code === '23503') {
        return {
          ok: false,
          error: 'Cannot delete this stage because it is in use by leads or stage history. Deactivate it instead.',
        };
      }
      return { ok: false, error: res.error.message };
    }
    return {
      ok: true,
      data: await this.loadSnapshot(),
      message: 'Lead stage deleted.',
    };
  }

  async resetSampleData(): Promise<ServiceResult<AdminStoreSnapshot>> {
    clearLegacyLeadTrackStorage();
    return {
      ok: true,
      data: await this.loadSnapshot(),
      message: 'Cleared legacy browser storage and reloaded from Supabase.',
    };
  }
}

export const adminDataService: AdminDataService = new SupabaseAdminDataService();
