import { useMemo } from 'react';
import type { NavSectionId, StatMetric } from '../types/common';
import type { AuthUser } from '../types/auth';
import { useAgentData } from '../hooks/useAgentData';
import {
  formatInrCurrency,
  formatIstDate,
  formatIstDateTime,
  formatIstMonthLabel,
  formatTime12h,
  getFollowUpBucket,
  getRecentIstMonthOptions,
} from '../utils/istDate';
import {
  AlertCircleIcon,
  ArrowRightIcon,
  InboxEmptyIcon,
  NavIcon,
  RefreshIcon,
} from '../components/Icons';
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';
import './DashboardPage.css';
import './AdminShared.css';
import './AgentDashboard.css';

interface AgentDashboardPageProps {
  readonly user: AuthUser;
  readonly searchQuery: string;
  readonly onNavigate: (section: NavSectionId) => void;
}

export function AgentDashboardPage({
  user,
  searchQuery,
  onNavigate,
}: AgentDashboardPageProps) {
  const { snapshot, monthKey, isLoading, setMonthKey, refresh } = useAgentData();
  const monthOptions = useMemo(() => getRecentIstMonthOptions(12), []);

  const leadNameById = useMemo(
    () => new Map(snapshot.leads.map((l) => [l.id, l.prospectName])),
    [snapshot.leads]
  );

  const statCards: readonly { metric: StatMetric; onClick: () => void }[] = useMemo(
    () => [
      {
        metric: {
          id: 'ag-total-leads',
          label: 'Total Leads',
          value: String(snapshot.metrics.totalLeads),
          change: `${snapshot.metrics.leadsContacted} contacted`,
          trend: 'neutral',
          context: 'Click to view leads',
          icon: 'leads',
          accent: 'navy',
        },
        onClick: () => onNavigate('agent-leads'),
      },
      {
        metric: {
          id: 'ag-new-leads',
          label: 'New Leads',
          value: String(snapshot.metrics.newLeads),
          change: 'Awaiting contact',
          trend: 'neutral',
          context: 'Click to view leads',
          icon: 'leads',
          accent: 'blue',
        },
        onClick: () => onNavigate('agent-leads'),
      },
      {
        metric: {
          id: 'ag-in-progress',
          label: 'Leads In Progress',
          value: String(snapshot.metrics.leadsInProgress),
          change: 'Active pipeline',
          trend: snapshot.metrics.leadsInProgress > 0 ? 'up' : 'neutral',
          context: 'Click to open pipeline',
          icon: 'qualified',
          accent: 'blue',
        },
        onClick: () => onNavigate('agent-pipeline'),
      },
      {
        metric: {
          id: 'ag-meetings',
          label: 'Meetings Scheduled',
          value: String(snapshot.metrics.meetingsScheduled),
          change: `${snapshot.metrics.meetingsCompleted} completed`,
          trend: 'neutral',
          context: 'Click to view meetings',
          icon: 'meetings',
          accent: 'navy',
        },
        onClick: () => onNavigate('agent-meetings'),
      },
      {
        metric: {
          id: 'ag-proposals',
          label: 'Proposals Submitted',
          value: String(snapshot.metrics.proposalsSubmitted),
          change: 'In review',
          trend: snapshot.metrics.proposalsSubmitted > 0 ? 'up' : 'neutral',
          context: 'Click to view leads',
          icon: 'targets',
          accent: 'amber',
        },
        onClick: () => onNavigate('agent-leads'),
      },
      {
        metric: {
          id: 'ag-policies',
          label: 'Policies Issued',
          value: String(snapshot.metrics.policiesIssued),
          change: 'All time WON',
          trend: snapshot.metrics.policiesIssued > 0 ? 'up' : 'neutral',
          context: 'Click to view leads',
          icon: 'qualified',
          accent: 'green',
        },
        onClick: () => onNavigate('agent-leads'),
      },
      {
        metric: {
          id: 'ag-lost',
          label: 'Lost Leads',
          value: String(snapshot.metrics.lostLeads),
          change: 'Retained in history',
          trend: 'neutral',
          context: 'Click to view leads',
          icon: 'leads',
          accent: 'amber',
        },
        onClick: () => onNavigate('agent-leads'),
      },
      {
        metric: {
          id: 'ag-monthly-premium',
          label: 'Monthly Premium',
          value: formatInrCurrency(snapshot.metrics.monthlyPremium),
          change: formatIstMonthLabel(monthKey),
          trend: snapshot.metrics.monthlyPremium > 0 ? 'up' : 'neutral',
          context: 'Click to view performance',
          icon: 'targets',
          accent: 'green',
        },
        onClick: () => onNavigate('agent-performance'),
      },
    ],
    [snapshot.metrics, monthKey, onNavigate]
  );

  const todayFollowUps = useMemo(
    () =>
      snapshot.followUps.filter(
        (f) => f.status === 'pending' && getFollowUpBucket(f.followUpDate, f.followUpTime) === 'today'
      ),
    [snapshot.followUps]
  );

  const overdueFollowUps = useMemo(
    () =>
      snapshot.followUps.filter(
        (f) => f.status === 'pending' && getFollowUpBucket(f.followUpDate, f.followUpTime) === 'overdue'
      ),
    [snapshot.followUps]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleActivities = useMemo(() => {
    const filtered = normalizedQuery
      ? snapshot.activities.filter(
          (a) =>
            a.title.toLowerCase().includes(normalizedQuery) ||
            (a.notes ?? '').toLowerCase().includes(normalizedQuery)
        )
      : snapshot.activities;
    return filtered.slice(0, 6);
  }, [snapshot.activities, normalizedQuery]);

  const stageCounts = useMemo(
    () =>
      snapshot.stages.map((stage) => ({
        stage,
        count: snapshot.leads.filter((l) => l.stageId === stage.id).length,
      })),
    [snapshot.stages, snapshot.leads]
  );

  const firstName = user.name.split(' ')[0] ?? user.name;

  return (
    <div className="dashboard">
      <section className="welcome-banner" aria-labelledby="agent-welcome-heading">
        <div className="welcome-banner__copy">
          <div className="welcome-banner__badges">
            <StatusBadge label="Agent · Phase 6" tone="primary" showIndicator />
            <span className="welcome-banner__phase">
              Supabase · IST ({formatIstMonthLabel(monthKey)})
            </span>
          </div>
          <h2 id="agent-welcome-heading" className="welcome-banner__title">
            Welcome back, {firstName}
          </h2>
          <p className="welcome-banner__message">
            Manage your customer leads, pipeline stages, follow-ups, and DO
            meetings. All figures are calculated live from your own Supabase
            records.
          </p>
        </div>

        <div className="do-month-controls">
          <select
            className="admin-select"
            aria-label="Select reporting month (IST)"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
          >
            {monthOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label} (IST)
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void refresh()}
            disabled={isLoading}
          >
            <RefreshIcon size={15} />
            {isLoading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </section>

      {snapshot.error && (
        <div
          className={`agent-warning-banner${snapshot.isConfigured ? ' agent-warning-banner--error' : ''}`}
          role="alert"
        >
          <AlertCircleIcon size={18} />
          <div>
            <strong>
              {snapshot.isConfigured ? 'Database error' : 'Supabase configuration required'}
            </strong>
            <p>{snapshot.error}</p>
          </div>
        </div>
      )}

      {snapshot.warnings.map((w) => (
        <div key={w} className="agent-warning-banner" role="status">
          <AlertCircleIcon size={16} />
          <span>{w}</span>
        </div>
      ))}

      {snapshot.metrics.staleLeadsCount > 0 && (
        <div className="agent-warning-banner" role="status">
          <AlertCircleIcon size={18} />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flex: 1, flexWrap: 'wrap', gap: '0.5rem' }}>
            <span>
              <strong>{snapshot.metrics.staleLeadsCount}</strong> stale lead
              {snapshot.metrics.staleLeadsCount === 1 ? '' : 's'} (no stage change, note, visit, or follow-up update for 14+ days).
            </span>
            <button
              type="button"
              className="btn-secondary btn-secondary--sm"
              onClick={() => onNavigate('agent-leads')}
            >
              Review Stale Leads
            </button>
          </div>
        </div>
      )}

      {overdueFollowUps.length > 0 && (
        <div className="agent-warning-banner agent-warning-banner--error" role="alert">
          <AlertCircleIcon size={18} />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flex: 1, flexWrap: 'wrap', gap: '0.5rem' }}>
            <span>
              You have <strong>{overdueFollowUps.length}</strong> overdue follow-up
              {overdueFollowUps.length === 1 ? '' : 's'} needing attention.
            </span>
            <button
              type="button"
              className="btn-secondary btn-secondary--sm"
              onClick={() => onNavigate('agent-follow-ups')}
            >
              View Follow-ups
            </button>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="admin-loading" role="status" aria-live="polite">
          <span className="admin-spinner" aria-hidden="true" />
          <span>Loading your Agent Dashboard from Supabase...</span>
        </div>
      ) : (
        <>
          <section className="stats-section" aria-labelledby="agent-stats-heading">
            <div className="section-head">
              <h2 id="agent-stats-heading" className="section-head__title">
                My Lead & Sales Summary
              </h2>
              <p className="section-head__note">
                Live agent-scoped statistics · Zero hardcoded values
              </p>
            </div>
            <div className="agent-stats-grid">
              {statCards.map(({ metric, onClick }) => (
                <StatCard key={metric.id} metric={metric} onClick={onClick} />
              ))}
            </div>
          </section>

          <section className="panel" aria-labelledby="agent-pipeline-overview-heading">
            <div className="panel__header">
              <div>
                <h2 id="agent-pipeline-overview-heading" className="panel__title">
                  Lead Pipeline Overview
                </h2>
                <p className="panel__subtitle">
                  Using Phase 4 configured stages from Supabase
                </p>
              </div>
              <button
                type="button"
                className="btn-secondary btn-secondary--sm"
                onClick={() => onNavigate('agent-pipeline')}
              >
                Open Pipeline Board
              </button>
            </div>

            {stageCounts.length > 0 ? (
              <div className="agent-pipeline-strip">
                {stageCounts.map(({ stage, count }) => (
                  <button
                    key={stage.id}
                    type="button"
                    className={`agent-pipeline-chip${
                      stage.classification === 'WON'
                        ? ' agent-pipeline-chip--won'
                        : stage.classification === 'LOST'
                          ? ' agent-pipeline-chip--lost'
                          : ''
                    }`}
                    onClick={() => onNavigate('agent-pipeline')}
                  >
                    <span className="agent-pipeline-chip__name">{stage.name}</span>
                    <span className="agent-pipeline-chip__count">{count}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="empty-state empty-state--compact">
                <p className="empty-state__title">No lead stages loaded</p>
                <p className="empty-state__desc">
                  Ensure Phase 4/6 lead_stages are configured in Supabase.
                </p>
              </div>
            )}
          </section>

          <div className="dashboard-grid">
            <section className="panel" aria-labelledby="agent-followups-heading">
              <div className="panel__header">
                <div>
                  <h2 id="agent-followups-heading" className="panel__title">
                    Today&apos;s &amp; Overdue Follow-ups
                  </h2>
                  <p className="panel__subtitle">
                    {todayFollowUps.length} today · {overdueFollowUps.length} overdue (IST)
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-secondary btn-secondary--sm"
                  onClick={() => onNavigate('agent-follow-ups')}
                >
                  Manage
                </button>
              </div>

              {overdueFollowUps.length + todayFollowUps.length > 0 ? (
                <div>
                  {[...overdueFollowUps, ...todayFollowUps].slice(0, 6).map((f) => {
                    const bucket = getFollowUpBucket(f.followUpDate, f.followUpTime);
                    return (
                      <div key={f.id} className="agent-list-row">
                        <div className="agent-list-row__top">
                          <span className="agent-list-row__title">
                            {leadNameById.get(f.leadId) ?? 'Customer'} — {f.purpose}
                          </span>
                          <span className={`pill ${bucket === 'overdue' ? 'pill--lost' : 'pill--warning'}`}>
                            {bucket === 'overdue' ? 'Overdue' : 'Today'}
                          </span>
                        </div>
                        <span className="agent-list-row__meta">
                          {formatIstDate(f.followUpDate)} at {formatTime12h(f.followUpTime)} IST
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="empty-state empty-state--compact">
                  <span className="empty-state__icon" aria-hidden="true">
                    <InboxEmptyIcon size={22} />
                  </span>
                  <p className="empty-state__title">No follow-ups due today</p>
                  <p className="empty-state__desc">
                    Schedule customer follow-ups to stay on top of your pipeline.
                  </p>
                </div>
              )}
            </section>

            <div className="dashboard-side">
              <section className="panel" aria-labelledby="agent-monthly-perf-heading">
                <div className="panel__header">
                  <div>
                    <h2 id="agent-monthly-perf-heading" className="panel__title">
                      Monthly Sales Performance
                    </h2>
                    <p className="panel__subtitle">
                      Linked to DO monthly_targets ({formatIstMonthLabel(monthKey)})
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary btn-secondary--sm"
                    onClick={() => onNavigate('agent-performance')}
                  >
                    Details
                  </button>
                </div>

                {snapshot.performance.target ? (
                  <div className="agent-perf-card">
                    {[
                      { label: 'Leads Created', p: snapshot.performance.leads, fmt: (v: number) => String(v) },
                      { label: 'Meetings Completed', p: snapshot.performance.meetings, fmt: (v: number) => String(v) },
                      { label: 'Policies Issued', p: snapshot.performance.policies, fmt: (v: number) => String(v) },
                      { label: 'Monthly Premium', p: snapshot.performance.premium, fmt: formatInrCurrency },
                    ].map(({ label, p, fmt }) => (
                      <div key={label} className="agent-perf-row">
                        <div className="agent-perf-row__top">
                          <strong>{label}</strong>
                          <span>
                            {fmt(p.actual)} / {fmt(p.target)} ({p.achievementPct}%)
                          </span>
                        </div>
                        <div className="agent-progress-track">
                          <div
                            className={`agent-progress-fill${p.achievementPct >= 100 ? ' agent-progress-fill--complete' : ''}`}
                            style={{ width: `${Math.min(100, p.achievementPct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state empty-state--compact">
                    <p className="empty-state__title">No monthly target assigned</p>
                    <p className="empty-state__desc">
                      Your Development Officer has not set a target for{' '}
                      {formatIstMonthLabel(monthKey)} yet.
                    </p>
                  </div>
                )}
              </section>

              <section className="panel" aria-labelledby="agent-quick-actions-heading">
                <div className="panel__header">
                  <h2 id="agent-quick-actions-heading" className="panel__title">
                    Quick Actions
                  </h2>
                </div>
                <ul className="actions-grid" role="list">
                  {[
                    {
                      id: 'ag-qa-add',
                      title: 'Add Customer',
                      desc: 'Create a new lead with duplicate check',
                      icon: 'leads' as const,
                      target: 'agent-add-lead' as const,
                      accent: 'blue',
                    },
                    {
                      id: 'ag-qa-leads',
                      title: 'My Leads',
                      desc: 'Search, filter, and manage customers',
                      icon: 'user-check' as const,
                      target: 'agent-leads' as const,
                      accent: 'navy',
                    },
                    {
                      id: 'ag-qa-followup',
                      title: 'Follow-ups',
                      desc: 'Schedule and complete customer calls',
                      icon: 'meetings' as const,
                      target: 'agent-follow-ups' as const,
                      accent: 'amber',
                    },
                    {
                      id: 'ag-qa-meetings',
                      title: 'Request DO Meeting',
                      desc: 'Send meeting requests to your DO',
                      icon: 'targets' as const,
                      target: 'agent-meetings' as const,
                      accent: 'green',
                    },
                  ].map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="action-tile"
                        onClick={() => onNavigate(item.target)}
                      >
                        <span
                          className={`action-tile__icon action-tile__icon--${item.accent}`}
                          aria-hidden="true"
                        >
                          <NavIcon name={item.icon} size={18} />
                        </span>
                        <span className="action-tile__copy">
                          <span className="action-tile__title">{item.title}</span>
                          <span className="action-tile__desc">{item.desc}</span>
                        </span>
                        <span className="action-tile__arrow" aria-hidden="true">
                          <ArrowRightIcon size={15} />
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </div>

          <section className="panel" aria-labelledby="agent-activity-heading">
            <div className="panel__header">
              <div>
                <h2 id="agent-activity-heading" className="panel__title">
                  Recent Customer Activities
                </h2>
                <p className="panel__subtitle">
                  Latest actions tracked in activity_logs
                </p>
              </div>
            </div>

            {visibleActivities.length > 0 ? (
              <div className="agent-timeline">
                {visibleActivities.map((act) => (
                  <div key={act.id} className="agent-timeline__item">
                    <span className="agent-timeline__title">{act.title}</span>
                    <span className="agent-timeline__meta">
                      {act.activityType.replace(/_/g, ' ')} · {formatIstDateTime(act.createdAt)}
                    </span>
                    {act.notes && <span className="agent-timeline__notes">{act.notes}</span>}
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state empty-state--compact">
                <p className="empty-state__title">No customer activity recorded yet</p>
                <p className="empty-state__desc">
                  Creating leads, changing stages, scheduling follow-ups, and requesting
                  meetings will automatically appear here.
                </p>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
