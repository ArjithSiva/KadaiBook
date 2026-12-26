import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type ButtonVariant =
  | 'primary'
  | 'pay'
  | 'secondary'
  | 'outline'
  | 'ghost'
  | 'due';

export type ButtonSize = 'default' | 'sm' | 'icon';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-primary-foreground hover:opacity-95 active:scale-[0.98]',
  pay: 'bg-kb-pay text-kb-pay-foreground font-extrabold hover:opacity-95 active:scale-[0.98]',
  secondary: 'bg-secondary text-secondary-foreground border border-border hover:opacity-95',
  outline: 'bg-background text-foreground border border-border hover:bg-secondary',
  ghost: 'bg-transparent text-foreground hover:bg-secondary',
  due: 'bg-kb-due-surface text-kb-due border border-kb-due hover:opacity-95',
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
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-semibold select-none transition-[transform,opacity,background-color] duration-[110ms] ease-out disabled:pointer-events-none disabled:opacity-50',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className
      )}
      {...props}
    />
  );
}
