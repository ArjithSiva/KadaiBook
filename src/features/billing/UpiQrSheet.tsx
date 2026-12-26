import { useEffect, useState } from 'react';
import { CheckCircle2, QrCode } from 'lucide-react';
import { formatPaise } from '@/lib/money';
import { buildUpiUri } from '@/lib/upi';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';

export interface UpiQrSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  upiId: string | null | undefined;
  shopName: string;
  amountPaise: number;
  billNumber: string;
  confirming: boolean;
  onConfirmReceived: () => void;
}

export function UpiQrSheet({
  open,
  onOpenChange,
  upiId,
  shopName,
  amountPaise,
  billNumber,
  confirming,
  onConfirmReceived,
}: UpiQrSheetProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !upiId || amountPaise <= 0) {
      setDataUrl(null);
      return;
    }
    let active = true;
    const uri = buildUpiUri({
      upiId,
      shopName,
      amountPaise,
      note: `Bill ${billNumber}`,
    });

    import('qrcode')
      .then(({ default: QRCode }) => QRCode.toDataURL(uri, { width: 220, margin: 1 }))
      .then((url) => {
        if (active) {
          setDataUrl(url);
          setQrError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setQrError(err instanceof Error ? err.message : 'Failed to render QR');
        }
      });

    return () => {
      active = false;
    };
  }, [open, upiId, shopName, amountPaise, billNumber]);

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Scan UPI QR to pay"
      description="Payment is confirmed manually — UPI QR does not auto-notify the app."
    >
      <div className="flex flex-col items-center gap-3">
        <div className="text-center">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Exact UPI amount
          </div>
          <div className="text-3xl font-extrabold tabular-nums">
            {formatPaise(amountPaise)}
          </div>
        </div>

        {!upiId ? (
          <div className="w-full rounded-md border border-kb-warn/40 bg-kb-warn-surface p-3 text-center text-xs font-semibold text-kb-warn">
            No UPI ID set yet. Add your UPI ID in Settings to show a scannable QR code.
          </div>
        ) : qrError ? (
          <div className="w-full rounded-md border border-kb-due/40 bg-kb-due-surface p-3 text-center text-xs font-semibold text-kb-due">
            {qrError}
          </div>
        ) : dataUrl ? (
          <div className="rounded-xl border-2 border-border bg-white p-3">
            <img
              src={dataUrl}
              alt={`UPI QR code for ${formatPaise(amountPaise)}`}
              width={220}
              height={220}
              draggable={false}
              className="block h-[220px] w-[220px]"
            />
          </div>
        ) : (
          <div className="flex h-[244px] w-[244px] items-center justify-center rounded-lg border border-border bg-secondary">
            <QrCode className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
          </div>
        )}

        {upiId && (
          <p className="kb-selectable m-0 text-xs font-medium text-muted-foreground">
            {shopName} · <span className="font-mono">{upiId}</span>
          </p>
        )}

        <Button
          variant="pay"
          disabled={confirming}
          onClick={onConfirmReceived}
          className="mt-1 w-full text-base"
        >
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          <span>
            {confirming
              ? 'Saving bill...'
              : 'Payment received — Complete bill'}
          </span>
        </Button>
      </div>
    </BottomSheet>
  );
}
