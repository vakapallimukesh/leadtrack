import type { InvitationStatus } from '../types/admin';

const LABELS: Readonly<Record<InvitationStatus, string>> = {
  pending: 'Invitation Pending',
  sent: 'Invitation Sent',
  activated: 'Account Activated',
  expired: 'Invitation Expired',
  failed: 'Invitation Failed',
};

const TONES: Readonly<Record<InvitationStatus, string>> = {
  pending: 'pill--warning',
  sent: 'pill--count',
  activated: 'pill--active',
  expired: 'pill--lost',
  failed: 'pill--lost',
};

export function InvitationBadge({
  status = 'pending',
  title,
}: {
  readonly status?: InvitationStatus;
  readonly title?: string | null;
}) {
  return (
    <span className={`pill ${TONES[status]}`} title={title ?? undefined}>
      {LABELS[status]}
    </span>
  );
}
