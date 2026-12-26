import { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import {
  getUnsyncedCountForUser,
  subscribeOfflineQueue,
} from '../services/offlineLeadQueue';
import './PwaUpdateBanner.css';

export function PwaUpdateBanner() {
  const { user } = useAuth();
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [unsyncedCount, setUnsyncedCount] = useState(0);

  useEffect(() => {
    const uid = user?.role === 'agent' ? user.id : null;
    if (!uid) {
      setUnsyncedCount(0);
      return;
    }
    const refresh = () => {
      void getUnsyncedCountForUser(uid).then(setUnsyncedCount);
    };
    refresh();
    return subscribeOfflineQueue(refresh);
  }, [user]);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) {
      return;
    }

    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    let registrationRef: ServiceWorkerRegistration | null = null;
    const handleUpdateFound = () => {
      const installing = registrationRef?.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          setWaitingWorker(installing);
          setDismissed(false);
        }
      });
    };

    const register = async () => {
      try {
        const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        registrationRef = registration;
        if (registration.waiting) {
          setWaitingWorker(registration.waiting);
        }
        registration.addEventListener('updatefound', handleUpdateFound);
      } catch (err) {
        // Non-blocking: app continues to work even if SW registration fails
        console.warn('Service worker registration failed:', err);
      }
    };

    void register();

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      registrationRef?.removeEventListener('updatefound', handleUpdateFound);
    };
  }, []);

  if (!waitingWorker || dismissed) return null;

  return (
    <div className="pwa-update-banner" role="status" aria-live="polite">
      <div className="pwa-update-banner__text">
        <span className="pwa-update-banner__title">New version available</span>
        <span className="pwa-update-banner__desc">
          {unsyncedCount > 0
            ? `Your ${unsyncedCount} unsynced offline lead${unsyncedCount === 1 ? '' : 's'} will be kept safely during the update.`
            : 'Refresh to load the latest LeadTrack update safely.'}
        </span>
      </div>
      <div className="pwa-update-banner__actions">
        <button
          type="button"
          className="pwa-update-banner__btn pwa-update-banner__btn--primary"
          onClick={() => waitingWorker.postMessage({ type: 'SKIP_WAITING' })}
        >
          Update Now
        </button>
        <button
          type="button"
          className="pwa-update-banner__btn pwa-update-banner__btn--ghost"
          onClick={() => setDismissed(true)}
        >
          Later
        </button>
      </div>
    </div>
  );
}
