import { useMemo } from 'react';
import type { NavSectionId, StatMetric } from '../types/common';
import type { AuthUser } from '../types/auth';
import type { AdminActivityCategory } from '../types/admin';
import { useAdminData } from '../hooks/useAdminData';
import { isLeadStale } from '../utils/istDate';
import { formatRelativeTime } from '../utils/validation';
import {
  ArrowRightIcon,
  InboxEmptyIcon,
  NavIcon,
} from '../components/Icons';
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';
import './DashboardPage.css';
import './AdminShared.css';
import './AdminOverview.css';

interface AdminDashboardPageProps {
  readonly user: AuthUser;
  readonly searchQuery: string;
  readonly onNavigate: (section: NavSectionId) => void;
}

const CATEGORY_ICON: Record<AdminActivityCategory, 'users' | 'user-check' | 'package' | 'layers' | 'settings'> = {
  do: 'users',
  agent: 'user-check',
  product: 'package',
  stage: 'layers',
  system: 'settings',
};

const CATEGORY_CLASS: Record<AdminActivityCategory, string> = {
  do: 'lead',
  agent: 'meeting',
  product: 'target',
  stage: 'report',
  system: 'lead',
};

interface QuickActionDef {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly icon: 'users' | 'user-check' | 'package' | 'layers' | 'settings';
  readonly target: NavSectionId;
  readonly accent: 'blue' | 'navy' | 'amber' | 'green';
}

const ADMIN_QUICK_ACTIONS: readonly QuickActionDef[] = [
  {
    id: 'qa-dos',
    title: 'Manage Development Officers',
    description: 'Add, edit, filter, or safely deactivate DOs',
    icon: 'users',
    target: 'admin-dos',
    accent: 'navy',
  },
  {
    id: 'qa-agents',
    title: 'Manage Agents',
    description: 'Assign agents to DOs and update profiles',
    icon: 'user-check',
    target: 'admin-agents',
    accent: 'blue',
  },
  {
    id: 'qa-products',
    title: 'Manage Products',
    description: 'Configure insurance products and status',
    icon: 'package',
    target: 'admin-products',
    accent: 'amber',
  },
  {
    id: 'qa-stages',
    title: 'Configure Lead Stages',
    description: 'Reorder pipeline steps and WON/LOST rules',
    icon: 'layers',
    target: 'admin-stages',
    accent: 'green',
  },
];

export function AdminDashboardPage({
  user,
  searchQuery,
  onNavigate,
}: AdminDashboardPageProps) {
  const { snapshot, isLoading } = useAdminData();

  const metrics = useMemo(() => {
    const totalDos = snapshot.developmentOfficers.length;
    const activeDos = snapshot.developmentOfficers.filter((d) => d.status === 'active').length;
    const totalAgents = snapshot.agents.length;
    const activeAgents = snapshot.agents.filter((a) => a.status === 'active').length;
    const totalProducts = snapshot.products.length;
    const activeProducts = snapshot.products.filter((p) => p.status === 'active').length;
    const activeStages = snapshot.leadStages.filter((s) => s.status === 'active').length;

    const wonStageIds = new Set(
      snapshot.leadStages
        .filter((s) => s.classification === 'WON')
        .map((s) => s.id)
    );
    const lostStageIds = new Set(
      snapshot.leadStages
        .filter((s) => s.classification === 'LOST')
        .map((s) => s.id)
    );

    const totalLeads = snapshot.sampleLeads.length;
    const policiesIssued = snapshot.sampleLeads.filter((l) => wonStageIds.has(l.stageId)).length;
    const lostLeads = snapshot.sampleLeads.filter((l) => lostStageIds.has(l.stageId)).length;
    const staleLeads = snapshot.sampleLeads.filter((l) =>
      isLeadStale(l.stageClassification, l.lastActivityAt)
    ).length;
    const openLeads = Math.max(0, totalLeads - policiesIssued - lostLeads);
    const conversionRate =
      totalLeads > 0 ? Math.round((policiesIssued / totalLeads) * 100) : 0;

    return {
      totalDos,
      activeDos,
      totalAgents,
      activeAgents,
      totalProducts,
      activeProducts,
      activeStages,
      totalLeads,
      policiesIssued,
      lostLeads,
      staleLeads,
      openLeads,
      conversionRate,
    };
  }, [snapshot]);

  const statCards: readonly { metric: StatMetric; onClick: () => void }[] = useMemo(
    () => [
      {
        metric: {
          id: 'kpi-dos',
          label: 'Total Development Officers',
          value: String(metrics.totalDos),
          change: `${metrics.activeDos} active`,
          trend: 'neutral',
          context: 'Click to manage DOs',
          icon: 'leads',
          accent: 'navy',
        },
        onClick: () => onNavigate('admin-dos'),
      },
      {
        metric: {
          id: 'kpi-agents',
          label: 'Total Agents',
          value: String(metrics.totalAgents),
          change: `${metrics.activeAgents} active`,
          trend: 'neutral',
          context: 'Click to manage agents',
          icon: 'qualified',
          accent: 'blue',
        },
        onClick: () => onNavigate('admin-agents'),
      },
      {
        metric: {
          id: 'kpi-leads',
          label: 'Total Leads',
          value: String(metrics.totalLeads),
          change: `${metrics.openLeads} open · ${metrics.staleLeads} stale`,
          trend: 'up',
          context: 'Click to filter & drill down',
          icon: 'meetings',
          accent: 'amber',
        },
        onClick: () => onNavigate('advanced-analytics'),
      },
      {
        metric: {
          id: 'kpi-policies',
          label: 'Total Policies Issued',
          value: String(metrics.policiesIssued),
          change: `${metrics.conversionRate}% rate`,
          trend: 'up',
          context: 'Click to view analytics',
          icon: 'targets',
          accent: 'green',
        },
        onClick: () => onNavigate('advanced-analytics'),
      },
    ],
    [metrics, onNavigate]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredActivities = useMemo(() => {
    if (!normalizedQuery) return snapshot.activities.slice(0, 6);
    return snapshot.activities.filter(
      (item) =>
        item.title.toLowerCase().includes(normalizedQuery) ||
        item.detail.toLowerCase().includes(normalizedQuery) ||
        item.category.toLowerCase().includes(normalizedQuery)
    );
  }, [snapshot.activities, normalizedQuery]);

  const filteredQuickActions = useMemo(() => {
    if (!normalizedQuery) return ADMIN_QUICK_ACTIONS;
    return ADMIN_QUICK_ACTIONS.filter(
      (action) =>
        action.title.toLowerCase().includes(normalizedQuery) ||
        action.description.toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery]);

  const quickSearchMatches = useMemo(() => {
    if (!normalizedQuery) return [];
    const results: { id: string; label: string; type: string; target: NavSectionId }[] = [];

    snapshot.developmentOfficers.forEach((d) => {
      if (d.fullName.toLowerCase().includes(normalizedQuery) || d.email.toLowerCase().includes(normalizedQuery)) {
        results.push({ id: d.id, label: d.fullName, type: 'Development Officer', target: 'admin-dos' });
      }
    });
    snapshot.agents.forEach((a) => {
      if (a.fullName.toLowerCase().includes(normalizedQuery) || a.email.toLowerCase().includes(normalizedQuery)) {
        results.push({ id: a.id, label: a.fullName, type: 'Agent', target: 'admin-agents' });
      }
    });
    snapshot.products.forEach((p) => {
      if (p.name.toLowerCase().includes(normalizedQuery) || p.description.toLowerCase().includes(normalizedQuery)) {
        results.push({ id: p.id, label: p.name, type: 'Product', target: 'admin-products' });
      }
    });
    snapshot.leadStages.forEach((s) => {
      if (s.name.toLowerCase().includes(normalizedQuery)) {
        results.push({ id: s.id, label: s.name, type: `Stage · ${s.classification}`, target: 'admin-stages' });
      }
    });

    return results.slice(0, 8);
  }, [snapshot, normalizedQuery]);

  const firstName = user.name.split(' ')[0] ?? user.name;

  if (isLoading) {
    return (
      <div className="admin-loading" role="status" aria-live="polite">
        <span className="admin-spinner" aria-hidden="true" />
        <span>Loading Master Admin workspace...</span>
      </div>
    );
  }

  return (
    <div className="dashboard">
      <section className="welcome-banner" aria-labelledby="welcome-banner-heading">
        <div className="welcome-banner__copy">
          <div className="welcome-banner__badges">
            <StatusBadge label="Master Admin" tone="primary" showIndicator />
            <span className="welcome-banner__phase">
              Live Supabase · RLS Protected
            </span>
          </div>

          <h2 id="welcome-banner-heading" className="welcome-banner__title">
            Welcome back, {firstName}
          </h2>

          <p className="welcome-banner__message">
            Manage Development Officers, Agents, Products, Lead Sources, Lead
            Pipeline Stages, Direct Team Targets, and Meeting Requests from a
            single Supabase-backed workspace.
          </p>
        </div>

        <div className="welcome-banner__actions">
          <button
            type="button"
            className="btn-primary"
            onClick={() => onNavigate('admin-dos')}
          >
            Manage DOs
            <ArrowRightIcon size={16} />
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onNavigate('admin-agents')}
          >
            Manage Agents
          </button>
        </div>
      </section>

      {normalizedQuery && (
        <section className="overview-search-results" aria-label="Search matches">
          <p className="overview-search-results__title">
            Quick matches for &ldquo;{searchQuery.trim()}&rdquo; ({quickSearchMatches.length})
          </p>
          {quickSearchMatches.length > 0 ? (
            <div className="overview-search-list">
              {quickSearchMatches.map((match) => (
                <button
                  key={match.id}
                  type="button"
                  className="overview-search-chip"
                  onClick={() => onNavigate(match.target)}
                >
                  <div>
                    <p className="overview-search-chip__name">{match.label}</p>
                    <p className="overview-search-chip__type">{match.type}</p>
                  </div>
                  <ArrowRightIcon size={14} />
                </button>
              ))}
            </div>
          ) : (
            <p className="admin-cell-sub">
              No DOs, agents, products, or stages match this search term.
            </p>
          )}
        </section>
      )}

      <section className="stats-section" aria-labelledby="stats-heading">
        <div className="section-head">
          <h2 id="stats-heading" className="section-head__title">
            Key Organization Metrics
          </h2>
          <p className="section-head__note">
            Live from Supabase · Click any card to open matching records
          </p>
        </div>

        <div className="stats-grid">
          {statCards.map(({ metric, onClick }) => (
            <StatCard key={metric.id} metric={metric} onClick={onClick} />
          ))}
        </div>
      </section>

      <div className="dashboard-grid">
        <section
          className="panel panel--activity"
          aria-labelledby="activity-heading"
        >
          <div className="panel__header">
            <div>
              <h2 id="activity-heading" className="panel__title">
                Recent Activities
              </h2>
              <p className="panel__subtitle">
                Updates from your Master Admin session
              </p>
            </div>
            <span className="panel__pill">Activity Log</span>
          </div>

          {filteredActivities.length > 0 ? (
            <ul className="activity-list" role="list">
              {filteredActivities.map((item) => (
                <li key={item.id} className="activity-item">
                  <span
                    className={`activity-item__icon activity-item__icon--${CATEGORY_CLASS[item.category]}`}
                    aria-hidden="true"
                  >
                    <NavIcon name={CATEGORY_ICON[item.category]} size={16} />
                  </span>
                  <div className="activity-item__body">
                    <div className="activity-item__top">
                      <p className="activity-item__title">{item.title}</p>
                      <span className="activity-item__time">
                        {formatRelativeTime(item.timestamp)}
                      </span>
                    </div>
                    <p className="activity-item__detail">{item.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-state">
              <span className="empty-state__icon" aria-hidden="true">
                <InboxEmptyIcon size={24} />
              </span>
              <p className="empty-state__title">No matching activities</p>
              <p className="empty-state__desc">
                Clear the header search box to view all recent admin activities.
              </p>
            </div>
          )}
        </section>

        <div className="dashboard-side">
          <section className="panel" aria-labelledby="system-overview-heading">
            <div className="panel__header">
              <div>
                <h2 id="system-overview-heading" className="panel__title">
                  System Overview
                </h2>
                <p className="panel__subtitle">
                  Active configuration &amp; sample pipeline snapshot
                </p>
              </div>
            </div>

            <div className="system-overview-grid">
              <div className="system-kv">
                <span className="system-kv__label">Active DOs</span>
                <span className="system-kv__value">
                  {metrics.activeDos} / {metrics.totalDos}
                </span>
                <span className="system-kv__meta">Team unit leads</span>
              </div>
              <div className="system-kv">
                <span className="system-kv__label">Active Agents</span>
                <span className="system-kv__value">
                  {metrics.activeAgents} / {metrics.totalAgents}
                </span>
                <span className="system-kv__meta">Field sales force</span>
              </div>
              <div className="system-kv">
                <span className="system-kv__label">Active Products</span>
                <span className="system-kv__value">
                  {metrics.activeProducts} / {metrics.totalProducts}
                </span>
                <span className="system-kv__meta">In catalog</span>
              </div>
              <div className="system-kv">
                <span className="system-kv__label">Pipeline Stages</span>
                <span className="system-kv__value">
                  {metrics.activeStages} / {snapshot.leadStages.length}
                </span>
                <span className="system-kv__meta">Active stages</span>
              </div>
            </div>

            <div className="pipeline-bars" aria-label="Sample lead distribution">
              <div className="pipeline-bar-row">
                <div className="pipeline-bar-row__top">
                  <span>Open Leads</span>
                  <strong>{metrics.openLeads}</strong>
                </div>
                <div className="pipeline-bar-track">
                  <div
                    className="pipeline-bar-fill"
                    style={{
                      width: `${metrics.totalLeads > 0 ? Math.round((metrics.openLeads / metrics.totalLeads) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>

              <div className="pipeline-bar-row">
                <div className="pipeline-bar-row__top">
                  <span>Policies Issued (WON)</span>
                  <strong>{metrics.policiesIssued}</strong>
                </div>
                <div className="pipeline-bar-track">
                  <div
                    className="pipeline-bar-fill pipeline-bar-fill--won"
                    style={{
                      width: `${metrics.totalLeads > 0 ? Math.round((metrics.policiesIssued / metrics.totalLeads) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>

              <div className="pipeline-bar-row">
                <div className="pipeline-bar-row__top">
                  <span>Lost Leads (LOST)</span>
                  <strong>{metrics.lostLeads}</strong>
                </div>
                <div className="pipeline-bar-track">
                  <div
                    className="pipeline-bar-fill pipeline-bar-fill--lost"
                    style={{
                      width: `${metrics.totalLeads > 0 ? Math.round((metrics.lostLeads / metrics.totalLeads) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </section>

          <section
            className="panel panel--actions"
            aria-labelledby="quick-actions-heading"
          >
            <div className="panel__header">
              <div>
                <h2 id="quick-actions-heading" className="panel__title">
                  Quick Actions
                </h2>
                <p className="panel__subtitle">
                  Jump directly to Master Admin modules
                </p>
              </div>
            </div>

            {filteredQuickActions.length > 0 ? (
              <ul className="actions-grid" role="list">
                {filteredQuickActions.map((action) => (
                  <li key={action.id}>
                    <button
                      type="button"
                      className="action-tile"
                      onClick={() => onNavigate(action.target)}
                    >
                      <span
                        className={`action-tile__icon action-tile__icon--${action.accent}`}
                        aria-hidden="true"
                      >
                        <NavIcon name={action.icon} size={18} />
                      </span>
                      <span className="action-tile__copy">
                        <span className="action-tile__title">
                          {action.title}
                        </span>
                        <span className="action-tile__desc">
                          {action.description}
                        </span>
                      </span>
                      <span className="action-tile__arrow" aria-hidden="true">
                        <ArrowRightIcon size={15} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="empty-state empty-state--compact">
                <p className="empty-state__title">No matching actions</p>
                <p className="empty-state__desc">
                  No quick action matches &ldquo;{searchQuery}&rdquo;.
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
