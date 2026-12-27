import { ExternalLink, MoreVertical, Share } from 'lucide-react';
import { useI18n } from '@/i18n/useI18n';
import type { PwaInstallState } from '@/features/pwa/usePwaInstall';
import { Dialog } from '@/components/ui/dialog';

interface PwaInstallGuideDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pwa: PwaInstallState;
}

export function PwaInstallGuideDialog({
  open,
  onOpenChange,
  pwa,
}: PwaInstallGuideDialogProps) {
  const { t } = useI18n();

  if (pwa.isInAppBrowser) {
    return (
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        title={t.pwa.inAppTitle}
        description={t.pwa.inAppDescription}
      >
        <div className="flex items-start gap-2.5 rounded-lg border border-kb-warn/40 bg-kb-warn-surface p-3 text-sm text-kb-warn">
          <ExternalLink className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.pwa.inAppNote}</span>
        </div>
      </Dialog>
    );
  }

  if (pwa.isIosSafari) {
    return (
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        title={t.pwa.iosGuideTitle}
        description={t.pwa.iosGuideDescription}
      >
        <ol className="m-0 flex list-decimal flex-col gap-2 pl-5 text-sm text-foreground">
          <li>
            {t.pwa.iosStep1Before}
            <Share className="inline h-4 w-4 text-primary" aria-hidden="true" />
            {t.pwa.iosStep1After}
          </li>
          <li>{t.pwa.iosStep2}</li>
          <li>{t.pwa.iosStep3}</li>
        </ol>
      </Dialog>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t.pwa.androidGuideTitle}
      description={t.pwa.androidGuideDescription}
    >
      <ol className="m-0 flex list-decimal flex-col gap-2 pl-5 text-sm text-foreground">
        <li>
          {t.pwa.androidStep1Before}
          <MoreVertical className="inline h-4 w-4 text-primary" aria-hidden="true" />
          {t.pwa.androidStep1After}
        </li>
        <li>{t.pwa.androidStep2}</li>
        <li>{t.pwa.androidStep3}</li>
      </ol>
    </Dialog>
  );
}
