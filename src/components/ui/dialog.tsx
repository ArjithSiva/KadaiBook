import type { ReactNode } from 'react';
import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  closeLabel?: string;
  children: ReactNode;
  className?: string;
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  closeLabel = 'Close',
  children,
  className,
}: DialogProps) {
  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="fixed inset-0 z-40 bg-black/65 transition-opacity duration-[130ms] ease-out data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <BaseDialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <BaseDialog.Popup
            className={cn(
              'w-full max-w-md rounded-xl border border-border bg-card p-5 text-card-foreground outline-none transition-[transform,opacity] duration-[130ms] ease-out data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0',
              className
            )}
          >
            <div className="mb-3 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <BaseDialog.Title className="m-0 text-base font-bold leading-tight text-foreground">
                  {title}
                </BaseDialog.Title>
                {description && (
                  <BaseDialog.Description className="m-0 mt-1 text-xs text-muted-foreground">
                    {description}
                  </BaseDialog.Description>
                )}
              </div>
              <BaseDialog.Close
                aria-label={closeLabel}
                className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary text-foreground transition-colors duration-[110ms] hover:border-primary/50 hover:text-primary"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </BaseDialog.Close>
            </div>
            {children}
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
