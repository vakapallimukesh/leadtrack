import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import type {
  EntityStatus,
  LeadStage,
  LeadStageClassification,
  LeadStageInput,
} from '../types/admin';
import { useAdminData } from '../hooks/useAdminData';
import {
  AlertCircleIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  EditIcon,
  InboxEmptyIcon,
  PlusIcon,
  PowerIcon,
  TrashIcon,
} from '../components/Icons';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';
import './AdminShared.css';
import './ManageLeadStagesPage.css';

const INITIAL_FORM: LeadStageInput = {
  name: '',
  classification: 'OPEN',
  status: 'active',
};

function getClassificationPillClass(classification: LeadStageClassification): string {
  if (classification === 'WON') return 'pill pill--won';
  if (classification === 'LOST') return 'pill pill--lost';
  return 'pill pill--open';
}

export function ManageLeadStagesPage() {
  const {
    snapshot,
    isLoading,
    createLeadStage,
    updateLeadStage,
    setLeadStageStatus,
    moveLeadStage,
    deleteLeadStage,
  } = useAdminData();

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingStage, setEditingStage] = useState<LeadStage | null>(null);
  const [formValues, setFormValues] = useState<LeadStageInput>(INITIAL_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [statusTarget, setStatusTarget] = useState<LeadStage | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LeadStage | null>(null);
  const [isActionSubmitting, setIsActionSubmitting] = useState(false);

  const orderedStages = useMemo(
    () => [...snapshot.leadStages].sort((a, b) => a.order - b.order),
    [snapshot.leadStages]
  );

  const leadCountByStage = useMemo(() => {
    const counts = new Map<string, number>();
    snapshot.sampleLeads.forEach((lead) => {
      counts.set(lead.stageId, (counts.get(lead.stageId) ?? 0) + 1);
    });
    return counts;
  }, [snapshot.sampleLeads]);

  const activeWonStage = orderedStages.find(
    (s) => s.status === 'active' && s.classification === 'WON'
  );
  const activeLostStage = orderedStages.find(
    (s) => s.status === 'active' && s.classification === 'LOST'
  );

  const openAddModal = () => {
    setEditingStage(null);
    setFormValues(INITIAL_FORM);
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditModal = (stage: LeadStage) => {
    setEditingStage(stage);
    setFormValues({
      name: stage.name,
      classification: stage.classification,
      status: stage.status,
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
    setIsSubmitting(true);

    const result = editingStage
      ? await updateLeadStage(editingStage.id, formValues)
      : await createLeadStage(formValues);

    setIsSubmitting(false);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }

    setIsFormOpen(false);
    setEditingStage(null);
    setFormValues(INITIAL_FORM);
  };

  const handleConfirmStatusToggle = async () => {
    if (!statusTarget) return;
    const nextStatus: EntityStatus =
      statusTarget.status === 'active' ? 'inactive' : 'active';
    setIsActionSubmitting(true);
    await setLeadStageStatus(statusTarget.id, nextStatus);
    setIsActionSubmitting(false);
    setStatusTarget(null);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsActionSubmitting(true);
    await deleteLeadStage(deleteTarget.id);
    setIsActionSubmitting(false);
    setDeleteTarget(null);
  };

  const deleteTargetUsageCount = deleteTarget
    ? (leadCountByStage.get(deleteTarget.id) ?? 0)
    : 0;

  if (isLoading) {
    return (
      <div className="admin-loading" role="status" aria-live="polite">
        <span className="admin-spinner" aria-hidden="true" />
        <span>Loading Lead Stages...</span>
      </div>
    );
  }

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <div className="admin-banner__eyebrow">
            <span className="admin-dev-tag">Temporary Local Dev Data</span>
          </div>
          <h2 className="admin-banner__title">Lead Stage Management</h2>
          <p className="admin-banner__desc">
            Configure the ordered lead progression pipeline. Rename, reorder,
            classify as OPEN/WON/LOST, or deactivate stages without breaking
            existing lead history or conversion metrics.
          </p>
        </div>

        <button type="button" className="btn-primary" onClick={openAddModal}>
          <PlusIcon size={16} />
          Add Stage
        </button>
      </section>

      <div className="stage-rules-note" role="note">
        <span className="stage-rules-note__icon" aria-hidden="true">
          <AlertCircleIcon size={18} />
        </span>
        <div>
          <strong>Pipeline Integrity Rules:</strong> Only one active{' '}
          <strong>WON</strong> stage ({activeWonStage?.name ?? 'None'}) and one
          active <strong>LOST</strong> stage ({activeLostStage?.name ?? 'None'})
          are allowed so conversion calculations stay accurate. Stages currently
          assigned to sample leads cannot be deleted — deactivate them instead.
        </div>
      </div>

      <div className="admin-metrics-strip">
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Total Stages</span>
          <span className="admin-mini-stat__value">{orderedStages.length}</span>
          <span className="admin-mini-stat__note">Preserved order</span>
        </div>
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Active Stages</span>
          <span className="admin-mini-stat__value">
            {orderedStages.filter((s) => s.status === 'active').length}
          </span>
          <span className="admin-mini-stat__note">Currently usable</span>
        </div>
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Active WON Stage</span>
          <span className="admin-mini-stat__value" style={{ fontSize: '1.1rem' }}>
            {activeWonStage?.name ?? 'None'}
          </span>
          <span className="admin-mini-stat__note">Max 1 active</span>
        </div>
        <div className="admin-mini-stat">
          <span className="admin-mini-stat__label">Active LOST Stage</span>
          <span className="admin-mini-stat__value" style={{ fontSize: '1.1rem' }}>
            {activeLostStage?.name ?? 'None'}
          </span>
          <span className="admin-mini-stat__note">Max 1 active</span>
        </div>
      </div>

      <div className="admin-table-card">
        {orderedStages.length > 0 ? (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Stage Name</th>
                    <th>Classification</th>
                    <th>Sample Leads</th>
                    <th>Status</th>
                    <th>Reorder</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {orderedStages.map((stage, index) => {
                    const usageCount = leadCountByStage.get(stage.id) ?? 0;
                    const isFirst = index === 0;
                    const isLast = index === orderedStages.length - 1;
                    return (
                      <tr key={stage.id}>
                        <td>
                          <span className="stage-order-badge">{stage.order}</span>
                        </td>
                        <td>
                          <p className="admin-cell-title">{stage.name}</p>
                        </td>
                        <td>
                          <span className={getClassificationPillClass(stage.classification)}>
                            {stage.classification}
                          </span>
                        </td>
                        <td>
                          <span className={`pill ${usageCount > 0 ? 'pill--count' : 'pill--inactive'}`}>
                            {usageCount} lead{usageCount === 1 ? '' : 's'}
                          </span>
                        </td>
                        <td>
                          <span className={`pill pill--${stage.status}`}>
                            <span className="pill__dot" aria-hidden="true" />
                            {stage.status === 'active' ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td>
                          <div className="stage-reorder-group">
                            <button
                              type="button"
                              className="icon-btn"
                              disabled={isFirst}
                              onClick={() => void moveLeadStage(stage.id, 'up')}
                              aria-label={`Move ${stage.name} up`}
                              title="Move up"
                            >
                              <ArrowUpIcon size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              disabled={isLast}
                              onClick={() => void moveLeadStage(stage.id, 'down')}
                              aria-label={`Move ${stage.name} down`}
                              title="Move down"
                            >
                              <ArrowDownIcon size={14} />
                            </button>
                          </div>
                        </td>
                        <td>
                          <div className="admin-actions">
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => openEditModal(stage)}
                              aria-label={`Edit ${stage.name}`}
                            >
                              <EditIcon size={14} />
                              Edit
                            </button>
                            <button
                              type="button"
                              className={`icon-btn ${stage.status === 'active' ? 'icon-btn--danger' : 'icon-btn--success'}`}
                              onClick={() => setStatusTarget(stage)}
                              aria-label={`${stage.status === 'active' ? 'Deactivate' : 'Activate'} ${stage.name}`}
                            >
                              <PowerIcon size={14} />
                              {stage.status === 'active' ? 'Deactivate' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              className="icon-btn icon-btn--danger"
                              onClick={() => setDeleteTarget(stage)}
                              aria-label={`Delete ${stage.name}`}
                              title={
                                usageCount > 0
                                  ? 'Cannot delete stage currently in use'
                                  : 'Delete unused stage'
                              }
                            >
                              <TrashIcon size={14} />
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
              <span>{orderedStages.length} total stages · Order persisted automatically</span>
              <span>Stages in use show their sample lead count and are protected from deletion.</span>
            </div>
          </>
        ) : (
          <div className="empty-state" style={{ margin: '1rem' }}>
            <span className="empty-state__icon" aria-hidden="true">
              <InboxEmptyIcon size={24} />
            </span>
            <p className="empty-state__title">No lead stages configured</p>
            <p className="empty-state__desc">
              Add your first stage to build the CRM sales pipeline.
            </p>
          </div>
        )}
      </div>

      <Modal
        isOpen={isFormOpen}
        title={editingStage ? 'Edit Lead Stage' : 'Add Lead Stage'}
        subtitle="Stage names must be unique. Only one active WON and one active LOST stage are permitted."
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
              form="stage-form"
              className="btn-primary"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? 'Saving...'
                : editingStage
                  ? 'Save Changes'
                  : 'Create Stage'}
            </button>
          </>
        }
      >
        <form id="stage-form" className="admin-form" onSubmit={handleSubmit} noValidate>
          {formError && (
            <div className="form-error-banner" role="alert">
              {formError}
            </div>
          )}

          <div className="form-field">
            <label htmlFor="stage-name" className="form-field__label">
              Stage Name<span className="form-field__required">*</span>
            </label>
            <input
              id="stage-name"
              type="text"
              className="form-field__input"
              placeholder="e.g. Verification Call"
              value={formValues.name}
              onChange={(event) =>
                setFormValues((prev) => ({ ...prev, name: event.target.value }))
              }
              required
            />
          </div>

          <div className="admin-form__grid">
            <div className="form-field">
              <label htmlFor="stage-classification" className="form-field__label">
                Classification
              </label>
              <select
                id="stage-classification"
                className="form-field__select"
                value={formValues.classification}
                onChange={(event) =>
                  setFormValues((prev) => ({
                    ...prev,
                    classification: event.target.value as LeadStageClassification,
                  }))
                }
              >
                <option value="OPEN">OPEN (In Progress)</option>
                <option value="WON">WON (Policy Issued)</option>
                <option value="LOST">LOST (Closed Lost)</option>
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="stage-status" className="form-field__label">
                Status
              </label>
              <select
                id="stage-status"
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
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(statusTarget)}
        title={
          statusTarget?.status === 'active'
            ? 'Deactivate Lead Stage'
            : 'Activate Lead Stage'
        }
        message={
          statusTarget?.status === 'active'
            ? `Deactivate "${statusTarget.name}"? Existing leads remain intact, and the stage order is preserved.`
            : `Reactivate "${statusTarget?.name ?? ''}"? It will return to the active pipeline.`
        }
        confirmLabel={
          statusTarget?.status === 'active' ? 'Deactivate Stage' : 'Activate Stage'
        }
        tone={statusTarget?.status === 'active' ? 'warning' : 'primary'}
        isSubmitting={isActionSubmitting}
        onConfirm={handleConfirmStatusToggle}
        onCancel={() => setStatusTarget(null)}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Lead Stage"
        message={`Are you sure you want to permanently delete "${deleteTarget?.name ?? ''}"?`}
        confirmLabel="Delete Stage"
        tone="danger"
        blockedReason={
          deleteTargetUsageCount > 0
            ? `Cannot delete "${deleteTarget?.name}" because ${deleteTargetUsageCount} sample lead${deleteTargetUsageCount === 1 ? ' is' : 's are'} currently in this stage. Deactivate this stage instead or move those leads first.`
            : null
        }
        isSubmitting={isActionSubmitting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
