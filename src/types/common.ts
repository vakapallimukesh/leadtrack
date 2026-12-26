export interface AppMetadata {
  readonly name: string;
  readonly subtitle: string;
  readonly projectLabel: string;
  readonly phaseLabel: string;
  readonly welcomeTitle: string;
  readonly welcomeMessage: string;
}

export type HighlightIconName = 'layers' | 'calendar' | 'chart';

export interface PhaseHighlight {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly phaseTag: string;
  readonly icon: HighlightIconName;
}

export interface StackBadge {
  readonly id: string;
  readonly label: string;
}

export type NavSectionId =
  | 'overview'
  | 'dashboard'
  | 'leads'
  | 'meetings'
  | 'targets'
  | 'reports'
  | 'settings'
  | 'admin-dos'
  | 'admin-agents'
  | 'admin-products'
  | 'admin-stages'
  | 'admin-lead-sources'
  | 'admin-targets'
  | 'admin-meetings'
  | 'do-agents'
  | 'do-targets'
  | 'do-meetings'
  | 'do-reports'
  | 'agent-leads'
  | 'agent-add-lead'
  | 'agent-pipeline'
  | 'agent-follow-ups'
  | 'agent-meetings'
  | 'agent-performance'
  | 'agent-profile'
  | 'notifications'
  | 'notification-settings'
  | 'lead-assignments'
  | 'advanced-analytics';

export type NavIconName =
  | 'home'
  | 'dashboard'
  | 'leads'
  | 'meetings'
  | 'targets'
  | 'reports'
  | 'settings'
  | 'logout'
  | 'users'
  | 'user-check'
  | 'package'
  | 'layers';

export interface NavItem {
  readonly id: NavSectionId;
  readonly label: string;
  readonly description: string;
  readonly icon: NavIconName;
  readonly badge?: string;
  readonly group: 'main' | 'workspace';
}

export type StatTrendDirection = 'up' | 'down' | 'neutral';
export type StatAccentTone = 'blue' | 'navy' | 'green' | 'amber';

export interface StatMetric {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly change: string;
  readonly trend: StatTrendDirection;
  readonly context: string;
  readonly icon: 'leads' | 'qualified' | 'meetings' | 'targets';
  readonly accent: StatAccentTone;
}

export interface ActivityItem {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly timestamp: string;
  readonly category: 'lead' | 'meeting' | 'target' | 'report';
}

export interface QuickActionItem {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly icon: 'plus-user' | 'calendar-plus' | 'target' | 'report';
  readonly targetSection: NavSectionId;
  readonly accent: StatAccentTone;
}

export interface NotificationItem {
  readonly id: string;
  readonly title: string;
  readonly message: string;
  readonly time: string;
  readonly unread: boolean;
}

export interface SectionPlaceholderInfo {
  readonly id: Exclude<
    NavSectionId,
    | 'overview'
    | 'dashboard'
    | 'admin-dos'
    | 'admin-agents'
    | 'admin-products'
    | 'admin-stages'
    | 'admin-lead-sources'
    | 'admin-targets'
    | 'admin-meetings'
    | 'do-agents'
    | 'do-targets'
    | 'do-meetings'
    | 'do-reports'
    | 'agent-leads'
    | 'agent-add-lead'
    | 'agent-pipeline'
    | 'agent-follow-ups'
    | 'agent-meetings'
    | 'agent-performance'
    | 'agent-profile'
    | 'notifications'
    | 'notification-settings'
    | 'lead-assignments'
    | 'advanced-analytics'
  >;
  readonly title: string;
  readonly heading: string;
  readonly description: string;
  readonly plannedPhase: string;
  readonly icon: NavIconName;
  readonly plannedFeatures: readonly string[];
}
