import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type BadgeVariant = 'default' | 'ok' | 'warn' | 'due';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  default: 'bg-secondary text-secondary-foreground border border-border',
  ok: 'bg-kb-ok-surface text-kb-ok border border-kb-ok/35',
  warn: 'bg-kb-warn-surface text-kb-warn border border-kb-warn/35',
  due: 'bg-kb-due-surface text-kb-due border border-kb-due/35',
};

export function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold leading-tight',
        VARIANT_CLASSES[variant],
        className
      )}
      {...props}
    />
  );
}
