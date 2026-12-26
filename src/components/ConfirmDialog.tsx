import { AlertCircleIcon } from './Icons';
import { Modal } from './Modal';
import './ConfirmDialog.css';

interface ConfirmDialogProps {
  readonly isOpen: boolean;
  readonly title: string;
  readonly message: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly tone?: 'danger' | 'warning' | 'primary';
  readonly blockedReason?: string | null;
  readonly isSubmitting?: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'warning',
  blockedReason,
  isSubmitting = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const isBlocked = Boolean(blockedReason);

  return (
    <Modal
      isOpen={isOpen}
      title={title}
      size="sm"
      onClose={onCancel}
      footer={
        <>
          <button
            type="button"
            className="btn-secondary"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            {isBlocked ? 'Close' : cancelLabel}
          </button>
          {!isBlocked && (
            <button
              type="button"
              className={`confirm-btn confirm-btn--${tone}`}
              onClick={onConfirm}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Processing...' : confirmLabel}
            </button>
          )}
        </>
      }
    >
      <div className="confirm-dialog">
        <span
          className={`confirm-dialog__icon confirm-dialog__icon--${isBlocked ? 'danger' : tone}`}
          aria-hidden="true"
        >
          <AlertCircleIcon size={22} />
        </span>
        <div className="confirm-dialog__copy">
          <p className="confirm-dialog__message">{message}</p>
          {blockedReason && (
            <div className="confirm-dialog__blocked" role="alert">
              {blockedReason}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
