import { useEffect, useState } from 'react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const WEIGHT_PRESETS = [0.1, 0.25, 0.5, 0.75, 1, 2, 5];

export interface QtySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  productName: string;
  unit: string;
  initialQty: number;
  onApply: (qty: number) => void;
}

export function QtySheet({
  open,
  onOpenChange,
  productName,
  unit,
  initialQty,
  onApply,
}: QtySheetProps) {
  const [value, setValue] = useState(String(initialQty));

  useEffect(() => {
    if (open) setValue(String(initialQty));
  }, [open, initialQty]);

  const applyQty = (qty: number) => {
    if (!Number.isFinite(qty) || qty <= 0) return;
    onApply(Math.round(qty * 1000) / 1000);
    onOpenChange(false);
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={productName}
      description={`Pick quick quantity or type exact ${unit} (up to 3 decimals).`}
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-4 gap-2">
          {WEIGHT_PRESETS.map((preset) => (
            <Button
              key={preset}
              variant="secondary"
              onClick={() => applyQty(preset)}
              className="tabular-nums font-bold"
            >
              {preset} {unit}
            </Button>
          ))}
        </div>

        <div className="flex gap-2">
          <Input
            type="number"
            inputMode="decimal"
            autoComplete="off"
            step="0.001"
            min="0.001"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="text-lg font-bold tabular-nums"
            aria-label={`Quantity in ${unit}`}
          />
          <Button
            variant="pay"
            onClick={() => applyQty(Number(value))}
            className="min-w-28"
          >
            Apply
          </Button>
        </div>
      </div>
    </BottomSheet>
  );
}
