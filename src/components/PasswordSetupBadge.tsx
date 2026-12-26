export function PasswordSetupBadge({
  mustChangePassword = false,
}: {
  readonly mustChangePassword?: boolean;
}) {
  return (
    <span className={`pill ${mustChangePassword ? 'pill--warning' : 'pill--active'}`}>
      {mustChangePassword ? 'Password Change Required' : 'Password Updated'}
    </span>
  );
}
