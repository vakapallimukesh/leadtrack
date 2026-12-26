import { BrandMark } from '../components/BrandMark';
import { FeatureCard } from '../components/FeatureCard';
import { StatusBadge } from '../components/StatusBadge';
import {
  APP_METADATA,
  PLANNED_HIGHLIGHTS,
  STACK_BADGES,
} from '../utils/constants';
import './WelcomePage.css';

export function WelcomePage() {
  return (
    <div className="welcome">
      <section className="hero" aria-labelledby="main-heading">
        <div className="hero__inner">
          <div className="hero__emblem" aria-hidden="true">
            <BrandMark size={64} decorative />
          </div>

          <StatusBadge label={APP_METADATA.projectLabel} tone="subtle" />

          <h1 id="main-heading" className="hero__title" tabIndex={-1}>
            {APP_METADATA.name}
          </h1>

          <p className="hero__subtitle">{APP_METADATA.subtitle}</p>

          <p className="hero__message">{APP_METADATA.welcomeMessage}</p>

          <ul
            className="stack-list"
            aria-label="Project technology stack"
            role="list"
          >
            {STACK_BADGES.map((badge) => (
              <li key={badge.id} className="stack-list__item">
                {badge.label}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="roadmap" aria-labelledby="roadmap-heading">
        <div className="roadmap__header">
          <h2 id="roadmap-heading" className="roadmap__title">
            Prepared for upcoming phases
          </h2>
          <p className="roadmap__description">
            Phase 1 sets up the core architecture and styling theme. Application
            workflows will be implemented step by step in subsequent phases.
          </p>
        </div>

        <ul className="roadmap__grid" role="list">
          {PLANNED_HIGHLIGHTS.map((highlight) => (
            <li key={highlight.id} className="roadmap__item">
              <FeatureCard highlight={highlight} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
