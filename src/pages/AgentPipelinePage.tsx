import { useMemo, useState } from 'react';
import type { AgentLead } from '../types/agent';
import { useAdminData } from '../hooks/useAdminData';
import { useAgentData } from '../hooks/useAgentData';
import { formatInrCurrency, formatIstDateTime } from '../utils/istDate';
import { StageChangeModal } from '../components/StageChangeModal';
import './AdminShared.css';
import './AgentDashboard.css';

export function AgentPipelinePage() {
  const { snapshot, changeLeadStage } = useAgentData();
  const { notify } = useAdminData();

  const [viewMode, setViewMode] = useState<'board' | 'list'>('board');
  const [stageFilter, setStageFilter] = useState('all');
  const [stageModalLead, setStageModalLead] = useState<AgentLead | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const stageById = useMemo(
    () => new Map(snapshot.stages.map((s) => [s.id, s])),
    [snapshot.stages]
  );
  const productById = useMemo(
    () => new Map(snapshot.products.map((p) => [p.id, p])),
    [snapshot.products]
  );

  const filteredLeads = useMemo(
    () =>
      stageFilter === 'all'
        ? snapshot.leads
        : snapshot.leads.filter((l) => l.stageId === stageFilter),
    [snapshot.leads, stageFilter]
  );

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <h2 className="admin-banner__title">Lead Pipeline</h2>
          <p className="admin-banner__desc">
            Move leads across your Phase 4 configured stages. Moving to Policy Issued
            requires policy details; moving to Lost requires a reason and retains the
            record.
          </p>
        </div>

        <div className="agent-filter-group">
          <button
            type="button"
            className={viewMode === 'board' ? 'btn-primary' : 'btn-secondary'}
            onClick={() => setViewMode('board')}
          >
            Board View
          </button>
          <button
            type="button"
            className={viewMode === 'list' ? 'btn-primary' : 'btn-secondary'}
            onClick={() => setViewMode('list')}
          >
            List View
          </button>
        </div>
      </section>

      {viewMode === 'board' ? (
        <div className="agent-kanban-board">
          {snapshot.stages.map((stage) => {
            const leadsInStage = snapshot.leads.filter((l) => l.stageId === stage.id);
            return (
              <div key={stage.id} className="agent-kanban-col">
                <div className="agent-kanban-col__header">
                  <span className="agent-kanban-col__title">
                    {stage.stageOrder}. {stage.name}
                  </span>
                  <span className="agent-kanban-col__count">{leadsInStage.length}</span>
                </div>

                {leadsInStage.length > 0 ? (
                  leadsInStage.map((lead) => (
                    <div key={lead.id} className="agent-kanban-card">
                      <span className="agent-kanban-card__name">{lead.prospectName}</span>
                      <span className="agent-kanban-card__meta">
                        {lead.mobileNumber || 'No mobile'} ·{' '}
                        {lead.productId ? productById.get(lead.productId)?.name ?? '—' : '—'}
                      </span>
                      <span className="agent-kanban-card__meta">
                        Premium:{' '}
                        <strong>
                          {formatInrCurrency(
                            lead.premiumAmount > 0 ? lead.premiumAmount : lead.expectedPremium
                          )}
                        </strong>
                      </span>
                      {lead.policyNumber && (
                        <span style={{ fontSize: '0.72rem', color: 'var(--green-700)', fontWeight: 600 }}>
                          Policy: {lead.policyNumber}
                        </span>
                      )}
                      {lead.lostReason && (
                        <span style={{ fontSize: '0.72rem', color: 'var(--red-600)' }}>
                          Lost: {lead.lostReason}
                        </span>
                      )}
                      <div className="agent-kanban-card__actions">
                        <button
                          type="button"
                          className="btn-secondary btn-secondary--sm"
                          onClick={() => setStageModalLead(lead)}
                        >
                          Move Stage
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="agent-form-hint">No leads in this stage.</p>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <section className="panel">
          <div className="agent-toolbar-row" style={{ marginBlockEnd: '1rem' }}>
            <select
              className="admin-select"
              aria-label="Filter by stage"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
            >
              <option value="all">All Stages</option>
              {snapshot.stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.stageOrder}. {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="agent-table-wrap">
            <table className="agent-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Stage</th>
                  <th>Classification</th>
                  <th>Premium</th>
                  <th>Updated</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredLeads.map((lead) => {
                  const stage = lead.stageId ? stageById.get(lead.stageId) : undefined;
                  return (
                    <tr key={lead.id}>
                      <td><strong>{lead.prospectName}</strong></td>
                      <td>{stage?.name ?? '—'}</td>
                      <td>
                        <span
                          className={`pill ${
                            lead.stageClassification === 'WON'
                              ? 'pill--active'
                              : lead.stageClassification === 'LOST'
                                ? 'pill--lost'
                                : 'pill--warning'
                          }`}
                        >
                          {lead.stageClassification}
                        </span>
                      </td>
                      <td>
                        {formatInrCurrency(
                          lead.premiumAmount > 0 ? lead.premiumAmount : lead.expectedPremium
                        )}
                      </td>
                      <td>{formatIstDateTime(lead.updatedAt)}</td>
                      <td>
                        <button
                          type="button"
                          className="btn-secondary btn-secondary--sm"
                          onClick={() => setStageModalLead(lead)}
                        >
                          Change Stage
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel__header">
          <div>
            <h3 className="panel__title">Recent Stage History</h3>
            <p className="panel__subtitle">
              Audit trail of previous stage, new stage, timestamp, and notes
            </p>
          </div>
        </div>
        {snapshot.stageHistory.length > 0 ? (
          <div className="agent-timeline">
            {snapshot.stageHistory.slice(0, 10).map((h) => {
              const lead = snapshot.leads.find((l) => l.id === h.leadId);
              return (
                <div key={h.id} className="agent-timeline__item">
                  <span className="agent-timeline__title">
                    {lead?.prospectName ?? 'Lead'}: {h.previousStageName ?? 'Created'} → {h.newStageName}
                  </span>
                  <span className="agent-timeline__meta">
                    {formatIstDateTime(h.createdAt)}
                  </span>
                  {h.notes && <span className="agent-timeline__notes">{h.notes}</span>}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="agent-form-hint">No stage transitions logged yet.</p>
        )}
      </section>

      <StageChangeModal
        isOpen={Boolean(stageModalLead)}
        lead={stageModalLead}
        stages={snapshot.stages}
        isSubmitting={isUpdating}
        onClose={() => setStageModalLead(null)}
        onConfirm={async (input) => {
          if (!stageModalLead) return { ok: false, error: 'No lead selected.' };
          setIsUpdating(true);
          try {
            const res = await changeLeadStage(stageModalLead, input);
            if (!res.ok) return { ok: false, error: res.error };
            notify('success', 'Stage changed', res.message ?? 'Pipeline updated.');
            setStageModalLead(null);
            return { ok: true };
          } finally {
            setIsUpdating(false);
          }
        }}
      />
    </div>
  );
}
