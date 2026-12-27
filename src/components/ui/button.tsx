import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type ButtonVariant =
  | 'primary'
  | 'pay'
  | 'secondary'
  | 'outline'
  | 'ghost'
  | 'chip'
  | 'due'
  | 'destructive';

export type ButtonSize = 'default' | 'sm' | 'icon';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-primary text-primary-foreground shadow-sm hover:brightness-110 active:scale-[0.97]',
  pay:
    'bg-kb-pay text-kb-pay-foreground font-extrabold shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_2px_8px_rgba(234,88,12,0.28)] hover:bg-kb-pay-hover active:scale-[0.97] disabled:bg-secondary disabled:text-muted-foreground disabled:border disabled:border-border disabled:shadow-none disabled:opacity-100',
  secondary:
    'bg-secondary text-secondary-foreground border border-border hover:border-primary/50 hover:bg-secondary/80 active:scale-[0.97]',
  outline:
    'bg-transparent text-foreground border border-border hover:bg-secondary hover:border-primary/45 active:scale-[0.97]',
  ghost:
    'bg-transparent text-foreground hover:bg-secondary active:scale-[0.97]',
  chip:
    'bg-card text-foreground border border-border hover:border-primary/55 hover:bg-secondary/70 active:scale-[0.97]',
  due:
    'bg-kb-due-surface text-kb-due border border-kb-due/50 hover:border-kb-due active:scale-[0.97]',
  destructive:
    'bg-destructive text-destructive-foreground font-bold shadow-sm hover:brightness-105 active:scale-[0.97]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  default: 'min-h-12 px-4 py-2.5 text-sm',
  sm: 'min-h-10 px-3 py-1.5 text-xs',
  icon: 'h-12 w-12 p-0',
};

export function Button({
  className,
  variant = 'primary',
  size = 'default',
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-semibold select-none transition-[transform,opacity,background-color,border-color,box-shadow,filter] duration-[110ms] ease-out disabled:pointer-events-none disabled:opacity-45',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className
      )}
      {...props}
    />
  );
}
