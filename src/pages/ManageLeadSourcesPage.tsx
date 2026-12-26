import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useAdminData } from '../hooks/useAdminData';
import { supabaseRestRequest } from '../lib/supabaseConfig';
import {
  AlertCircleIcon,
  EditIcon,
  InboxEmptyIcon,
  PlusIcon,
  PowerIcon,
  TrashIcon,
} from '../components/Icons';
import { Modal } from '../components/Modal';
import './AdminShared.css';

interface LeadSourceRow {
  readonly id: string;
  readonly name: string;
  readonly status: 'active' | 'inactive';
  readonly created_at: string;
  readonly updated_at: string;
}

export function ManageLeadSourcesPage() {
  const { notify } = useAdminData();
  const [sources, setSources] = useState<LeadSourceRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<LeadSourceRow | null>(null);
  const [name, setName] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    const res = await supabaseRestRequest<LeadSourceRow[]>(
      'lead_sources?order=name.asc'
    );
    if (!res.ok) {
      setError(res.error.message);
      setIsLoading(false);
      return;
    }
    setSources(res.data);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setStatus('active');
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEdit = (row: LeadSourceRow) => {
    setEditing(row);
    setName(row.name);
    setStatus(row.status);
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);
    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('Lead source name is required.');
      return;
    }
    setIsSaving(true);
    const res = editing
      ? await supabaseRestRequest<LeadSourceRow[]>(
          `lead_sources?id=eq.${encodeURIComponent(editing.id)}`,
          {
            method: 'PATCH',
            prefer: 'return=representation',
            body: { name: cleanName, status },
          }
        )
      : await supabaseRestRequest<LeadSourceRow[]>('lead_sources', {
          method: 'POST',
          prefer: 'return=representation',
          body: { name: cleanName, status },
        });
    setIsSaving(false);
    if (!res.ok) {
      setFormError(
        res.error.code === '23505'
          ? `Lead source "${cleanName}" already exists.`
          : res.error.message
      );
      return;
    }
    notify('success', editing ? 'Lead source updated' : 'Lead source added', cleanName);
    setIsModalOpen(false);
    await load();
  };

  const toggleStatus = async (row: LeadSourceRow) => {
    const nextStatus = row.status === 'active' ? 'inactive' : 'active';
    const res = await supabaseRestRequest<LeadSourceRow[]>(
      `lead_sources?id=eq.${encodeURIComponent(row.id)}`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: { status: nextStatus },
      }
    );
    if (!res.ok) {
      notify('error', 'Update failed', res.error.message);
      return;
    }
    notify('success', 'Status updated', `"${row.name}" is now ${nextStatus}.`);
    await load();
  };

  const deleteSource = async (row: LeadSourceRow) => {
    const res = await supabaseRestRequest<unknown>(
      `lead_sources?id=eq.${encodeURIComponent(row.id)}`,
      { method: 'DELETE' }
    );
    if (!res.ok) {
      notify(
        'error',
        'Cannot delete source',
        res.error.code === '23503'
          ? `"${row.name}" is used by existing leads. Deactivate it instead.`
          : res.error.message
      );
      return;
    }
    notify('success', 'Lead source deleted', `"${row.name}" removed.`);
    await load();
  };

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <div className="admin-banner__eyebrow">
            <span className="admin-dev-tag">Supabase · Admin Managed</span>
          </div>
          <h2 className="admin-banner__title">Lead Sources</h2>
          <p className="admin-banner__desc">
            Add, rename (when unused), activate, deactivate, or delete lead sources.
            Sources currently referenced by leads cannot be deleted or renamed.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={openAdd}>
          <PlusIcon size={16} />
          Add Source
        </button>
      </section>

      {error && (
        <div className="do-config-alert do-config-alert--error" role="alert">
          <AlertCircleIcon size={20} />
          <div className="do-config-alert__copy">
            <p className="do-config-alert__title">Database error</p>
            <p>{error}</p>
          </div>
        </div>
      )}

      <div className="admin-table-card">
        {isLoading ? (
          <div className="admin-loading" role="status">
            <span className="admin-spinner" aria-hidden="true" />
            <span>Loading lead sources...</span>
          </div>
        ) : sources.length > 0 ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Lead Source Name</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {sources.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <p className="admin-cell-title">{row.name}</p>
                    </td>
                    <td>
                      <span className={`pill pill--${row.status}`}>
                        <span className="pill__dot" aria-hidden="true" />
                        {row.status === 'active' ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <div className="admin-actions">
                        <button type="button" className="icon-btn" onClick={() => openEdit(row)}>
                          <EditIcon size={14} />
                          Edit
                        </button>
                        <button
                          type="button"
                          className={`icon-btn ${row.status === 'active' ? 'icon-btn--danger' : 'icon-btn--success'}`}
                          onClick={() => void toggleStatus(row)}
                        >
                          <PowerIcon size={14} />
                          {row.status === 'active' ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn--danger"
                          onClick={() => void deleteSource(row)}
                        >
                          <TrashIcon size={14} />
                          Delete
                        </button>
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
            <p className="empty-state__title">No lead sources found</p>
          </div>
        )}
      </div>

      <Modal
        isOpen={isModalOpen}
        title={editing ? 'Edit Lead Source' : 'Add Lead Source'}
        size="sm"
        onClose={() => !isSaving && setIsModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setIsModalOpen(false)} disabled={isSaving}>
              Cancel
            </button>
            <button type="submit" form="lead-source-form" className="btn-primary" disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save Source'}
            </button>
          </>
        }
      >
        <form id="lead-source-form" className="admin-form" onSubmit={handleSubmit} noValidate>
          {formError && <div className="form-error-banner" role="alert">{formError}</div>}
          <div className="form-field">
            <label htmlFor="ls-name" className="form-field__label">
              Source Name<span className="form-field__required">*</span>
            </label>
            <input
              id="ls-name"
              type="text"
              className="form-field__input"
              placeholder="e.g. Branch Seminar"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div className="form-field">
            <label htmlFor="ls-status" className="form-field__label">Status</label>
            <select
              id="ls-status"
              className="form-field__select"
              value={status}
              onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </form>
      </Modal>
    </div>
  );
}
