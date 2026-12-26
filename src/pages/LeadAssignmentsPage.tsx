import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AssignableLead,
  AssignableProfile,
  LeadAssignmentHistoryEntry,
} from '../types/phase7';
import { useAdminData } from '../hooks/useAdminData';
import { useAuth } from '../hooks/useAuth';
import { notificationService } from '../services/notificationService';
import { formatIstDateTime } from '../utils/istDate';
import { AlertCircleIcon, InboxEmptyIcon, RefreshIcon } from '../components/Icons';
import { Modal } from '../components/Modal';
import './AdminShared.css';
import './AgentDashboard.css';

export function LeadAssignmentsPage() {
  const { user } = useAuth();
  const { notify } = useAdminData();

  const [leads, setLeads] = useState<AssignableLead[]>([]);
  const [profiles, setProfiles] = useState<AssignableProfile[]>([]);
  const [history, setHistory] = useState<LeadAssignmentHistoryEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedLead, setSelectedLead] = useState<AssignableLead | null>(null);
  const [targetAgentId, setTargetAgentId] = useState('');
  const [reason, setReason] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await notificationService.loadAssignmentData();
      setLeads(res.leads);
      setProfiles(res.profiles);
      setHistory(res.history);
      setError(res.error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const profileById = useMemo(
    () => new Map(profiles.map((p) => [p.id, p])),
    [profiles]
  );

  const leadById = useMemo(
    () => new Map(leads.map((l) => [l.id, l])),
    [leads]
  );

  const assignableAgents = useMemo(() => {
    const agents = profiles.filter((p) => p.role === 'agent' && p.status === 'active');
    if (user?.role === 'development_officer') {
      return agents.filter((a) => a.assignedDoId === user.id);
    }
    return agents;
  }, [profiles, user]);

  const openReassign = (lead: AssignableLead) => {
    setSelectedLead(lead);
    const other = assignableAgents.find((a) => a.id !== lead.agentId);
    setTargetAgentId(other?.id ?? assignableAgents[0]?.id ?? '');
    setReason('');
  };

  const handleConfirm = async () => {
    if (!selectedLead || !user) return;
    const targetAgent = profileById.get(targetAgentId);
    if (!targetAgent) {
      notify('error', 'Select agent', 'Choose a valid agent to assign.');
      return;
    }
    const newDoId =
      user.role === 'development_officer'
        ? user.id
        : (targetAgent.assignedDoId ?? selectedLead.doId);

    setIsSaving(true);
    try {
      const res = await notificationService.reassignLead({
        lead: selectedLead,
        newAgentId: targetAgent.id,
        newDoId,
        assignedBy: user.id,
        reason,
      });
      if (!res.ok) {
        notify('error', 'Reassignment failed', res.error);
        return;
      }
      notify('success', 'Lead assigned', res.message);
      setSelectedLead(null);
      await load();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <h2 className="admin-banner__title">Lead Assignments &amp; History</h2>
          <p className="admin-banner__desc">
            Assign or reassign customer leads within your authorized scope. Every change
            records previous agent, new agent, actor, timestamp, and reason — and notifies
            affected agents automatically.
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => void load()}
          disabled={isLoading}
        >
          <RefreshIcon size={15} />
          Refresh
        </button>
      </section>

      {error && (
        <div className="agent-warning-banner agent-warning-banner--error" role="alert">
          <AlertCircleIcon size={18} />
          <span>{error}</span>
        </div>
      )}

      <section className="panel">
        <div className="panel__header">
          <div>
            <h3 className="panel__title">Authorized Leads ({leads.length})</h3>
            <p className="panel__subtitle">
              {user?.role === 'development_officer'
                ? 'Only leads within your DO unit can be reassigned.'
                : 'Master Admin organizational view.'}
            </p>
          </div>
        </div>

        {leads.length > 0 ? (
          <div className="agent-table-wrap">
            <table className="agent-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Mobile</th>
                  <th>Current Agent</th>
                  <th>DO</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {leads.map((l) => (
                  <tr key={l.id}>
                    <td><strong>{l.prospectName}</strong></td>
                    <td>{l.mobileNumber || '—'}</td>
                    <td>{profileById.get(l.agentId)?.fullName ?? 'Agent'}</td>
                    <td>{profileById.get(l.doId)?.fullName ?? 'DO'}</td>
                    <td>
                      <span
                        className={`pill ${
                          l.stageClassification === 'WON'
                            ? 'pill--active'
                            : l.stageClassification === 'LOST'
                              ? 'pill--lost'
                              : 'pill--warning'
                        }`}
                      >
                        {l.stageClassification}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn-secondary btn-secondary--sm"
                        onClick={() => openReassign(l)}
                        disabled={assignableAgents.length === 0}
                      >
                        Reassign
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state empty-state--compact">
            <span className="empty-state__icon" aria-hidden="true">
              <InboxEmptyIcon size={22} />
            </span>
            <p className="empty-state__title">No leads available</p>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel__header">
          <div>
            <h3 className="panel__title">Assignment History ({history.length})</h3>
            <p className="panel__subtitle">Append-only audit trail</p>
          </div>
        </div>
        {history.length > 0 ? (
          <div className="agent-table-wrap">
            <table className="agent-table">
              <thead>
                <tr>
                  <th>Lead</th>
                  <th>Previous Agent</th>
                  <th>New Agent</th>
                  <th>Assigned By</th>
                  <th>Reason</th>
                  <th>Date (IST)</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td><strong>{leadById.get(h.leadId)?.prospectName ?? 'Lead'}</strong></td>
                    <td>{h.previousAgentId ? profileById.get(h.previousAgentId)?.fullName ?? '—' : '—'}</td>
                    <td>{profileById.get(h.newAgentId)?.fullName ?? '—'}</td>
                    <td>{profileById.get(h.assignedBy)?.fullName ?? '—'}</td>
                    <td>{h.reason ?? '—'}</td>
                    <td>{formatIstDateTime(h.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="agent-form-hint">No lead reassignments recorded yet.</p>
        )}
      </section>

      <Modal
        isOpen={Boolean(selectedLead)}
        title="Assign / Reassign Lead"
        subtitle={selectedLead?.prospectName}
        size="sm"
        onClose={() => setSelectedLead(null)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setSelectedLead(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void handleConfirm()}
              disabled={isSaving || !targetAgentId}
            >
              {isSaving ? 'Saving...' : 'Confirm Assignment'}
            </button>
          </>
        }
      >
        <div className="agent-form-grid">
          <div className="agent-form-field agent-form-field--full">
            <label htmlFor="assign-agent" className="agent-form-label">Target Agent *</label>
            <select
              id="assign-agent"
              className="admin-select"
              value={targetAgentId}
              onChange={(e) => setTargetAgentId(e.target.value)}
            >
              {assignableAgents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.fullName} ({a.email})
                </option>
              ))}
            </select>
          </div>
          <div className="agent-form-field agent-form-field--full">
            <label htmlFor="assign-reason" className="agent-form-label">Reassignment Reason</label>
            <textarea
              id="assign-reason"
              rows={2}
              className="admin-input"
              placeholder="Optional reason saved to audit history..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
