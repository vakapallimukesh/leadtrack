import type { SectionPlaceholderInfo } from '../types/common';
import { ArrowRightIcon, NavIcon } from '../components/Icons';
import { StatusBadge } from '../components/StatusBadge';
import './SectionPlaceholderPage.css';

interface SectionPlaceholderPageProps {
  readonly section: SectionPlaceholderInfo;
  readonly onBackToDashboard: () => void;
}

export function SectionPlaceholderPage({
  section,
  onBackToDashboard,
}: SectionPlaceholderPageProps) {
  return (
    <section
      className="placeholder-card"
      aria-labelledby="placeholder-heading"
    >
      <div className="placeholder-card__icon" aria-hidden="true">
        <NavIcon name={section.icon} size={28} />
      </div>

      <StatusBadge label={section.plannedPhase} tone="subtle" />

      <h2 id="placeholder-heading" className="placeholder-card__title">
        {section.heading}
      </h2>

      <p className="placeholder-card__desc">{section.description}</p>

      <div className="placeholder-card__features">
        <p className="placeholder-card__features-label">Planned capabilities</p>
        <ul className="placeholder-card__list" role="list">
          {section.plannedFeatures.map((feature) => (
            <li key={feature} className="placeholder-card__list-item">
              <span className="placeholder-card__dot" aria-hidden="true" />
              <span>{feature}</span>
            </li>
          ))}
        </ul>
      </div>

      <button
        type="button"
        className="btn-primary"
        onClick={onBackToDashboard}
      >
        Back to Dashboard
        <ArrowRightIcon size={16} />
      </button>
    </section>
  );
}
