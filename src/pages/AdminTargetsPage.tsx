import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useAdminData } from '../hooks/useAdminData';
import { useAuth } from '../hooks/useAuth';
import { supabaseRestRequest } from '../lib/supabaseConfig';
import {
  formatInrCurrency,
  formatIstMonthLabel,
  getCurrentIstMonthKey,
  getIstMonthUtcBounds,
  getRecentIstMonthOptions,
  monthKeyToDbDate,
} from '../utils/istDate';
import { AlertCircleIcon, EditIcon, InboxEmptyIcon, PlusIcon } from '../components/Icons';
import { Modal } from '../components/Modal';
import './AdminShared.css';
import './DoDashboard.css';
import './DoTargets.css';

interface DbLeadRow {
  id: string;
  agent_id: string;
  stage_classification: string;
  premium_amount: number | string | null;
  policy_issued_at: string | null;
  created_at: string;
}

interface DbVisitRow {
  id: string;
  agent_id: string;
  visited_at: string;
}

interface DbMeetingRow {
  id: string;
  agent_id: string;
  requested_to_role: string;
  status: string;
  scheduled_at: string | null;
  completed_at: string | null;
  updated_at: string;
}

interface DbTargetRow {
  id: string;
  agent_id: string;
  do_id: string;
  target_month: string;
  leads_target: number;
  meetings_target: number;
  policies_target: number;
  expected_premium_target: number | string;
}

function progress(target: number, actual: number) {
  const safeTarget = Math.max(0, target);
  const safeActual = Math.max(0, actual);
  return {
    target: safeTarget,
    actual: safeActual,
    remaining: Math.max(0, safeTarget - safeActual),
    pct: safeTarget > 0 ? Math.round((safeActual / safeTarget) * 100) : safeActual > 0 ? 100 : 0,
  };
}

function inBounds(iso: string | null | undefined, startIso: string, endIso: string): boolean {
  if (!iso) return false;
  const ts = Date.parse(iso);
  return !Number.isNaN(ts) && ts >= Date.parse(startIso) && ts < Date.parse(endIso);
}

/**
 * Target setting & Target vs Actual for Master Admin's direct agents.
 * Meetings held = logged customer visits + completed Master Admin meetings
 * (plus any completed DO meetings if moved), bounded by IST month.
 */
export function AdminTargetsPage() {
  const { user } = useAuth();
  const { snapshot, notify } = useAdminData();
  const monthOptions = useMemo(() => getRecentIstMonthOptions(12), []);
  const [monthKey, setMonthKey] = useState(getCurrentIstMonthKey);

  const [leads, setLeads] = useState<DbLeadRow[]>([]);
  const [visits, setVisits] = useState<DbVisitRow[]>([]);
  const [meetings, setMeetings] = useState<DbMeetingRow[]>([]);
  const [targets, setTargets] = useState<DbTargetRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [agentId, setAgentId] = useState('');
  const [leadsTarget, setLeadsTarget] = useState(0);
  const [meetingsTarget, setMeetingsTarget] = useState(0);
  const [policiesTarget, setPoliciesTarget] = useState(0);
  const [premiumTarget, setPremiumTarget] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const directAgents = useMemo(
    () => (user ? snapshot.agents.filter((a) => a.assignedDoId === user.id) : []),
    [snapshot.agents, user]
  );

  const load = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    setError(null);
    const dbMonth = encodeURIComponent(monthKeyToDbDate(monthKey));
    const [lRes, vRes, mRes, tRes] = await Promise.all([
      supabaseRestRequest<DbLeadRow[]>(`leads?do_id=eq.${encodeURIComponent(user.id)}&select=id,agent_id,stage_classification,premium_amount,policy_issued_at,created_at`),
      supabaseRestRequest<DbVisitRow[]>(`customer_visits?do_id=eq.${encodeURIComponent(user.id)}&select=id,agent_id,visited_at`),
      supabaseRestRequest<DbMeetingRow[]>(`meeting_requests?status=eq.completed&select=id,agent_id,requested_to_role,status,scheduled_at,completed_at,updated_at`),
      supabaseRestRequest<DbTargetRow[]>(`monthly_targets?do_id=eq.${encodeURIComponent(user.id)}&target_month=eq.${dbMonth}`),
    ]);
    const firstErr = [lRes, vRes, mRes, tRes].find((r) => !r.ok);
    if (firstErr && !firstErr.ok) {
      setError(firstErr.error.message);
      setIsLoading(false);
      return;
    }
    setLeads(lRes.ok ? lRes.data : []);
    setVisits(vRes.ok ? vRes.data : []);
    setMeetings(mRes.ok ? mRes.data : []);
    setTargets(tRes.ok ? tRes.data : []);
    setIsLoading(false);
  }, [user, monthKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => {
    const { startIso, endIso } = getIstMonthUtcBounds(monthKey);
    const targetByAgent = new Map(targets.map((t) => [t.agent_id, t]));
    return directAgents.map((agent) => {
      const t = targetByAgent.get(agent.id) ?? null;
      const leadsActual = leads.filter(
        (l) => l.agent_id === agent.id && inBounds(l.created_at, startIso, endIso)
      ).length;
      const visitsActual = visits.filter(
        (v) => v.agent_id === agent.id && inBounds(v.visited_at, startIso, endIso)
      ).length;
      const completedMeetingsActual = meetings.filter(
        (m) =>
          m.agent_id === agent.id &&
          inBounds(m.completed_at ?? m.scheduled_at ?? m.updated_at, startIso, endIso)
      ).length;
      const policiesList = leads.filter(
        (l) =>
          l.agent_id === agent.id &&
          l.stage_classification === 'WON' &&
          inBounds(l.policy_issued_at ?? l.created_at, startIso, endIso)
      );
      const premiumActual = policiesList.reduce(
        (sum, l) => sum + (Number(l.premium_amount ?? 0) || 0),
        0
      );

      return {
        agent,
        target: t,
        leads: progress(t?.leads_target ?? 0, leadsActual),
        meetings: progress(t?.meetings_target ?? 0, visitsActual + completedMeetingsActual),
        visitsActual,
        completedMeetingsActual,
        policies: progress(t?.policies_target ?? 0, policiesList.length),
        premium: progress(Number(t?.expected_premium_target ?? 0) || 0, premiumActual),
      };
    });
  }, [directAgents, leads, visits, meetings, targets, monthKey]);

  const openModal = (row?: (typeof rows)[number]) => {
    setFormError(null);
    if (row) {
      setEditingId(row.target?.id);
      setAgentId(row.agent.id);
      setLeadsTarget(row.target?.leads_target ?? 0);
      setMeetingsTarget(row.target?.meetings_target ?? 0);
      setPoliciesTarget(row.target?.policies_target ?? 0);
      setPremiumTarget(Number(row.target?.expected_premium_target ?? 0) || 0);
    } else {
      const first = rows.find((r) => !r.target) ?? rows[0];
      setEditingId(undefined);
      setAgentId(first?.agent.id ?? '');
      setLeadsTarget(0);
      setMeetingsTarget(0);
      setPoliciesTarget(0);
      setPremiumTarget(0);
    }
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user || !agentId) {
      setFormError('Select a direct agent.');
      return;
    }
    setIsSaving(true);
    setFormError(null);
    const body = {
      agent_id: agentId,
      do_id: user.id,
      target_month: monthKeyToDbDate(monthKey),
      leads_target: Math.max(0, Math.round(leadsTarget)),
      meetings_target: Math.max(0, Math.round(meetingsTarget)),
      policies_target: Math.max(0, Math.round(policiesTarget)),
      expected_premium_target: Math.max(0, Number(premiumTarget) || 0),
    };
    const res = editingId
      ? await supabaseRestRequest<DbTargetRow[]>(
          `monthly_targets?id=eq.${encodeURIComponent(editingId)}`,
          { method: 'PATCH', prefer: 'return=representation', body }
        )
      : await supabaseRestRequest<DbTargetRow[]>('monthly_targets', {
          method: 'POST',
          prefer: 'return=representation',
          body,
        });
    setIsSaving(false);
    if (!res.ok) {
      setFormError(
        res.error.code === '23505'
          ? `A target already exists for this agent in ${monthKey}. Edit the existing target instead.`
          : res.error.message
      );
      return;
    }
    notify('success', editingId ? 'Target updated' : 'Target saved', formatIstMonthLabel(monthKey));
    setIsModalOpen(false);
    await load();
  };

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <div className="admin-banner__eyebrow">
            <span className="admin-dev-tag">Master Admin Direct Team · IST</span>
          </div>
          <h2 className="admin-banner__title">Direct Team Monthly Targets</h2>
          <p className="admin-banner__desc">
            Set monthly targets and track Target vs Actual for agents owned directly by Master Admin.
            Meetings held = logged customer visits + completed Master Admin meetings.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <select
            className="admin-select"
            aria-label="Reporting month (IST)"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
          >
            {monthOptions.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <button
            type="button"
            className="btn-primary"
            onClick={() => openModal()}
            disabled={directAgents.length === 0}
          >
            <PlusIcon size={16} />
            Set Target
          </button>
        </div>
      </section>

      {error && (
        <div className="do-config-alert do-config-alert--error" role="alert">
          <AlertCircleIcon size={20} />
          <div className="do-config-alert__copy">
            <p className="do-config-alert__title">Database error</p>
            <p>{error}</p>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="admin-loading" role="status">
          <span className="admin-spinner" aria-hidden="true" />
          <span>Loading direct team targets...</span>
        </div>
      ) : rows.length > 0 ? (
        <div className="targets-grid">
          {rows.map((row) => (
            <div key={row.agent.id} className="panel" style={{ padding: '1.25rem' }}>
              <div className="panel__header" style={{ marginBottom: '1rem' }}>
                <div>
                  <h3 className="panel__title">{row.agent.fullName}</h3>
                  <p className="panel__subtitle">
                    {row.agent.email} · Visits: {row.visitsActual} + Completed Meetings: {row.completedMeetingsActual}
                  </p>
                </div>
                <button type="button" className="icon-btn" onClick={() => openModal(row)}>
                  <EditIcon size={14} />
                  {row.target ? 'Edit' : 'Set Target'}
                </button>
              </div>
              <div className="target-metrics-grid">
                {[
                  { label: 'Leads Added', p: row.leads, fmt: String },
                  { label: 'Meetings Held', p: row.meetings, fmt: String },
                  { label: 'Policies Issued', p: row.policies, fmt: String },
                  { label: 'Actual Premium', p: row.premium, fmt: formatInrCurrency },
                ].map(({ label, p, fmt }) => (
                  <div key={label} className="target-metric">
                    <div className="target-metric__top">
                      <span className="target-metric__label">{label}</span>
                      <span className={`target-metric__pct${p.target > 0 && p.pct >= 100 ? ' target-metric__pct--complete' : ''}`}>
                        {p.pct}%
                      </span>
                    </div>
                    <div className="do-progress-track">
                      <div
                        className={`do-progress-fill${p.target > 0 && p.pct >= 100 ? ' do-progress-fill--complete' : ''}`}
                        style={{ width: `${Math.min(100, p.pct)}%` }}
                      />
                    </div>
                    <div className="target-metric__stats">
                      <span>Target: <strong>{fmt(p.target)}</strong></span>
                      <span>Actual: <strong>{fmt(p.actual)}</strong></span>
                      <span>Remaining: <strong>{fmt(p.remaining)}</strong></span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <span className="empty-state__icon" aria-hidden="true">
            <InboxEmptyIcon size={24} />
          </span>
          <p className="empty-state__title">No direct agents yet</p>
          <p className="empty-state__desc">
            Add an agent owned directly by Master Admin from Manage Agents to set monthly targets here.
          </p>
        </div>
      )}

      <Modal
        isOpen={isModalOpen}
        title={editingId ? 'Edit Direct Agent Target' : 'Set Direct Agent Target'}
        subtitle={formatIstMonthLabel(monthKey)}
        size="sm"
        onClose={() => !isSaving && setIsModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setIsModalOpen(false)} disabled={isSaving}>
              Cancel
            </button>
            <button type="submit" form="admin-target-form" className="btn-primary" disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save Target'}
            </button>
          </>
        }
      >
        <form id="admin-target-form" className="admin-form" onSubmit={handleSubmit} noValidate>
          {formError && <div className="form-error-banner" role="alert">{formError}</div>}
          <div className="form-field">
            <label htmlFor="at-agent" className="form-field__label">Direct Agent *</label>
            <select
              id="at-agent"
              className="form-field__select"
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              disabled={Boolean(editingId)}
            >
              {directAgents.map((a) => (
                <option key={a.id} value={a.id}>{a.fullName}</option>
              ))}
            </select>
          </div>
          <div className="admin-form__grid">
            <div className="form-field">
              <label htmlFor="at-leads" className="form-field__label">Leads Target</label>
              <input id="at-leads" type="number" min="0" className="form-field__input" value={leadsTarget} onChange={(e) => setLeadsTarget(Number(e.target.value))} />
            </div>
            <div className="form-field">
              <label htmlFor="at-meetings" className="form-field__label">Meetings Target</label>
              <input id="at-meetings" type="number" min="0" className="form-field__input" value={meetingsTarget} onChange={(e) => setMeetingsTarget(Number(e.target.value))} />
            </div>
            <div className="form-field">
              <label htmlFor="at-policies" className="form-field__label">Policies Target</label>
              <input id="at-policies" type="number" min="0" className="form-field__input" value={policiesTarget} onChange={(e) => setPoliciesTarget(Number(e.target.value))} />
            </div>
            <div className="form-field">
              <label htmlFor="at-premium" className="form-field__label">Actual Premium Target (INR)</label>
              <input id="at-premium" type="number" min="0" className="form-field__input" value={premiumTarget} onChange={(e) => setPremiumTarget(Number(e.target.value))} />
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
