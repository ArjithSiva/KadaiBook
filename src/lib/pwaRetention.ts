/**
 * Helpers for PWA offline storage persistence and App Icon badging.
 * All APIs are strictly feature-detected and fail gracefully on unsupported browsers.
 */

export type StorageRetentionStatus = 'persisted' | 'standard' | 'unsupported';

export async function checkStoragePersisted(): Promise<StorageRetentionStatus> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persisted) {
    return 'unsupported';
  }
  try {
    const persisted = await navigator.storage.persisted();
    return persisted ? 'persisted' : 'standard';
  } catch {
    return 'unsupported';
  }
}

export async function requestPersistentStorage(): Promise<StorageRetentionStatus> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return 'unsupported';
  }
  try {
    const already = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    if (already) return 'persisted';
    const granted = await navigator.storage.persist();
    return granted ? 'persisted' : 'standard';
  } catch {
    return 'unsupported';
  }
}

interface BadgeNavigator {
  setAppBadge?: (count?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
}

/**
 * Mirrors pending offline outbox count onto the installed PWA app icon badge.
 */
export function updateAppBadge(count: number): void {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as unknown as BadgeNavigator;
  try {
    if (count > 0 && typeof nav.setAppBadge === 'function') {
      void nav.setAppBadge(count).catch(() => {});
    } else if (typeof nav.clearAppBadge === 'function') {
      void nav.clearAppBadge().catch(() => {});
    }
  } catch {
    // Ignore unsupported badge calls
  }
}
