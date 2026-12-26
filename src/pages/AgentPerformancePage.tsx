import { useMemo } from 'react';
import { useAgentData } from '../hooks/useAgentData';
import {
  formatInrCurrency,
  formatIstMonthLabel,
  getRecentIstMonthOptions,
} from '../utils/istDate';
import { StatCard } from '../components/StatCard';
import type { StatMetric } from '../types/common';
import './AdminShared.css';
import './AgentDashboard.css';

export function AgentPerformancePage() {
  const { snapshot, monthKey, setMonthKey } = useAgentData();
  const monthOptions = useMemo(() => getRecentIstMonthOptions(12), []);

  const cards: readonly StatMetric[] = useMemo(
    () => [
      {
        id: 'perf-total-leads',
        label: 'Total Leads Created',
        value: String(snapshot.metrics.totalLeads),
        change: 'All time',
        trend: 'neutral',
        context: 'Live leads table',
        icon: 'leads',
        accent: 'navy',
      },
      {
        id: 'perf-contacted',
        label: 'Leads Contacted',
        value: String(snapshot.metrics.leadsContacted),
        change: `${snapshot.metrics.totalLeads > 0 ? Math.round((snapshot.metrics.leadsContacted / snapshot.metrics.totalLeads) * 100) : 0}% of total`,
        trend: 'neutral',
        context: 'Moved past New stage',
        icon: 'qualified',
        accent: 'blue',
      },
      {
        id: 'perf-meetings',
        label: 'Meetings Completed',
        value: String(snapshot.metrics.meetingsCompleted),
        change: 'All time',
        trend: snapshot.metrics.meetingsCompleted > 0 ? 'up' : 'neutral',
        context: 'meeting_requests table',
        icon: 'meetings',
        accent: 'navy',
      },
      {
        id: 'perf-proposals',
        label: 'Proposals Submitted',
        value: String(snapshot.metrics.proposalsSubmitted),
        change: 'Active / submitted',
        trend: snapshot.metrics.proposalsSubmitted > 0 ? 'up' : 'neutral',
        context: 'Proposal stage',
        icon: 'targets',
        accent: 'amber',
      },
      {
        id: 'perf-policies',
        label: 'Policies Issued',
        value: String(snapshot.metrics.policiesIssued),
        change: 'WON leads',
        trend: snapshot.metrics.policiesIssued > 0 ? 'up' : 'neutral',
        context: 'Policy Issued stage',
        icon: 'qualified',
        accent: 'green',
      },
      {
        id: 'perf-premium',
        label: 'Total Premium',
        value: formatInrCurrency(snapshot.metrics.totalPremiumAllTime),
        change: `${formatInrCurrency(snapshot.metrics.monthlyPremium)} this month`,
        trend: snapshot.metrics.totalPremiumAllTime > 0 ? 'up' : 'neutral',
        context: 'Sum of WON premiums',
        icon: 'targets',
        accent: 'green',
      },
    ],
    [snapshot.metrics]
  );

  const rows = [
    { label: 'Leads Created', progress: snapshot.performance.leads, fmt: (v: number) => String(v) },
    { label: 'Meetings Completed', progress: snapshot.performance.meetings, fmt: (v: number) => String(v) },
    { label: 'Policies Issued', progress: snapshot.performance.policies, fmt: (v: number) => String(v) },
    { label: 'Premium Achieved', progress: snapshot.performance.premium, fmt: formatInrCurrency },
  ];

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <h2 className="admin-banner__title">My Performance &amp; Targets</h2>
          <p className="admin-banner__desc">
            Real-time metrics calculated from your own Supabase records and compared
            against the monthly targets assigned by your Development Officer.
          </p>
        </div>

        <select
          className="admin-select"
          aria-label="Select month"
          value={monthKey}
          onChange={(e) => setMonthKey(e.target.value)}
        >
          {monthOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label} (IST)
            </option>
          ))}
        </select>
      </section>

      <div className="agent-stats-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(14rem, 1fr))' }}>
        {cards.map((m) => (
          <StatCard key={m.id} metric={m} />
        ))}
      </div>

      <section className="panel">
        <div className="panel__header">
          <div>
            <h3 className="panel__title">
              Monthly Target Achievement — {formatIstMonthLabel(monthKey)} (IST)
            </h3>
            <p className="panel__subtitle">
              Connected to Phase 5 monthly_targets table
            </p>
          </div>
        </div>

        {snapshot.performance.target ? (
          <div className="agent-table-wrap">
            <table className="agent-table">
              <thead>
                <tr>
                  <th>Metric</th>
                  <th>Monthly Target</th>
                  <th>Actual Achievement</th>
                  <th>Remaining Target</th>
                  <th>Achievement %</th>
                  <th style={{ minInlineSize: '10rem' }}>Progress</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ label, progress, fmt }) => (
                  <tr key={label}>
                    <td><strong>{label}</strong></td>
                    <td>{fmt(progress.target)}</td>
                    <td>{fmt(progress.actual)}</td>
                    <td>{fmt(progress.remaining)}</td>
                    <td><strong>{progress.achievementPct}%</strong></td>
                    <td>
                      <div className="agent-progress-track">
                        <div
                          className={`agent-progress-fill${progress.achievementPct >= 100 ? ' agent-progress-fill--complete' : ''}`}
                          style={{ width: `${Math.min(100, progress.achievementPct)}%` }}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state empty-state--compact">
            <p className="empty-state__title">No monthly target configured for this month</p>
            <p className="empty-state__desc">
              No row exists in <code>monthly_targets</code> for {formatIstMonthLabel(monthKey)}.
              Ask your Development Officer to assign targets under Monthly Targets.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
