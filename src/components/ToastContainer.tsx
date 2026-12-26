import type { ToastMessage } from '../context/AdminDataContext';
import { AlertCircleIcon, CheckCircleIcon, CloseIcon } from './Icons';
import './ToastContainer.css';

interface ToastContainerProps {
  readonly toasts: readonly ToastMessage[];
  readonly onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="toast-stack"
      role="region"
      aria-label="Notifications"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`toast toast--${toast.tone}`}
          role="status"
        >
          <span className="toast__icon" aria-hidden="true">
            {toast.tone === 'success' ? (
              <CheckCircleIcon size={18} />
            ) : (
              <AlertCircleIcon size={18} />
            )}
          </span>
          <div className="toast__body">
            <p className="toast__title">{toast.title}</p>
            {toast.description && (
              <p className="toast__desc">{toast.description}</p>
            )}
          </div>
          <button
            type="button"
            className="toast__close"
            aria-label="Dismiss notification"
            onClick={() => onDismiss(toast.id)}
          >
            <CloseIcon size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
