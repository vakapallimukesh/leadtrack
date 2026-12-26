import './StatusBadge.css';

interface StatusBadgeProps {
  readonly label: string;
  readonly tone?: 'primary' | 'subtle';
  readonly showIndicator?: boolean;
}

export function StatusBadge({
  label,
  tone = 'primary',
  showIndicator = false,
}: StatusBadgeProps) {
  return (
    <span className={`status-badge status-badge--${tone}`}>
      {showIndicator && (
        <span className="status-badge__dot" aria-hidden="true" />
      )}
      {label}
    </span>
  );
}
