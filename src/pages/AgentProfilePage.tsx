import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useAdminData } from '../hooks/useAdminData';
import { useAgentData } from '../hooks/useAgentData';
import { getSupabaseAccessToken, getSupabaseConfig } from '../lib/supabaseConfig';
import { formatIstDateTime } from '../utils/istDate';
import { StatusBadge } from '../components/StatusBadge';
import './AdminShared.css';
import './AgentDashboard.css';

export function AgentProfilePage() {
  const { snapshot, updateProfile } = useAgentData();
  const { notify } = useAdminData();

  const profile = snapshot.profile;
  const [fullName, setFullName] = useState(profile?.fullName ?? '');
  const [mobileNumber, setMobileNumber] = useState(profile?.mobileNumber ?? '');
  const [isSaving, setIsSaving] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName);
      setMobileNumber(profile.mobileNumber);
    }
  }, [profile]);

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      const res = await updateProfile({ fullName, mobileNumber });
      if (!res.ok) {
        notify('error', 'Profile update failed', res.error);
        return;
      }
      notify('success', 'Profile updated', res.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handlePasswordChange = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordError(null);

    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }

    const config = getSupabaseConfig();
    const accessToken = getSupabaseAccessToken();
    if (!config.isConfigured || !accessToken) {
      setPasswordError('Your session expired. Please sign in again.');
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const res = await fetch(`${config.url}/auth/v1/user`, {
        method: 'PUT',
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password: newPassword }),
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as {
          msg?: string;
          message?: string;
        } | null;
        throw new Error(
          errBody?.msg ?? errBody?.message ?? 'Failed to update password.'
        );
      }

      setNewPassword('');
      setConfirmPassword('');
      notify('success', 'Password updated', 'Your password has been changed securely.');
    } catch (err) {
      setPasswordError(
        err instanceof Error ? err.message : 'Unable to update password.'
      );
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <h2 className="admin-banner__title">My Agent Profile</h2>
          <p className="admin-banner__desc">
            View your account details and update your contact information. Role,
            status, and assigned Development Officer are locked and managed only by
            Master Admin.
          </p>
        </div>
        <StatusBadge label="Role: Agent" tone="primary" showIndicator />
      </section>

      <section className="panel">
        <div className="agent-kv-grid" style={{ marginBlockEnd: '1.5rem' }}>
          <div className="agent-kv-item">
            <span className="agent-kv-item__label">Email Address</span>
            <span className="agent-kv-item__value">{profile?.email ?? '—'}</span>
          </div>
          <div className="agent-kv-item">
            <span className="agent-kv-item__label">Account Role (Read-only)</span>
            <span className="agent-kv-item__value">Agent</span>
          </div>
          <div className="agent-kv-item">
            <span className="agent-kv-item__label">Assigned Development Officer (Read-only)</span>
            <span className="agent-kv-item__value">
              {profile?.assignedDoName ?? 'Not assigned'}
            </span>
          </div>
          <div className="agent-kv-item">
            <span className="agent-kv-item__label">Account Status (Read-only)</span>
            <span className="agent-kv-item__value">
              {profile?.status === 'active' ? 'Active' : 'Inactive'}
            </span>
          </div>
          <div className="agent-kv-item">
            <span className="agent-kv-item__label">Joined</span>
            <span className="agent-kv-item__value">
              {profile ? formatIstDateTime(profile.createdAt) : '—'}
            </span>
          </div>
        </div>

        <form className="agent-form-grid" onSubmit={(e) => void handleSave(e)}>
          <div className="agent-form-field">
            <label htmlFor="prof-name" className="agent-form-label">Full Name *</label>
            <input
              id="prof-name"
              type="text"
              className="admin-input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>
          <div className="agent-form-field">
            <label htmlFor="prof-mobile" className="agent-form-label">Mobile Number</label>
            <input
              id="prof-mobile"
              type="tel"
              className="admin-input"
              value={mobileNumber}
              onChange={(e) => setMobileNumber(e.target.value)}
            />
          </div>
          <div className="agent-form-actions agent-form-field--full">
            <button type="submit" className="btn-primary" disabled={isSaving || !profile}>
              {isSaving ? 'Saving...' : 'Save Contact Details'}
            </button>
          </div>
        </form>
      </section>

      <section className="panel">
        <div className="panel__header">
          <div>
            <h3 className="panel__title">Change My Password</h3>
            <p className="panel__subtitle">
              Update your account password securely via Supabase Auth (minimum 8 characters).
            </p>
          </div>
          <button
            type="button"
            className="btn-secondary btn-secondary--sm"
            onClick={() => setShowPassword((prev) => !prev)}
          >
            {showPassword ? 'Hide' : 'Show'}
          </button>
        </div>

        <form className="agent-form-grid" onSubmit={(e) => void handlePasswordChange(e)} noValidate>
          {passwordError && (
            <div className="form-error-banner agent-form-field--full" role="alert">
              {passwordError}
            </div>
          )}
          <div className="agent-form-field">
            <label htmlFor="agent-new-pw" className="agent-form-label">New Password *</label>
            <input
              id="agent-new-pw"
              type={showPassword ? 'text' : 'password'}
              className="admin-input"
              placeholder="Minimum 8 characters"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
          </div>
          <div className="agent-form-field">
            <label htmlFor="agent-confirm-pw" className="agent-form-label">Confirm Password *</label>
            <input
              id="agent-confirm-pw"
              type={showPassword ? 'text' : 'password'}
              className="admin-input"
              placeholder="Re-enter new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
          </div>
          <div className="agent-form-actions agent-form-field--full">
            <button
              type="submit"
              className="btn-primary"
              disabled={isUpdatingPassword}
            >
              {isUpdatingPassword ? 'Updating...' : 'Save New Password'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
