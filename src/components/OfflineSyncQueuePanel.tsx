import { useState } from 'react';
import type { QueuedOfflineLead, OfflineLeadPayload } from '../services/offlineLeadQueue';
import { useAdminData } from '../hooks/useAdminData';
import { useAgentData } from '../hooks/useAgentData';
import { isValidMobileNumber } from '../utils/validation';
import { AlertCircleIcon, RefreshIcon } from './Icons';
import { Modal } from './Modal';
import '../pages/AdminShared.css';
import '../pages/AgentDashboard.css';

export function OfflineSyncQueuePanel() {
  const {
    offlineQueue,
    isSyncingOffline,
    syncOfflineLeads,
    editOfflineLead,
    discardOfflineLead,
  } = useAgentData();
  const { notify } = useAdminData();

  const [editing, setEditing] = useState<QueuedOfflineLead | null>(null);
  const [editName, setEditName] = useState('');
  const [editMobile, setEditMobile] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  if (offlineQueue.length === 0) return null;

  const openEdit = (item: QueuedOfflineLead) => {
    setEditing(item);
    setEditName(item.payload.prospectName);
    setEditMobile(item.payload.mobileNumber);
    setEditNotes(item.payload.notes ?? '');
    setEditError(null);
  };

  const handleSaveAndRetry = async () => {
    if (!editing) return;
    if (!editName.trim()) {
      setEditError('Customer name is required.');
      return;
    }
    if (!isValidMobileNumber(editMobile)) {
      setEditError('Enter a valid mobile number (10–15 digits).');
      return;
    }
    setIsSaving(true);
    try {
      const updatedPayload: OfflineLeadPayload = {
        ...editing.payload,
        prospectName: editName.trim(),
        mobileNumber: editMobile.trim(),
        notes: editNotes.trim(),
      };
      await editOfflineLead(editing.clientRequestId, updatedPayload);
      setEditing(null);
      if (navigator.onLine) {
        const res = await syncOfflineLeads();
        notify(
          res.duplicateBlocked > 0 ? 'warning' : res.keptForRetry > 0 ? 'info' : 'success',
          'Offline sync updated',
          res.message
        );
      } else {
        notify('info', 'Saved offline', 'Updated draft will sync when back online.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleSyncNow = async () => {
    const res = await syncOfflineLeads();
    notify(
      res.duplicateBlocked > 0 ? 'warning' : res.keptForRetry > 0 ? 'info' : 'success',
      'Offline Sync',
      res.message
    );
  };

  const dupCount = offlineQueue.filter((i) => i.status === 'duplicate_blocked').length;

  return (
    <section className="panel" aria-label="Offline lead sync queue">
      <div className="panel__header">
        <div>
          <h3 className="panel__title">
            Offline Sync Queue ({offlineQueue.length})
          </h3>
          <p className="panel__subtitle">
            Stored strictly for your account on this device. Synced exactly once on reconnect.
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary btn-secondary--sm"
          disabled={isSyncingOffline}
          onClick={() => void handleSyncNow()}
        >
          <RefreshIcon size={14} />
          {isSyncingOffline ? 'Syncing...' : 'Sync Now'}
        </button>
      </div>

      {dupCount > 0 && (
        <div className="agent-warning-banner agent-warning-banner--error" role="alert">
          <AlertCircleIcon size={18} />
          <span>
            <strong>{dupCount}</strong> queued lead{dupCount === 1 ? '' : 's'} blocked as duplicate
            mobile in your DO&apos;s team. Please edit the mobile number to retry, or discard.
          </span>
        </div>
      )}

      <div className="agent-table-wrap">
        <table className="agent-table">
          <thead>
            <tr>
              <th>Customer</th>
              <th>Mobile</th>
              <th>Follow-up</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {offlineQueue.map((item) => (
              <tr key={item.clientRequestId}>
                <td>
                  <strong>{item.payload.prospectName}</strong>
                  {item.errorMessage && (
                    <div className="agent-form-hint" style={{ marginTop: '0.15rem' }}>
                      {item.errorMessage}
                    </div>
                  )}
                </td>
                <td>{item.payload.mobileNumber}</td>
                <td>{item.payload.nextFollowUpDate || '—'}</td>
                <td>
                  <span
                    className={`pill ${
                      item.status === 'duplicate_blocked'
                        ? 'pill--lost'
                        : item.status === 'error'
                          ? 'pill--lost'
                          : 'pill--warning'
                    }`}
                  >
                    {item.status === 'duplicate_blocked'
                      ? 'Duplicate Blocked'
                      : item.status === 'error'
                        ? 'Needs Retry'
                        : 'Pending Sync'}
                  </span>
                </td>
                <td>
                  <div className="agent-row-actions">
                    <button
                      type="button"
                      className="btn-secondary btn-secondary--sm"
                      onClick={() => openEdit(item)}
                    >
                      Edit &amp; Retry
                    </button>
                    <button
                      type="button"
                      className="btn-secondary btn-secondary--sm"
                      onClick={() => void discardOfflineLead(item.clientRequestId)}
                    >
                      Discard
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        isOpen={Boolean(editing)}
        title="Edit Queued Offline Lead"
        subtitle="Update details (for example, fix a duplicate mobile number) and retry sync."
        size="sm"
        onClose={() => setEditing(null)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={isSaving}
              onClick={() => void handleSaveAndRetry()}
            >
              {isSaving ? 'Saving...' : 'Save & Retry'}
            </button>
          </>
        }
      >
        <div className="admin-form">
          {editError && <div className="form-error-banner">{editError}</div>}
          <div className="agent-form-field">
            <label htmlFor="oq-name" className="agent-form-label">Customer Name</label>
            <input
              id="oq-name"
              type="text"
              className="admin-input"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
            />
          </div>
          <div className="agent-form-field">
            <label htmlFor="oq-mobile" className="agent-form-label">Mobile Number</label>
            <input
              id="oq-mobile"
              type="tel"
              className="admin-input"
              value={editMobile}
              onChange={(e) => setEditMobile(e.target.value)}
            />
          </div>
          <div className="agent-form-field">
            <label htmlFor="oq-notes" className="agent-form-label">Notes</label>
            <textarea
              id="oq-notes"
              rows={3}
              className="admin-input"
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
            />
          </div>
        </div>
      </Modal>
    </section>
  );
}
