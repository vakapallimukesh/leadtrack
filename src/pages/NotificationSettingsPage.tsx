import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useAdminData } from '../hooks/useAdminData';
import { useAuth } from '../hooks/useAuth';
import { useNotifications } from '../hooks/useNotifications';
import { AlertCircleIcon } from '../components/Icons';
import './AdminShared.css';
import './AgentDashboard.css';

export function NotificationSettingsPage() {
  const { user } = useAuth();
  const { preferences, savePreferences } = useNotifications();
  const { notify } = useAdminData();

  const [followUpReminders, setFollowUpReminders] = useState(true);
  const [meetingNotifications, setMeetingNotifications] = useState(true);
  const [leadUpdates, setLeadUpdates] = useState(true);
  const [targetNotifications, setTargetNotifications] = useState(true);
  const [systemNotifications, setSystemNotifications] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!preferences) return;
    setFollowUpReminders(preferences.followUpReminders);
    setMeetingNotifications(preferences.meetingNotifications);
    setLeadUpdates(preferences.leadUpdates);
    setTargetNotifications(preferences.targetNotifications);
    setSystemNotifications(preferences.systemNotifications);
  }, [preferences]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setIsSaving(true);
    try {
      const res = await savePreferences({
        userId: user.id,
        followUpReminders,
        meetingNotifications,
        leadUpdates,
        targetNotifications,
        systemNotifications,
        emailEnabled: false,
      });
      if (!res.ok) notify('error', 'Save failed', res.error);
      else notify('success', 'Preferences saved', res.message);
    } finally {
      setIsSaving(false);
    }
  };

  const toggles = [
    {
      id: 'pref-followup',
      label: 'Follow-up Reminders',
      desc: 'In-app alerts for due today, approaching (1 hr), overdue, and missed follow-ups in IST.',
      checked: followUpReminders,
      onChange: setFollowUpReminders,
    },
    {
      id: 'pref-meeting',
      label: 'Meeting Notifications',
      desc: 'New requests, accepted, declined, rescheduled, and completed meeting updates.',
      checked: meetingNotifications,
      onChange: setMeetingNotifications,
    },
    {
      id: 'pref-lead',
      label: 'Lead Updates & Assignments',
      desc: 'Lead assignment, reassignment, and important lifecycle updates.',
      checked: leadUpdates,
      onChange: setLeadUpdates,
    },
    {
      id: 'pref-target',
      label: 'Targets & Performance Alerts',
      desc: 'Monthly target milestones and team performance notifications.',
      checked: targetNotifications,
      onChange: setTargetNotifications,
    },
    {
      id: 'pref-system',
      label: 'System & Account Notifications',
      desc: 'Account activations, new DO/Agent provisioning, and system notices.',
      checked: systemNotifications,
      onChange: setSystemNotifications,
    },
  ];

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <h2 className="admin-banner__title">Notification Preferences</h2>
          <p className="admin-banner__desc">
            Control which in-app notifications you receive. Preferences are enforced
            server-side inside PostgreSQL triggers and the reminder scheduler.
          </p>
        </div>
      </section>

      <div className="agent-warning-banner" role="status">
        <AlertCircleIcon size={18} />
        <span>
          <strong>Email delivery is not configured yet.</strong> Only in-app notifications
          are active. Email notifications remain disabled until a secure external email
          provider (e.g., Resend / SendGrid / SMTP) is connected to Supabase Edge Functions.
        </span>
      </div>

      <section className="panel">
        <form onSubmit={(e) => void handleSubmit(e)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {toggles.map((t) => (
              <label
                key={t.id}
                htmlFor={t.id}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: '1rem',
                  padding: '0.85rem 1rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                  cursor: 'pointer',
                }}
              >
                <div>
                  <strong style={{ display: 'block', fontSize: '0.9rem', color: 'var(--color-text-heading)' }}>
                    {t.label}
                  </strong>
                  <span style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)' }}>
                    {t.desc}
                  </span>
                </div>
                <input
                  id={t.id}
                  type="checkbox"
                  checked={t.checked}
                  onChange={(e) => t.onChange(e.target.checked)}
                  style={{ inlineSize: '1.1rem', blockSize: '1.1rem', marginBlockStart: '0.2rem' }}
                />
              </label>
            ))}

            <div className="agent-form-actions">
              <button type="submit" className="btn-primary" disabled={isSaving}>
                {isSaving ? 'Saving...' : 'Save Preferences'}
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
