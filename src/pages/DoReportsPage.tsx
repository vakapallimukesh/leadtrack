import { useMemo } from 'react';
import { useDoData } from '../hooks/useDoData';
import {
  formatInrCurrency,
  formatIstMonthLabel,
  getRecentIstMonthOptions,
} from '../utils/istDate';
import { AlertCircleIcon, InboxEmptyIcon } from '../components/Icons';
import './AdminShared.css';
import './DoDashboard.css';
import './DoReports.css';

export function DoReportsPage() {
  const { snapshot, monthKey, isLoading, setMonthKey } = useDoData();
  const monthOptions = useMemo(() => getRecentIstMonthOptions(12), []);

  const maxLeads = Math.max(
    1,
    ...snapshot.performance.map((r) => r.leads.actual)
  );
  const maxMeetings = Math.max(
    1,
    ...snapshot.performance.map((r) => r.meetings.actual)
  );
  const maxPolicies = Math.max(
    1,
    ...snapshot.performance.map((r) => r.policies.actual)
  );
  const maxPremium = Math.max(
    1,
    ...snapshot.performance.map((r) => r.premium.actual)
  );

  const totals = useMemo(() => {
    return snapshot.performance.reduce(
      (acc, r) => ({
        leads: acc.leads + r.leads.actual,
        meetings: acc.meetings + r.meetings.actual,
        policies: acc.policies + r.policies.actual,
        premium: acc.premium + r.premium.actual,
        premiumTarget: acc.premiumTarget + r.premium.target,
      }),
      { leads: 0, meetings: 0, policies: 0, premium: 0, premiumTarget: 0 }
    );
  }, [snapshot.performance]);

  const overallPremiumPct =
    totals.premiumTarget > 0
      ? Math.round((totals.premium / totals.premiumTarget) * 100)
      : totals.premium > 0
        ? 100
        : 0;

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <div className="admin-banner__eyebrow">
            <span className="admin-dev-tag">Live Supabase Analytics · IST</span>
          </div>
          <h2 className="admin-banner__title">Reports &amp; Performance Analytics</h2>
          <p className="admin-banner__desc">
            Agent-wise monthly performance calculated directly from Supabase
            records for {formatIstMonthLabel(monthKey)} (IST). No estimated or
            invented values are displayed.
          </p>
        </div>

        <select
          className="admin-select"
          aria-label="Select report month (IST)"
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

      {snapshot.error && (
        <div
          className={`do-config-alert${snapshot.isConfigured ? ' do-config-alert--error' : ''}`}
          role="alert"
        >
          <AlertCircleIcon size={20} />
          <div className="do-config-alert__copy">
            <p className="do-config-alert__title">
              {snapshot.isConfigured ? 'Database error' : 'Supabase not configured'}
            </p>
            <p>{snapshot.error}</p>
          </div>
        </div>
      )}

      <div className="admin-metrics-strip">
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Monthly Leads Added</span>
          <span className="admin-mini-stat__value">{totals.leads}</span>
          <span className="admin-mini-stat__note">{formatIstMonthLabel(monthKey)}</span>
        </div>
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Meetings Held</span>
          <span className="admin-mini-stat__value">{totals.meetings}</span>
          <span className="admin-mini-stat__note">Completed status</span>
        </div>
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Policies Issued</span>
          <span className="admin-mini-stat__value">{totals.policies}</span>
          <span className="admin-mini-stat__note">WON classification</span>
        </div>
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Actual Premium</span>
          <span className="admin-mini-stat__value">
            {formatInrCurrency(totals.premium)}
          </span>
          <span className="admin-mini-stat__note">
            {overallPremiumPct}% of team target
          </span>
        </div>
      </div>

      {isLoading ? (
        <div className="admin-loading" role="status" aria-live="polite">
          <span className="admin-spinner" aria-hidden="true" />
          <span>Calculating performance report...</span>
        </div>
      ) : snapshot.performance.length > 0 ? (
        <>
          <div className="reports-charts-grid">
            <section className="chart-card" aria-label="Monthly leads added by agent">
              <div>
                <h3 className="chart-card__title">Monthly Leads Added by Agent</h3>
                <p className="chart-card__subtitle">
                  {formatIstMonthLabel(monthKey)} (IST)
                </p>
              </div>
              <div className="chart-bars">
                {snapshot.performance.map((row) => (
                  <div key={row.agent.id} className="chart-bar-row">
                    <span className="chart-bar-row__name">{row.agent.fullName}</span>
                    <div className="do-progress-track">
                      <div
                        className="do-progress-fill"
                        style={{
                          width: `${Math.round((row.leads.actual / maxLeads) * 100)}%`,
                        }}
                      />
                    </div>
                    <span className="chart-bar-row__val">
                      {row.leads.actual}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="chart-card" aria-label="Meetings held by agent">
              <div>
                <h3 className="chart-card__title">Meetings Held by Agent</h3>
                <p className="chart-card__subtitle">
                  Completed · {formatIstMonthLabel(monthKey)} (IST)
                </p>
              </div>
              <div className="chart-bars">
                {snapshot.performance.map((row) => (
                  <div key={row.agent.id} className="chart-bar-row">
                    <span className="chart-bar-row__name">{row.agent.fullName}</span>
                    <div className="do-progress-track">
                      <div
                        className="do-progress-fill"
                        style={{
                          width: `${Math.round((row.meetings.actual / maxMeetings) * 100)}%`,
                        }}
                      />
                    </div>
                    <span className="chart-bar-row__val">
                      {row.meetings.actual}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="chart-card" aria-label="Policies issued by agent">
              <div>
                <h3 className="chart-card__title">Policies Issued by Agent</h3>
                <p className="chart-card__subtitle">
                  {formatIstMonthLabel(monthKey)} (IST)
                </p>
              </div>
              <div className="chart-bars">
                {snapshot.performance.map((row) => (
                  <div key={row.agent.id} className="chart-bar-row">
                    <span className="chart-bar-row__name">{row.agent.fullName}</span>
                    <div className="do-progress-track">
                      <div
                        className="do-progress-fill"
                        style={{
                          width: `${Math.round((row.policies.actual / maxPolicies) * 100)}%`,
                        }}
                      />
                    </div>
                    <span className="chart-bar-row__val">
                      {row.policies.actual}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="chart-card" aria-label="Actual premium by agent">
              <div>
                <h3 className="chart-card__title">Actual Premium by Agent</h3>
                <p className="chart-card__subtitle">
                  INR · {formatIstMonthLabel(monthKey)} (IST)
                </p>
              </div>
              <div className="chart-bars">
                {snapshot.performance.map((row) => (
                  <div key={row.agent.id} className="chart-bar-row">
                    <span className="chart-bar-row__name">{row.agent.fullName}</span>
                    <div className="do-progress-track">
                      <div
                        className="do-progress-fill do-progress-fill--complete"
                        style={{
                          width: `${Math.round((row.premium.actual / maxPremium) * 100)}%`,
                        }}
                      />
                    </div>
                    <span className="chart-bar-row__val">
                      {formatInrCurrency(row.premium.actual)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <div className="admin-table-card">
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Agent</th>
                    <th>Leads (Act / Tgt)</th>
                    <th>Meetings (Act / Tgt)</th>
                    <th>Policies (Act / Tgt)</th>
                    <th>Actual Premium</th>
                    <th>Premium Target</th>
                    <th>Achievement</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.performance.map((row) => (
                    <tr key={row.agent.id}>
                      <td>
                        <p className="admin-cell-title">{row.agent.fullName}</p>
                        <p className="admin-cell-sub">{row.agent.email}</p>
                      </td>
                      <td>
                        {row.leads.actual} / {row.leads.target}
                      </td>
                      <td>
                        {row.meetings.actual} / {row.meetings.target}
                      </td>
                      <td>
                        {row.policies.actual} / {row.policies.target}
                      </td>
                      <td>{formatInrCurrency(row.premium.actual)}</td>
                      <td>{formatInrCurrency(row.premium.target)}</td>
                      <td>
                        <span
                          className={`pill ${
                            row.premium.achievementPct >= 100
                              ? 'pill--active'
                              : row.premium.achievementPct > 0
                                ? 'pill--open'
                                : 'pill--inactive'
                          }`}
                        >
                          {row.premium.achievementPct}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="admin-table-card">
          <div className="empty-state" style={{ margin: '1rem' }}>
            <span className="empty-state__icon" aria-hidden="true">
              <InboxEmptyIcon size={24} />
            </span>
            <p className="empty-state__title">No report data available</p>
            <p className="empty-state__desc">
              {snapshot.isConfigured
                ? 'No assigned agents or activity records were found for this month.'
                : 'Connect Supabase to generate live performance reports.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
