import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import type { DoMeetingRequest, MeetingStatus } from '../types/do';
import { useDoData } from '../hooks/useDoData';
import {
  formatIstDateTime,
  istLocalInputToUtcIso,
  utcIsoToIstLocalInput,
} from '../utils/istDate';
import { AlertCircleIcon, InboxEmptyIcon, SearchIcon } from '../components/Icons';
import { Modal } from '../components/Modal';
import './AdminShared.css';
import './DoDashboard.css';

interface DoMeetingsPageProps {
  readonly globalSearch?: string;
}

type ModalMode = 'reschedule' | 'decline' | 'complete' | null;

function getStatusPillClass(status: MeetingStatus): string {
  switch (status) {
    case 'accepted':
    case 'completed':
      return 'pill pill--active';
    case 'declined':
      return 'pill pill--lost';
    case 'rescheduled':
      return 'pill pill--open';
    default:
      return 'pill pill--warning';
  }
}

export function DoMeetingsPage({ globalSearch = '' }: DoMeetingsPageProps) {
  const { snapshot, isLoading, updateMeeting } = useDoData();
  const [search, setSearch] = useState(globalSearch);
  const [statusFilter, setStatusFilter] = useState<'all' | MeetingStatus>('all');

  const [activeMeeting, setActiveMeeting] = useState<DoMeetingRequest | null>(null);
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [rescheduleInput, setRescheduleInput] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [declineReason, setDeclineReason] = useState('');
  const [outcome, setOutcome] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);

  const agentNameById = useMemo(
    () => new Map(snapshot.agents.map((a) => [a.id, a.fullName])),
    [snapshot.agents]
  );

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  const filteredMeetings = useMemo(() => {
    return snapshot.meetings.filter((m) => {
      const agentName = agentNameById.get(m.agentId) ?? '';
      const matchesStatus = statusFilter === 'all' || m.status === statusFilter;
      const matchesSearch =
        !effectiveSearch ||
        m.title.toLowerCase().includes(effectiveSearch) ||
        agentName.toLowerCase().includes(effectiveSearch) ||
        (m.description ?? '').toLowerCase().includes(effectiveSearch);
      return matchesStatus && matchesSearch;
    });
  }, [snapshot.meetings, agentNameById, statusFilter, effectiveSearch]);

  const openModal = (meeting: DoMeetingRequest, mode: Exclude<ModalMode, null>) => {
    setActiveMeeting(meeting);
    setModalMode(mode);
    setFormError(null);
    setRescheduleInput(utcIsoToIstLocalInput(meeting.scheduledAt ?? meeting.requestedAt));
    setRescheduleReason(meeting.responseReason ?? '');
    setDeclineReason(meeting.declineReason ?? '');
    setOutcome(meeting.outcome ?? '');
  };

  const handleAccept = async (meeting: DoMeetingRequest) => {
    setAcceptingId(meeting.id);
    try {
      await updateMeeting(meeting.id, {
        status: 'accepted',
        scheduledAt: meeting.scheduledAt ?? meeting.requestedAt,
      });
    } finally {
      setAcceptingId(null);
    }
  };

  const handleModalSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeMeeting || !modalMode) return;
    setFormError(null);

    if (modalMode === 'reschedule') {
      const iso = istLocalInputToUtcIso(rescheduleInput);
      if (!iso) {
        setFormError('Please enter a valid reschedule date and time (IST).');
        return;
      }
      setIsSubmitting(true);
      const res = await updateMeeting(activeMeeting.id, {
        status: 'rescheduled',
        scheduledAt: iso,
        responseReason: rescheduleReason.trim() || null,
      });
      setIsSubmitting(false);
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
    } else if (modalMode === 'decline') {
      if (!declineReason.trim()) {
        setFormError('Please provide a reason for declining this meeting.');
        return;
      }
      setIsSubmitting(true);
      const res = await updateMeeting(activeMeeting.id, {
        status: 'declined',
        declineReason: declineReason.trim(),
        responseReason: declineReason.trim(),
      });
      setIsSubmitting(false);
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
    } else if (modalMode === 'complete') {
      if (!outcome.trim()) {
        setFormError('Please record the meeting outcome before marking completed.');
        return;
      }
      setIsSubmitting(true);
      const res = await updateMeeting(activeMeeting.id, {
        status: 'completed',
        outcome: outcome.trim(),
      });
      setIsSubmitting(false);
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
    }

    setModalMode(null);
    setActiveMeeting(null);
  };

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <div className="admin-banner__eyebrow">
            <span className="admin-dev-tag">Supabase · IST Scheduling</span>
          </div>
          <h2 className="admin-banner__title">Meeting Management</h2>
          <p className="admin-banner__desc">
            Review meeting requests from assigned agents. Accept, reschedule,
            decline with a reason, or mark completed with recorded outcomes.
          </p>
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

      <div className="admin-toolbar">
        <div className="admin-toolbar__filters">
          <div className="admin-search">
            <span className="admin-search__icon" aria-hidden="true">
              <SearchIcon size={16} />
            </span>
            <input
              type="search"
              className="admin-search__input"
              placeholder="Search meetings or agent..."
              aria-label="Search meeting requests"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="admin-select"
            aria-label="Filter meetings by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | MeetingStatus)}
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="accepted">Accepted</option>
            <option value="rescheduled">Rescheduled</option>
            <option value="declined">Declined</option>
            <option value="completed">Completed</option>
          </select>
        </div>
      </div>

      <div className="admin-table-card">
        {isLoading ? (
          <div className="admin-loading" role="status" aria-live="polite">
            <span className="admin-spinner" aria-hidden="true" />
            <span>Loading meeting requests from Supabase...</span>
          </div>
        ) : filteredMeetings.length > 0 ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Meeting</th>
                  <th>Agent</th>
                  <th>Scheduled / Requested (IST)</th>
                  <th>Status</th>
                  <th>Notes / Outcome</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredMeetings.map((meeting) => (
                  <tr key={meeting.id}>
                    <td>
                      <p className="admin-cell-title">{meeting.title}</p>
                      {meeting.description && (
                        <p className="admin-cell-sub">{meeting.description}</p>
                      )}
                    </td>
                    <td>{agentNameById.get(meeting.agentId) ?? 'Assigned Agent'}</td>
                    <td className="admin-cell-sub">
                      {formatIstDateTime(meeting.scheduledAt ?? meeting.requestedAt)}
                    </td>
                    <td>
                      <span className={getStatusPillClass(meeting.status)}>
                        {meeting.status}
                      </span>
                    </td>
                    <td className="admin-cell-sub" style={{ maxWidth: '18rem' }}>
                      {meeting.status === 'declined' && meeting.declineReason
                        ? `Declined: ${meeting.declineReason}`
                        : meeting.outcome
                          ? meeting.outcome
                          : '—'}
                    </td>
                    <td>
                      <div className="admin-actions">
                        {meeting.status === 'pending' && (
                          <button
                            type="button"
                            className="icon-btn icon-btn--success"
                            disabled={acceptingId === meeting.id}
                            onClick={() => void handleAccept(meeting)}
                          >
                            {acceptingId === meeting.id ? 'Accepting...' : 'Accept'}
                          </button>
                        )}
                        {meeting.status !== 'completed' && meeting.status !== 'declined' && (
                          <>
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => openModal(meeting, 'reschedule')}
                            >
                              Reschedule
                            </button>
                            <button
                              type="button"
                              className="icon-btn icon-btn--success"
                              onClick={() => openModal(meeting, 'complete')}
                            >
                              Complete
                            </button>
                            <button
                              type="button"
                              className="icon-btn icon-btn--danger"
                              onClick={() => openModal(meeting, 'decline')}
                            >
                              Decline
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state" style={{ margin: '1rem' }}>
            <span className="empty-state__icon" aria-hidden="true">
              <InboxEmptyIcon size={24} />
            </span>
            <p className="empty-state__title">No meeting requests found</p>
            <p className="empty-state__desc">
              {snapshot.isConfigured
                ? 'Assigned agent meeting requests will appear here once submitted.'
                : 'Connect Supabase to view and manage meeting requests.'}
            </p>
          </div>
        )}
      </div>

      <Modal
        isOpen={Boolean(modalMode && activeMeeting)}
        title={
          modalMode === 'reschedule'
            ? 'Reschedule Meeting (IST)'
            : modalMode === 'decline'
              ? 'Decline Meeting Request'
              : 'Record Meeting Outcome'
        }
        subtitle={activeMeeting?.title}
        size="sm"
        onClose={() => !isSubmitting && setModalMode(null)}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setModalMode(null)}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="meeting-action-form"
              className="btn-primary"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Saving...' : 'Save Update'}
            </button>
          </>
        }
      >
        <form id="meeting-action-form" className="admin-form" onSubmit={handleModalSubmit} noValidate>
          {formError && (
            <div className="form-error-banner" role="alert">
              {formError}
            </div>
          )}

          {modalMode === 'reschedule' && (
            <>
              <div className="form-field">
                <label htmlFor="mtg-reschedule" className="form-field__label">
                  New Date &amp; Time (IST)<span className="form-field__required">*</span>
                </label>
                <input
                  id="mtg-reschedule"
                  type="datetime-local"
                  className="form-field__input"
                  value={rescheduleInput}
                  onChange={(e) => setRescheduleInput(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label htmlFor="mtg-reschedule-reason" className="form-field__label">
                  Reason / Note (Optional)
                </label>
                <textarea
                  id="mtg-reschedule-reason"
                  className="form-field__textarea"
                  placeholder="Share why this meeting is being rescheduled..."
                  value={rescheduleReason}
                  onChange={(e) => setRescheduleReason(e.target.value)}
                />
              </div>
            </>
          )}

          {modalMode === 'decline' && (
            <div className="form-field">
              <label htmlFor="mtg-decline" className="form-field__label">
                Reason for Declining<span className="form-field__required">*</span>
              </label>
              <textarea
                id="mtg-decline"
                className="form-field__textarea"
                placeholder="Explain why this meeting cannot be attended..."
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                required
              />
            </div>
          )}

          {modalMode === 'complete' && (
            <div className="form-field">
              <label htmlFor="mtg-outcome" className="form-field__label">
                Meeting Outcome<span className="form-field__required">*</span>
              </label>
              <textarea
                id="mtg-outcome"
                className="form-field__textarea"
                placeholder="Summarize key discussion points and next steps..."
                value={outcome}
                onChange={(e) => setOutcome(e.target.value)}
                required
              />
            </div>
          )}
        </form>
      </Modal>
    </div>
  );
}
