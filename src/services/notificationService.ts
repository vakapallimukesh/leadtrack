import type {
  AdvancedAnalyticsSnapshot,
  AppNotification,
  AssignableLead,
  AssignableProfile,
  LeadAssignmentHistoryEntry,
  NotificationCategory,
  NotificationPreferences,
  Phase7Result,
} from '../types/phase7';
import { getSupabaseConfig, supabaseRestRequest } from '../lib/supabaseConfig';

interface DbNotificationRow {
  id: string;
  recipient_id: string;
  title: string;
  message: string;
  notification_type: string;
  related_record_id: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

interface DbPreferenceRow {
  user_id: string;
  follow_up_reminders: boolean;
  meeting_notifications: boolean;
  lead_updates: boolean;
  target_notifications: boolean;
  system_notifications: boolean;
  email_enabled: boolean;
  updated_at: string;
}

interface DbAssignmentRow {
  id: string;
  lead_id: string;
  previous_agent_id: string | null;
  new_agent_id: string;
  previous_do_id: string | null;
  new_do_id: string;
  assigned_by: string;
  reason: string | null;
  created_at: string;
}

function toCategory(value: string): NotificationCategory {
  if (
    value === 'LEAD' ||
    value === 'FOLLOW_UP' ||
    value === 'MEETING' ||
    value === 'TARGET' ||
    value === 'PERFORMANCE' ||
    value === 'ACCOUNT'
  ) {
    return value;
  }
  return 'SYSTEM';
}

function mapNotification(row: DbNotificationRow): AppNotification {
  return {
    id: row.id,
    recipientId: row.recipient_id,
    title: row.title,
    message: row.message,
    notificationType: toCategory(row.notification_type),
    relatedRecordId: row.related_record_id,
    isRead: Boolean(row.is_read),
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

function mapPreferences(userId: string, row: DbPreferenceRow | undefined): NotificationPreferences {
  if (!row) {
    return {
      userId,
      followUpReminders: true,
      meetingNotifications: true,
      leadUpdates: true,
      targetNotifications: true,
      systemNotifications: true,
      emailEnabled: false,
      updatedAt: null,
    };
  }
  return {
    userId: row.user_id,
    followUpReminders: row.follow_up_reminders,
    meetingNotifications: row.meeting_notifications,
    leadUpdates: row.lead_updates,
    targetNotifications: row.target_notifications,
    systemNotifications: row.system_notifications,
    emailEnabled: row.email_enabled,
    updatedAt: row.updated_at,
  };
}

function mapAssignment(row: DbAssignmentRow): LeadAssignmentHistoryEntry {
  return {
    id: row.id,
    leadId: row.lead_id,
    previousAgentId: row.previous_agent_id,
    newAgentId: row.new_agent_id,
    previousDoId: row.previous_do_id,
    newDoId: row.new_do_id,
    assignedBy: row.assigned_by,
    reason: row.reason,
    createdAt: row.created_at,
  };
}

export const notificationService = {
  async loadNotifications(userId: string): Promise<{
    notifications: AppNotification[];
    preferences: NotificationPreferences;
    error: string | null;
  }> {
    if (!getSupabaseConfig().isConfigured) {
      return {
        notifications: [],
        preferences: mapPreferences(userId, undefined),
        error: 'Supabase is not configured.',
      };
    }

    const [notifRes, prefRes] = await Promise.all([
      supabaseRestRequest<DbNotificationRow[]>(
        `notifications?recipient_id=eq.${encodeURIComponent(userId)}&select=*&order=created_at.desc&limit=100`
      ),
      supabaseRestRequest<DbPreferenceRow[]>(
        `notification_preferences?user_id=eq.${encodeURIComponent(userId)}&select=*`
      ),
    ]);

    if (!notifRes.ok) {
      return {
        notifications: [],
        preferences: mapPreferences(userId, undefined),
        error: notifRes.error.message,
      };
    }

    return {
      notifications: notifRes.data.map(mapNotification),
      preferences: mapPreferences(userId, prefRes.ok ? prefRes.data[0] : undefined),
      error: null,
    };
  },

  async markAsRead(userId: string, notificationId: string): Promise<Phase7Result<null>> {
    const res = await supabaseRestRequest<unknown>(
      `notifications?id=eq.${encodeURIComponent(notificationId)}&recipient_id=eq.${encodeURIComponent(userId)}`,
      {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { is_read: true, read_at: new Date().toISOString() },
      }
    );
    if (!res.ok) return { ok: false, error: res.error.message };
    return { ok: true, data: null };
  },

  async markAllAsRead(userId: string): Promise<Phase7Result<null>> {
    const res = await supabaseRestRequest<unknown>(
      `notifications?recipient_id=eq.${encodeURIComponent(userId)}&is_read=eq.false`,
      {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { is_read: true, read_at: new Date().toISOString() },
      }
    );
    if (!res.ok) return { ok: false, error: res.error.message };
    return { ok: true, data: null, message: 'All notifications marked as read.' };
  },

  async savePreferences(
    prefs: Omit<NotificationPreferences, 'updatedAt'>
  ): Promise<Phase7Result<NotificationPreferences>> {
    const res = await supabaseRestRequest<DbPreferenceRow[]>(
      'notification_preferences?on_conflict=user_id',
      {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: {
          user_id: prefs.userId,
          follow_up_reminders: prefs.followUpReminders,
          meeting_notifications: prefs.meetingNotifications,
          lead_updates: prefs.leadUpdates,
          target_notifications: prefs.targetNotifications,
          system_notifications: prefs.systemNotifications,
          email_enabled: false, // Disabled until external email provider is configured
        },
      }
    );
    if (!res.ok) return { ok: false, error: res.error.message };
    return {
      ok: true,
      data: mapPreferences(prefs.userId, res.data[0]),
      message: 'Notification preferences saved.',
    };
  },

  async loadAssignmentData(): Promise<{
    leads: AssignableLead[];
    profiles: AssignableProfile[];
    history: LeadAssignmentHistoryEntry[];
    error: string | null;
  }> {
    const [leadsRes, profilesRes, histRes] = await Promise.all([
      supabaseRestRequest<{
        id: string;
        prospect_name: string;
        mobile_number?: string | null;
        occupation?: string | null;
        area?: string | null;
        agent_id: string;
        do_id: string;
        product_id: string | null;
        stage_id: string | null;
        stage_classification: string;
        lead_source?: string | null;
        lost_reason?: string | null;
        premium_amount: number | string | null;
        expected_premium?: number | string | null;
        policy_issued_at: string | null;
        last_activity_at?: string | null;
        created_at: string;
      }[]>('leads?select=*&order=created_at.desc'),
      supabaseRestRequest<{
        id: string;
        full_name: string;
        email: string;
        role: string;
        assigned_do_id: string | null;
        status: string;
      }[]>('profiles?select=id,full_name,email,role,assigned_do_id,status&order=full_name.asc'),
      supabaseRestRequest<DbAssignmentRow[]>(
        'lead_assignment_history?select=*&order=created_at.desc&limit=200'
      ),
    ]);

    if (!leadsRes.ok) {
      return { leads: [], profiles: [], history: [], error: leadsRes.error.message };
    }

    return {
      leads: leadsRes.data.map((r) => ({
        id: r.id,
        prospectName: r.prospect_name,
        mobileNumber: r.mobile_number ?? '',
        occupation: r.occupation ?? null,
        area: r.area ?? null,
        agentId: r.agent_id,
        doId: r.do_id,
        productId: r.product_id,
        stageId: r.stage_id,
        stageClassification:
          r.stage_classification === 'WON' || r.stage_classification === 'LOST'
            ? r.stage_classification
            : 'OPEN',
        leadSource: r.lead_source ?? 'Other',
        lostReason: r.lost_reason ?? null,
        premiumAmount: Number(r.premium_amount ?? 0) || 0,
        expectedPremium: Number(r.expected_premium ?? 0) || 0,
        policyIssuedAt: r.policy_issued_at,
        lastActivityAt: r.last_activity_at ?? r.created_at,
        createdAt: r.created_at,
      })),
      profiles: profilesRes.ok
        ? profilesRes.data.map((p) => ({
            id: p.id,
            fullName: p.full_name,
            email: p.email,
            role:
              p.role === 'master_admin' || p.role === 'development_officer'
                ? p.role
                : 'agent',
            assignedDoId: p.assigned_do_id,
            status: p.status === 'inactive' ? 'inactive' : 'active',
          }))
        : [],
      history: histRes.ok ? histRes.data.map(mapAssignment) : [],
      error: histRes.ok ? null : histRes.error.message,
    };
  },

  async reassignLead(params: {
    lead: AssignableLead;
    newAgentId: string;
    newDoId: string;
    assignedBy: string;
    reason: string;
  }): Promise<Phase7Result<null>> {
    const { lead, newAgentId, newDoId, assignedBy, reason } = params;
    if (!newAgentId || !newDoId) {
      return { ok: false, error: 'Select a valid target agent.' };
    }

    const patchRes = await supabaseRestRequest<unknown>(
      `leads?id=eq.${encodeURIComponent(lead.id)}`,
      {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { agent_id: newAgentId, do_id: newDoId },
      }
    );
    if (!patchRes.ok) {
      if (patchRes.error.code === '23505') {
        return {
          ok: false,
          error: "Target DO's team already has a lead with this mobile number.",
        };
      }
      return { ok: false, error: patchRes.error.message };
    }

    const histRes = await supabaseRestRequest<unknown>('lead_assignment_history', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        lead_id: lead.id,
        previous_agent_id: lead.agentId,
        new_agent_id: newAgentId,
        previous_do_id: lead.doId,
        new_do_id: newDoId,
        assigned_by: assignedBy,
        reason: reason.trim() || null,
      },
    });
    if (!histRes.ok) {
      return {
        ok: true,
        data: null,
        message: `Lead reassigned, but history log returned: ${histRes.error.message}`,
      };
    }

    return { ok: true, data: null, message: 'Lead reassigned and recorded in history.' };
  },

  async loadAnalytics(): Promise<AdvancedAnalyticsSnapshot> {
    if (!getSupabaseConfig().isConfigured) {
      return {
        isConfigured: false,
        error: 'Supabase is not configured.',
        profiles: [],
        products: [],
        stages: [],
        leads: [],
        followUps: [],
        meetings: [],
      };
    }

    const [leadsRes, profilesRes, productsRes, stagesRes, fuRes, mtgRes] = await Promise.all([
      supabaseRestRequest<{
        id: string;
        prospect_name: string;
        mobile_number?: string | null;
        occupation?: string | null;
        area?: string | null;
        agent_id: string;
        do_id: string;
        product_id: string | null;
        stage_id: string | null;
        stage_classification: string;
        lead_source?: string | null;
        lost_reason?: string | null;
        premium_amount: number | string | null;
        expected_premium?: number | string | null;
        policy_issued_at: string | null;
        last_activity_at?: string | null;
        created_at: string;
      }[]>('leads?select=*&order=created_at.desc'),
      supabaseRestRequest<{
        id: string;
        full_name: string;
        email: string;
        role: string;
        assigned_do_id: string | null;
        status: string;
      }[]>('profiles?select=id,full_name,email,role,assigned_do_id,status&order=full_name.asc'),
      supabaseRestRequest<{ id: string; name: string }[]>(
        'products?select=id,name&order=name.asc'
      ),
      supabaseRestRequest<{ id: string; name: string; classification: string }[]>(
        'lead_stages?select=id,name,classification&order=stage_order.asc'
      ),
      supabaseRestRequest<{ id: string; agent_id: string; status: string; follow_up_date: string }[]>(
        'follow_ups?select=id,agent_id,status,follow_up_date'
      ),
      supabaseRestRequest<{ id: string; agent_id: string; do_id: string; status: string; requested_at: string }[]>(
        'meeting_requests?select=id,agent_id,do_id,status,requested_at'
      ),
    ]);

    if (!leadsRes.ok) {
      return {
        isConfigured: true,
        error: leadsRes.error.message,
        profiles: [],
        products: [],
        stages: [],
        leads: [],
        followUps: [],
        meetings: [],
      };
    }

    return {
      isConfigured: true,
      error: null,
      profiles: profilesRes.ok
        ? profilesRes.data.map((p) => ({
            id: p.id,
            fullName: p.full_name,
            email: p.email,
            role:
              p.role === 'master_admin' || p.role === 'development_officer'
                ? p.role
                : 'agent',
            assignedDoId: p.assigned_do_id,
            status: p.status === 'inactive' ? 'inactive' : 'active',
          }))
        : [],
      products: productsRes.ok ? productsRes.data : [],
      stages: stagesRes.ok ? stagesRes.data : [],
      leads: leadsRes.data.map((r) => ({
        id: r.id,
        prospectName: r.prospect_name,
        mobileNumber: r.mobile_number ?? '',
        occupation: r.occupation ?? null,
        area: r.area ?? null,
        agentId: r.agent_id,
        doId: r.do_id,
        productId: r.product_id,
        stageId: r.stage_id,
        stageClassification:
          r.stage_classification === 'WON' || r.stage_classification === 'LOST'
            ? r.stage_classification
            : 'OPEN',
        leadSource: r.lead_source ?? 'Other',
        lostReason: r.lost_reason ?? null,
        premiumAmount: Number(r.premium_amount ?? 0) || 0,
        expectedPremium: Number(r.expected_premium ?? 0) || 0,
        policyIssuedAt: r.policy_issued_at,
        lastActivityAt: r.last_activity_at ?? r.created_at,
        createdAt: r.created_at,
      })),
      followUps: fuRes.ok
        ? fuRes.data.map((f) => ({
            id: f.id,
            agentId: f.agent_id,
            status: f.status,
            followUpDate: f.follow_up_date,
          }))
        : [],
      meetings: mtgRes.ok
        ? mtgRes.data.map((m) => ({
            id: m.id,
            agentId: m.agent_id,
            doId: m.do_id,
            status: m.status,
            requestedAt: m.requested_at,
          }))
        : [],
    };
  },
};
