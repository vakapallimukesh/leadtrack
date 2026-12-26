import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import type { DoMeetingRequest, MeetingRecipientRole, MeetingStatus } from '../types/do';
import { useAdminData } from '../hooks/useAdminData';
import { supabaseRestRequest } from '../lib/supabaseConfig';
import {
  formatIstDateTime,
  istLocalInputToUtcIso,
  utcIsoToIstLocalInput,
} from '../utils/istDate';
import {
  AlertCircleIcon,
  InboxEmptyIcon,
  RefreshIcon,
  SearchIcon,
} from '../components/Icons';
import { Modal } from '../components/Modal';
import './AdminShared.css';
import './DoDashboard.css';

interface AdminMeetingsPageProps {
  readonly globalSearch?: string;
}

interface DbMeetingRow {
  id: string;
  agent_id: string;
  do_id: string | null;
  requested_to_role?: string | null;
  lead_id: string | null;
  title: string;
  description: string | null;
  requested_at: string;
  scheduled_at: string | null;
  status: string;
  decline_reason: string | null;
  response_reason?: string | null;
  outcome: string | null;
  completed_at?: string | null;
  created_at: string;
  updated_at: string;
}

type ModalMode = 'reschedule' | 'decline' | 'complete' | null;

function toMeetingStatus(value: string): MeetingStatus {
  if (
    value === 'accepted' ||
    value === 'rescheduled' ||
    value === 'declined' ||
    value === 'completed'
  ) {
    return value;
  }
  return 'pending';
}

function mapMeeting(row: DbMeetingRow): DoMeetingRequest {
  const requestedToRole: MeetingRecipientRole =
    row.requested_to_role === 'master_admin' ? 'master_admin' : 'development_officer';
  return {
    id: row.id,
    agentId: row.agent_id,
    doId: row.do_id,
    requestedToRole,
    leadId: row.lead_id,
    title: row.title,
    description: row.description,
    requestedAt: row.requested_at,
    scheduledAt: row.scheduled_at,
    status: toMeetingStatus(row.status),
    declineReason: row.decline_reason,
    responseReason: row.response_reason ?? row.decline_reason ?? null,
    outcome: row.outcome,
    completedAt: row.completed_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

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

export function AdminMeetingsPage({ globalSearch = '' }: AdminMeetingsPageProps) {
  const { snapshot, notify } = useAdminData();
  const [meetings, setMeetings] = useState<DoMeetingRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState(globalSearch);
  const [recipientFilter, setRecipientFilter] = useState<'all' | MeetingRecipientRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | MeetingStatus>('all');
  const [doFilter, setDoFilter] = useState('all');
  const [agentFilter, setAgentFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');

  const [activeMeeting, setActiveMeeting] = useState<DoMeetingRequest | null>(null);
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [rescheduleInput, setRescheduleInput] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [declineReason, setDeclineReason] = useState('');
  const [outcome, setOutcome] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);

  const loadMeetings = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    const res = await supabaseRestRequest<DbMeetingRow[]>(
      'meeting_requests?order=requested_at.desc'
    );
    if (!res.ok) {
      setLoadError(res.error.message);
      setIsLoading(false);
      return;
    }
    setMeetings(res.data.map(mapMeeting));
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void loadMeetings();
  }, [loadMeetings]);

  const doNameById = useMemo(
    () => new Map(snapshot.developmentOfficers.map((d) => [d.id, d.fullName])),
    [snapshot.developmentOfficers]
  );

  const agentNameById = useMemo(
    () => new Map(snapshot.agents.map((a) => [a.id, a.fullName])),
    [snapshot.agents]
  );

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  const filteredMeetings = useMemo(() => {
    return meetings.filter((m) => {
      const agentName = agentNameById.get(m.agentId) ?? '';
      const doName = m.doId ? (doNameById.get(m.doId) ?? '') : 'Master Admin';
      const dateStr = (m.scheduledAt ?? m.requestedAt).slice(0, 10);

      if (recipientFilter !== 'all' && m.requestedToRole !== recipientFilter) return false;
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (doFilter !== 'all' && m.doId !== doFilter) return false;
      if (agentFilter !== 'all' && m.agentId !== agentFilter) return false;
      if (dateFilter && dateStr !== dateFilter) return false;
      if (effectiveSearch) {
        const hit =
          m.title.toLowerCase().includes(effectiveSearch) ||
          (m.description ?? '').toLowerCase().includes(effectiveSearch) ||
          agentName.toLowerCase().includes(effectiveSearch) ||
          doName.toLowerCase().includes(effectiveSearch);
        if (!hit) return false;
      }
      return true;
    });
  }, [
    meetings,
    agentNameById,
    doNameById,
    recipientFilter,
    statusFilter,
    doFilter,
    agentFilter,
    dateFilter,
    effectiveSearch,
  ]);

  const summary = useMemo(() => {
    return {
      total: meetings.length,
      directAdmin: meetings.filter((m) => m.requestedToRole === 'master_admin').length,
      pending: meetings.filter((m) => m.status === 'pending').length,
      completed: meetings.filter((m) => m.status === 'completed').length,
    };
  }, [meetings]);

  const updateMeetingRow = async (
    meetingId: string,
    payload: Record<string, unknown>,
    successMsg: string
  ): Promise<boolean> => {
    const res = await supabaseRestRequest<DbMeetingRow[]>(
      `meeting_requests?id=eq.${encodeURIComponent(meetingId)}`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: payload,
      }
    );
    if (!res.ok) {
      notify('error', 'Update failed', res.error.message);
      setFormError(res.error.message);
      return false;
    }
    const updated = res.data[0];
    if (updated) {
      setMeetings((prev) => prev.map((m) => (m.id === updated.id ? mapMeeting(updated) : m)));
    } else {
      await loadMeetings();
    }
    notify('success', 'Meeting updated', successMsg);
    return true;
  };

  const handleAccept = async (meeting: DoMeetingRequest) => {
    setAcceptingId(meeting.id);
    try {
      await updateMeetingRow(
        meeting.id,
        {
          status: 'accepted',
          scheduled_at: meeting.scheduledAt ?? meeting.requestedAt,
        },
        `Accepted "${meeting.title}".`
      );
    } finally {
      setAcceptingId(null);
    }
  };

  const openModal = (meeting: DoMeetingRequest, mode: Exclude<ModalMode, null>) => {
    setActiveMeeting(meeting);
    setModalMode(mode);
    setFormError(null);
    setRescheduleInput(utcIsoToIstLocalInput(meeting.scheduledAt ?? meeting.requestedAt));
    setRescheduleReason(meeting.responseReason ?? '');
    setDeclineReason(meeting.declineReason ?? '');
    setOutcome(meeting.outcome ?? '');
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
      const ok = await updateMeetingRow(
        activeMeeting.id,
        {
          status: 'rescheduled',
          scheduled_at: iso,
          response_reason: rescheduleReason.trim() || null,
        },
        `Rescheduled "${activeMeeting.title}".`
      );
      setIsSubmitting(false);
      if (!ok) return;
    } else if (modalMode === 'decline') {
      if (!declineReason.trim()) {
        setFormError('Please provide a reason for declining this meeting.');
        return;
      }
      setIsSubmitting(true);
      const ok = await updateMeetingRow(
        activeMeeting.id,
        {
          status: 'declined',
          decline_reason: declineReason.trim(),
          response_reason: declineReason.trim(),
        },
        `Declined "${activeMeeting.title}".`
      );
      setIsSubmitting(false);
      if (!ok) return;
    } else if (modalMode === 'complete') {
      if (!outcome.trim()) {
        setFormError('Please record the meeting outcome before marking completed.');
        return;
      }
      setIsSubmitting(true);
      const ok = await updateMeetingRow(
        activeMeeting.id,
        {
          status: 'completed',
          outcome: outcome.trim(),
          completed_at: new Date().toISOString(),
        },
        `Marked "${activeMeeting.title}" as completed.`
      );
      setIsSubmitting(false);
      if (!ok) return;
    }

    setModalMode(null);
    setActiveMeeting(null);
  };

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <div className="admin-banner__eyebrow">
            <span className="admin-dev-tag">Supabase · Organization-Wide</span>
          </div>
          <h2 className="admin-banner__title">Meeting Requests</h2>
          <p className="admin-banner__desc">
            View all meeting requests across the organization, including requests
            addressed directly to Master Admin. Accept, reschedule, decline with a
            reason, or record meeting outcomes.
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => void loadMeetings()}
          disabled={isLoading}
        >
          <RefreshIcon size={15} />
          Refresh
        </button>
      </section>

      <div className="admin-metrics-strip">
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Total Requests</span>
          <span className="admin-mini-stat__value">{summary.total}</span>
          <span className="admin-mini-stat__note">All organization meetings</span>
        </div>
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Direct to Admin</span>
          <span className="admin-mini-stat__value">{summary.directAdmin}</span>
          <span className="admin-mini-stat__note">Addressed to Master Admin</span>
        </div>
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Pending Review</span>
          <span className="admin-mini-stat__value">{summary.pending}</span>
          <span className="admin-mini-stat__note">Awaiting response</span>
        </div>
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Completed</span>
          <span className="admin-mini-stat__value">{summary.completed}</span>
          <span className="admin-mini-stat__note">With recorded outcome</span>
        </div>
      </div>

      {loadError && (
        <div className="do-config-alert do-config-alert--error" role="alert">
          <AlertCircleIcon size={20} />
          <div className="do-config-alert__copy">
            <p className="do-config-alert__title">Failed to load meeting requests</p>
            <p>{loadError}</p>
          </div>
        </div>
      )}

      <div className="admin-toolbar">
        <div className="admin-toolbar__filters" style={{ flexWrap: 'wrap' }}>
          <div className="admin-search">
            <span className="admin-search__icon" aria-hidden="true">
              <SearchIcon size={16} />
            </span>
            <input
              type="search"
              className="admin-search__input"
              placeholder="Search subject, agent, or DO..."
              aria-label="Search meeting requests"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="admin-select"
            aria-label="Filter by recipient"
            value={recipientFilter}
            onChange={(e) =>
              setRecipientFilter(e.target.value as 'all' | MeetingRecipientRole)
            }
          >
            <option value="all">All Recipients</option>
            <option value="master_admin">Direct to Master Admin</option>
            <option value="development_officer">Development Officers</option>
          </select>

          <select
            className="admin-select"
            aria-label="Filter by DO"
            value={doFilter}
            onChange={(e) => setDoFilter(e.target.value)}
          >
            <option value="all">All DOs</option>
            {snapshot.developmentOfficers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName}
              </option>
            ))}
          </select>

          <select
            className="admin-select"
            aria-label="Filter by Agent"
            value={agentFilter}
            onChange={(e) => setAgentFilter(e.target.value)}
          >
            <option value="all">All Agents</option>
            {snapshot.agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.fullName}
              </option>
            ))}
          </select>

          <select
            className="admin-select"
            aria-label="Filter by status"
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

          <input
            type="date"
            className="admin-select"
            aria-label="Filter by date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
          />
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
                  <th>Meeting Subject</th>
                  <th>Agent</th>
                  <th>Recipient</th>
                  <th>Scheduled / Preferred (IST)</th>
                  <th>Status</th>
                  <th>Reason / Outcome</th>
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
                    <td>{agentNameById.get(meeting.agentId) ?? 'Agent'}</td>
                    <td>
                      {meeting.requestedToRole === 'master_admin' ? (
                        <span className="pill pill--open">Master Admin</span>
                      ) : (
                        <span>{meeting.doId ? (doNameById.get(meeting.doId) ?? 'DO') : 'DO'}</span>
                      )}
                    </td>
                    <td className="admin-cell-sub">
                      {formatIstDateTime(meeting.scheduledAt ?? meeting.requestedAt)}
                    </td>
                    <td>
                      <span className={getStatusPillClass(meeting.status)}>
                        <span className="pill__dot" aria-hidden="true" />
                        {meeting.status}
                      </span>
                    </td>
                    <td className="admin-cell-sub">
                      {meeting.status === 'completed' && meeting.outcome
                        ? meeting.outcome
                        : meeting.responseReason || meeting.declineReason || '—'}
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
              Try adjusting your filters. New requests from Agents will appear here live.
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
              form="admin-meeting-action-form"
              className="btn-primary"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Saving...' : 'Save Update'}
            </button>
          </>
        }
      >
        <form
          id="admin-meeting-action-form"
          className="admin-form"
          onSubmit={handleModalSubmit}
          noValidate
        >
          {formError && (
            <div className="form-error-banner" role="alert">
              {formError}
            </div>
          )}

          {modalMode === 'reschedule' && (
            <>
              <div className="form-field">
                <label htmlFor="adm-mtg-reschedule" className="form-field__label">
                  New Date &amp; Time (IST)<span className="form-field__required">*</span>
                </label>
                <input
                  id="adm-mtg-reschedule"
                  type="datetime-local"
                  className="form-field__input"
                  value={rescheduleInput}
                  onChange={(e) => setRescheduleInput(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label htmlFor="adm-mtg-reschedule-reason" className="form-field__label">
                  Reason / Note (Optional)
                </label>
                <textarea
                  id="adm-mtg-reschedule-reason"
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
              <label htmlFor="adm-mtg-decline" className="form-field__label">
                Reason for Declining<span className="form-field__required">*</span>
              </label>
              <textarea
                id="adm-mtg-decline"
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
              <label htmlFor="adm-mtg-outcome" className="form-field__label">
                Meeting Outcome<span className="form-field__required">*</span>
              </label>
              <textarea
                id="adm-mtg-outcome"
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
