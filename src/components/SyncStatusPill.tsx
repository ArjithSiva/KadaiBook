import { useEffect, useState } from 'react';
import { CloudOff, RefreshCw } from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { useI18n } from '@/i18n/useI18n';
import { subscribeOutboxCount, syncOutboxNow } from '@/lib/sync';
import { updateAppBadge } from '@/lib/pwaRetention';
import { cn } from '@/lib/utils';

export interface SyncStatusPillProps {
  className?: string;
}

export function SyncStatusPill({ className }: SyncStatusPillProps) {
  const { t } = useI18n();
  const { membership } = useAuth();
  const shopId = membership?.shopId;
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    const unsub = subscribeOutboxCount((count) => {
      setPendingCount(count);
      updateAppBadge(count);
    }, shopId);
    const handleOnline = () => {
      setOnline(true);
      if (!shopId) return;
      setSyncing(true);
      void syncOutboxNow(shopId).finally(() => setSyncing(false));
    };
    const handleOffline = () => setOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Periodic retry every 30s if online and queue is non-empty
    const interval = window.setInterval(() => {
      if (navigator.onLine && shopId) {
        void syncOutboxNow(shopId);
      }
    }, 30_000);

    return () => {
      unsub();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.clearInterval(interval);
    };
  }, [shopId]);

  const handleManualSync = () => {
    if (!online || syncing || pendingCount === 0 || !shopId) return;
    setSyncing(true);
    void syncOutboxNow(shopId).finally(() => setSyncing(false));
  };

  if (!online) {
    return (
      <span
        role="status"
        className={cn(
          'inline-flex min-h-8 items-center gap-1.5 rounded-full border border-kb-due/40 bg-kb-due-surface px-2.5 py-1 text-xs font-semibold text-kb-due tabular-nums',
          className
        )}
      >
        <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="whitespace-nowrap">
          {pendingCount > 0 ? `${t.status.offline} · ${pendingCount}` : t.status.offline}
        </span>
      </span>
    );
  }

  if (pendingCount > 0) {
    const label =
      pendingCount === 1
        ? t.status.pendingSingular
        : t.status.pendingPlural.replace('{count}', String(pendingCount));
    return (
      <button
        type="button"
        onClick={handleManualSync}
        title={label}
        aria-label={`${label}. Tap to sync now.`}
        className={cn(
          'inline-flex min-h-8 items-center gap-1.5 rounded-full border border-kb-warn/45 bg-kb-warn-surface px-2.5 py-1 text-xs font-semibold text-kb-warn tabular-nums transition-transform duration-[110ms] active:scale-[0.97]',
          className
        )}
      >
        <RefreshCw
          className={cn('h-3.5 w-3.5 shrink-0', syncing && 'animate-spin')}
          aria-hidden="true"
        />
        <span className="whitespace-nowrap">{pendingCount} waiting</span>
      </button>
    );
  }

  return (
    <span
      role="status"
      className={cn(
        'inline-flex min-h-8 items-center gap-1.5 rounded-full border border-kb-ok/35 bg-kb-ok-surface px-2.5 py-1 text-xs font-semibold text-kb-ok',
        className
      )}
    >
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
        <span className="kb-status-ping absolute inline-flex h-full w-full rounded-full bg-kb-ok-dot opacity-75" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-kb-ok-dot" />
      </span>
      <span className="whitespace-nowrap">{t.status.online}</span>
    </span>
  );
}
