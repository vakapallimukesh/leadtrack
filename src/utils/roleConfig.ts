import type {
  ActivityItem,
  QuickActionItem,
  StatMetric,
} from '../types/common';
import type { UserRole } from '../types/auth';

export interface RoleDashboardConfig {
  readonly role: UserRole;
  readonly roleLabel: string;
  readonly shortLabel: string;
  readonly dashboardPath: string;
  readonly headerTitle: string;
  readonly headerSubtitle: string;
  readonly welcomeSubtitle: string;
  readonly statsHeading: string;
  readonly emptyPanelTitle: string;
  readonly emptyPanelSubtitle: string;
  readonly emptyStateTitle: string;
  readonly emptyStateDesc: string;
  readonly stats: readonly StatMetric[];
  readonly activity: readonly ActivityItem[];
  readonly quickActions: readonly QuickActionItem[];
}

export const ROLE_DASHBOARD_PATHS: Readonly<Record<UserRole, string>> = {
  master_admin: '/admin/dashboard',
  development_officer: '/do/dashboard',
  agent: '/agent/dashboard',
};

export const ROLE_LABELS: Readonly<Record<UserRole, string>> = {
  master_admin: 'Master Admin',
  development_officer: 'Development Officer (DO)',
  agent: 'Agent',
};

export const ROLE_DASHBOARD_CONFIGS: Readonly<
  Record<UserRole, RoleDashboardConfig>
> = {
  master_admin: {
    role: 'master_admin',
    roleLabel: 'Master Admin',
    shortLabel: 'Admin',
    dashboardPath: '/admin/dashboard',
    headerTitle: 'Master Admin Dashboard',
    headerSubtitle: 'Organization-wide CRM preview and team oversight',
    welcomeSubtitle:
      'Preview organization metrics, Development Officer coverage, and overall lead pipeline health. All figures below are clearly marked illustrative placeholders until Supabase is connected.',
    statsHeading: 'Organization Overview',
    emptyPanelTitle: 'System Approvals',
    emptyPanelSubtitle: 'Pending administrative items',
    emptyStateTitle: 'No live approvals connected',
    emptyStateDesc:
      'Account approvals, role provisioning, and audit logs will connect to Supabase policies in a future phase.',
    stats: [
      {
        id: 'admin-dos',
        label: 'Development Officers',
        value: '18',
        change: '+2',
        trend: 'up',
        context: 'Illustrative · active units',
        icon: 'leads',
        accent: 'navy',
      },
      {
        id: 'admin-agents',
        label: 'Active Agents',
        value: '146',
        change: '+6.5%',
        trend: 'up',
        context: 'Illustrative · across regions',
        icon: 'qualified',
        accent: 'blue',
      },
      {
        id: 'admin-leads',
        label: 'Organization Leads',
        value: '4,820',
        change: '+14.2%',
        trend: 'up',
        context: 'Illustrative · total pipeline',
        icon: 'meetings',
        accent: 'green',
      },
      {
        id: 'admin-target',
        label: 'Overall Target Pace',
        value: '81%',
        change: '+4.8%',
        trend: 'up',
        context: 'Illustrative · monthly benchmark',
        icon: 'targets',
        accent: 'amber',
      },
    ],
    activity: [
      {
        id: 'adm-act-1',
        title: 'Monthly unit summary layout reviewed',
        detail: 'Placeholder entry · Consolidated report format prepared',
        timestamp: '15 mins ago',
        category: 'report',
      },
      {
        id: 'adm-act-2',
        title: 'Regional target template updated',
        detail: 'Placeholder entry · 81% illustrative benchmark tracked',
        timestamp: '2 hours ago',
        category: 'target',
      },
      {
        id: 'adm-act-3',
        title: 'New Development Officer roster previewed',
        detail: 'Placeholder entry · Pending real backend provisioning',
        timestamp: 'Yesterday',
        category: 'lead',
      },
      {
        id: 'adm-act-4',
        title: 'Leadership review slot drafted',
        detail: 'Placeholder entry · Quarterly planning meeting placeholder',
        timestamp: '2 days ago',
        category: 'meeting',
      },
    ],
    quickActions: [
      {
        id: 'adm-leads',
        title: 'Review Lead Pipeline',
        description: 'Open Leads module placeholder',
        icon: 'plus-user',
        targetSection: 'leads',
        accent: 'blue',
      },
      {
        id: 'adm-meetings',
        title: 'Schedule Unit Sync',
        description: 'Open Meetings module placeholder',
        icon: 'calendar-plus',
        targetSection: 'meetings',
        accent: 'navy',
      },
      {
        id: 'adm-targets',
        title: 'Configure Targets',
        description: 'Open Targets module placeholder',
        icon: 'target',
        targetSection: 'targets',
        accent: 'amber',
      },
      {
        id: 'adm-reports',
        title: 'Executive Reports',
        description: 'Open Reports module placeholder',
        icon: 'report',
        targetSection: 'reports',
        accent: 'green',
      },
    ],
  },

  development_officer: {
    role: 'development_officer',
    roleLabel: 'Development Officer (DO)',
    shortLabel: 'DO',
    dashboardPath: '/do/dashboard',
    headerTitle: 'Development Officer Dashboard',
    headerSubtitle: 'Branch team coordination, reviews, and lead targets',
    welcomeSubtitle:
      'Monitor your assigned agents, unit lead progression, and review schedules. All values shown are illustrative placeholders for Phase 3 UI testing.',
    statsHeading: 'Unit Summary',
    emptyPanelTitle: 'Upcoming Agent Reviews',
    emptyPanelSubtitle: '1:1 review schedule status',
    emptyStateTitle: 'No live reviews scheduled',
    emptyStateDesc:
      'Agent coaching sessions and calendar reminders will be connected once backend scheduling is implemented in a later phase.',
    stats: [
      {
        id: 'do-agents',
        label: 'Assigned Agents',
        value: '24',
        change: 'Active',
        trend: 'neutral',
        context: 'Illustrative · unit roster',
        icon: 'leads',
        accent: 'navy',
      },
      {
        id: 'do-leads',
        label: 'Unit Leads',
        value: '684',
        change: '+9.4%',
        trend: 'up',
        context: 'Illustrative · this month',
        icon: 'qualified',
        accent: 'blue',
      },
      {
        id: 'do-meetings',
        label: 'Team Reviews',
        value: '12',
        change: '0 live',
        trend: 'neutral',
        context: 'Illustrative · planned slots',
        icon: 'meetings',
        accent: 'green',
      },
      {
        id: 'do-target',
        label: 'Unit Target Pace',
        value: '76%',
        change: '+3.1%',
        trend: 'up',
        context: 'Illustrative · sample goal pace',
        icon: 'targets',
        accent: 'amber',
      },
    ],
    activity: [
      {
        id: 'do-act-1',
        title: 'Unit lead distribution draft ready',
        detail: 'Placeholder entry · Balanced sample assignment queue',
        timestamp: '25 mins ago',
        category: 'lead',
      },
      {
        id: 'do-act-2',
        title: 'Weekly agent check-in template created',
        detail: 'Placeholder entry · Coaching agenda awaiting data link',
        timestamp: '3 hours ago',
        category: 'meeting',
      },
      {
        id: 'do-act-3',
        title: 'Branch target checkpoint noted',
        detail: 'Placeholder entry · 76% illustrative benchmark logged',
        timestamp: 'Yesterday',
        category: 'target',
      },
      {
        id: 'do-act-4',
        title: 'Unit performance snapshot formatted',
        detail: 'Placeholder entry · Ready for future live reports',
        timestamp: '3 days ago',
        category: 'report',
      },
    ],
    quickActions: [
      {
        id: 'do-act-leads',
        title: 'View Unit Leads',
        description: 'Open Leads module placeholder',
        icon: 'plus-user',
        targetSection: 'leads',
        accent: 'blue',
      },
      {
        id: 'do-act-meetings',
        title: 'Schedule Review',
        description: 'Open Meetings module placeholder',
        icon: 'calendar-plus',
        targetSection: 'meetings',
        accent: 'navy',
      },
      {
        id: 'do-act-targets',
        title: 'Track Unit Targets',
        description: 'Open Targets module placeholder',
        icon: 'target',
        targetSection: 'targets',
        accent: 'amber',
      },
      {
        id: 'do-act-reports',
        title: 'Unit Reports',
        description: 'Open Reports module placeholder',
        icon: 'report',
        targetSection: 'reports',
        accent: 'green',
      },
    ],
  },

  agent: {
    role: 'agent',
    roleLabel: 'Agent',
    shortLabel: 'Agent',
    dashboardPath: '/agent/dashboard',
    headerTitle: 'Agent Dashboard',
    headerSubtitle: 'Personal leads, daily follow-ups, and target progress',
    welcomeSubtitle:
      'Keep track of your assigned prospects, follow-up agenda, and monthly goal progress. Figures shown below are illustrative placeholders for UI testing.',
    statsHeading: 'My Performance Summary',
    emptyPanelTitle: 'Upcoming Client Calls',
    emptyPanelSubtitle: 'Follow-up schedule status',
    emptyStateTitle: 'No live follow-ups connected',
    emptyStateDesc:
      'Client calls and automated follow-up reminders will appear here once lead management and Supabase storage are added in later phases.',
    stats: [
      {
        id: 'agent-leads',
        label: 'My Assigned Leads',
        value: '48',
        change: '+5',
        trend: 'up',
        context: 'Illustrative · active list',
        icon: 'leads',
        accent: 'blue',
      },
      {
        id: 'agent-qualified',
        label: 'Qualified Prospects',
        value: '16',
        change: '+2',
        trend: 'up',
        context: 'Illustrative · ready to follow up',
        icon: 'qualified',
        accent: 'green',
      },
      {
        id: 'agent-followups',
        label: 'Follow-ups Today',
        value: '4',
        change: '0 live',
        trend: 'neutral',
        context: 'Illustrative · sample agenda',
        icon: 'meetings',
        accent: 'navy',
      },
      {
        id: 'agent-target',
        label: 'Personal Target',
        value: '68%',
        change: '+6.0%',
        trend: 'up',
        context: 'Illustrative · monthly goal',
        icon: 'targets',
        accent: 'amber',
      },
    ],
    activity: [
      {
        id: 'ag-act-1',
        title: 'Sample prospect note prepared',
        detail: 'Placeholder entry · Follow-up reminder card preview',
        timestamp: '12 mins ago',
        category: 'lead',
      },
      {
        id: 'ag-act-2',
        title: 'Discovery call slot drafted',
        detail: 'Placeholder entry · Afternoon call checklist template',
        timestamp: '1 hour ago',
        category: 'meeting',
      },
      {
        id: 'ag-act-3',
        title: 'Personal milestone updated',
        detail: 'Placeholder entry · 68% illustrative monthly goal pace',
        timestamp: 'Yesterday',
        category: 'target',
      },
      {
        id: 'ag-act-4',
        title: 'Weekly activity digest formatted',
        detail: 'Placeholder entry · Personal summary layout preview',
        timestamp: '2 days ago',
        category: 'report',
      },
    ],
    quickActions: [
      {
        id: 'ag-act-leads',
        title: 'Add New Lead',
        description: 'Open Leads module placeholder',
        icon: 'plus-user',
        targetSection: 'leads',
        accent: 'blue',
      },
      {
        id: 'ag-act-meetings',
        title: 'Book Follow-up',
        description: 'Open Meetings module placeholder',
        icon: 'calendar-plus',
        targetSection: 'meetings',
        accent: 'navy',
      },
      {
        id: 'ag-act-targets',
        title: 'Check My Targets',
        description: 'Open Targets module placeholder',
        icon: 'target',
        targetSection: 'targets',
        accent: 'amber',
      },
      {
        id: 'ag-act-reports',
        title: 'My Summary',
        description: 'Open Reports module placeholder',
        icon: 'report',
        targetSection: 'reports',
        accent: 'green',
      },
    ],
  },
};
