import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import type {
  AccountStatus,
  CreateDoAgentInput,
  DoAgent,
} from '../types/do';
import { useAuth } from '../hooks/useAuth';
import { useDoData } from '../hooks/useDoData';
import { formatShortDate, generateTempPassword, getInitials } from '../utils/validation';
import {
  AlertCircleIcon,
  EditIcon,
  EyeIcon,
  InboxEmptyIcon,
  PlusIcon,
  PowerIcon,
  SearchIcon,
} from '../components/Icons';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';
import './AdminShared.css';
import './DoDashboard.css';

interface DoAgentsPageProps {
  readonly globalSearch?: string;
}

const INITIAL_FORM: CreateDoAgentInput = {
  fullName: '',
  email: '',
  mobileNumber: '',
  employeeId: '',
  temporaryPassword: '',
  status: 'active',
};

export function DoAgentsPage({ globalSearch = '' }: DoAgentsPageProps) {
  const { user } = useAuth();
  const { snapshot, isLoading, createAgent, updateAgent, setAgentStatus, resetAgentPassword } =
    useDoData();

  const [search, setSearch] = useState(globalSearch);
  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>('all');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState<DoAgent | null>(null);
  const [formValues, setFormValues] = useState<CreateDoAgentInput>(INITIAL_FORM);
  const [confirmTempPassword, setConfirmTempPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [viewingAgent, setViewingAgent] = useState<DoAgent | null>(null);
  const [statusTarget, setStatusTarget] = useState<DoAgent | null>(null);
  const [isStatusSubmitting, setIsStatusSubmitting] = useState(false);

  const [resetTarget, setResetTarget] = useState<DoAgent | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [isResetting, setIsResetting] = useState(false);

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  const filteredAgents = useMemo(() => {
    return snapshot.agents.filter((agent) => {
      const matchesStatus = statusFilter === 'all' || agent.status === statusFilter;
      const matchesSearch =
        !effectiveSearch ||
        agent.fullName.toLowerCase().includes(effectiveSearch) ||
        agent.email.toLowerCase().includes(effectiveSearch) ||
        agent.mobileNumber.toLowerCase().includes(effectiveSearch);
      return matchesStatus && matchesSearch;
    });
  }, [snapshot.agents, statusFilter, effectiveSearch]);

  const leadsCountByAgent = useMemo(() => {
    const map = new Map<string, number>();
    snapshot.leads.forEach((l) => map.set(l.agentId, (map.get(l.agentId) ?? 0) + 1));
    return map;
  }, [snapshot.leads]);

  const openAddModal = () => {
    setEditingAgent(null);
    setFormValues(INITIAL_FORM);
    setConfirmTempPassword('');
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditModal = (agent: DoAgent) => {
    setEditingAgent(agent);
    setFormValues({
      fullName: agent.fullName,
      email: agent.email,
      mobileNumber: agent.mobileNumber,
      status: agent.status,
    });
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const normalizedEmail = formValues.email.trim().toLowerCase();
    const duplicate = snapshot.agents.find(
      (agent) =>
        agent.id !== editingAgent?.id &&
        agent.email.trim().toLowerCase() === normalizedEmail
    );
    if (duplicate) {
      setFormError(`An agent with email "${normalizedEmail}" already exists.`);
      return;
    }

    if (!editingAgent) {
      const pw = formValues.temporaryPassword ?? '';
      if (pw.length < 8) {
        setFormError('Temporary password must be at least 8 characters.');
        return;
      }
      if (pw !== confirmTempPassword) {
        setFormError('Temporary passwords do not match.');
        return;
      }
    }

    setIsSubmitting(true);

    const result = editingAgent
      ? await updateAgent(editingAgent.id, formValues)
      : await createAgent(formValues);

    setIsSubmitting(false);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }

    setIsFormOpen(false);
    setEditingAgent(null);
    setFormValues(INITIAL_FORM);
  };

  const handleConfirmStatusToggle = async () => {
    if (!statusTarget) return;
    const nextStatus: AccountStatus =
      statusTarget.status === 'active' ? 'inactive' : 'active';
    setIsStatusSubmitting(true);
    await setAgentStatus(statusTarget.id, nextStatus);
    setIsStatusSubmitting(false);
    setStatusTarget(null);
  };

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <div className="admin-banner__eyebrow">
            <span className="admin-dev-tag">Supabase · RLS Protected</span>
          </div>
          <h2 className="admin-banner__title">My Assigned Agents</h2>
          <p className="admin-banner__desc">
            Create and manage agents automatically assigned to {user?.name ?? 'your DO account'}.
            New agents are created with a temporary password through the server-side{' '}
            <code>create-agent</code> Edge Function and must change it on first login.
          </p>
        </div>

        <button
          type="button"
          className="btn-primary"
          onClick={openAddModal}
          disabled={!snapshot.isConfigured}
        >
          <PlusIcon size={16} />
          Add Agent
        </button>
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
              placeholder="Search agent by name, email, or phone..."
              aria-label="Search assigned agents"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <select
            className="admin-select"
            aria-label="Filter agents by status"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as 'all' | AccountStatus)
            }
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
        </div>
      </div>

      <div className="admin-table-card">
        {isLoading ? (
          <div className="admin-loading" role="status" aria-live="polite">
            <span className="admin-spinner" aria-hidden="true" />
            <span>Loading assigned agents from Supabase...</span>
          </div>
        ) : filteredAgents.length > 0 ? (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Agent</th>
                    <th>Mobile Number</th>
                    <th>Assigned DO</th>
                    <th>Total Leads</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAgents.map((agent) => (
                    <tr key={agent.id}>
                      <td>
                        <div className="admin-cell-primary">
                          <span className="admin-avatar" aria-hidden="true">
                            {getInitials(agent.fullName)}
                          </span>
                          <div>
                            <p className="admin-cell-title">{agent.fullName}</p>
                            <p className="admin-cell-sub">{agent.email}</p>
                          </div>
                        </div>
                      </td>
                      <td>{agent.mobileNumber || '—'}</td>
                      <td className="admin-cell-sub">{user?.name ?? 'You'}</td>
                      <td>
                        <span className="pill pill--count">
                          {leadsCountByAgent.get(agent.id) ?? 0} leads
                        </span>
                      </td>
                      <td>
                        <span className={`pill pill--${agent.status}`}>
                          <span className="pill__dot" aria-hidden="true" />
                          {agent.status === 'active' ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td>
                        <div className="admin-actions">
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => setViewingAgent(agent)}
                          >
                            <EyeIcon size={14} />
                            View
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => openEditModal(agent)}
                          >
                            <EditIcon size={14} />
                            Edit
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => {
                              setResetTarget(agent);
                              setResetPassword(generateTempPassword(12));
                              setResetError(null);
                            }}
                          >
                            Reset Password
                          </button>
                          <button
                            type="button"
                            className={`icon-btn ${agent.status === 'active' ? 'icon-btn--danger' : 'icon-btn--success'}`}
                            onClick={() => setStatusTarget(agent)}
                          >
                            <PowerIcon size={14} />
                            {agent.status === 'active' ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="admin-table-footer">
              <span>
                Showing {filteredAgents.length} of {snapshot.agents.length} assigned agents
              </span>
              <span>Access enforced by Supabase Row Level Security</span>
            </div>
          </>
        ) : (
          <div className="empty-state" style={{ margin: '1rem' }}>
            <span className="empty-state__icon" aria-hidden="true">
              <InboxEmptyIcon size={24} />
            </span>
            <p className="empty-state__title">No agents found</p>
            <p className="empty-state__desc">
              {snapshot.isConfigured
                ? 'No agents are currently assigned to your account or match your filters.'
                : 'Connect Supabase to load and manage your assigned agents.'}
            </p>
          </div>
        )}
      </div>

      <Modal
        isOpen={isFormOpen}
        title={editingAgent ? 'Edit Agent' : 'Add New Agent'}
        subtitle={
          editingAgent
            ? 'Updates are persisted in Supabase. Agents remain assigned to your DO account.'
            : `Automatically assigned to ${user?.name ?? 'your DO account'}. Agent must change the temporary password on first login.`
        }
        onClose={() => !isSubmitting && setIsFormOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setIsFormOpen(false)}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="do-agent-form"
              className="btn-primary"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Saving...' : editingAgent ? 'Save Changes' : 'Create Agent'}
            </button>
          </>
        }
      >
        <form id="do-agent-form" className="admin-form" onSubmit={handleSubmit} noValidate>
          {formError && (
            <div className="form-error-banner" role="alert">
              {formError}
            </div>
          )}

          <div className="form-field">
            <label htmlFor="do-ag-name" className="form-field__label">
              Full Name<span className="form-field__required">*</span>
            </label>
            <input
              id="do-ag-name"
              type="text"
              className="form-field__input"
              value={formValues.fullName}
              onChange={(e) => setFormValues((p) => ({ ...p, fullName: e.target.value }))}
              required
            />
          </div>

          <div className="admin-form__grid">
            <div className="form-field">
              <label htmlFor="do-ag-email" className="form-field__label">
                Email Address<span className="form-field__required">*</span>
              </label>
              <input
                id="do-ag-email"
                type="email"
                className="form-field__input"
                value={formValues.email}
                readOnly={Boolean(editingAgent)}
                aria-describedby={editingAgent ? 'do-ag-email-hint' : undefined}
                onChange={(e) => setFormValues((p) => ({ ...p, email: e.target.value }))}
                required
              />
              {editingAgent && (
                <span id="do-ag-email-hint" className="form-field__hint">
                  Sign-in email is managed via Supabase Auth and cannot be changed here.
                </span>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="do-ag-mobile" className="form-field__label">
                Mobile Number<span className="form-field__required">*</span>
              </label>
              <input
                id="do-ag-mobile"
                type="tel"
                className="form-field__input"
                value={formValues.mobileNumber}
                onChange={(e) => setFormValues((p) => ({ ...p, mobileNumber: e.target.value }))}
                required
              />
            </div>
          </div>

          {!editingAgent && (
            <>
              <div className="form-field">
                <label htmlFor="do-ag-employee-id" className="form-field__label">
                  Employee ID (Optional)
                </label>
                <input
                  id="do-ag-employee-id"
                  type="text"
                  className="form-field__input"
                  placeholder="e.g. AGT-2026-001"
                  value={formValues.employeeId ?? ''}
                  onChange={(e) => setFormValues((p) => ({ ...p, employeeId: e.target.value }))}
                />
              </div>

              <div className="form-field">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                  }}
                >
                  <label htmlFor="do-ag-temp-pw" className="form-field__label">
                    Temporary Password<span className="form-field__required">*</span>
                  </label>
                  <button
                    type="button"
                    className="btn-secondary btn-secondary--sm"
                    onClick={() => {
                      const gen = generateTempPassword(12);
                      setFormValues((p) => ({ ...p, temporaryPassword: gen }));
                      setConfirmTempPassword(gen);
                    }}
                  >
                    Generate Password
                  </button>
                </div>
                <input
                  id="do-ag-temp-pw"
                  type="text"
                  className="form-field__input"
                  placeholder="Minimum 8 characters"
                  value={formValues.temporaryPassword ?? ''}
                  onChange={(e) =>
                    setFormValues((p) => ({ ...p, temporaryPassword: e.target.value }))
                  }
                  required
                />
                <span className="form-field__hint">
                  Share this temporary password securely. The Agent must change it on first login.
                </span>
              </div>

              <div className="form-field">
                <label htmlFor="do-ag-temp-pw-confirm" className="form-field__label">
                  Confirm Temporary Password<span className="form-field__required">*</span>
                </label>
                <input
                  id="do-ag-temp-pw-confirm"
                  type="text"
                  className="form-field__input"
                  placeholder="Re-enter temporary password"
                  value={confirmTempPassword}
                  onChange={(e) => setConfirmTempPassword(e.target.value)}
                  required
                />
              </div>
            </>
          )}

          <div className="form-field">
            <label htmlFor="do-ag-status" className="form-field__label">
              Account Status
            </label>
            <select
              id="do-ag-status"
              className="form-field__select"
              value={formValues.status}
              onChange={(e) =>
                setFormValues((p) => ({ ...p, status: e.target.value as AccountStatus }))
              }
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(viewingAgent)}
        title="Agent Profile Details"
        subtitle="Record fetched from Supabase"
        onClose={() => setViewingAgent(null)}
        footer={
          <button type="button" className="btn-secondary" onClick={() => setViewingAgent(null)}>
            Close
          </button>
        }
      >
        {viewingAgent && (
          <div className="detail-grid">
            <div className="detail-item">
              <span className="detail-item__label">Full Name</span>
              <span className="detail-item__value">{viewingAgent.fullName}</span>
            </div>
            <div className="detail-item">
              <span className="detail-item__label">Status</span>
              <span className="detail-item__value">{viewingAgent.status}</span>
            </div>
            <div className="detail-item">
              <span className="detail-item__label">Email</span>
              <span className="detail-item__value">{viewingAgent.email}</span>
            </div>
            <div className="detail-item">
              <span className="detail-item__label">Mobile</span>
              <span className="detail-item__value">{viewingAgent.mobileNumber || '—'}</span>
            </div>
            <div className="detail-item">
              <span className="detail-item__label">Assigned DO</span>
              <span className="detail-item__value">{user?.name ?? 'Current DO'}</span>
            </div>
            <div className="detail-item">
              <span className="detail-item__label">Last Updated</span>
              <span className="detail-item__value">{formatShortDate(viewingAgent.updatedAt)}</span>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(statusTarget)}
        title={statusTarget?.status === 'active' ? 'Deactivate Agent' : 'Activate Agent'}
        message={
          statusTarget?.status === 'active'
            ? `Deactivate ${statusTarget.fullName}? Their records will remain preserved in Supabase.`
            : `Reactivate ${statusTarget?.fullName ?? ''}?`
        }
        confirmLabel={statusTarget?.status === 'active' ? 'Deactivate' : 'Activate'}
        tone={statusTarget?.status === 'active' ? 'warning' : 'primary'}
        isSubmitting={isStatusSubmitting}
        onConfirm={handleConfirmStatusToggle}
        onCancel={() => setStatusTarget(null)}
      />

      <Modal
        isOpen={Boolean(resetTarget)}
        title="Reset Temporary Password"
        subtitle={`Set a new temporary password for ${resetTarget?.fullName ?? ''} (${resetTarget?.email ?? ''})`}
        size="sm"
        onClose={() => !isResetting && setResetTarget(null)}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setResetTarget(null)}
              disabled={isResetting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={isResetting}
              onClick={async () => {
                if (!resetTarget) return;
                if (resetPassword.length < 8) {
                  setResetError('Temporary password must be at least 8 characters.');
                  return;
                }
                setResetError(null);
                setIsResetting(true);
                const res = await resetAgentPassword(resetTarget.id, resetPassword);
                setIsResetting(false);
                if (!res.ok) {
                  setResetError(res.error);
                  return;
                }
                setResetTarget(null);
              }}
            >
              {isResetting ? 'Resetting...' : 'Save Temporary Password'}
            </button>
          </>
        }
      >
        <div className="admin-form">
          {resetError && (
            <div className="form-error-banner" role="alert">
              {resetError}
            </div>
          )}
          <div className="form-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label htmlFor="do-reset-agent-pw" className="form-field__label">
                New Temporary Password *
              </label>
              <button
                type="button"
                className="btn-secondary btn-secondary--sm"
                onClick={() => setResetPassword(generateTempPassword(12))}
              >
                Generate
              </button>
            </div>
            <input
              id="do-reset-agent-pw"
              type="text"
              className="form-field__input"
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
            />
            <span className="form-field__hint">
              Copy and share securely. The Agent will be forced to change it at next login.
            </span>
          </div>
        </div>
      </Modal>
    </div>
  );
}
