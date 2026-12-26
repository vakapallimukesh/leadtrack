import { useMemo, useState } from 'react';
import type { AgentFollowUp } from '../types/agent';
import { useAdminData } from '../hooks/useAdminData';
import { useAgentData } from '../hooks/useAgentData';
import {
  formatIstDate,
  formatTime12h,
  getCurrentIstDateKey,
  getFollowUpBucket,
} from '../utils/istDate';
import { AlertCircleIcon, InboxEmptyIcon } from '../components/Icons';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';
import './AdminShared.css';
import './AgentDashboard.css';

type FollowUpTab = 'today' | 'overdue' | 'upcoming' | 'completed' | 'cancelled';

export function AgentFollowUpsPage() {
  const {
    snapshot,
    createFollowUp,
    updateFollowUp,
    setFollowUpStatus,
  } = useAgentData();
  const { notify } = useAdminData();

  const [activeTab, setActiveTab] = useState<FollowUpTab>('today');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AgentFollowUp | null>(null);
  const [leadId, setLeadId] = useState('');
  const [followUpDate, setFollowUpDate] = useState(getCurrentIstDateKey());
  const [followUpTime, setFollowUpTime] = useState('10:00');
  const [purpose, setPurpose] = useState('');
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [confirmAction, setConfirmAction] = useState<{
    followUp: AgentFollowUp;
    status: 'completed' | 'cancelled';
  } | null>(null);

  const leadById = useMemo(
    () => new Map(snapshot.leads.map((l) => [l.id, l])),
    [snapshot.leads]
  );

  const buckets = useMemo(() => {
    const today: AgentFollowUp[] = [];
    const overdue: AgentFollowUp[] = [];
    const upcoming: AgentFollowUp[] = [];
    const completed: AgentFollowUp[] = [];
    const cancelled: AgentFollowUp[] = [];

    for (const f of snapshot.followUps) {
      if (f.status === 'completed') {
        completed.push(f);
      } else if (f.status === 'cancelled') {
        cancelled.push(f);
      } else {
        const b = getFollowUpBucket(f.followUpDate, f.followUpTime);
        if (b === 'overdue') overdue.push(f);
        else if (b === 'today') today.push(f);
        else upcoming.push(f);
      }
    }
    return { today, overdue, upcoming, completed, cancelled };
  }, [snapshot.followUps]);

  const activeList = buckets[activeTab];

  const openCreate = () => {
    setEditing(null);
    setLeadId(snapshot.leads[0]?.id ?? '');
    setFollowUpDate(getCurrentIstDateKey());
    setFollowUpTime('11:00');
    setPurpose('');
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (f: AgentFollowUp) => {
    setEditing(f);
    setLeadId(f.leadId);
    setFollowUpDate(f.followUpDate);
    setFollowUpTime(f.followUpTime);
    setPurpose(f.purpose);
    setNotes(f.notes ?? '');
    setModalOpen(true);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = editing
        ? await updateFollowUp(editing.id, {
            followUpDate,
            followUpTime,
            purpose,
            notes,
          })
        : await createFollowUp({
            leadId,
            followUpDate,
            followUpTime,
            purpose,
            notes,
          });
      if (!res.ok) {
        notify('error', 'Follow-up error', res.error);
        return;
      }
      notify('success', editing ? 'Follow-up updated' : 'Follow-up scheduled', res.message);
      setModalOpen(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <h2 className="admin-banner__title">Follow-ups (IST)</h2>
          <p className="admin-banner__desc">
            Schedule, edit, complete, or cancel customer follow-ups using the
            Asia/Kolkata timezone. Overdue reminders are highlighted automatically.
          </p>
        </div>
        <button
          type="button"
          className="btn-primary"
          onClick={openCreate}
          disabled={snapshot.leads.length === 0}
        >
          + Schedule Follow-up
        </button>
      </section>

      {buckets.overdue.length > 0 && (
        <div className="agent-warning-banner agent-warning-banner--error" role="alert">
          <AlertCircleIcon size={18} />
          <span>
            Reminder: You have <strong>{buckets.overdue.length}</strong> overdue follow-up
            {buckets.overdue.length === 1 ? '' : 's'}. Review the Overdue tab to mark them
            completed or reschedule.
          </span>
        </div>
      )}

      <section className="panel">
        <div className="agent-tabs" style={{ marginBlockEnd: '1rem' }}>
          {(
            [
              ['today', `Today (${buckets.today.length})`],
              ['overdue', `Overdue (${buckets.overdue.length})`],
              ['upcoming', `Upcoming (${buckets.upcoming.length})`],
              ['completed', `Completed (${buckets.completed.length})`],
              ['cancelled', `Cancelled (${buckets.cancelled.length})`],
            ] as const
          ).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              className={`agent-tab${activeTab === tab ? ' agent-tab--active' : ''}`}
              onClick={() => setActiveTab(tab)}
            >
              {label}
            </button>
          ))}
        </div>

        {activeList.length > 0 ? (
          <div className="agent-table-wrap">
            <table className="agent-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Purpose</th>
                  <th>Date (IST)</th>
                  <th>Time (IST)</th>
                  <th>Notes</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {activeList.map((f) => {
                  const lead = leadById.get(f.leadId);
                  return (
                    <tr key={f.id}>
                      <td>
                        <strong>{lead?.prospectName ?? 'Customer'}</strong>
                        <div style={{ fontSize: '0.72rem', color: 'var(--color-text-secondary)' }}>
                          {lead?.mobileNumber ?? ''}
                        </div>
                      </td>
                      <td>{f.purpose}</td>
                      <td>{formatIstDate(f.followUpDate)}</td>
                      <td>{formatTime12h(f.followUpTime)}</td>
                      <td>{f.notes ?? '—'}</td>
                      <td>
                        <span
                          className={`pill ${
                            f.status === 'completed'
                              ? 'pill--active'
                              : f.status === 'cancelled'
                                ? 'pill--lost'
                                : activeTab === 'overdue'
                                  ? 'pill--lost'
                                  : 'pill--warning'
                          }`}
                        >
                          {f.status === 'pending' && activeTab === 'overdue' ? 'Overdue' : f.status}
                        </span>
                      </td>
                      <td>
                        {f.status === 'pending' ? (
                          <div className="agent-row-actions">
                            <button
                              type="button"
                              className="btn-secondary btn-secondary--sm"
                              onClick={() => openEdit(f)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn-primary btn-secondary--sm"
                              onClick={() => setConfirmAction({ followUp: f, status: 'completed' })}
                            >
                              Complete
                            </button>
                            <button
                              type="button"
                              className="btn-secondary btn-secondary--sm"
                              onClick={() => setConfirmAction({ followUp: f, status: 'cancelled' })}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <span className="empty-state__icon" aria-hidden="true">
              <InboxEmptyIcon size={24} />
            </span>
            <p className="empty-state__title">No {activeTab} follow-ups</p>
            <p className="empty-state__desc">
              {snapshot.leads.length === 0
                ? 'Add a customer lead first to schedule a follow-up.'
                : 'Schedule a follow-up to track upcoming customer calls.'}
            </p>
          </div>
        )}
      </section>

      <Modal
        isOpen={modalOpen}
        title={editing ? 'Edit Follow-up' : 'Schedule Follow-up'}
        size="md"
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void handleSave()}
              disabled={isSaving}
            >
              {isSaving ? 'Saving...' : editing ? 'Update Follow-up' : 'Save Follow-up'}
            </button>
          </>
        }
      >
        <div className="agent-form-grid">
          {!editing && (
            <div className="agent-form-field agent-form-field--full">
              <label htmlFor="fu-lead" className="agent-form-label">Customer Lead *</label>
              <select
                id="fu-lead"
                className="admin-select"
                value={leadId}
                onChange={(e) => setLeadId(e.target.value)}
              >
                <option value="">Select lead</option>
                {snapshot.leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.prospectName} ({l.mobileNumber || 'No mobile'})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="agent-form-field">
            <label htmlFor="fu-date" className="agent-form-label">Date (IST) *</label>
            <input
              id="fu-date"
              type="date"
              className="admin-input"
              value={followUpDate}
              onChange={(e) => setFollowUpDate(e.target.value)}
            />
          </div>
          <div className="agent-form-field">
            <label htmlFor="fu-time" className="agent-form-label">Time (IST) *</label>
            <input
              id="fu-time"
              type="time"
              className="admin-input"
              value={followUpTime}
              onChange={(e) => setFollowUpTime(e.target.value)}
            />
          </div>
          <div className="agent-form-field agent-form-field--full">
            <label htmlFor="fu-purpose" className="agent-form-label">Purpose *</label>
            <input
              id="fu-purpose"
              type="text"
              className="admin-input"
              placeholder="e.g. Proposal discussion, KYC collection"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
            />
          </div>
          <div className="agent-form-field agent-form-field--full">
            <label htmlFor="fu-notes" className="agent-form-label">Notes</label>
            <textarea
              id="fu-notes"
              rows={2}
              className="admin-input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(confirmAction)}
        title={
          confirmAction?.status === 'completed'
            ? 'Mark Follow-up Completed?'
            : 'Cancel Follow-up?'
        }
        message={
          confirmAction?.status === 'completed'
            ? `Confirm marking "${confirmAction.followUp.purpose}" as completed.`
            : `Confirm cancelling "${confirmAction?.followUp.purpose ?? ''}".`
        }
        confirmLabel={confirmAction?.status === 'completed' ? 'Mark Completed' : 'Cancel Follow-up'}
        tone={confirmAction?.status === 'completed' ? 'primary' : 'danger'}
        onCancel={() => setConfirmAction(null)}
        onConfirm={async () => {
          if (!confirmAction) return;
          const res = await setFollowUpStatus(confirmAction.followUp, confirmAction.status);
          if (!res.ok) {
            notify('error', 'Status update failed', res.error);
          } else {
            notify('success', 'Follow-up updated', res.message);
          }
          setConfirmAction(null);
        }}
      />
    </div>
  );
}
