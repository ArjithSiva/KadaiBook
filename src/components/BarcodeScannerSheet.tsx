import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Camera, CameraOff } from 'lucide-react';
import { useI18n } from '@/i18n/useI18n';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}

interface BarcodeDetectorCtor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
}

interface BarcodeScannerSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onScan: (code: string) => void;
  title?: string;
}

const SUPPORTED_FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'qr_code',
];

export function BarcodeScannerSheet({
  open,
  onOpenChange,
  onScan,
  title,
}: BarcodeScannerSheetProps) {
  const { locale } = useI18n();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState<'idle' | 'starting' | 'scanning' | 'unsupported' | 'error'>(
    'idle'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    if (!open) {
      setStatus('idle');
      setErrorMsg(null);
      setManualCode('');
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId: number | null = null;

    const cleanup = () => {
      cancelled = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (stream) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        stream = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    const start = async () => {
      setStatus('starting');
      setErrorMsg(null);

      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('error');
        setErrorMsg(
          locale === 'ta'
            ? 'இந்த உலாவியில் கேமரா அணுகல் இல்லை. கீழே பார்கோடை உள்ளிடவும்.'
            : 'Camera access is not available in this browser. Enter the barcode below.'
        );
        return;
      }

      const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor })
        .BarcodeDetector;

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch {
        if (!cancelled) {
          setStatus('error');
          setErrorMsg(
            locale === 'ta'
              ? 'கேமரா அனுமதி மறுக்கப்பட்டது. அமைப்புகளில் அனுமதிக்கவும் அல்லது கீழே பார்கோடை உள்ளிடவும்.'
              : 'Camera permission denied or unavailable. Allow camera access or enter the barcode below.'
          );
        }
        return;
      }

      if (cancelled) {
        cleanup();
        return;
      }

      const video = videoRef.current;
      if (!video) {
        cleanup();
        return;
      }

      video.srcObject = stream;
      await video.play().catch(() => {});

      if (!Detector) {
        // Native BarcodeDetector missing (e.g. older Safari/Firefox WebView).
        // Keep preview visible and allow instant manual barcode entry without bloating the bundle.
        setStatus('unsupported');
        return;
      }

      const detector = new Detector({ formats: SUPPORTED_FORMATS });
      setStatus('scanning');

      let lastCheck = 0;
      const tick = async (ts: number) => {
        if (cancelled) return;
        if (ts - lastCheck >= 220 && video.readyState >= 2) {
          lastCheck = ts;
          try {
            const results = await detector.detect(video);
            const raw = results[0]?.rawValue?.trim();
            if (raw) {
              cleanup();
              onScan(raw);
              onOpenChange(false);
              return;
            }
          } catch {
            // Keep scanning on transient frame errors
          }
        }
        rafId = requestAnimationFrame((nextTs) => {
          void tick(nextTs);
        });
      };

      rafId = requestAnimationFrame((ts) => {
        void tick(ts);
      });
    };

    void start();
    return cleanup;
  }, [open, onScan, onOpenChange, locale]);

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    onScan(cleaned);
    onOpenChange(false);
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={title ?? (locale === 'ta' ? 'பார்கோடு ஸ்கேன்' : 'Scan barcode')}
      description={
        locale === 'ta'
          ? 'பொருளின் பார்கோடை கேமராவுக்கு நேராகக் காட்டவும்.'
          : 'Point the camera at a product barcode. Camera stops automatically on close.'
      }
    >
      <div className="flex flex-col gap-3">
        <div className="relative overflow-hidden rounded-lg border border-border bg-black">
          <video
            ref={videoRef}
            playsInline
            muted
            className="h-56 w-full object-cover"
          />
          {status === 'scanning' && (
            <div className="pointer-events-none absolute inset-x-6 top-1/2 h-0.5 -translate-y-1/2 bg-primary" />
          )}
          {status === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/95 p-4 text-center">
              <CameraOff className="h-7 w-7 text-muted-foreground" aria-hidden="true" />
              <p className="m-0 text-xs font-semibold text-foreground">{errorMsg}</p>
            </div>
          )}
          {status === 'starting' && (
            <div className="absolute inset-0 flex items-center justify-center gap-2 bg-background/80 text-xs font-semibold text-foreground">
              <Camera className="h-4 w-4 animate-pulse" aria-hidden="true" />
              <span>{locale === 'ta' ? 'கேமரா திறக்கிறது...' : 'Starting camera...'}</span>
            </div>
          )}
        </div>

        {status === 'unsupported' && (
          <p className="m-0 rounded-md border border-kb-warn/40 bg-kb-warn-surface p-2 text-xs font-semibold text-kb-warn">
            {locale === 'ta'
              ? 'இந்த உலாவியில் தானியங்கி ஸ்கேன் ஆதரவு இல்லை. கீழே பார்கோடை உள்ளிடவும்.'
              : 'Auto barcode detection is not supported in this browser (try Chrome on Android). Enter the barcode manually below.'}
          </p>
        )}

        <form onSubmit={handleManualSubmit} className="flex gap-2">
          <Input
            autoComplete="off"
            spellCheck={false}
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder={
              locale === 'ta' ? 'பார்கோடை உள்ளிடவும்...' : 'Or type barcode manually...'
            }
            className="flex-1 font-mono tabular-nums"
            aria-label="Manual barcode"
          />
          <Button type="submit" disabled={!manualCode.trim()}>
            {locale === 'ta' ? 'பயன்படுத்து' : 'Use'}
          </Button>
        </form>
      </div>
    </BottomSheet>
  );
}
