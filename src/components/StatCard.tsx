import type { StatMetric } from '../types/common';
import { StatIcon, TrendUpIcon } from './Icons';
import './StatCard.css';

interface StatCardProps {
  readonly metric: StatMetric;
}

export function StatCard({ metric }: StatCardProps) {
  return (
    <article className={`stat-card stat-card--${metric.accent}`}>
      <div className="stat-card__top">
        <span className="stat-card__label">{metric.label}</span>
        <span
          className={`stat-card__icon stat-card__icon--${metric.accent}`}
          aria-hidden="true"
        >
          <StatIcon name={metric.icon} size={19} />
        </span>
      </div>

      <p className="stat-card__value">{metric.value}</p>

      <div className="stat-card__footer">
        <span className={`stat-card__trend stat-card__trend--${metric.trend}`}>
          {metric.trend === 'up' && <TrendUpIcon size={13} />}
          {metric.change}
        </span>
        <span className="stat-card__context">{metric.context}</span>
      </div>
    </article>
  );
}
