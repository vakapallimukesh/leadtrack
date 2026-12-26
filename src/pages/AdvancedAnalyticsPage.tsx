import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AdvancedAnalyticsSnapshot,
  AnalyticsBreakdownRow,
  AnalyticsFilterState,
  AnalyticsGroupRow,
  AnalyticsMonthlyRow,
  AssignableLead,
} from '../types/phase7';
import type { StatMetric } from '../types/common';
import { useAuth } from '../hooks/useAuth';
import { notificationService } from '../services/notificationService';
import { downloadCsv } from '../utils/csvExport';
import {
  formatInrCurrency,
  formatIstDate,
  formatIstMonthLabel,
  getIstDateKeyFromIso,
  getIstMonthKeyFromIso,
  isLeadStale,
} from '../utils/istDate';
import { AlertCircleIcon, RefreshIcon } from '../components/Icons';
import { Modal } from '../components/Modal';
import { StatCard } from '../components/StatCard';
import './AdminShared.css';
import './AgentDashboard.css';

const INITIAL_FILTERS: AnalyticsFilterState = {
  dateFrom: '',
  dateTo: '',
  month: 'all',
  year: 'all',
  agentId: 'all',
  doId: 'all',
  productId: 'all',
  stageId: 'all',
  source: 'all',
  area: 'all',
  staleOnly: false,
};

export function AdvancedAnalyticsPage() {
  const { user } = useAuth();
  const isDo = user?.role === 'development_officer';
  const [data, setData] = useState<AdvancedAnalyticsSnapshot>({
    isConfigured: true,
    error: null,
    profiles: [],
    products: [],
    stages: [],
    leads: [],
    followUps: [],
    meetings: [],
  });
  const [filters, setFilters] = useState<AnalyticsFilterState>(INITIAL_FILTERS);
  const [isLoading, setIsLoading] = useState(false);
  const [drilldown, setDrilldown] = useState<{ title: string; leads: readonly AssignableLead[] } | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      setData(await notificationService.loadAnalytics());
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const agents = useMemo(() => data.profiles.filter((p) => p.role === 'agent'), [data.profiles]);
  const dos = useMemo(() => data.profiles.filter((p) => p.role === 'development_officer'), [data.profiles]);
  const profileName = useMemo(
    () => new Map(data.profiles.map((p) => [p.id, p.fullName])),
    [data.profiles]
  );

  const yearOptions = useMemo(() => {
    const years = new Set<string>();
    for (const l of data.leads) {
      const m = getIstMonthKeyFromIso(l.createdAt);
      if (m) years.add(m.slice(0, 4));
    }
    return [...years].sort().reverse();
  }, [data.leads]);

  const sourceOptions = useMemo(() => {
    const s = new Set<string>();
    for (const l of data.leads) if (l.leadSource) s.add(l.leadSource);
    return [...s].sort();
  }, [data.leads]);

  const areaOptions = useMemo(() => {
    const s = new Set<string>();
    for (const l of data.leads) if (l.area?.trim()) s.add(l.area.trim());
    return [...s].sort();
  }, [data.leads]);

  const stageNameById = useMemo(
    () => new Map(data.stages.map((s) => [s.id, s.name])),
    [data.stages]
  );
  const productNameById = useMemo(
    () => new Map(data.products.map((p) => [p.id, p.name])),
    [data.products]
  );

  const filteredLeads = useMemo(() => {
    return data.leads.filter((l) => {
      const dateStr = getIstDateKeyFromIso(l.createdAt);
      if (filters.dateFrom && dateStr < filters.dateFrom) return false;
      if (filters.dateTo && dateStr > filters.dateTo) return false;
      if (filters.year !== 'all' && dateStr.slice(0, 4) !== filters.year) return false;
      if (filters.month !== 'all' && dateStr.slice(5, 7) !== filters.month) return false;
      if (filters.agentId !== 'all' && l.agentId !== filters.agentId) return false;
      if (filters.doId !== 'all' && l.doId !== filters.doId) return false;
      if (filters.productId !== 'all' && l.productId !== filters.productId) return false;
      if (filters.stageId !== 'all' && l.stageId !== filters.stageId) return false;
      if (filters.source !== 'all' && l.leadSource !== filters.source) return false;
      if (filters.area !== 'all' && (l.area ?? '').trim() !== filters.area) return false;
      if (filters.staleOnly && !isLeadStale(l.stageClassification, l.lastActivityAt)) return false;
      return true;
    });
  }, [data.leads, filters]);

  const filteredFollowUps = useMemo(
    () =>
      data.followUps.filter((f) => {
        if (filters.agentId !== 'all' && f.agentId !== filters.agentId) return false;
        if (filters.dateFrom && f.followUpDate < filters.dateFrom) return false;
        if (filters.dateTo && f.followUpDate > filters.dateTo) return false;
        return true;
      }),
    [data.followUps, filters]
  );

  const filteredMeetings = useMemo(
    () =>
      data.meetings.filter((m) => {
        if (filters.agentId !== 'all' && m.agentId !== filters.agentId) return false;
        if (filters.doId !== 'all' && m.doId !== filters.doId) return false;
        const d = getIstDateKeyFromIso(m.requestedAt);
        if (filters.dateFrom && d < filters.dateFrom) return false;
        if (filters.dateTo && d > filters.dateTo) return false;
        return true;
      }),
    [data.meetings, filters]
  );

  const summary = useMemo(() => {
    const total = filteredLeads.length;
    const won = filteredLeads.filter((l) => l.stageClassification === 'WON');
    const lost = filteredLeads.filter((l) => l.stageClassification === 'LOST');
    const stale = filteredLeads.filter((l) => isLeadStale(l.stageClassification, l.lastActivityAt));
    const conversionPct = total > 0 ? Math.round((won.length / total) * 100) : 0;
    const totalPremium = won.reduce((s, l) => s + l.premiumAmount, 0);
    const fuDone = filteredFollowUps.filter((f) => f.status === 'completed').length;
    const fuRate = filteredFollowUps.length > 0 ? Math.round((fuDone / filteredFollowUps.length) * 100) : 0;
    const mtgDone = filteredMeetings.filter((m) => m.status === 'completed').length;
    const mtgRate = filteredMeetings.length > 0 ? Math.round((mtgDone / filteredMeetings.length) * 100) : 0;
    return { total, won, lost, stale, policies: won.length, conversionPct, totalPremium, fuRate, fuDone, mtgRate, mtgDone };
  }, [filteredLeads, filteredFollowUps, filteredMeetings]);

  const exportLeadsCsv = (rows: readonly AssignableLead[], label: string) => {
    downloadCsv(
      `leadtrack-${label}-${getIstDateKeyFromIso(new Date().toISOString())}.csv`,
      [
        'Prospect Name',
        'Mobile',
        'Occupation',
        'Area',
        'Source',
        'Product',
        'Stage',
        'Classification',
        'Agent',
        'Owner (DO/Admin)',
        'Expected Premium',
        'Actual Premium',
        'Stale (14d+)',
        'Created (IST)',
      ],
      rows.map((l) => [
        l.prospectName,
        l.mobileNumber,
        l.occupation ?? '',
        l.area ?? '',
        l.leadSource,
        l.productId ? (productNameById.get(l.productId) ?? '') : '',
        l.stageId ? (stageNameById.get(l.stageId) ?? '') : '',
        l.stageClassification,
        profileName.get(l.agentId) ?? l.agentId,
        profileName.get(l.doId) ?? l.doId,
        l.expectedPremium,
        l.premiumAmount,
        isLeadStale(l.stageClassification, l.lastActivityAt) ? 'Yes' : 'No',
        getIstDateKeyFromIso(l.createdAt),
      ])
    );
  };

  const kpiCards: readonly { metric: StatMetric; onClick?: () => void }[] = [
    {
      metric: { id: 'an-leads', label: 'Leads Generated', value: String(summary.total), change: 'Click to drill down', trend: 'neutral', context: 'Filtered range', icon: 'leads', accent: 'navy' },
      onClick: () => setDrilldown({ title: `Matching Leads (${summary.total})`, leads: filteredLeads }),
    },
    {
      metric: { id: 'an-conv', label: 'Policies Issued', value: String(summary.policies), change: `${summary.conversionPct}% conv.`, trend: summary.conversionPct > 0 ? 'up' : 'neutral', context: 'Click to drill down', icon: 'qualified', accent: 'green' },
      onClick: () => setDrilldown({ title: `Issued Policies (${summary.policies})`, leads: summary.won }),
    },
    {
      metric: { id: 'an-stale', label: 'Stale Leads (14d+)', value: String(summary.stale.length), change: 'OPEN only', trend: summary.stale.length > 0 ? 'down' : 'neutral', context: 'Click to drill down', icon: 'meetings', accent: 'amber' },
      onClick: () => setDrilldown({ title: `Stale Leads 14d+ (${summary.stale.length})`, leads: summary.stale }),
    },
    {
      metric: { id: 'an-prem', label: 'Total Premium', value: formatInrCurrency(summary.totalPremium), change: 'WON leads', trend: summary.totalPremium > 0 ? 'up' : 'neutral', context: 'Click to drill down', icon: 'targets', accent: 'green' },
      onClick: () => setDrilldown({ title: `Policies Contributing to Premium (${summary.policies})`, leads: summary.won }),
    },
    {
      metric: { id: 'an-fu', label: 'Follow-up Completion', value: `${summary.fuRate}%`, change: `${summary.fuDone} / ${filteredFollowUps.length}`, trend: 'neutral', context: 'follow_ups table', icon: 'meetings', accent: 'blue' },
    },
    {
      metric: { id: 'an-mtg', label: 'Meeting Completion', value: `${summary.mtgRate}%`, change: `${summary.mtgDone} / ${filteredMeetings.length}`, trend: 'neutral', context: 'meeting_requests table', icon: 'meetings', accent: 'amber' },
    },
  ];

  const monthlyRows: AnalyticsMonthlyRow[] = useMemo(() => {
    const map = new Map<string, { leads: number; policies: number; premium: number }>();
    for (const l of filteredLeads) {
      const key = getIstMonthKeyFromIso(l.createdAt);
      if (!key) continue;
      const cur = map.get(key) ?? { leads: 0, policies: 0, premium: 0 };
      cur.leads += 1;
      if (l.stageClassification === 'WON') {
        cur.policies += 1;
        cur.premium += l.premiumAmount;
      }
      map.set(key, cur);
    }
    return [...map.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([monthKey, v]) => ({
        monthKey,
        leadsCreated: v.leads,
        policiesIssued: v.policies,
        conversionPct: v.leads > 0 ? Math.round((v.policies / v.leads) * 100) : 0,
        premiumAmount: v.premium,
      }));
  }, [filteredLeads]);

  const groupBy = useCallback(
    (keyFn: (l: typeof filteredLeads[number]) => string): AnalyticsGroupRow[] => {
      const map = new Map<string, { leads: number; policies: number; premium: number }>();
      for (const l of filteredLeads) {
        const k = keyFn(l);
        const cur = map.get(k) ?? { leads: 0, policies: 0, premium: 0 };
        cur.leads += 1;
        if (l.stageClassification === 'WON') {
          cur.policies += 1;
          cur.premium += l.premiumAmount;
        }
        map.set(k, cur);
      }
      return [...map.entries()]
        .map(([id, v]) => ({
          id,
          name: profileName.get(id) ?? id,
          leadsCount: v.leads,
          policiesCount: v.policies,
          conversionPct: v.leads > 0 ? Math.round((v.policies / v.leads) * 100) : 0,
          premiumAmount: v.premium,
        }))
        .sort((a, b) => b.premiumAmount - a.premiumAmount);
    },
    [profileName]
  );

  const agentRows = useMemo(() => groupBy((l) => l.agentId), [groupBy]);
  const doRows = useMemo(() => groupBy((l) => l.doId), [groupBy]);

  const funnelRows = useMemo(() => {
    const total = filteredLeads.length;
    return data.stages.map((stage) => {
      const count = filteredLeads.filter((l) => l.stageId === stage.id).length;
      return {
        id: stage.id,
        name: stage.name,
        classification: stage.classification,
        count,
        pct: total > 0 ? Math.round((count / total) * 100) : 0,
      };
    });
  }, [data.stages, filteredLeads]);

  const sourceBreakdown: AnalyticsBreakdownRow[] = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of filteredLeads) map.set(l.leadSource, (map.get(l.leadSource) ?? 0) + 1);
    const total = filteredLeads.length || 1;
    return [...map.entries()]
      .map(([label, count]) => ({ label, count, pct: Math.round((count / total) * 100) }))
      .sort((a, b) => b.count - a.count);
  }, [filteredLeads]);

  const lostBreakdown: AnalyticsBreakdownRow[] = useMemo(() => {
    const lost = filteredLeads.filter((l) => l.stageClassification === 'LOST');
    const map = new Map<string, number>();
    for (const l of lost) {
      const r = l.lostReason ?? 'Unspecified';
      map.set(r, (map.get(r) ?? 0) + 1);
    }
    const total = lost.length || 1;
    return [...map.entries()]
      .map(([label, count]) => ({ label, count, pct: Math.round((count / total) * 100) }))
      .sort((a, b) => b.count - a.count);
  }, [filteredLeads]);

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <h2 className="admin-banner__title">
            {isDo ? 'Team Analytics & Reports' : 'Advanced CRM Analytics & Reports'}
          </h2>
          <p className="admin-banner__desc">
            {isDo
              ? 'Filtered strictly to your assigned agents and team records via Supabase RLS. Click any KPI number to inspect matching leads and export CSV.'
              : 'Calculated live from authorized Supabase records across leads, follow-ups, and meetings. Click any KPI number to inspect matching leads and export CSV.'}
          </p>
        </div>
        <div className="agent-filter-group">
          <button
            type="button"
            className="btn-primary"
            onClick={() => exportLeadsCsv(filteredLeads, 'filtered-leads')}
            disabled={filteredLeads.length === 0}
          >
            Export CSV ({filteredLeads.length})
          </button>
          <button type="button" className="btn-secondary" onClick={() => setFilters(INITIAL_FILTERS)}>
            Reset Filters
          </button>
          <button type="button" className="btn-secondary" onClick={() => void load()} disabled={isLoading}>
            <RefreshIcon size={15} />
            Refresh
          </button>
        </div>
      </section>

      {data.error && (
        <div className="agent-warning-banner agent-warning-banner--error" role="alert">
          <AlertCircleIcon size={18} />
          <span>{data.error}</span>
        </div>
      )}

      <section className="panel">
        <div className="agent-form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(11rem, 1fr))' }}>
          <div className="agent-form-field">
            <label htmlFor="af-from" className="agent-form-label">From Date</label>
            <input id="af-from" type="date" className="admin-input" value={filters.dateFrom} onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))} />
          </div>
          <div className="agent-form-field">
            <label htmlFor="af-to" className="agent-form-label">To Date</label>
            <input id="af-to" type="date" className="admin-input" value={filters.dateTo} onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))} />
          </div>
          <div className="agent-form-field">
            <label htmlFor="af-month" className="agent-form-label">Month</label>
            <select id="af-month" className="admin-select" value={filters.month} onChange={(e) => setFilters((f) => ({ ...f, month: e.target.value }))}>
              <option value="all">All Months</option>
              {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
          <div className="agent-form-field">
            <label htmlFor="af-year" className="agent-form-label">Year</label>
            <select id="af-year" className="admin-select" value={filters.year} onChange={(e) => setFilters((f) => ({ ...f, year: e.target.value }))}>
              <option value="all">All Years</option>
              {yearOptions.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
          <div className="agent-form-field">
            <label htmlFor="af-agent" className="agent-form-label">Agent</label>
            <select id="af-agent" className="admin-select" value={filters.agentId} onChange={(e) => setFilters((f) => ({ ...f, agentId: e.target.value }))}>
              <option value="all">All Agents</option>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.fullName}</option>)}
            </select>
          </div>
          {!isDo && (
            <div className="agent-form-field">
              <label htmlFor="af-do" className="agent-form-label">DO</label>
              <select id="af-do" className="admin-select" value={filters.doId} onChange={(e) => setFilters((f) => ({ ...f, doId: e.target.value }))}>
                <option value="all">All DOs</option>
                {dos.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
              </select>
            </div>
          )}
          <div className="agent-form-field">
            <label htmlFor="af-prod" className="agent-form-label">Product</label>
            <select id="af-prod" className="admin-select" value={filters.productId} onChange={(e) => setFilters((f) => ({ ...f, productId: e.target.value }))}>
              <option value="all">All Products</option>
              {data.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="agent-form-field">
            <label htmlFor="af-stage" className="agent-form-label">Stage</label>
            <select id="af-stage" className="admin-select" value={filters.stageId} onChange={(e) => setFilters((f) => ({ ...f, stageId: e.target.value }))}>
              <option value="all">All Stages</option>
              {data.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="agent-form-field">
            <label htmlFor="af-source" className="agent-form-label">Source</label>
            <select id="af-source" className="admin-select" value={filters.source} onChange={(e) => setFilters((f) => ({ ...f, source: e.target.value }))}>
              <option value="all">All Sources</option>
              {sourceOptions.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="agent-form-field">
            <label htmlFor="af-area" className="agent-form-label">Area</label>
            <select id="af-area" className="admin-select" value={filters.area} onChange={(e) => setFilters((f) => ({ ...f, area: e.target.value }))}>
              <option value="all">All Areas</option>
              {areaOptions.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
          <div className="agent-form-field" style={{ justifyContent: 'flex-end' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.84rem', cursor: 'pointer', paddingBottom: '0.5rem' }}>
              <input
                type="checkbox"
                checked={filters.staleOnly}
                onChange={(e) => setFilters((f) => ({ ...f, staleOnly: e.target.checked }))}
              />
              Stale Leads Only (14d+)
            </label>
          </div>
        </div>
      </section>

      <div className="agent-stats-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(13rem, 1fr))' }}>
        {kpiCards.map(({ metric, onClick }) => (
          <StatCard key={metric.id} metric={metric} onClick={onClick} />
        ))}
      </div>

      <section className="panel">
        <div className="panel__header">
          <h3 className="panel__title">Monthly Lead Generation, Conversion &amp; Premium Trends</h3>
        </div>
        {monthlyRows.length > 0 ? (
          <div className="agent-table-wrap">
            <table className="agent-table">
              <thead><tr><th>Month</th><th>Leads Created</th><th>Policies Issued</th><th>Conversion %</th><th>Premium</th></tr></thead>
              <tbody>
                {monthlyRows.map((r) => (
                  <tr key={r.monthKey}>
                    <td><strong>{formatIstMonthLabel(r.monthKey)}</strong></td>
                    <td>{r.leadsCreated}</td>
                    <td>{r.policiesIssued}</td>
                    <td>{r.conversionPct}%</td>
                    <td>{formatInrCurrency(r.premiumAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="agent-form-hint">No leads match the selected filters.</p>}
      </section>

      <section className="panel">
        <div className="panel__header">
          <h3 className="panel__title">Conversion Funnel</h3>
          <p className="panel__subtitle">Current stage distribution across ordered stages ({filteredLeads.length} matching leads)</p>
        </div>
        {funnelRows.length > 0 && filteredLeads.length > 0 ? (
          <div className="agent-perf-card">
            {funnelRows.map((row) => (
              <div key={row.id} className="agent-perf-row">
                <div className="agent-perf-row__top">
                  <button
                    type="button"
                    onClick={() =>
                      setDrilldown({
                        title: `Stage: ${row.name} (${row.count})`,
                        leads: filteredLeads.filter((l) => l.stageId === row.id),
                      })
                    }
                    style={{ all: 'unset', cursor: 'pointer', fontWeight: 700, color: 'var(--blue-700)' }}
                  >
                    {row.name}
                  </button>
                  <span>{row.count} lead{row.count === 1 ? '' : 's'} ({row.pct}%)</span>
                </div>
                <div className="agent-progress-track">
                  <div
                    className={`agent-progress-fill${row.classification === 'WON' ? ' agent-progress-fill--complete' : ''}`}
                    style={{
                      width: `${Math.max(row.count > 0 ? 4 : 0, row.pct)}%`,
                      ...(row.classification === 'LOST' ? { backgroundColor: 'var(--red-600)' } : {}),
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        ) : <p className="agent-form-hint">No leads in the selected range to build the funnel.</p>}
      </section>

      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel__header"><h3 className="panel__title">Agent Ranking &amp; Performance</h3></div>
          {agentRows.length > 0 ? (
            <div className="agent-table-wrap">
              <table className="agent-table">
                <thead><tr><th>Rank</th><th>Agent</th><th>Leads</th><th>Policies</th><th>Conv. %</th><th>Premium</th></tr></thead>
                <tbody>
                  {agentRows.map((r, idx) => (
                    <tr key={r.id}>
                      <td><span className={`pill ${idx === 0 ? 'pill--active' : 'pill--open'}`}>#{idx + 1}</span></td>
                      <td>
                        <button
                          type="button"
                          onClick={() =>
                            setDrilldown({
                              title: `Agent: ${r.name} (${r.leadsCount})`,
                              leads: filteredLeads.filter((l) => l.agentId === r.id),
                            })
                          }
                          style={{ all: 'unset', cursor: 'pointer', fontWeight: 700, color: 'var(--blue-700)' }}
                        >
                          {r.name}
                        </button>
                      </td>
                      <td>{r.leadsCount}</td>
                      <td>{r.policiesCount}</td>
                      <td>{r.conversionPct}%</td>
                      <td>{formatInrCurrency(r.premiumAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="agent-form-hint">No agent data.</p>}
        </section>

        {!isDo && (
          <section className="panel">
            <div className="panel__header"><h3 className="panel__title">DO-wise Performance</h3></div>
            {doRows.length > 0 ? (
              <div className="agent-table-wrap">
                <table className="agent-table">
                  <thead><tr><th>Development Officer</th><th>Leads</th><th>Policies</th><th>Conv. %</th><th>Premium</th></tr></thead>
                  <tbody>
                    {doRows.map((r) => (
                      <tr key={r.id}><td><strong>{r.name}</strong></td><td>{r.leadsCount}</td><td>{r.policiesCount}</td><td>{r.conversionPct}%</td><td>{formatInrCurrency(r.premiumAmount)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="agent-form-hint">No DO data.</p>}
          </section>
        )}
      </div>

      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel__header"><h3 className="panel__title">Lead Source Analysis</h3></div>
          {sourceBreakdown.length > 0 ? (
            <div className="agent-perf-card">
              {sourceBreakdown.map((b) => (
                <div key={b.label} className="agent-perf-row">
                  <div className="agent-perf-row__top"><strong>{b.label}</strong><span>{b.count} ({b.pct}%)</span></div>
                  <div className="agent-progress-track"><div className="agent-progress-fill" style={{ width: `${b.pct}%` }} /></div>
                </div>
              ))}
            </div>
          ) : <p className="agent-form-hint">No lead source data.</p>}
        </section>

        <section className="panel">
          <div className="panel__header"><h3 className="panel__title">Lost Lead Reasons</h3></div>
          {lostBreakdown.length > 0 ? (
            <div className="agent-perf-card">
              {lostBreakdown.map((b) => (
                <div key={b.label} className="agent-perf-row">
                  <div className="agent-perf-row__top"><strong>{b.label}</strong><span>{b.count} ({b.pct}%)</span></div>
                  <div className="agent-progress-track"><div className="agent-progress-fill" style={{ width: `${b.pct}%`, backgroundColor: 'var(--red-600)' }} /></div>
                </div>
              ))}
            </div>
          ) : <p className="agent-form-hint">No lost leads in the selected range.</p>}
        </section>
      </div>
      <Modal
        isOpen={Boolean(drilldown)}
        title={drilldown?.title ?? 'Matching Leads'}
        size="lg"
        onClose={() => setDrilldown(null)}
        footer={
          <>
            <button
              type="button"
              className="btn-primary"
              disabled={!drilldown || drilldown.leads.length === 0}
              onClick={() => drilldown && exportLeadsCsv(drilldown.leads, 'drilldown')}
            >
              Export CSV ({drilldown?.leads.length ?? 0})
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
                  <th>Mobile</th>
                  <th>Source</th>
                  <th>Area</th>
                  <th>Stage</th>
                  <th>Premium</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {drilldown.leads.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <strong>{l.prospectName}</strong>
                      {isLeadStale(l.stageClassification, l.lastActivityAt) && (
                        <span className="pill pill--lost" style={{ marginLeft: '0.35rem', fontSize: '0.68rem' }}>Stale</span>
                      )}
                    </td>
                    <td>{l.mobileNumber || '—'}</td>
                    <td>{l.leadSource}</td>
                    <td>{l.area ?? '—'}</td>
                    <td>{l.stageId ? (stageNameById.get(l.stageId) ?? '—') : '—'}</td>
                    <td>{formatInrCurrency(l.premiumAmount > 0 ? l.premiumAmount : l.expectedPremium)}</td>
                    <td>{formatIstDate(l.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="agent-form-hint">No leads match this metric under the active filters.</p>
        )}
      </Modal>
    </div>
  );
}
