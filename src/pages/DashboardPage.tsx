import type { ActivityItem, NavSectionId } from '../types/common';
import {
  DEMO_USER,
  ILLUSTRATIVE_ACTIVITY,
  ILLUSTRATIVE_STATS,
  QUICK_ACTIONS,
} from '../utils/constants';
import {
  ArrowRightIcon,
  InboxEmptyIcon,
  NavIcon,
  QuickActionIcon,
} from '../components/Icons';
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';
import './DashboardPage.css';

interface DashboardPageProps {
  readonly searchQuery: string;
  readonly onNavigate: (section: NavSectionId) => void;
}

const CATEGORY_LABELS: Record<ActivityItem['category'], string> = {
  lead: 'Lead',
  meeting: 'Meeting',
  target: 'Target',
  report: 'Report',
};

export function DashboardPage({ searchQuery, onNavigate }: DashboardPageProps) {
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredActivity = normalizedQuery
    ? ILLUSTRATIVE_ACTIVITY.filter(
        (item) =>
          item.title.toLowerCase().includes(normalizedQuery) ||
          item.detail.toLowerCase().includes(normalizedQuery) ||
          CATEGORY_LABELS[item.category].toLowerCase().includes(normalizedQuery)
      )
    : ILLUSTRATIVE_ACTIVITY;

  const filteredActions = normalizedQuery
    ? QUICK_ACTIONS.filter(
        (action) =>
          action.title.toLowerCase().includes(normalizedQuery) ||
          action.description.toLowerCase().includes(normalizedQuery)
      )
    : QUICK_ACTIONS;

  return (
    <div className="dashboard">
      <section className="welcome-banner" aria-labelledby="welcome-banner-heading">
        <div className="welcome-banner__copy">
          <div className="welcome-banner__badges">
            <StatusBadge
              label="Illustrative Preview Data"
              tone="primary"
              showIndicator
            />
            <span className="welcome-banner__phase">Phase 2 · Common Layout</span>
          </div>

          <h2 id="welcome-banner-heading" className="welcome-banner__title">
            Welcome back, {DEMO_USER.name.split(' ')[0]}
          </h2>

          <p className="welcome-banner__message">
            Here is your LeadTrack CRM workspace preview. All statistics and
            activity items shown below are clearly marked illustrative
            placeholders until database integration begins in a later phase.
          </p>
        </div>

        <div className="welcome-banner__actions">
          <button
            type="button"
            className="btn-primary"
            onClick={() => onNavigate('leads')}
          >
            Explore Leads
            <ArrowRightIcon size={16} />
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onNavigate('overview')}
          >
            Phase 1 Overview
          </button>
        </div>
      </section>

      <section className="stats-section" aria-labelledby="stats-heading">
        <div className="section-head">
          <h2 id="stats-heading" className="section-head__title">
            Workspace Summary
          </h2>
          <p className="section-head__note">
            Placeholder KPI cards — illustrative values only
          </p>
        </div>

        <div className="stats-grid">
          {ILLUSTRATIVE_STATS.map((metric) => (
            <StatCard key={metric.id} metric={metric} />
          ))}
        </div>
      </section>

      <div className="dashboard-grid">
        <section
          className="panel panel--activity"
          aria-labelledby="activity-heading"
        >
          <div className="panel__header">
            <div>
              <h2 id="activity-heading" className="panel__title">
                Recent Activity
              </h2>
              <p className="panel__subtitle">
                Sample timeline demonstrating layout structure
              </p>
            </div>
            <span className="panel__pill">Illustrative</span>
          </div>

          {filteredActivity.length > 0 ? (
            <ul className="activity-list" role="list">
              {filteredActivity.map((item) => (
                <li key={item.id} className="activity-item">
                  <span
                    className={`activity-item__icon activity-item__icon--${item.category}`}
                    aria-hidden="true"
                  >
                    <NavIcon
                      name={
                        item.category === 'lead'
                          ? 'leads'
                          : item.category === 'meeting'
                            ? 'meetings'
                            : item.category === 'target'
                              ? 'targets'
                              : 'reports'
                      }
                      size={16}
                    />
                  </span>
                  <div className="activity-item__body">
                    <div className="activity-item__top">
                      <p className="activity-item__title">{item.title}</p>
                      <span className="activity-item__time">{item.timestamp}</span>
                    </div>
                    <p className="activity-item__detail">{item.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-state">
              <span className="empty-state__icon" aria-hidden="true">
                <InboxEmptyIcon size={24} />
              </span>
              <p className="empty-state__title">No matching activity found</p>
              <p className="empty-state__desc">
                Try clearing your search term to view all illustrative timeline
                entries.
              </p>
            </div>
          )}
        </section>

        <div className="dashboard-side">
          <section
            className="panel panel--actions"
            aria-labelledby="quick-actions-heading"
          >
            <div className="panel__header">
              <div>
                <h2 id="quick-actions-heading" className="panel__title">
                  Quick Actions
                </h2>
                <p className="panel__subtitle">
                  Navigate to upcoming CRM modules
                </p>
              </div>
            </div>

            {filteredActions.length > 0 ? (
              <ul className="actions-grid" role="list">
                {filteredActions.map((action) => (
                  <li key={action.id}>
                    <button
                      type="button"
                      className="action-tile"
                      onClick={() => onNavigate(action.targetSection)}
                    >
                      <span
                        className={`action-tile__icon action-tile__icon--${action.accent}`}
                        aria-hidden="true"
                      >
                        <QuickActionIcon name={action.icon} size={18} />
                      </span>
                      <span className="action-tile__copy">
                        <span className="action-tile__title">{action.title}</span>
                        <span className="action-tile__desc">
                          {action.description}
                        </span>
                      </span>
                      <span className="action-tile__arrow" aria-hidden="true">
                        <ArrowRightIcon size={15} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="empty-state empty-state--compact">
                <p className="empty-state__title">No matching actions</p>
                <p className="empty-state__desc">
                  No quick action matches &ldquo;{searchQuery}&rdquo;.
                </p>
              </div>
            )}
          </section>

          <section
            className="panel panel--meetings-empty"
            aria-labelledby="meetings-empty-heading"
          >
            <div className="panel__header">
              <div>
                <h2 id="meetings-empty-heading" className="panel__title">
                  Upcoming Meetings
                </h2>
                <p className="panel__subtitle">Live schedule status</p>
              </div>
            </div>

            <div className="empty-state">
              <span className="empty-state__icon" aria-hidden="true">
                <NavIcon name="meetings" size={22} />
              </span>
              <p className="empty-state__title">No live meetings yet</p>
              <p className="empty-state__desc">
                Scheduling and calendar reminders will be connected in a future
                phase. No backend database is active right now.
              </p>
              <button
                type="button"
                className="btn-secondary btn-secondary--sm"
                onClick={() => onNavigate('meetings')}
              >
                Open Meetings Placeholder
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
