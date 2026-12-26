import { useCallback, useEffect, useRef, useState } from 'react';

const WAKE_LOCK_KEY = 'kadaibook.wakelock';

export function readWakeLockEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  const stored = window.localStorage.getItem(WAKE_LOCK_KEY);
  return stored === null ? true : stored === 'true';
}

export function setWakeLockEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(WAKE_LOCK_KEY, String(enabled));
}

export function isWakeLockSupported(): boolean {
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
}

/**
 * Keeps the counter phone awake while billing (when enabled and supported).
 */
export function useWakeLock(active: boolean): void {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!active || !isWakeLockSupported() || !readWakeLockEnabled()) return;

    let cancelled = false;
    const acquire = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      try {
        const sentinel = await navigator.wakeLock.request('screen');
        if (cancelled) {
          void sentinel.release();
          return;
        }
        sentinelRef.current = sentinel;
        sentinel.addEventListener('release', () => {
          if (sentinelRef.current === sentinel) sentinelRef.current = null;
        });
      } catch {
        // Ignore wake lock errors (e.g., low battery / denied)
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void acquire();
      }
    };

    void acquire();
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (sentinelRef.current) {
        void sentinelRef.current.release();
        sentinelRef.current = null;
      }
    };
  }, [active]);
}

export function useWakeLockPreference() {
  const [enabled, setEnabled] = useState<boolean>(readWakeLockEnabled);
  const supported = isWakeLockSupported();

  const toggle = useCallback((next: boolean) => {
    setWakeLockEnabled(next);
    setEnabled(next);
  }, []);

  return { enabled, supported, setEnabled: toggle };
}
