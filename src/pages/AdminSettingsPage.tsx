import { useState } from 'react';
import type { AuthUser } from '../types/auth';
import type { NavSectionId } from '../types/common';
import { getSupabaseConfig } from '../lib/supabaseConfig';
import { useAdminData } from '../hooks/useAdminData';
import { formatRelativeTime } from '../utils/validation';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ArrowRightIcon, RefreshIcon, ShieldIcon } from '../components/Icons';
import './AdminShared.css';
import './AdminSettingsPage.css';

interface AdminSettingsPageProps {
  readonly user: AuthUser;
  readonly onNavigate: (section: NavSectionId) => void;
}

export function AdminSettingsPage({ user, onNavigate }: AdminSettingsPageProps) {
  const { snapshot, resetSampleData } = useAdminData();
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const supabaseConfig = getSupabaseConfig();

  const handleRefresh = async () => {
    setIsResetting(true);
    await resetSampleData();
    setIsResetting(false);
    setConfirmResetOpen(false);
  };

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <div className="admin-banner__eyebrow">
            <span className="admin-dev-tag">Supabase Workspace Settings</span>
          </div>
          <h2 className="admin-banner__title">Workspace Settings</h2>
          <p className="admin-banner__desc">
            Review your authenticated Supabase session, database record counts,
            and security status. All legacy local browser data has been removed.
          </p>
        </div>
      </section>

      <div className="settings-grid">
        <article className="settings-card">
          <div>
            <h3 className="settings-card__title">Signed-in Profile</h3>
            <p className="settings-card__desc">
              Authenticated via Supabase Auth and verified against{' '}
              <code>public.profiles</code>.
            </p>
          </div>
          <div className="settings-info-list">
            <div className="settings-info-row">
              <span className="settings-info-row__key">Name</span>
              <span className="settings-info-row__val">{user.name}</span>
            </div>
            <div className="settings-info-row">
              <span className="settings-info-row__key">Email</span>
              <span className="settings-info-row__val">{user.email}</span>
            </div>
            <div className="settings-info-row">
              <span className="settings-info-row__key">Role</span>
              <span className="settings-info-row__val">{user.roleLabel}</span>
            </div>
            <div className="settings-info-row">
              <span className="settings-info-row__key">Storage Mode</span>
              <span className="settings-info-row__val">
                {supabaseConfig.isConfigured
                  ? 'Supabase PostgreSQL (RLS)'
                  : 'Supabase Not Configured'}
              </span>
            </div>
          </div>
          <div className="settings-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onNavigate('overview')}
            >
              View Welcome Page
              <ArrowRightIcon size={15} />
            </button>
          </div>
        </article>

        <article className="settings-card">
          <div>
            <h3 className="settings-card__title">Supabase Database Counts</h3>
            <p className="settings-card__desc">
              Live record counts loaded from Supabase tables (<code>profiles</code>,{' '}
              <code>products</code>, <code>lead_stages</code>, and{' '}
              <code>leads</code>).
            </p>
          </div>
          <div className="settings-info-list">
            <div className="settings-info-row">
              <span className="settings-info-row__key">Development Officers</span>
              <span className="settings-info-row__val">
                {snapshot.developmentOfficers.length}
              </span>
            </div>
            <div className="settings-info-row">
              <span className="settings-info-row__key">Agents</span>
              <span className="settings-info-row__val">{snapshot.agents.length}</span>
            </div>
            <div className="settings-info-row">
              <span className="settings-info-row__key">Products</span>
              <span className="settings-info-row__val">{snapshot.products.length}</span>
            </div>
            <div className="settings-info-row">
              <span className="settings-info-row__key">Lead Stages</span>
              <span className="settings-info-row__val">
                {snapshot.leadStages.length}
              </span>
            </div>
            <div className="settings-info-row">
              <span className="settings-info-row__key">Last Synced</span>
              <span className="settings-info-row__val">
                {snapshot.lastResetAt ? formatRelativeTime(snapshot.lastResetAt) : '—'}
              </span>
            </div>
          </div>
          <div className="settings-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setConfirmResetOpen(true)}
            >
              <RefreshIcon size={15} />
              Clear Cache &amp; Reload
            </button>
          </div>
        </article>
      </div>

      <article className="settings-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <span style={{ color: 'var(--blue-600)' }} aria-hidden="true">
            <ShieldIcon size={20} />
          </span>
          <h3 className="settings-card__title">Security &amp; Production Notice</h3>
        </div>
        <p className="settings-card__desc">
          Authentication, role checks, and data isolation are enforced by
          Supabase Auth and PostgreSQL Row Level Security (RLS). Never place the
          Supabase <code>service_role</code> key in any <code>VITE_*</code>{' '}
          environment variable.
        </p>
      </article>

      <ConfirmDialog
        isOpen={confirmResetOpen}
        title="Clear Legacy Cache & Reload"
        message="This will remove any leftover leadtrack_* keys from browser storage and reload live data from Supabase. Your Supabase database records will not be deleted."
        confirmLabel="Clear & Reload"
        tone="warning"
        isSubmitting={isResetting}
        onConfirm={handleRefresh}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
}
