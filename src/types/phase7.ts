export const NOTIFICATION_CATEGORIES = [
  'SYSTEM',
  'LEAD',
  'FOLLOW_UP',
  'MEETING',
  'TARGET',
  'PERFORMANCE',
  'ACCOUNT',
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export interface AppNotification {
  readonly id: string;
  readonly recipientId: string;
  readonly title: string;
  readonly message: string;
  readonly notificationType: NotificationCategory;
  readonly relatedRecordId: string | null;
  readonly isRead: boolean;
  readonly readAt: string | null;
  readonly createdAt: string;
}

export interface NotificationPreferences {
  readonly userId: string;
  readonly followUpReminders: boolean;
  readonly meetingNotifications: boolean;
  readonly leadUpdates: boolean;
  readonly targetNotifications: boolean;
  readonly systemNotifications: boolean;
  readonly emailEnabled: boolean;
  readonly updatedAt: string | null;
}

export interface LeadAssignmentHistoryEntry {
  readonly id: string;
  readonly leadId: string;
  readonly previousAgentId: string | null;
  readonly newAgentId: string;
  readonly previousDoId: string | null;
  readonly newDoId: string;
  readonly assignedBy: string;
  readonly reason: string | null;
  readonly createdAt: string;
}

export interface AssignableProfile {
  readonly id: string;
  readonly fullName: string;
  readonly email: string;
  readonly role: 'master_admin' | 'development_officer' | 'agent';
  readonly assignedDoId: string | null;
  readonly status: 'active' | 'inactive';
}

export interface AssignableLead {
  readonly id: string;
  readonly prospectName: string;
  readonly mobileNumber: string;
  readonly occupation: string | null;
  readonly area: string | null;
  readonly agentId: string;
  readonly doId: string;
  readonly productId: string | null;
  readonly stageId: string | null;
  readonly stageClassification: 'OPEN' | 'WON' | 'LOST';
  readonly leadSource: string;
  readonly lostReason: string | null;
  readonly premiumAmount: number;
  readonly expectedPremium: number;
  readonly policyIssuedAt: string | null;
  readonly lastActivityAt: string;
  readonly createdAt: string;
}

export interface AnalyticsFilterState {
  readonly dateFrom: string; // YYYY-MM-DD or ''
  readonly dateTo: string;   // YYYY-MM-DD or ''
  readonly month: string;    // 'all' or '01'..'12'
  readonly year: string;     // 'all' or 'YYYY'
  readonly agentId: string;  // 'all' or uuid
  readonly doId: string;     // 'all' or uuid
  readonly productId: string;// 'all' or uuid
  readonly stageId: string;  // 'all' or uuid
  readonly source: string;   // 'all' or source name
  readonly area: string;     // 'all' or area string
  readonly staleOnly: boolean;
}

export interface AnalyticsMonthlyRow {
  readonly monthKey: string; // YYYY-MM
  readonly leadsCreated: number;
  readonly policiesIssued: number;
  readonly conversionPct: number;
  readonly premiumAmount: number;
}

export interface AnalyticsGroupRow {
  readonly id: string;
  readonly name: string;
  readonly leadsCount: number;
  readonly policiesCount: number;
  readonly conversionPct: number;
  readonly premiumAmount: number;
}

export interface AnalyticsBreakdownRow {
  readonly label: string;
  readonly count: number;
  readonly pct: number;
}

export interface AdvancedAnalyticsSnapshot {
  readonly isConfigured: boolean;
  readonly error: string | null;
  readonly profiles: readonly AssignableProfile[];
  readonly products: readonly { id: string; name: string }[];
  readonly stages: readonly { id: string; name: string; classification: string }[];
  readonly leads: readonly AssignableLead[];
  readonly followUps: readonly { id: string; agentId: string; status: string; followUpDate: string }[];
  readonly meetings: readonly { id: string; agentId: string; doId: string; status: string; requestedAt: string }[];
}

export interface Phase7Result<T> {
  readonly ok: boolean;
  readonly data?: T;
  readonly message?: string;
  readonly error?: string;
}
