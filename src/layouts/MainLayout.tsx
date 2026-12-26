import type { ReactNode } from 'react';
import { BrandMark } from '../components/BrandMark';
import { StatusBadge } from '../components/StatusBadge';
import { APP_METADATA } from '../utils/constants';
import './MainLayout.css';

interface MainLayoutProps {
  readonly children: ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  return (
    <div className="layout">
      <a href="#main-heading" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <header className="site-header">
        <div className="site-header__inner">
          <div className="brand-lockup">
            <BrandMark size={36} decorative />
            <div className="brand-lockup__text">
              <span className="brand-lockup__name">{APP_METADATA.name}</span>
              <span className="brand-lockup__subtitle">
                {APP_METADATA.subtitle}
              </span>
            </div>
          </div>

          <StatusBadge
            label={APP_METADATA.phaseLabel}
            tone="primary"
            showIndicator
          />
        </div>
      </header>

      <main className="site-main">{children}</main>

      <footer className="site-footer">
        <div className="site-footer__inner">
          <p className="site-footer__brand">
            <strong>{APP_METADATA.name}</strong> — {APP_METADATA.subtitle}
          </p>
          <p className="site-footer__meta">
            {APP_METADATA.projectLabel} · Phase 1 Starter
          </p>
        </div>
      </footer>
    </div>
  );
}
