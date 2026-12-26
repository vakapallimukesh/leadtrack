import type { HighlightIconName, PhaseHighlight } from '../types/common';
import './FeatureCard.css';

interface FeatureCardProps {
  readonly highlight: PhaseHighlight;
}

function HighlightIcon({ icon }: { readonly icon: HighlightIconName }) {
  if (icon === 'layers') {
    return (
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 2 2 7l10 5 10-5-10-5Z" />
        <path d="m2 17 10 5 10-5" />
        <path d="m2 12 10 5 10-5" />
      </svg>
    );
  }

  if (icon === 'calendar') {
    return (
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4" />
        <path d="M8 2v4" />
        <path d="M3 10h18" />
        <path d="M8 14h.01" />
        <path d="M12 14h.01" />
        <path d="M16 14h.01" />
      </svg>
    );
  }

  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 3v18h18" />
      <path d="m7 14 4-4 4 4 5-6" />
    </svg>
  );
}

export function FeatureCard({ highlight }: FeatureCardProps) {
  return (
    <article className="feature-card">
      <div className="feature-card__top">
        <span className="feature-card__icon-wrap">
          <HighlightIcon icon={highlight.icon} />
        </span>
        <span className="feature-card__tag">{highlight.phaseTag}</span>
      </div>
      <h3 className="feature-card__title">{highlight.title}</h3>
      <p className="feature-card__description">{highlight.description}</p>
    </article>
  );
}
