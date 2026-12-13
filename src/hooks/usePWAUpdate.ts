import { useCallback, useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

export interface UsePWAUpdateOptions {
  /** Check interval in milliseconds (default: 30 minutes) */
  checkIntervalMs?: number;
  /** Whether the user is currently at a safe screen (e.g. main menu) */
  isSafeToReload?: boolean;
  /** Optional callback to save current game state before reloading */
  onSaveBeforeReload?: () => Promise<void> | void;
}

export function usePWAUpdate(options: UsePWAUpdateOptions = {}) {
  const {
    checkIntervalMs = 30 * 60 * 1000,
    isSafeToReload = false,
    onSaveBeforeReload,
  } = options;

  const [isUpdating, setIsUpdating] = useState(false);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, r) {
      if (r) {
        registrationRef.current = r;
      }
    },
    onRegisterError(error) {
      console.warn('PWA ServiceWorker registration error:', error);
    },
  });

  const checkForUpdates = useCallback(async () => {
    if (registrationRef.current) {
      try {
        await registrationRef.current.update();
      } catch (err) {
        console.warn('PWA update check failed (offline or network error):', err);
      }
    }
  }, []);

  // Check periodically while running
  useEffect(() => {
    const interval = setInterval(() => {
      void checkForUpdates();
    }, checkIntervalMs);

    return () => clearInterval(interval);
  }, [checkForUpdates, checkIntervalMs]);

  // Check on window focus / visibility change
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdates();
      }
    };

    window.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', checkForUpdates);

    return () => {
      window.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', checkForUpdates);
    };
  }, [checkForUpdates]);

  // Safe apply update function: guarantees save execution before triggering SW reload
  const applyUpdate = useCallback(async () => {
    if (isUpdating) return;
    setIsUpdating(true);

    try {
      if (onSaveBeforeReload) {
        // Run save with a 2-second timeout protection so reload never hangs indefinitely
        await Promise.race([
          Promise.resolve(onSaveBeforeReload()),
          new Promise((resolve) => setTimeout(resolve, 2000)),
        ]);
      }
    } catch (saveErr) {
      console.error('Failed to pre-save before update reload:', saveErr);
    }

    try {
      await updateServiceWorker(true);
    } catch {
      window.location.reload();
    }
  }, [isUpdating, onSaveBeforeReload, updateServiceWorker]);

  return {
    needRefresh,
    isUpdating,
    checkForUpdates,
    applyUpdate,
    dismissUpdate: () => setNeedRefresh(false),
  };
}
