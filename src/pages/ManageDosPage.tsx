import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import type {
  DevelopmentOfficer,
  DevelopmentOfficerInput,
  EntityStatus,
} from '../types/admin';
import { useAdminData } from '../hooks/useAdminData';
import { formatShortDate, generateTempPassword, getInitials } from '../utils/validation';
import {
  EditIcon,
  InboxEmptyIcon,
  PlusIcon,
  PowerIcon,
  SearchIcon,
} from '../components/Icons';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PasswordSetupBadge } from '../components/PasswordSetupBadge';
import { Modal } from '../components/Modal';
import './AdminShared.css';

interface ManageDosPageProps {
  readonly globalSearch?: string;
}

const INITIAL_FORM: DevelopmentOfficerInput = {
  fullName: '',
  email: '',
  mobileNumber: '',
  employeeId: '',
  status: 'active',
};

export function ManageDosPage({ globalSearch = '' }: ManageDosPageProps) {
  const { snapshot, isLoading, createDo, updateDo, setDoStatus, resetUserPassword } = useAdminData();
  const [confirmTempPassword, setConfirmTempPassword] = useState('');
  const [resetTarget, setResetTarget] = useState<DevelopmentOfficer | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [isResetting, setIsResetting] = useState(false);
  const [search, setSearch] = useState(globalSearch);
  const [statusFilter, setStatusFilter] = useState<'all' | EntityStatus>('all');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingDo, setEditingDo] = useState<DevelopmentOfficer | null>(null);
  const [formValues, setFormValues] = useState<DevelopmentOfficerInput>(INITIAL_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [statusTarget, setStatusTarget] = useState<DevelopmentOfficer | null>(null);
  const [isStatusSubmitting, setIsStatusSubmitting] = useState(false);

  const agentCountByDo = useMemo(() => {
    const counts = new Map<string, number>();
    snapshot.agents.forEach((agent) => {
      counts.set(agent.assignedDoId, (counts.get(agent.assignedDoId) ?? 0) + 1);
    });
    return counts;
  }, [snapshot.agents]);

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  const filteredDos = useMemo(() => {
    return snapshot.developmentOfficers.filter((item) => {
      const matchesStatus = statusFilter === 'all' || item.status === statusFilter;
      const matchesSearch =
        !effectiveSearch ||
        item.fullName.toLowerCase().includes(effectiveSearch) ||
        item.email.toLowerCase().includes(effectiveSearch);
      return matchesStatus && matchesSearch;
    });
  }, [snapshot.developmentOfficers, statusFilter, effectiveSearch]);

  const summary = useMemo(() => {
    const total = snapshot.developmentOfficers.length;
    const active = snapshot.developmentOfficers.filter((d) => d.status === 'active').length;
    const inactive = total - active;
    const assignedAgents = snapshot.agents.length;
    return { total, active, inactive, assignedAgents };
  }, [snapshot.developmentOfficers, snapshot.agents]);

  const openAddModal = () => {
    setEditingDo(null);
    setFormValues(INITIAL_FORM);
    setConfirmTempPassword('');
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditModal = (item: DevelopmentOfficer) => {
    setEditingDo(item);
    setFormValues({
      fullName: item.fullName,
      email: item.email,
      mobileNumber: item.mobileNumber,
      employeeId: item.employeeId ?? '',
      status: item.status,
    });
    setFormError(null);
    setIsFormOpen(true);
  };

  const closeFormModal = () => {
    if (isSubmitting) return;
    setIsFormOpen(false);
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    if (!editingDo) {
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

    const result = editingDo
      ? await updateDo(editingDo.id, formValues)
      : await createDo(formValues);

    setIsSubmitting(false);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }

    setIsFormOpen(false);
    setEditingDo(null);
    setFormValues(INITIAL_FORM);
  };

  const handleConfirmStatusToggle = async () => {
    if (!statusTarget) return;
    const nextStatus: EntityStatus =
      statusTarget.status === 'active' ? 'inactive' : 'active';
    setIsStatusSubmitting(true);
    await setDoStatus(statusTarget.id, nextStatus);
    setIsStatusSubmitting(false);
    setStatusTarget(null);
  };

  const statusTargetAssignedCount = statusTarget
    ? (agentCountByDo.get(statusTarget.id) ?? 0)
    : 0;
  const isDeactivationBlocked =
    Boolean(statusTarget) &&
    statusTarget?.status === 'active' &&
    statusTargetAssignedCount > 0;

  if (isLoading) {
    return (
      <div className="admin-loading" role="status" aria-live="polite">
        <span className="admin-spinner" aria-hidden="true" />
        <span>Loading Development Officers...</span>
      </div>
    );
  }

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <div className="admin-banner__eyebrow">
            <span className="admin-dev-tag">Supabase · RLS Protected</span>
          </div>
          <h2 className="admin-banner__title">Development Officer Management</h2>
          <p className="admin-banner__desc">
            Add, update, and manage Development Officers. To protect team
            integrity, a DO cannot be deactivated while agents are still
            assigned to them.
          </p>
        </div>

        <button type="button" className="btn-primary" onClick={openAddModal}>
          <PlusIcon size={16} />
          Add Development Officer
        </button>
      </section>

      <div className="admin-metrics-strip">
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Total DOs</span>
          <span className="admin-mini-stat__value">{summary.total}</span>
          <span className="admin-mini-stat__note">All records</span>
        </div>
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Active DOs</span>
          <span className="admin-mini-stat__value">{summary.active}</span>
          <span className="admin-mini-stat__note">Accepting agents</span>
        </div>
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Inactive DOs</span>
          <span className="admin-mini-stat__value">{summary.inactive}</span>
          <span className="admin-mini-stat__note">Deactivated units</span>
        </div>
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Assigned Agents</span>
          <span className="admin-mini-stat__value">{summary.assignedAgents}</span>
          <span className="admin-mini-stat__note">Across all DOs</span>
        </div>
      </div>

      <div className="admin-toolbar">
        <div className="admin-toolbar__filters">
          <div className="admin-search">
            <span className="admin-search__icon" aria-hidden="true">
              <SearchIcon size={16} />
            </span>
            <input
              type="search"
              className="admin-search__input"
              placeholder="Search DO by name or email..."
              aria-label="Search Development Officers by name or email"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <select
            className="admin-select"
            aria-label="Filter DOs by status"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as 'all' | EntityStatus)
            }
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
        </div>

        {(search || statusFilter !== 'all') && (
          <button
            type="button"
            className="btn-secondary btn-secondary--sm"
            onClick={() => {
              setSearch('');
              setStatusFilter('all');
            }}
          >
            Clear Filters
          </button>
        )}
      </div>

      <div className="admin-table-card">
        {filteredDos.length > 0 ? (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Development Officer</th>
                    <th>Mobile Number</th>
                    <th>Assigned Agents</th>
                    <th>Status</th>
                    <th>Updated</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDos.map((item) => {
                    const assignedCount = agentCountByDo.get(item.id) ?? 0;
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="admin-cell-primary">
                            <span className="admin-avatar" aria-hidden="true">
                              {getInitials(item.fullName)}
                            </span>
                            <div>
                              <p className="admin-cell-title">{item.fullName}</p>
                              <p className="admin-cell-sub">{item.email}</p>
                            </div>
                          </div>
                        </td>
                        <td>{item.mobileNumber}</td>
                        <td>
                          <span className="pill pill--count">
                            {assignedCount} agent{assignedCount === 1 ? '' : 's'}
                          </span>
                        </td>
                        <td>
                          <span className={`pill pill--${item.status}`}>
                            <span className="pill__dot" aria-hidden="true" />
                            {item.status === 'active' ? 'Active' : 'Inactive'}
                          </span>
                          <div style={{ marginTop: '0.3rem' }}>
                            <PasswordSetupBadge mustChangePassword={item.mustChangePassword} />
                          </div>
                        </td>
                        <td className="admin-cell-sub">
                          {formatShortDate(item.updatedAt)}
                        </td>
                        <td>
                          <div className="admin-actions">
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => openEditModal(item)}
                              aria-label={`Edit ${item.fullName}`}
                            >
                              <EditIcon size={14} />
                              Edit
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => {
                                const gen = generateTempPassword(12);
                                setResetTarget(item);
                                setResetPassword(gen);
                                setResetError(null);
                              }}
                              aria-label={`Reset password for ${item.fullName}`}
                            >
                              Reset Password
                            </button>
                            <button
                              type="button"
                              className={`icon-btn ${item.status === 'active' ? 'icon-btn--danger' : 'icon-btn--success'}`}
                              onClick={() => setStatusTarget(item)}
                              aria-label={`${item.status === 'active' ? 'Deactivate' : 'Activate'} ${item.fullName}`}
                            >
                              <PowerIcon size={14} />
                              {item.status === 'active' ? 'Deactivate' : 'Activate'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="admin-table-footer">
              <span>
                Showing {filteredDos.length} of {snapshot.developmentOfficers.length} Development Officers
              </span>
              <span>Tip: Reassign agents before deactivating a DO.</span>
            </div>
          </>
        ) : (
          <div className="empty-state" style={{ margin: '1rem' }}>
            <span className="empty-state__icon" aria-hidden="true">
              <InboxEmptyIcon size={24} />
            </span>
            <p className="empty-state__title">No Development Officers found</p>
            <p className="empty-state__desc">
              {snapshot.developmentOfficers.length === 0
                ? 'Add your first Development Officer to start organizing your team.'
                : 'Try adjusting your search query or status filter.'}
            </p>
          </div>
        )}
      </div>

      <Modal
        isOpen={isFormOpen}
        title={editingDo ? 'Edit Development Officer' : 'Add Development Officer'}
        subtitle="Email addresses must be unique in the development roster."
        onClose={closeFormModal}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={closeFormModal}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="do-form"
              className="btn-primary"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? 'Saving...'
                : editingDo
                  ? 'Save Changes'
                  : 'Create Development Officer'}
            </button>
          </>
        }
      >
        <form id="do-form" className="admin-form" onSubmit={handleSubmit} noValidate>
          {formError && (
            <div className="form-error-banner" role="alert">
              {formError}
            </div>
          )}

          <div className="form-field">
            <label htmlFor="do-full-name" className="form-field__label">
              Full Name<span className="form-field__required">*</span>
            </label>
            <input
              id="do-full-name"
              type="text"
              className="form-field__input"
              placeholder="e.g. Rajesh Sharma"
              value={formValues.fullName}
              onChange={(event) =>
                setFormValues((prev) => ({ ...prev, fullName: event.target.value }))
              }
              required
            />
          </div>

          <div className="admin-form__grid">
            <div className="form-field">
              <label htmlFor="do-email" className="form-field__label">
                Email Address<span className="form-field__required">*</span>
              </label>
              <input
                id="do-email"
                type="email"
                className="form-field__input"
                placeholder="name@company.com"
                value={formValues.email}
                onChange={(event) =>
                  setFormValues((prev) => ({ ...prev, email: event.target.value }))
                }
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="do-mobile" className="form-field__label">
                Mobile Number<span className="form-field__required">*</span>
              </label>
              <input
                id="do-mobile"
                type="tel"
                className="form-field__input"
                placeholder="+91 98765 43210"
                value={formValues.mobileNumber}
                onChange={(event) =>
                  setFormValues((prev) => ({
                    ...prev,
                    mobileNumber: event.target.value,
                  }))
                }
                required
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="do-employee-id" className="form-field__label">
              Employee ID (Optional)
            </label>
            <input
              id="do-employee-id"
              type="text"
              className="form-field__input"
              placeholder="e.g. DO-2026-001"
              value={formValues.employeeId ?? ''}
              onChange={(event) =>
                setFormValues((prev) => ({
                  ...prev,
                  employeeId: event.target.value,
                }))
              }
            />
          </div>

          {!editingDo && (
            <>
              <div className="form-field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <label htmlFor="do-temp-pw" className="form-field__label">
                    Temporary Password<span className="form-field__required">*</span>
                  </label>
                  <button
                    type="button"
                    className="btn-secondary btn-secondary--sm"
                    onClick={() => {
                      const gen = generateTempPassword(12);
                      setFormValues((prev) => ({ ...prev, temporaryPassword: gen }));
                      setConfirmTempPassword(gen);
                    }}
                  >
                    Generate Password
                  </button>
                </div>
                <input
                  id="do-temp-pw"
                  type="text"
                  className="form-field__input"
                  placeholder="Minimum 8 characters"
                  value={formValues.temporaryPassword ?? ''}
                  onChange={(event) =>
                    setFormValues((prev) => ({
                      ...prev,
                      temporaryPassword: event.target.value,
                    }))
                  }
                  required
                />
                <span className="form-field__hint">
                  Share this temporary password securely. The DO must change it on first login.
                </span>
              </div>

              <div className="form-field">
                <label htmlFor="do-temp-pw-confirm" className="form-field__label">
                  Confirm Temporary Password<span className="form-field__required">*</span>
                </label>
                <input
                  id="do-temp-pw-confirm"
                  type="text"
                  className="form-field__input"
                  placeholder="Re-enter temporary password"
                  value={confirmTempPassword}
                  onChange={(event) => setConfirmTempPassword(event.target.value)}
                  required
                />
              </div>
            </>
          )}

          <div className="form-field">
            <label htmlFor="do-status" className="form-field__label">
              Status
            </label>
            <select
              id="do-status"
              className="form-field__select"
              value={formValues.status}
              onChange={(event) =>
                setFormValues((prev) => ({
                  ...prev,
                  status: event.target.value as EntityStatus,
                }))
              }
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            {editingDo &&
              (agentCountByDo.get(editingDo.id) ?? 0) > 0 &&
              formValues.status === 'inactive' && (
                <span className="form-field__hint" style={{ color: 'var(--red-600)' }}>
                  Note: {agentCountByDo.get(editingDo.id)} agent(s) (active or inactive) are currently assigned to this DO. Reassign them before setting status to inactive.
                </span>
              )}
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(statusTarget)}
        title={
          statusTarget?.status === 'active'
            ? 'Deactivate Development Officer'
            : 'Activate Development Officer'
        }
        message={
          statusTarget?.status === 'active'
            ? `Are you sure you want to deactivate ${statusTarget.fullName}? They will no longer appear as an option for new agent assignments.`
            : `Reactivate ${statusTarget?.fullName ?? ''}? They will become available for agent assignments again.`
        }
        confirmLabel={statusTarget?.status === 'active' ? 'Deactivate DO' : 'Activate DO'}
        tone={statusTarget?.status === 'active' ? 'warning' : 'primary'}
        blockedReason={
          isDeactivationBlocked
            ? `Cannot deactivate ${statusTarget?.fullName} because ${statusTargetAssignedCount} agent${statusTargetAssignedCount === 1 ? ' is' : 's are'} still assigned to them (active or inactive). Please open Manage Agents and reassign ${statusTargetAssignedCount === 1 ? 'this agent' : 'all assigned agents'} to another active owner first.`
            : null
        }
        isSubmitting={isStatusSubmitting}
        onConfirm={handleConfirmStatusToggle}
        onCancel={() => setStatusTarget(null)}
      />

      <Modal
        isOpen={Boolean(resetTarget)}
        title="Reset Temporary Password"
        subtitle={`Set a new temporary password for ${resetTarget?.fullName ?? ''} (${resetTarget?.email ?? ''})`}
        size="sm"
        onClose={() => setResetTarget(null)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setResetTarget(null)} disabled={isResetting}>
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
                const res = await resetUserPassword(resetTarget.id, resetPassword);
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
          {resetError && <div className="form-error-banner" role="alert">{resetError}</div>}
          <div className="form-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label htmlFor="reset-do-pw" className="form-field__label">New Temporary Password *</label>
              <button
                type="button"
                className="btn-secondary btn-secondary--sm"
                onClick={() => setResetPassword(generateTempPassword(12))}
              >
                Generate
              </button>
            </div>
            <input
              id="reset-do-pw"
              type="text"
              className="form-field__input"
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
            />
            <span className="form-field__hint">
              Copy and share once. The user will be forced to change it at next login.
            </span>
          </div>
        </div>
      </Modal>
    </div>
  );
}
