import { Select as BaseSelect } from '@base-ui/react/select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean | undefined;
}

export interface SelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string | undefined;
  ariaLabel?: string | undefined;
  disabled?: boolean | undefined;
  className?: string | undefined;
  size?: 'default' | 'sm' | undefined;
  name?: string | undefined;
}

/**
 * Reusable Plum & Copper themed dropdown built on @base-ui/react/select.
 * Zero OS-default white/blue popups; touch-friendly 44px option rows and fast <140ms transition.
 */
export function Select({
  value,
  onValueChange,
  options,
  placeholder = 'Select...',
  ariaLabel,
  disabled = false,
  className,
  size = 'default',
  name,
}: SelectProps) {
  const selectedLabel = options.find((opt) => opt.value === value)?.label;

  return (
    <BaseSelect.Root
      value={value}
      onValueChange={(next) => {
        if (next !== null && next !== undefined) {
          onValueChange(String(next));
        }
      }}
      disabled={disabled}
      {...(name ? { name } : {})}
    >
      <BaseSelect.Trigger
        aria-label={ariaLabel}
        className={cn(
          'inline-flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-input bg-secondary/70 text-left font-medium text-foreground transition-[border-color,background-color,box-shadow] duration-[110ms] hover:border-primary/55 hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-[popup-open]:border-primary data-[popup-open]:bg-card disabled:pointer-events-none disabled:opacity-45',
          size === 'sm' ? 'min-h-10 px-2.5 text-xs' : 'min-h-12 px-3 text-sm',
          className
        )}
      >
        <BaseSelect.Value className="truncate">
          {selectedLabel ?? placeholder}
        </BaseSelect.Value>
        <BaseSelect.Icon className="shrink-0 text-muted-foreground transition-transform duration-[120ms] data-[popup-open]:rotate-180">
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>

      <BaseSelect.Portal>
        <BaseSelect.Positioner sideOffset={6} alignItemWithTrigger={false} className="z-50">
          <BaseSelect.Popup
            className={cn(
              'min-w-[var(--anchor-width)] max-w-[min(92vw,24rem)] origin-[var(--transform-origin)] overflow-hidden rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-[0_14px_34px_rgba(18,9,15,0.28)] transition-[opacity,transform] duration-[130ms] ease-out data-[ending-style]:scale-[0.98] data-[ending-style]:opacity-0 data-[starting-style]:scale-[0.98] data-[starting-style]:opacity-0'
            )}
          >
            <BaseSelect.List className="flex max-h-72 flex-col gap-0.5 overflow-y-auto outline-none">
              {options.map((opt) => (
                <BaseSelect.Item
                  key={opt.value}
                  value={opt.value}
                  disabled={Boolean(opt.disabled)}
                  className={cn(
                    'flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium text-popover-foreground outline-none transition-colors duration-[90ms] data-[disabled]:pointer-events-none data-[disabled]:opacity-45 data-[highlighted]:bg-secondary data-[selected]:bg-primary/14 data-[selected]:font-bold data-[selected]:text-primary'
                  )}
                >
                  <BaseSelect.ItemText className="truncate">
                    {opt.label}
                  </BaseSelect.ItemText>
                  <BaseSelect.ItemIndicator className="inline-flex h-4 w-4 shrink-0 items-center justify-center text-primary">
                    <Check className="h-4 w-4" aria-hidden="true" />
                  </BaseSelect.ItemIndicator>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}
