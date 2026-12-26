import { useRegisterSW } from 'virtual:pwa-register/react';
import { RefreshCw, X } from 'lucide-react';
import { useI18n } from '@/i18n/useI18n';
import { Button } from '@/components/ui/button';

export function PwaUpdateToast() {
  const { locale } = useI18n();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh) return null;

  return (
    <div
      role="status"
      className="fixed right-3 bottom-16 left-3 z-50 mx-auto flex max-w-md items-center justify-between gap-2 rounded-xl border border-primary/40 bg-card p-3 md:bottom-4"
    >
      <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-foreground">
        <RefreshCw className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <span>
          {locale === 'ta'
            ? 'புதிய பதிப்பு தயாராக உள்ளது.'
            : 'New version available. Reload to update.'}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button size="sm" onClick={() => void updateServiceWorker(true)}>
          {locale === 'ta' ? 'புதுப்பி' : 'Reload'}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label="Dismiss"
          onClick={() => setNeedRefresh(false)}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
