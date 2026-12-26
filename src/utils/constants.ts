import type {
  ActivityItem,
  AppMetadata,
  NavItem,
  NavSectionId,
  NotificationItem,
  PhaseHighlight,
  QuickActionItem,
  SectionPlaceholderInfo,
  StackBadge,
  StatMetric,
} from '../types/common';

export const APP_METADATA: AppMetadata = {
  name: 'LeadTrack',
  subtitle: 'Smart Lead Management System',
  projectLabel: 'Bluconn Internship · Round 2',
  phaseLabel: 'Phase 4 · Master Admin',
  welcomeTitle: 'Welcome to LeadTrack',
  welcomeMessage:
    'Your workspace foundation is ready. Built with React, TypeScript in strict mode, and Vite, this starter application establishes a clean, scalable architecture designed to grow smoothly across upcoming development phases.',
};

export const STACK_BADGES: readonly StackBadge[] = [
  { id: 'react', label: 'React 19' },
  { id: 'typescript', label: 'TypeScript (Strict)' },
  { id: 'vite', label: 'Vite' },
  { id: 'css', label: 'Modular CSS' },
];

export const PLANNED_HIGHLIGHTS: readonly PhaseHighlight[] = [
  {
    id: 'lead-organization',
    title: 'Lead Organization',
    description:
      'A structured foundation prepared to track inquiries, contact records, and follow-up progress in a single workspace.',
    phaseTag: 'Upcoming phase',
    icon: 'layers',
  },
  {
    id: 'scheduling-targets',
    title: 'Scheduling & Targets',
    description:
      'Designed to support clear milestone tracking, meeting workflows, and timely follow-up planning as features roll out.',
    phaseTag: 'Upcoming phase',
    icon: 'calendar',
  },
  {
    id: 'team-insights',
    title: 'Clear Overview',
    description:
      'Organized around reusable components and strict typing so summaries and views remain reliable and easy to maintain.',
    phaseTag: 'Upcoming phase',
    icon: 'chart',
  },
];

export const MASTER_ADMIN_NAV_ITEMS: readonly NavItem[] = [
  {
    id: 'dashboard',
    label: 'Overview',
    description: 'Master Admin KPIs, system overview, and recent activities',
    icon: 'dashboard',
    group: 'main',
  },
  {
    id: 'admin-dos',
    label: 'Manage DOs',
    description: 'Add, edit, filter, and manage Development Officers',
    icon: 'users',
    group: 'main',
  },
  {
    id: 'admin-agents',
    label: 'Manage Agents',
    description: 'Create agents and move them between DOs or Master Admin',
    icon: 'user-check',
    group: 'main',
  },
  {
    id: 'admin-products',
    label: 'Products',
    description: 'Maintain insurance products and availability status',
    icon: 'package',
    group: 'main',
  },
  {
    id: 'admin-stages',
    label: 'Lead Stages',
    description: 'Configure ordered pipeline stages and WON/LOST rules',
    icon: 'layers',
    group: 'main',
  },
  {
    id: 'admin-lead-sources',
    label: 'Lead Sources',
    description: 'Add, rename, activate, or deactivate lead sources',
    icon: 'package',
    group: 'main',
  },
  {
    id: 'admin-targets',
    label: 'Direct Team Targets',
    description: 'Set monthly targets and track actuals for Master Admin direct agents',
    icon: 'targets',
    group: 'main',
  },
  {
    id: 'admin-meetings',
    label: 'Meeting Requests',
    description: 'View and respond to meeting requests across the organization',
    icon: 'meetings',
    group: 'main',
  },
  {
    id: 'lead-assignments',
    label: 'Lead Assignments',
    description: 'Assign and reassign leads with full audit history',
    icon: 'users',
    group: 'main',
  },
  {
    id: 'advanced-analytics',
    label: 'Analytics',
    description: 'Cross-team conversion, premium trends, and breakdowns',
    icon: 'reports',
    group: 'workspace',
  },
  {
    id: 'notifications',
    label: 'Notifications',
    description: 'Centralized role-based notification center',
    icon: 'meetings',
    group: 'workspace',
  },
  {
    id: 'settings',
    label: 'Settings',
    description: 'Workspace details, sample data reset, and security notice',
    icon: 'settings',
    group: 'workspace',
  },
];

export const DO_NAV_ITEMS: readonly NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    description: 'Live team summary, monthly premium, and meeting requests',
    icon: 'dashboard',
    group: 'main',
  },
  {
    id: 'do-agents',
    label: 'My Agents',
    description: 'Manage agents assigned to your DO unit via Supabase',
    icon: 'user-check',
    group: 'main',
  },
  {
    id: 'do-targets',
    label: 'Monthly Targets',
    description: 'Set and track IST monthly KPI targets per agent',
    icon: 'targets',
    group: 'main',
  },
  {
    id: 'do-meetings',
    label: 'Meeting Requests',
    description: 'Accept, reschedule, decline, or complete meeting requests',
    icon: 'meetings',
    group: 'main',
  },
  {
    id: 'do-reports',
    label: 'Reports',
    description: 'Agent-wise performance analytics from live database records',
    icon: 'reports',
    group: 'workspace',
  },
  {
    id: 'lead-assignments',
    label: 'Lead Assignments',
    description: 'Reassign leads within your DO unit with history',
    icon: 'users',
    group: 'main',
  },
  {
    id: 'advanced-analytics',
    label: 'Analytics',
    description: 'Team conversion, lead sources, and completion rates',
    icon: 'reports',
    group: 'workspace',
  },
  {
    id: 'notifications',
    label: 'Notifications',
    description: 'Meeting requests, target alerts, and team notices',
    icon: 'meetings',
    group: 'workspace',
  },
  {
    id: 'overview',
    label: 'Project Overview',
    description: 'Phase 1 welcome screen and project foundation',
    icon: 'home',
    group: 'workspace',
  },
];

export const AGENT_NAV_ITEMS: readonly NavItem[] = [
  {
    id: 'dashboard',
    label: 'Overview',
    description: 'Agent dashboard KPIs, follow-ups, and pipeline overview',
    icon: 'dashboard',
    group: 'main',
  },
  {
    id: 'agent-leads',
    label: 'My Leads',
    description: 'View, search, filter, and manage your customer leads',
    icon: 'leads',
    group: 'main',
  },
  {
    id: 'agent-add-lead',
    label: 'Add Customer',
    description: 'Create a new customer lead with duplicate detection',
    icon: 'user-check',
    group: 'main',
  },
  {
    id: 'agent-pipeline',
    label: 'Lead Pipeline',
    description: 'Kanban board and stage management across Phase 4 stages',
    icon: 'layers',
    group: 'main',
  },
  {
    id: 'agent-follow-ups',
    label: 'Follow-ups',
    description: 'Today, upcoming, and overdue IST follow-up reminders',
    icon: 'meetings',
    group: 'main',
  },
  {
    id: 'agent-meetings',
    label: 'Meeting Requests',
    description: 'Request and track meetings with your DO or Master Admin',
    icon: 'meetings',
    group: 'main',
  },
  {
    id: 'agent-performance',
    label: 'Performance',
    description: 'Monthly sales metrics and DO target achievement',
    icon: 'targets',
    group: 'workspace',
  },
  {
    id: 'agent-profile',
    label: 'My Profile',
    description: 'View account details and update contact information',
    icon: 'settings',
    group: 'workspace',
  },
  {
    id: 'notifications',
    label: 'Notifications',
    description: 'Follow-up reminders, meeting updates, and alerts',
    icon: 'meetings',
    group: 'workspace',
  },
];

export const NAV_ITEMS: readonly NavItem[] = [
  {
    id: 'overview',
    label: 'Overview',
    description: 'Phase 1 welcome screen and project foundation',
    icon: 'home',
    group: 'main',
  },
  {
    id: 'dashboard',
    label: 'Dashboard',
    description: 'CRM workspace summary and quick actions',
    icon: 'dashboard',
    group: 'main',
  },
  {
    id: 'leads',
    label: 'Leads',
    description: 'Manage prospects, status, and follow-ups',
    icon: 'leads',
    badge: 'Soon',
    group: 'main',
  },
  {
    id: 'meetings',
    label: 'Meetings',
    description: 'Plan client calls and scheduled appointments',
    icon: 'meetings',
    group: 'main',
  },
  {
    id: 'targets',
    label: 'Targets',
    description: 'Track monthly goals and team milestones',
    icon: 'targets',
    group: 'main',
  },
  {
    id: 'reports',
    label: 'Reports',
    description: 'Conversion summaries and performance views',
    icon: 'reports',
    group: 'workspace',
  },
  {
    id: 'settings',
    label: 'Settings',
    description: 'Workspace preferences and appearance',
    icon: 'settings',
    group: 'workspace',
  },
];

export const ILLUSTRATIVE_STATS: readonly StatMetric[] = [
  {
    id: 'total-leads',
    label: 'Total Leads',
    value: '1,248',
    change: '+12.4%',
    trend: 'up',
    context: 'Illustrative · vs last month',
    icon: 'leads',
    accent: 'blue',
  },
  {
    id: 'qualified-leads',
    label: 'Qualified Leads',
    value: '342',
    change: '+8.1%',
    trend: 'up',
    context: 'Illustrative · active pipeline',
    icon: 'qualified',
    accent: 'green',
  },
  {
    id: 'scheduled-meetings',
    label: 'Meetings Scheduled',
    value: '28',
    change: '0 live',
    trend: 'neutral',
    context: 'Illustrative · this week',
    icon: 'meetings',
    accent: 'navy',
  },
  {
    id: 'monthly-target',
    label: 'Monthly Target',
    value: '74%',
    change: '+5.2%',
    trend: 'up',
    context: 'Illustrative · sample goal pace',
    icon: 'targets',
    accent: 'amber',
  },
];

export const ILLUSTRATIVE_ACTIVITY: readonly ActivityItem[] = [
  {
    id: 'act-1',
    title: 'Sample inquiry added to pipeline',
    detail: 'Placeholder entry · Prospect record awaiting review',
    timestamp: '10 mins ago',
    category: 'lead',
  },
  {
    id: 'act-2',
    title: 'Follow-up call slot drafted',
    detail: 'Placeholder entry · Discovery meeting reminder template',
    timestamp: '1 hour ago',
    category: 'meeting',
  },
  {
    id: 'act-3',
    title: 'Monthly target checkpoint updated',
    detail: 'Placeholder entry · 74% illustrative benchmark logged',
    timestamp: 'Yesterday',
    category: 'target',
  },
  {
    id: 'act-4',
    title: 'Weekly summary format prepared',
    detail: 'Placeholder entry · Report layout ready for data wiring',
    timestamp: '2 days ago',
    category: 'report',
  },
];

export const QUICK_ACTIONS: readonly QuickActionItem[] = [
  {
    id: 'add-lead',
    title: 'Add New Lead',
    description: 'Open Leads module placeholder',
    icon: 'plus-user',
    targetSection: 'leads',
    accent: 'blue',
  },
  {
    id: 'schedule-meeting',
    title: 'Schedule Meeting',
    description: 'Open Meetings module placeholder',
    icon: 'calendar-plus',
    targetSection: 'meetings',
    accent: 'navy',
  },
  {
    id: 'review-targets',
    title: 'Review Targets',
    description: 'Open Targets module placeholder',
    icon: 'target',
    targetSection: 'targets',
    accent: 'amber',
  },
  {
    id: 'view-reports',
    title: 'View Reports',
    description: 'Open Reports module placeholder',
    icon: 'report',
    targetSection: 'reports',
    accent: 'green',
  },
];

export const SAMPLE_NOTIFICATIONS: readonly NotificationItem[] = [
  {
    id: 'notif-1',
    title: 'Phase 2 UI Ready',
    message: 'Sidebar, header, stat cards, and responsive drawer are active.',
    time: 'Just now',
    unread: true,
  },
  {
    id: 'notif-2',
    title: 'Illustrative Preview Mode',
    message: 'All dashboard metrics are sample placeholders — no database connected.',
    time: 'Today',
    unread: true,
  },
  {
    id: 'notif-3',
    title: 'Phase 1 Preserved',
    message: 'Visit Overview in the sidebar anytime to view the original welcome page.',
    time: 'Today',
    unread: false,
  },
];

export const SECTION_PLACEHOLDERS: Readonly<
  Record<
    Exclude<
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
    >,
    SectionPlaceholderInfo
  >
> = {
  leads: {
    id: 'leads',
    title: 'Leads',
    heading: 'Lead management is coming in a future phase',
    description:
      'No customer records or backend database are connected yet. This workspace is prepared for searchable lead tables, status tracking, and follow-up histories.',
    plannedPhase: 'Planned · Future Phase',
    icon: 'leads',
    plannedFeatures: [
      'Filterable prospect directory with status stages',
      'Lead creation, assignment, and follow-up notes',
      'Supabase database integration in a later phase',
    ],
  },
  meetings: {
    id: 'meetings',
    title: 'Meetings',
    heading: 'No meetings scheduled yet',
    description:
      'Meeting scheduling and reminders will be added in an upcoming phase. You can preview the navigation and layout structure here today.',
    plannedPhase: 'Planned · Future Phase',
    icon: 'meetings',
    plannedFeatures: [
      'Upcoming client call agenda and calendar list',
      'Follow-up reminders linked to leads',
      'Status updates for completed and rescheduled calls',
    ],
  },
  targets: {
    id: 'targets',
    title: 'Targets',
    heading: 'Target tracking is not connected yet',
    description:
      'Goal configuration and live progress charts will be wired once real data models are introduced in future phases.',
    plannedPhase: 'Planned · Future Phase',
    icon: 'targets',
    plannedFeatures: [
      'Monthly and quarterly performance targets',
      'Visual progress indicators by category',
      'Milestone comparisons against historical periods',
    ],
  },
  reports: {
    id: 'reports',
    title: 'Reports',
    heading: 'Reports will appear once live data is available',
    description:
      'No live analytics are generated during Phase 2. This section will host clear conversion summaries and exportable performance reports later.',
    plannedPhase: 'Planned · Future Phase',
    icon: 'reports',
    plannedFeatures: [
      'Pipeline conversion and response-time breakdowns',
      'Period-over-period comparison summaries',
      'Clean printable and CSV export views',
    ],
  },
  settings: {
    id: 'settings',
    title: 'Settings',
    heading: 'Workspace settings preview',
    description:
      'Account preferences, notification controls, and authentication settings are intentionally disabled during Phase 2 UI setup.',
    plannedPhase: 'Planned · Future Phase',
    icon: 'settings',
    plannedFeatures: [
      'Profile and workspace configuration',
      'Notification and digest preferences',
      'Role and authentication controls in a later phase',
    ],
  },
};

export const DEMO_USER = {
  name: 'Alex Morgan',
  role: 'Demo Workspace · Preview',
  initials: 'AM',
} as const;
