import { AnimatePresence, motion } from 'motion/react';
import { cn } from '@/lib/utils';

export interface SlidingTotalProps {
  value: string;
  className?: string;
}

/**
 * Crisp animated ₹ total readout (<130ms vertical flip, tabular-nums).
 */
export function SlidingTotal({ value, className }: SlidingTotalProps) {
  return (
    <span className={cn('relative inline-flex overflow-hidden tabular-nums', className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={{ y: 8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -8, opacity: 0 }}
          transition={{ duration: 0.12, ease: 'easeOut' }}
          className="inline-block"
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
