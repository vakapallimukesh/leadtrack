interface BrandMarkProps {
  readonly size?: number;
  readonly decorative?: boolean;
}

export function BrandMark({ size = 36, decorative = true }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative ? 'true' : undefined}
      aria-label={decorative ? undefined : 'LeadTrack logo'}
    >
      <rect width="40" height="40" rx="10" fill="var(--color-brand)" />
      <path
        d="M11 26L17.5 19.5L22 24L29 14"
        stroke="var(--neutral-0)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M23.5 14H29V19.5"
        stroke="var(--blue-300)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
