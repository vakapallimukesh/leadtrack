import { useMemo, useState } from 'react';
import type { NavSectionId, StatMetric } from '../types/common';
import type { AuthUser } from '../types/auth';
import type { DoLeadRecord } from '../types/do';
import { useDoData } from '../hooks/useDoData';
import { downloadCsv } from '../utils/csvExport';
import {
  formatInrCurrency,
  formatIstDate,
  formatIstDateTime,
  formatIstMonthLabel,
  getIstDateKeyFromIso,
  getIstMonthKeyFromIso,
  getRecentIstMonthOptions,
  isLeadStale,
} from '../utils/istDate';
import {
  AlertCircleIcon,
  ArrowRightIcon,
  InboxEmptyIcon,
  NavIcon,
  RefreshIcon,
} from '../components/Icons';
import { Modal } from '../components/Modal';
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';
import './DashboardPage.css';
import './AdminShared.css';
import './DoDashboard.css';

interface DoDashboardPageProps {
  readonly user: AuthUser;
  readonly searchQuery: string;
  readonly onNavigate: (section: NavSectionId) => void;
}

export function DoDashboardPage({
  user,
  searchQuery,
  onNavigate,
}: DoDashboardPageProps) {
  const { snapshot, monthKey, isLoading, setMonthKey, refresh } = useDoData();
  const monthOptions = useMemo(() => getRecentIstMonthOptions(12), []);
  const [drilldown, setDrilldown] = useState<{ title: string; leads: readonly DoLeadRecord[] } | null>(null);

  const agentNameById = useMemo(
    () => new Map(snapshot.agents.map((a) => [a.id, a.fullName])),
    [snapshot.agents]
  );

  const wonThisMonthLeads = useMemo(
    () =>
      snapshot.leads.filter(
        (l) =>
          l.stageClassification === 'WON' &&
          l.policyIssuedAt != null &&
          getIstMonthKeyFromIso(l.policyIssuedAt) === monthKey
      ),
    [snapshot.leads, monthKey]
  );

  const staleLeads = useMemo(
    () =>
      snapshot.leads.filter((l) =>
        isLeadStale(l.stageClassification, l.lastActivityAt)
      ),
    [snapshot.leads]
  );

  const exportDrilldownCsv = (rows: readonly DoLeadRecord[], label: string) => {
    downloadCsv(
      `leadtrack-do-${label}-${getIstDateKeyFromIso(new Date().toISOString())}.csv`,
      ['Prospect Name', 'Agent', 'Classification', 'Actual Premium', 'Stale (14d+)', 'Policy Issued (IST)', 'Created (IST)'],
      rows.map((l) => [
        l.prospectName,
        agentNameById.get(l.agentId) ?? l.agentId,
        l.stageClassification,
        l.premiumAmount,
        isLeadStale(l.stageClassification, l.lastActivityAt) ? 'Yes' : 'No',
        l.policyIssuedAt ? getIstDateKeyFromIso(l.policyIssuedAt) : '',
        getIstDateKeyFromIso(l.createdAt),
      ])
    );
  };

  const statCards: readonly { metric: StatMetric; onClick?: () => void }[] = useMemo(
    () => [
      {
        metric: {
          id: 'do-kpi-total-agents',
          label: 'Total Assigned Agents',
          value: String(snapshot.metrics.totalAgents),
          change: `${snapshot.metrics.activeAgents} active`,
          trend: 'neutral',
          context: 'Click to manage agents',
          icon: 'leads',
          accent: 'navy',
        },
        onClick: () => onNavigate('do-agents'),
      },
      {
        metric: {
          id: 'do-kpi-total-leads',
          label: 'Total Leads',
          value: String(snapshot.metrics.totalLeads),
          change: `${snapshot.metrics.staleLeadsCount} stale (14d+)`,
          trend: 'neutral',
          context: 'Click to view leads',
          icon: 'leads',
          accent: 'blue',
        },
        onClick: () =>
          setDrilldown({
            title: `Team Leads (${snapshot.leads.length})`,
            leads: snapshot.leads,
          }),
      },
      {
        metric: {
          id: 'do-kpi-policies',
          label: 'Policies Issued',
          value: String(snapshot.metrics.policiesIssued),
          change: formatIstMonthLabel(monthKey),
          trend: snapshot.metrics.policiesIssued > 0 ? 'up' : 'neutral',
          context: 'Click to view WON leads',
          icon: 'targets',
          accent: 'green',
        },
        onClick: () =>
          setDrilldown({
            title: `Policies Issued — ${formatIstMonthLabel(monthKey)} (${wonThisMonthLeads.length})`,
            leads: wonThisMonthLeads,
          }),
      },
      {
        metric: {
          id: 'do-kpi-premium',
          label: 'Monthly Premium',
          value: formatInrCurrency(snapshot.metrics.monthlyPremium),
          change: 'IST reporting',
          trend: snapshot.metrics.monthlyPremium > 0 ? 'up' : 'neutral',
          context: 'Click to view WON leads',
          icon: 'targets',
          accent: 'green',
        },
        onClick: () =>
          setDrilldown({
            title: `Monthly Premium Leads — ${formatIstMonthLabel(monthKey)} (${wonThisMonthLeads.length})`,
            leads: wonThisMonthLeads,
          }),
      },
      {
        metric: {
          id: 'do-kpi-pending-meetings',
          label: 'Pending Meeting Requests',
          value: String(snapshot.metrics.pendingMeetingRequests),
          change: `${snapshot.metrics.meetingsHeldThisMonth} held this month`,
          trend: 'neutral',
          context: 'Click to review requests',
          icon: 'meetings',
          accent: 'amber',
        },
        onClick: () => onNavigate('do-meetings'),
      },
      {
        metric: {
          id: 'do-kpi-stale-leads',
          label: 'Stale Leads (14d+)',
          value: String(snapshot.metrics.staleLeadsCount),
          change: 'OPEN leads only',
          trend: snapshot.metrics.staleLeadsCount > 0 ? 'down' : 'neutral',
          context: 'Click to inspect stale',
          icon: 'qualified',
          accent: 'amber',
        },
        onClick: () =>
          setDrilldown({
            title: `Stale Leads 14d+ (${staleLeads.length})`,
            leads: staleLeads,
          }),
      },
    ],
    [snapshot.metrics, snapshot.leads, wonThisMonthLeads, staleLeads, monthKey, onNavigate]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleMeetings = useMemo(() => {
    const list = snapshot.meetings.filter((m) =>
      !normalizedQuery
        ? true
        : m.title.toLowerCase().includes(normalizedQuery) ||
          (agentNameById.get(m.agentId) ?? '').toLowerCase().includes(normalizedQuery)
    );
    return list.slice(0, 5);
  }, [snapshot.meetings, normalizedQuery, agentNameById]);

  const firstName = user.name.split(' ')[0] ?? user.name;

  return (
    <div className="dashboard">
      <section className="welcome-banner" aria-labelledby="do-welcome-heading">
        <div className="welcome-banner__copy">
          <div className="welcome-banner__badges">
            <StatusBadge
              label="Development Officer · Phase 5"
              tone="primary"
              showIndicator
            />
            <span className="welcome-banner__phase">
              Supabase · IST ({formatIstMonthLabel(monthKey)})
            </span>
          </div>
          <h2 id="do-welcome-heading" className="welcome-banner__title">
            Welcome back, {firstName}
          </h2>
          <p className="welcome-banner__message">
            Track your assigned agents, monthly targets, meeting requests, and
            live performance calculated strictly from Supabase database records.
          </p>
        </div>

        <div className="do-month-controls">
          <select
            className="admin-select"
            aria-label="Select reporting month (IST)"
            value={monthKey}
            onChange={(event) => setMonthKey(event.target.value)}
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

      {snapshot.metrics.staleLeadsCount > 0 && (
        <div className="do-config-alert" role="status">
          <AlertCircleIcon size={20} />
          <div className="do-config-alert__copy" style={{ flex: 1 }}>
            <p className="do-config-alert__title">
              {snapshot.metrics.staleLeadsCount} Stale Lead{snapshot.metrics.staleLeadsCount === 1 ? '' : 's'} (14+ days inactive)
            </p>
            <p>
              Open leads with no stage change, note, customer visit, or follow-up update in the last 14 days. WON and LOST leads are excluded.
            </p>
          </div>
          <button
            type="button"
            className="btn-secondary btn-secondary--sm"
            onClick={() =>
              setDrilldown({
                title: `Stale Leads 14d+ (${staleLeads.length})`,
                leads: staleLeads,
              })
            }
          >
            View Stale
          </button>
        </div>
      )}

      {snapshot.error && (
        <div
          className={`do-config-alert${snapshot.isConfigured ? ' do-config-alert--error' : ''}`}
          role="alert"
        >
          <AlertCircleIcon size={20} />
          <div className="do-config-alert__copy">
            <p className="do-config-alert__title">
              {snapshot.isConfigured
                ? 'Unable to load Supabase records'
                : 'Supabase connection required'}
            </p>
            <p>{snapshot.error}</p>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="admin-loading" role="status" aria-live="polite">
          <span className="admin-spinner" aria-hidden="true" />
          <span>Loading live Development Officer data from Supabase...</span>
        </div>
      ) : (
        <>
          <section className="stats-section" aria-labelledby="do-stats-heading">
            <div className="section-head">
              <h2 id="do-stats-heading" className="section-head__title">
                Live Team Summary
              </h2>
              <button
                type="button"
                className="btn-secondary btn-secondary--sm"
                onClick={() => onNavigate('advanced-analytics')}
              >
                Open Full Team Filters &amp; CSV
              </button>
            </div>

            <div className="do-stats-grid">
              {statCards.map(({ metric, onClick }) => (
                <StatCard key={metric.id} metric={metric} onClick={onClick} />
              ))}
            </div>
          </section>

          <div className="dashboard-grid">
            <section className="panel" aria-labelledby="do-meetings-heading">
              <div className="panel__header">
                <div>
                  <h2 id="do-meetings-heading" className="panel__title">
                    Recent Meeting Requests
                  </h2>
                  <p className="panel__subtitle">
                    Requests submitted by your assigned agents
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-secondary btn-secondary--sm"
                  onClick={() => onNavigate('do-meetings')}
                >
                  View All
                </button>
              </div>

              {visibleMeetings.length > 0 ? (
                <div>
                  {visibleMeetings.map((meeting) => (
                    <div key={meeting.id} className="do-meeting-item">
                      <div className="do-meeting-item__top">
                        <span className="do-meeting-item__title">
                          {meeting.title}
                        </span>
                        <span
                          className={`pill ${
                            meeting.status === 'completed' || meeting.status === 'accepted'
                              ? 'pill--active'
                              : meeting.status === 'declined'
                                ? 'pill--lost'
                                : 'pill--warning'
                          }`}
                        >
                          {meeting.status}
                        </span>
                      </div>
                      <span className="do-meeting-item__meta">
                        Agent: {agentNameById.get(meeting.agentId) ?? 'Assigned Agent'} ·{' '}
                        {formatIstDateTime(meeting.scheduledAt ?? meeting.requestedAt)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-state">
                  <span className="empty-state__icon" aria-hidden="true">
                    <InboxEmptyIcon size={24} />
                  </span>
                  <p className="empty-state__title">No meeting requests found</p>
                  <p className="empty-state__desc">
                    Meeting requests submitted by your assigned agents will appear
                    here automatically.
                  </p>
                </div>
              )}
            </section>

            <div className="dashboard-side">
              <section className="panel" aria-labelledby="do-target-snapshot-heading">
                <div className="panel__header">
                  <div>
                    <h2 id="do-target-snapshot-heading" className="panel__title">
                      Monthly Target Snapshot
                    </h2>
                    <p className="panel__subtitle">
                      Policies issued vs target ({formatIstMonthLabel(monthKey)})
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary btn-secondary--sm"
                    onClick={() => onNavigate('do-targets')}
                  >
                    Manage
                  </button>
                </div>

                {snapshot.performance.length > 0 ? (
                  <div>
                    {snapshot.performance.slice(0, 5).map((row) => (
                      <div key={row.agent.id} className="do-perf-row">
                        <div className="do-perf-row__top">
                          <strong>{row.agent.fullName}</strong>
                          <span>
                            {row.policies.actual} / {row.policies.target} policies (
                            {row.policies.achievementPct}%)
                          </span>
                        </div>
                        <div className="do-progress-track">
                          <div
                            className={`do-progress-fill${row.policies.achievementPct >= 100 ? ' do-progress-fill--complete' : ''}`}
                            style={{
                              width: `${Math.min(100, row.policies.achievementPct)}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state empty-state--compact">
                    <p className="empty-state__title">No assigned agents yet</p>
                    <p className="empty-state__desc">
                      Add agents under Manage Agents to track monthly targets.
                    </p>
                  </div>
                )}
              </section>

              <section className="panel" aria-labelledby="do-quick-actions-heading">
                <div className="panel__header">
                  <h2 id="do-quick-actions-heading" className="panel__title">
                    Quick Actions
                  </h2>
                </div>
                <ul className="actions-grid" role="list">
                  {[
                    {
                      id: 'do-qa-agents',
                      title: 'Manage Agents',
                      desc: 'Add, edit, or toggle assigned agents',
                      icon: 'user-check' as const,
                      target: 'do-agents' as const,
                      accent: 'blue',
                    },
                    {
                      id: 'do-qa-targets',
                      title: 'Monthly Targets',
                      desc: 'Set IST monthly KPI targets per agent',
                      icon: 'targets' as const,
                      target: 'do-targets' as const,
                      accent: 'navy',
                    },
                    {
                      id: 'do-qa-meetings',
                      title: 'Meeting Requests',
                      desc: 'Accept, reschedule, decline, or log outcomes',
                      icon: 'meetings' as const,
                      target: 'do-meetings' as const,
                      accent: 'amber',
                    },
                    {
                      id: 'do-qa-reports',
                      title: 'Performance Reports',
                      desc: 'Agent-wise analytics and target progress',
                      icon: 'reports' as const,
                      target: 'do-reports' as const,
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
        </>
      )}

      <Modal
        isOpen={Boolean(drilldown)}
        title={drilldown?.title ?? 'Matching Team Leads'}
        size="lg"
        onClose={() => setDrilldown(null)}
        footer={
          <>
            <button
              type="button"
              className="btn-primary"
              disabled={!drilldown || drilldown.leads.length === 0}
              onClick={() => drilldown && exportDrilldownCsv(drilldown.leads, 'drilldown')}
            >
              Export CSV ({drilldown?.leads.length ?? 0})
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setDrilldown(null);
                onNavigate('advanced-analytics');
              }}
            >
              Full Filters
            </button>
            <button type="button" className="btn-secondary" onClick={() => setDrilldown(null)}>
              Close
            </button>
          </>
        }
      >
        {drilldown && drilldown.leads.length > 0 ? (
          <div className="agent-table-wrap">
            <table className="agent-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Agent</th>
                  <th>Status</th>
                  <th>Actual Premium</th>
                  <th>Created (IST)</th>
                </tr>
              </thead>
              <tbody>
                {drilldown.leads.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <strong>{l.prospectName}</strong>
                      {isLeadStale(l.stageClassification, l.lastActivityAt) && (
                        <span className="pill pill--lost" style={{ marginLeft: '0.35rem', fontSize: '0.68rem' }}>
                          Stale
                        </span>
                      )}
                    </td>
                    <td>{agentNameById.get(l.agentId) ?? 'Assigned Agent'}</td>
                    <td>{l.stageClassification}</td>
                    <td>{formatInrCurrency(l.premiumAmount)}</td>
                    <td>{formatIstDate(l.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="agent-form-hint">No leads match this metric.</p>
        )}
      </Modal>
    </div>
  );
}
