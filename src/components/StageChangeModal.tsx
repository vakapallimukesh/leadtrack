import { useEffect, useState } from 'react';
import {
  LOST_REASONS,
  type AgentLead,
  type AgentLeadStage,
  type ChangeLeadStageInput,
} from '../types/agent';
import { getCurrentIstDateKey } from '../utils/istDate';
import { Modal } from './Modal';

interface StageChangeModalProps {
  readonly isOpen: boolean;
  readonly lead: AgentLead | null;
  readonly stages: readonly AgentLeadStage[];
  readonly initialStageId?: string;
  readonly isSubmitting: boolean;
  readonly onClose: () => void;
  readonly onConfirm: (input: ChangeLeadStageInput) => Promise<{ ok: boolean; error?: string }>;
}

export function StageChangeModal({
  isOpen,
  lead,
  stages,
  initialStageId,
  isSubmitting,
  onClose,
  onConfirm,
}: StageChangeModalProps) {
  const [newStageId, setNewStageId] = useState('');
  const [notes, setNotes] = useState('');
  const [policyNumber, setPolicyNumber] = useState('');
  const [premiumAmount, setPremiumAmount] = useState('');
  const [policyIssueDate, setPolicyIssueDate] = useState(getCurrentIstDateKey());
  const [lostReason, setLostReason] = useState<string>(LOST_REASONS[0]);
  const [lostReasonNotes, setLostReasonNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !lead) return;
    setNewStageId(initialStageId ?? lead.stageId ?? stages[0]?.id ?? '');
    setNotes('');
    setPolicyNumber(lead.policyNumber ?? '');
    setPremiumAmount(
      lead.premiumAmount > 0
        ? String(lead.premiumAmount)
        : lead.expectedPremium > 0
          ? String(lead.expectedPremium)
          : ''
    );
    setPolicyIssueDate(getCurrentIstDateKey());
    setLostReason(lead.lostReason ?? LOST_REASONS[0]);
    setLostReasonNotes(lead.lostReasonNotes ?? '');
    setError(null);
  }, [isOpen, lead, initialStageId, stages]);

  if (!lead) return null;

  const currentStage = lead.stageId ? stages.find((s) => s.id === lead.stageId) : null;
  const targetStage = stages.find((s) => s.id === newStageId) ?? null;
  const isWon = targetStage?.classification === 'WON';
  const isLost = targetStage?.classification === 'LOST';

  const handleSubmit = async () => {
    setError(null);
    if (!newStageId) {
      setError('Select a target stage.');
      return;
    }

    const res = await onConfirm({
      newStageId,
      notes,
      policyNumber: isWon ? policyNumber : undefined,
      premiumAmount: isWon ? Number(premiumAmount) : undefined,
      policyIssueDate: isWon ? policyIssueDate : undefined,
      lostReason: isLost ? lostReason : undefined,
      lostReasonNotes: isLost ? lostReasonNotes : undefined,
    });

    if (!res.ok) {
      setError(res.error ?? 'Failed to update stage.');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      title="Confirm Lead Stage Change"
      subtitle={`${lead.prospectName} · Current: ${currentStage?.name ?? 'Unassigned'}`}
      size="md"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="btn-secondary"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => void handleSubmit()}
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Updating...' : 'Confirm Stage Change'}
          </button>
        </>
      }
    >
      <div className="agent-form-grid">
        {error && (
          <div className="agent-warning-banner agent-warning-banner--error agent-form-field--full" role="alert">
            <span>{error}</span>
          </div>
        )}

        <div className="agent-form-field agent-form-field--full">
          <label htmlFor="stage-change-select" className="agent-form-label">
            New Lead Stage <span className="agent-required">*</span>
          </label>
          <select
            id="stage-change-select"
            className="admin-select"
            value={newStageId}
            onChange={(e) => setNewStageId(e.target.value)}
          >
            {stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.stageOrder}. {s.name} ({s.classification})
              </option>
            ))}
          </select>
        </div>

        {isWon && (
          <>
            <div className="agent-form-field">
              <label htmlFor="policy-number" className="agent-form-label">
                Policy Number <span className="agent-required">*</span>
              </label>
              <input
                id="policy-number"
                type="text"
                className="admin-input"
                placeholder="e.g. POL-2026-0001"
                value={policyNumber}
                onChange={(e) => setPolicyNumber(e.target.value)}
              />
            </div>

            <div className="agent-form-field">
              <label htmlFor="policy-premium" className="agent-form-label">
                Premium Amount (INR) <span className="agent-required">*</span>
              </label>
              <input
                id="policy-premium"
                type="number"
                min="1"
                step="0.01"
                className="admin-input"
                value={premiumAmount}
                onChange={(e) => setPremiumAmount(e.target.value)}
              />
            </div>

            <div className="agent-form-field agent-form-field--full">
              <label htmlFor="policy-issue-date" className="agent-form-label">
                Policy Issue Date (IST) <span className="agent-required">*</span>
              </label>
              <input
                id="policy-issue-date"
                type="date"
                className="admin-input"
                value={policyIssueDate}
                onChange={(e) => setPolicyIssueDate(e.target.value)}
              />
              <span className="agent-form-hint">
                Duplicate policy numbers are rejected automatically by the database.
              </span>
            </div>
          </>
        )}

        {isLost && (
          <>
            <div className="agent-form-field agent-form-field--full">
              <label htmlFor="lost-reason" className="agent-form-label">
                Lost Reason <span className="agent-required">*</span>
              </label>
              <select
                id="lost-reason"
                className="admin-select"
                value={lostReason}
                onChange={(e) => setLostReason(e.target.value)}
              >
                {LOST_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div className="agent-form-field agent-form-field--full">
              <label htmlFor="lost-notes" className="agent-form-label">
                Additional Lost Details
              </label>
              <textarea
                id="lost-notes"
                rows={2}
                className="admin-input"
                placeholder="Optional context (lead will be retained, never deleted)"
                value={lostReasonNotes}
                onChange={(e) => setLostReasonNotes(e.target.value)}
              />
            </div>
          </>
        )}

        <div className="agent-form-field agent-form-field--full">
          <label htmlFor="stage-change-notes" className="agent-form-label">
            Stage Change Notes
          </label>
          <textarea
            id="stage-change-notes"
            rows={2}
            className="admin-input"
            placeholder="Optional notes recorded in lead stage history..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      </div>
    </Modal>
  );
}
