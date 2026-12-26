import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import type { AgentMonthlyPerformance, MetricProgress, UpsertTargetInput } from '../types/do';
import { useDoData } from '../hooks/useDoData';
import {
  formatInrCurrency,
  formatIstMonthLabel,
  getRecentIstMonthOptions,
} from '../utils/istDate';
import { AlertCircleIcon, EditIcon, InboxEmptyIcon, PlusIcon } from '../components/Icons';
import { Modal } from '../components/Modal';
import './AdminShared.css';
import './DoDashboard.css';
import './DoTargets.css';

function MetricBar({
  label,
  progress,
  format = (n: number) => String(n),
}: {
  readonly label: string;
  readonly progress: MetricProgress;
  readonly format?: (value: number) => string;
}) {
  const isDone = progress.target > 0 && progress.achievementPct >= 100;
  return (
    <div className="target-metric">
      <div className="target-metric__top">
        <span className="target-metric__label">{label}</span>
        <span className={`target-metric__pct${isDone ? ' target-metric__pct--complete' : ''}`}>
          {progress.achievementPct}%
        </span>
      </div>
      <div className="do-progress-track" role="progressbar" aria-valuenow={progress.achievementPct} aria-valuemin={0} aria-valuemax={100} aria-label={`${label} achievement`}>
        <div
          className={`do-progress-fill${isDone ? ' do-progress-fill--complete' : ''}`}
          style={{ width: `${Math.min(100, progress.achievementPct)}%` }}
        />
      </div>
      <div className="target-metric__stats">
        <span>Target: <strong>{format(progress.target)}</strong></span>
        <span>Actual: <strong>{format(progress.actual)}</strong></span>
        <span>Remaining: <strong>{format(progress.remaining)}</strong></span>
      </div>
    </div>
  );
}

export function DoTargetsPage() {
  const { snapshot, monthKey, isLoading, setMonthKey, upsertTarget } = useDoData();
  const monthOptions = useMemo(() => getRecentIstMonthOptions(12), []);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTargetId, setEditingTargetId] = useState<string | undefined>(undefined);
  const [formValues, setFormValues] = useState<UpsertTargetInput>({
    agentId: '',
    targetMonth: monthKey,
    leadsTarget: 0,
    meetingsTarget: 0,
    policiesTarget: 0,
    expectedPremiumTarget: 0,
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const openTargetModal = (row?: AgentMonthlyPerformance) => {
    setFormError(null);
    if (row) {
      setEditingTargetId(row.target?.id);
      setFormValues({
        agentId: row.agent.id,
        targetMonth: monthKey,
        leadsTarget: row.target?.leadsTarget ?? 0,
        meetingsTarget: row.target?.meetingsTarget ?? 0,
        policiesTarget: row.target?.policiesTarget ?? 0,
        expectedPremiumTarget: row.target?.expectedPremiumTarget ?? 0,
      });
    } else {
      const firstAgentWithoutTarget = snapshot.performance.find((p) => !p.target);
      setEditingTargetId(undefined);
      setFormValues({
        agentId: firstAgentWithoutTarget?.agent.id ?? snapshot.agents[0]?.id ?? '',
        targetMonth: monthKey,
        leadsTarget: 0,
        meetingsTarget: 0,
        policiesTarget: 0,
        expectedPremiumTarget: 0,
      });
    }
    setIsModalOpen(true);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    // Prevent duplicate target creation client-side in addition to DB unique constraint
    if (!editingTargetId) {
      const duplicate = snapshot.targets.find(
        (t) => t.agentId === formValues.agentId && t.targetMonth === formValues.targetMonth
      );
      if (duplicate) {
        setFormError(
          `A target already exists for this agent in ${formatIstMonthLabel(formValues.targetMonth)}. Click Edit on that agent's card instead.`
        );
        return;
      }
    }

    setIsSubmitting(true);
    const result = await upsertTarget(formValues, editingTargetId);
    setIsSubmitting(false);

    if (!result.ok) {
      setFormError(result.error);
      return;
    }

    setIsModalOpen(false);
  };

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <div className="admin-banner__eyebrow">
            <span className="admin-dev-tag">IST Monthly Reporting · Supabase</span>
          </div>
          <h2 className="admin-banner__title">Monthly Target Management</h2>
          <p className="admin-banner__desc">
            Assign and update monthly targets per agent in Indian Standard Time
            (Asia/Kolkata). Duplicate targets for the same agent and month are
            prevented by a unique database constraint.
          </p>
        </div>

        <div className="do-month-controls">
          <select
            className="admin-select"
            aria-label="Select target month (IST)"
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
            className="btn-primary"
            onClick={() => openTargetModal()}
            disabled={!snapshot.isConfigured || snapshot.agents.length === 0}
          >
            <PlusIcon size={16} />
            Set Target
          </button>
        </div>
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

      {isLoading ? (
        <div className="admin-loading" role="status" aria-live="polite">
          <span className="admin-spinner" aria-hidden="true" />
          <span>Loading targets for {formatIstMonthLabel(monthKey)}...</span>
        </div>
      ) : snapshot.performance.length > 0 ? (
        <div className="targets-grid">
          {snapshot.performance.map((row) => (
            <article key={row.agent.id} className="target-card">
              <div className="target-card__head">
                <div>
                  <h3 className="target-card__name">{row.agent.fullName}</h3>
                  <p className="target-card__email">
                    {row.target
                      ? `Target set · ${formatIstMonthLabel(monthKey)}`
                      : 'No target set for this month'}
                  </p>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => openTargetModal(row)}
                >
                  <EditIcon size={14} />
                  {row.target ? 'Edit' : 'Set'}
                </button>
              </div>

              <div className="target-metric-list">
                <MetricBar label="Leads Added" progress={row.leads} />
                <MetricBar label="Meetings Held" progress={row.meetings} />
                <MetricBar label="Policies Issued" progress={row.policies} />
                <MetricBar
                  label="Expected Premium"
                  progress={row.premium}
                  format={formatInrCurrency}
                />
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="admin-table-card">
          <div className="empty-state" style={{ margin: '1rem' }}>
            <span className="empty-state__icon" aria-hidden="true">
              <InboxEmptyIcon size={24} />
            </span>
            <p className="empty-state__title">No agents available for targets</p>
            <p className="empty-state__desc">
              {snapshot.isConfigured
                ? 'Add or assign agents under Manage Agents to configure monthly targets.'
                : 'Connect Supabase to load agents and manage monthly targets.'}
            </p>
          </div>
        </div>
      )}

      <Modal
        isOpen={isModalOpen}
        title={editingTargetId ? 'Update Monthly Target' : 'Create Monthly Target'}
        subtitle={`Reporting period: ${formatIstMonthLabel(formValues.targetMonth)} (IST)`}
        onClose={() => !isSubmitting && setIsModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setIsModalOpen(false)}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="do-target-form"
              className="btn-primary"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Saving...' : editingTargetId ? 'Save Target' : 'Create Target'}
            </button>
          </>
        }
      >
        <form id="do-target-form" className="admin-form" onSubmit={handleSubmit} noValidate>
          {formError && (
            <div className="form-error-banner" role="alert">
              {formError}
            </div>
          )}

          <div className="form-field">
            <label htmlFor="tgt-agent" className="form-field__label">
              Agent<span className="form-field__required">*</span>
            </label>
            <select
              id="tgt-agent"
              className="form-field__select"
              value={formValues.agentId}
              disabled={Boolean(editingTargetId)}
              onChange={(e) => setFormValues((p) => ({ ...p, agentId: e.target.value }))}
              required
            >
              <option value="">Select agent...</option>
              {snapshot.agents.map((a) => {
                const hasTarget = snapshot.targets.some((t) => t.agentId === a.id);
                return (
                  <option key={a.id} value={a.id}>
                    {a.fullName}
                    {hasTarget && !editingTargetId ? ' (target already set)' : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="admin-form__grid">
            <div className="form-field">
              <label htmlFor="tgt-leads" className="form-field__label">
                Leads Added Target
              </label>
              <input
                id="tgt-leads"
                type="number"
                min={0}
                className="form-field__input"
                value={formValues.leadsTarget}
                onChange={(e) =>
                  setFormValues((p) => ({ ...p, leadsTarget: Number(e.target.value) || 0 }))
                }
              />
            </div>

            <div className="form-field">
              <label htmlFor="tgt-meetings" className="form-field__label">
                Meetings Held Target
              </label>
              <input
                id="tgt-meetings"
                type="number"
                min={0}
                className="form-field__input"
                value={formValues.meetingsTarget}
                onChange={(e) =>
                  setFormValues((p) => ({ ...p, meetingsTarget: Number(e.target.value) || 0 }))
                }
              />
            </div>

            <div className="form-field">
              <label htmlFor="tgt-policies" className="form-field__label">
                Policies Issued Target
              </label>
              <input
                id="tgt-policies"
                type="number"
                min={0}
                className="form-field__input"
                value={formValues.policiesTarget}
                onChange={(e) =>
                  setFormValues((p) => ({ ...p, policiesTarget: Number(e.target.value) || 0 }))
                }
              />
            </div>

            <div className="form-field">
              <label htmlFor="tgt-premium" className="form-field__label">
                Expected Premium (INR)
              </label>
              <input
                id="tgt-premium"
                type="number"
                min={0}
                step="100"
                className="form-field__input"
                value={formValues.expectedPremiumTarget}
                onChange={(e) =>
                  setFormValues((p) => ({
                    ...p,
                    expectedPremiumTarget: Number(e.target.value) || 0,
                  }))
                }
              />
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
