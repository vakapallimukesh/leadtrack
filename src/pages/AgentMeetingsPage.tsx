import { useMemo, useState } from 'react';
import type { MeetingStatus } from '../types/do';
import { useAdminData } from '../hooks/useAdminData';
import { useAgentData } from '../hooks/useAgentData';
import { formatIstDateTime, getCurrentIstDateKey } from '../utils/istDate';
import { InboxEmptyIcon, RefreshIcon } from '../components/Icons';
import { Modal } from '../components/Modal';
import './AdminShared.css';
import './AgentDashboard.css';

type MeetingFilter = 'all' | MeetingStatus;

export function AgentMeetingsPage() {
  const { snapshot, isLoading, refresh, requestMeeting } = useAgentData();
  const { notify } = useAdminData();

  const [statusFilter, setStatusFilter] = useState<MeetingFilter>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [requestedToRole, setRequestedToRole] = useState<'development_officer' | 'master_admin'>(
    'development_officer'
  );
  const [leadId, setLeadId] = useState('');
  const [title, setTitle] = useState('');
  const [preferredDate, setPreferredDate] = useState(getCurrentIstDateKey());
  const [preferredTime, setPreferredTime] = useState('15:00');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const leadNameById = useMemo(
    () => new Map(snapshot.leads.map((l) => [l.id, l.prospectName])),
    [snapshot.leads]
  );

  const filteredMeetings = useMemo(
    () =>
      statusFilter === 'all'
        ? snapshot.meetings
        : snapshot.meetings.filter((m) => m.status === statusFilter),
    [snapshot.meetings, statusFilter]
  );

  const counts = useMemo(() => {
    const c: Record<MeetingFilter, number> = {
      all: snapshot.meetings.length,
      pending: 0,
      accepted: 0,
      rescheduled: 0,
      declined: 0,
      completed: 0,
    };
    for (const m of snapshot.meetings) c[m.status] += 1;
    return c;
  }, [snapshot.meetings]);

  const handleRequest = async () => {
    setIsSubmitting(true);
    try {
      const res = await requestMeeting({
        requestedToRole,
        leadId: leadId || null,
        title,
        preferredDate,
        preferredTime,
        description,
      });
      if (!res.ok) {
        notify('error', 'Request failed', res.error);
        return;
      }
      notify('success', 'Meeting requested', res.message);
      setModalOpen(false);
      setTitle('');
      setDescription('');
      setLeadId('');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <h2 className="admin-banner__title">Meeting Requests</h2>
          <p className="admin-banner__desc">
            Request meetings with your assigned Development Officer (
            {snapshot.profile?.assignedDoName ?? 'Assigned DO'}) or directly with Master
            Admin. Track approvals, rescheduled times, reasons, and outcomes in real time.
          </p>
        </div>
        <div className="agent-filter-group">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void refresh()}
            disabled={isLoading}
          >
            <RefreshIcon size={15} />
            Refresh
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => setModalOpen(true)}
          >
            + Request Meeting
          </button>
        </div>
      </section>

      <section className="panel">
        <div className="agent-tabs" style={{ marginBlockEnd: '1rem' }}>
          {(
            [
              ['all', `All (${counts.all})`],
              ['pending', `Pending (${counts.pending})`],
              ['accepted', `Accepted (${counts.accepted})`],
              ['rescheduled', `Rescheduled (${counts.rescheduled})`],
              ['declined', `Declined (${counts.declined})`],
              ['completed', `Completed (${counts.completed})`],
            ] as const
          ).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              className={`agent-tab${statusFilter === tab ? ' agent-tab--active' : ''}`}
              onClick={() => setStatusFilter(tab)}
            >
              {label}
            </button>
          ))}
        </div>

        {filteredMeetings.length > 0 ? (
          <div>
            {filteredMeetings.map((m) => (
              <div key={m.id} className="agent-list-row">
                <div className="agent-list-row__top">
                  <span className="agent-list-row__title">{m.title}</span>
                  <span
                    className={`pill ${
                      m.status === 'accepted' || m.status === 'completed'
                        ? 'pill--active'
                        : m.status === 'declined'
                          ? 'pill--lost'
                          : 'pill--warning'
                    }`}
                  >
                    {m.status}
                  </span>
                </div>
                <span className="agent-list-row__meta">
                  To:{' '}
                  <strong>
                    {m.requestedToRole === 'master_admin'
                      ? 'Master Admin'
                      : snapshot.profile?.assignedDoName ?? 'Assigned DO'}
                  </strong>{' '}
                  · {m.status === 'rescheduled' ? 'Rescheduled to' : 'Preferred / Scheduled'}:{' '}
                  {formatIstDateTime(m.scheduledAt ?? m.requestedAt)}
                  {m.leadId ? ` · Customer: ${leadNameById.get(m.leadId) ?? 'Lead'}` : ''}
                </span>
                {m.description && (
                  <span className="agent-timeline__notes">{m.description}</span>
                )}
                {(m.responseReason || m.declineReason) && m.status !== 'completed' && (
                  <span
                    style={{
                      fontSize: '0.78rem',
                      color: m.status === 'declined' ? 'var(--red-600)' : 'var(--blue-600)',
                    }}
                  >
                    {m.status === 'declined' ? 'Decline Reason' : 'Response / Reschedule Reason'}:{' '}
                    {m.responseReason ?? m.declineReason}
                  </span>
                )}
                {m.outcome && (
                  <span style={{ fontSize: '0.78rem', color: 'var(--green-700)' }}>
                    Outcome: {m.outcome}
                    {m.completedAt ? ` · Completed ${formatIstDateTime(m.completedAt)}` : ''}
                  </span>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <span className="empty-state__icon" aria-hidden="true">
              <InboxEmptyIcon size={24} />
            </span>
            <p className="empty-state__title">No meeting requests in this view</p>
            <p className="empty-state__desc">
              Submit a meeting request to your assigned Development Officer.
            </p>
          </div>
        )}
      </section>

      <Modal
        isOpen={modalOpen}
        title="Request a Meeting"
        subtitle="Submit a meeting request to your assigned Development Officer or Master Admin."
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
              onClick={() => void handleRequest()}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Submitting...' : 'Send Request'}
            </button>
          </>
        }
      >
        <div className="agent-form-grid">
          <div className="agent-form-field agent-form-field--full">
            <label htmlFor="mtg-recipient" className="agent-form-label">Request Meeting With *</label>
            <select
              id="mtg-recipient"
              className="admin-select"
              value={requestedToRole}
              onChange={(e) =>
                setRequestedToRole(
                  e.target.value === 'master_admin' ? 'master_admin' : 'development_officer'
                )
              }
            >
              <option value="development_officer" disabled={!snapshot.profile?.assignedDoId}>
                Assigned Development Officer ({snapshot.profile?.assignedDoName ?? 'Not assigned'})
              </option>
              <option value="master_admin">Master Admin</option>
            </select>
          </div>
          <div className="agent-form-field agent-form-field--full">
            <label htmlFor="mtg-title" className="agent-form-label">Meeting Subject / Title *</label>
            <input
              id="mtg-title"
              type="text"
              className="admin-input"
              placeholder="e.g. Joint customer call for Term Plan"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="agent-form-field">
            <label htmlFor="mtg-date" className="agent-form-label">Preferred Date (IST) *</label>
            <input
              id="mtg-date"
              type="date"
              className="admin-input"
              value={preferredDate}
              onChange={(e) => setPreferredDate(e.target.value)}
            />
          </div>
          <div className="agent-form-field">
            <label htmlFor="mtg-time" className="agent-form-label">Preferred Time (IST) *</label>
            <input
              id="mtg-time"
              type="time"
              className="admin-input"
              value={preferredTime}
              onChange={(e) => setPreferredTime(e.target.value)}
            />
          </div>
          <div className="agent-form-field agent-form-field--full">
            <label htmlFor="mtg-lead" className="agent-form-label">Related Customer Lead (Optional)</label>
            <select
              id="mtg-lead"
              className="admin-select"
              value={leadId}
              onChange={(e) => setLeadId(e.target.value)}
            >
              <option value="">None / General review</option>
              {snapshot.leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.prospectName} ({l.mobileNumber || 'No mobile'})
                </option>
              ))}
            </select>
          </div>
          <div className="agent-form-field agent-form-field--full">
            <label htmlFor="mtg-desc" className="agent-form-label">Details / Notes</label>
            <textarea
              id="mtg-desc"
              rows={2}
              className="admin-input"
              placeholder="Agenda or questions for your DO..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
