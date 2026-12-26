import { useEffect, useRef, type ReactNode } from 'react';
import { Drawer } from '@base-ui/react/drawer';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface BottomSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  closeLabel?: string;
  children: ReactNode;
  className?: string;
}

export function BottomSheet({
  open,
  onOpenChange,
  title,
  description,
  closeLabel = 'Close',
  children,
  className,
}: BottomSheetProps) {
  // Let Android hardware Back button dismiss an open BottomSheet before leaving the route.
  const pushedStateRef = useRef(false);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;

    const marker = `kb-sheet-${Math.random().toString(36).slice(2, 9)}`;
    window.history.pushState({ ...(window.history.state ?? {}), kbSheet: marker }, '');
    pushedStateRef.current = true;

    const handlePopState = () => {
      if (pushedStateRef.current) {
        pushedStateRef.current = false;
        onOpenChangeRef.current(false);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (pushedStateRef.current) {
        pushedStateRef.current = false;
        // Sheet closed programmatically (not via Back button): unwind our marker cleanly.
        if ((window.history.state as { kbSheet?: string } | null)?.kbSheet === marker) {
          window.history.back();
        }
      }
    };
  }, [open]);

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} swipeDirection="down">
      <Drawer.Portal>
        <Drawer.Backdrop className="fixed inset-0 z-40 bg-black/65 opacity-[calc(1-var(--drawer-swipe-progress))] transition-opacity duration-[130ms] ease-out data-ending-style:opacity-0 data-starting-style:opacity-0 data-swiping:duration-0" />
        <Drawer.Viewport className="fixed inset-0 z-50 flex items-end justify-center">
          <Drawer.Popup
            className={cn(
              'max-h-[85dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-2xl border-t border-border bg-card text-card-foreground outline-none [transform:translateY(var(--drawer-swipe-movement-y))] transition-transform duration-[130ms] ease-out data-ending-style:[transform:translateY(100%)] data-starting-style:[transform:translateY(100%)] data-swiping:select-none',
              className
            )}
          >
            <div className="mx-auto mt-2.5 h-1.5 w-11 rounded-full bg-primary/40" aria-hidden="true" />
            <Drawer.Content className="p-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div className="mb-3 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Drawer.Title className="m-0 text-base font-bold leading-tight text-foreground">
                    {title}
                  </Drawer.Title>
                  {description && (
                    <Drawer.Description className="m-0 mt-1 text-xs text-muted-foreground">
                      {description}
                    </Drawer.Description>
                  )}
                </div>
                <Drawer.Close
                  aria-label={closeLabel}
                  className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary text-foreground transition-colors duration-[110ms] hover:border-primary/50 hover:text-primary"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </Drawer.Close>
              </div>
              {children}
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
