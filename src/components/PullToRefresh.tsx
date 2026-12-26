import { useCallback, useRef, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { useI18n } from '@/i18n/useI18n';
import { haptics } from '@/lib/haptics';

const PULL_THRESHOLD = 64;
const MAX_PULL = 96;

export interface PullToRefreshProps {
  onRefresh: () => Promise<void> | void;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
}

export function PullToRefresh({
  onRefresh,
  disabled = false,
  children,
  className,
}: PullToRefreshProps) {
  const { locale } = useI18n();
  const [pullY, setPullY] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const startYRef = useRef<number | null>(null);
  const triggeredRef = useRef(false);

  const isOverlayOpen = () => {
    if (typeof document === 'undefined') return false;
    return document.querySelector('[role="dialog"], [data-base-ui-portal]') !== null;
  };

  const handleTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (disabled || refreshing || isOverlayOpen()) return;
      if (window.scrollY > 2) return;
      startYRef.current = e.touches[0]?.clientY ?? null;
      triggeredRef.current = false;
    },
    [disabled, refreshing]
  );

  const handleTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (disabled || refreshing || startYRef.current === null) return;
      if (window.scrollY > 2) {
        startYRef.current = null;
        setPullY(0);
        return;
      }
      const currentY = e.touches[0]?.clientY ?? startYRef.current;
      const delta = currentY - startYRef.current;
      if (delta <= 0) {
        setPullY(0);
        return;
      }
      // Dampened pull curve
      const nextPull = Math.min(MAX_PULL, delta * 0.52);
      if (nextPull >= PULL_THRESHOLD && !triggeredRef.current) {
        triggeredRef.current = true;
        haptics.threshold();
      } else if (nextPull < PULL_THRESHOLD) {
        triggeredRef.current = false;
      }
      setPullY(nextPull);
    },
    [disabled, refreshing]
  );

  const handleTouchEnd = useCallback(() => {
    if (startYRef.current === null) return;
    startYRef.current = null;

    if (pullY >= PULL_THRESHOLD && !refreshing && !disabled) {
      setRefreshing(true);
      setPullY(52);
      Promise.resolve(onRefresh())
        .catch(() => {})
        .finally(() => {
          setRefreshing(false);
          setPullY(0);
        });
    } else {
      setPullY(0);
    }
  }, [pullY, refreshing, disabled, onRefresh]);

  const progress = Math.min(1, pullY / PULL_THRESHOLD);
  const label = refreshing
    ? locale === 'ta'
      ? 'புதுப்பிக்கிறது...'
      : 'Refreshing...'
    : pullY >= PULL_THRESHOLD
      ? locale === 'ta'
        ? 'ஒத்திசைக்க விடுங்கள்'
        : 'Release to sync'
      : locale === 'ta'
        ? 'புதுப்பிக்க கீழே இழுக்கவும்'
        : 'Pull to refresh';

  return (
    <div
      className={className}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      {(pullY > 4 || refreshing) && (
        <motion.div
          initial={false}
          animate={{ height: Math.max(0, pullY), opacity: Math.max(0.25, progress) }}
          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          className="flex items-center justify-center overflow-hidden"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center gap-2 rounded-full border border-primary/35 bg-card px-3 py-1.5 text-xs font-semibold text-foreground">
            <span className="relative flex h-4 w-4 items-center justify-center" aria-hidden="true">
              <span
                className={
                  refreshing
                    ? 'h-4 w-4 animate-spin rounded-full border-2 border-primary/25 border-t-primary'
                    : 'h-4 w-4 rounded-full border-2 border-primary/30 border-t-primary'
                }
                style={
                  refreshing
                    ? undefined
                    : { transform: `rotate(${Math.round(progress * 260)}deg)` }
                }
              />
              <span className="absolute h-1.5 w-1.5 rounded-full bg-primary" />
            </span>
            <span>{label}</span>
          </div>
        </motion.div>
      )}
      {children}
    </div>
  );
}
