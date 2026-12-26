import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { useI18n } from '@/i18n/useI18n';
import { getSupabaseClient } from '@/lib/supabase';
import { matchVoiceCandidates, type MatchableProduct, type VoiceCandidate } from '@/lib/ai';
import { formatPaise } from '@/lib/money';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface VoiceBillSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: readonly MatchableProduct[];
  onConfirmAdd: (items: Array<{ productId: string; qty: number }>) => void;
}

function encodeWav16k(samples: Float32Array, sampleRate: number): Blob {
  const ratio = sampleRate / 16000;
  const outLength = Math.floor(samples.length / ratio);
  const buffer = new ArrayBuffer(44 + outLength * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + outLength * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, outLength * 2, true);

  let offset = 44;
  for (let i = 0; i < outLength; i++) {
    const idx = Math.min(samples.length - 1, Math.floor(i * ratio));
    const s = Math.max(-1, Math.min(1, samples[idx] ?? 0));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

async function blobToBase64(blob: Blob): Promise<string> {
  const arr = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < arr.length; i++) {
    binary += String.fromCharCode(arr[i] ?? 0);
  }
  return btoa(binary);
}

export function VoiceBillSheet({
  open,
  onOpenChange,
  products,
  onConfirmAdd,
}: VoiceBillSheetProps) {
  const { membership } = useAuth();
  const { locale } = useI18n();

  const [voiceLang, setVoiceLang] = useState<'ta' | 'en'>(locale === 'ta' ? 'ta' : 'en');
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [candidates, setCandidates] = useState<VoiceCandidate[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);

  const stopTracks = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setRecording(false);
  }, []);

  useEffect(() => {
    if (!open) {
      stopTracks();
      setTranscript('');
      setCandidates([]);
      setNotice(null);
      setError(null);
      setProcessing(false);
    }
  }, [open, stopTracks]);

  const startRecording = async () => {
    setError(null);
    setNotice(null);
    if (!navigator.onLine) {
      setError(
        locale === 'ta'
          ? 'குரல் பில்லிங்கிற்கு இணைய இணைப்பு தேவை.'
          : 'Voice billing requires an internet connection. Search or scan offline instead.'
      );
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, sampleRate: 16000 },
      });
      streamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      chunksRef.current = [];
      proc.onaudioprocess = (ev) => {
        chunksRef.current.push(new Float32Array(ev.inputBuffer.getChannelData(0)));
      };
      src.connect(proc);
      proc.connect(ctx.destination);
      setRecording(true);
    } catch {
      setError(
        locale === 'ta'
          ? 'மைக்ரோஃபோன் அனுமதி மறுக்கப்பட்டது.'
          : 'Microphone permission denied. Please allow mic access or type below.'
      );
    }
  };

  const stopAndTranscribe = async () => {
    if (!membership || !audioCtxRef.current) {
      stopTracks();
      return;
    }
    const sampleRate = audioCtxRef.current.sampleRate;
    const chunks = chunksRef.current;
    stopTracks();

    const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
    if (totalLen === 0) {
      setError('No audio captured. Try speaking again.');
      return;
    }

    const merged = new Float32Array(totalLen);
    let pos = 0;
    for (const c of chunks) {
      merged.set(c, pos);
      pos += c.length;
    }

    setProcessing(true);
    setError(null);
    try {
      const wavBlob = encodeWav16k(merged, sampleRate);
      const audioBase64 = await blobToBase64(wavBlob);
      const supabase = getSupabaseClient();
      const { data, error: fnErr } = await supabase.functions.invoke('voice-asr', {
        body: {
          shop_id: membership.shopId,
          audio_base64: audioBase64,
          language: voiceLang,
        },
      });

      if (fnErr) {
        setNotice(
          'Bhashini Voice ASR is not configured yet (set BHASHINI_USER_ID and BHASHINI_API_KEY in Supabase Edge Function secrets). You can type an item list below to test confirmation.'
        );
        return;
      }

      const res = data as {
        configured?: boolean;
        message?: string;
        transcript?: string;
      } | null;

      if (res?.configured === false) {
        setNotice(res.message ?? 'Bhashini Voice ASR is not configured yet.');
        return;
      }

      const text = res?.transcript?.trim() ?? '';
      setTranscript(text);
      const matched = matchVoiceCandidates(text, products);
      setCandidates(matched);
      if (matched.length === 0) {
        setNotice('Heard text, but no matching products were found. Try editing the text below.');
      }
    } catch {
      setNotice(
        'Voice ASR edge function unavailable. Add BHASHINI_USER_ID and BHASHINI_API_KEY to enable live speech recognition.'
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleManualMatch = () => {
    setNotice(null);
    const matched = matchVoiceCandidates(transcript, products);
    setCandidates(matched);
    if (matched.length === 0) {
      setError('No matching products found. Example: "2 rice, half oil"');
    } else {
      setError(null);
    }
  };

  const handleConfirm = () => {
    if (candidates.length === 0) return;
    onConfirmAdd(candidates.map((c) => ({ productId: c.product.id, qty: c.qty })));
    onOpenChange(false);
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={locale === 'ta' ? 'குரல் பில்லிங் (சரிபார்க்கவும்)' : 'Voice billing (confirm first)'}
      description={
        locale === 'ta'
          ? 'எந்தப் பொருளும் உங்கள் உறுதிப்படுத்தல் இல்லாமல் கார்ட்டில் சேர்க்கப்படாது.'
          : 'Nothing is added to the cart until you review, edit quantities, and confirm.'
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex overflow-hidden rounded-md border border-border">
            <button
              type="button"
              onClick={() => setVoiceLang('ta')}
              className={`min-h-10 px-3 text-xs font-bold ${
                voiceLang === 'ta' ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground'
              }`}
            >
              தமிழ்
            </button>
            <button
              type="button"
              onClick={() => setVoiceLang('en')}
              className={`min-h-10 px-3 text-xs font-bold ${
                voiceLang === 'en' ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground'
              }`}
            >
              English
            </button>
          </div>

          <Button
            variant={recording ? 'due' : 'primary'}
            onClick={() => (recording ? void stopAndTranscribe() : void startRecording())}
            disabled={processing}
          >
            {recording ? (
              <>
                <MicOff className="h-4 w-4" aria-hidden="true" />
                <span>{locale === 'ta' ? 'நிறுத்து' : 'Stop & match'}</span>
              </>
            ) : (
              <>
                <Mic className="h-4 w-4" aria-hidden="true" />
                <span>{processing ? 'Processing...' : locale === 'ta' ? 'பேசுங்கள்' : 'Tap to speak'}</span>
              </>
            )}
          </Button>
        </div>

        {notice && (
          <div className="rounded-md border border-kb-warn/40 bg-kb-warn-surface p-2.5 text-xs font-semibold text-kb-warn">
            {notice}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-md border border-kb-due/40 bg-kb-due-surface p-2.5 text-xs font-semibold text-kb-due">
            {error}
          </div>
        )}

        <div className="flex gap-2">
          <Input
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder={
              voiceLang === 'ta'
                ? 'எ.கா: 2 அரிசி, அரை எண்ணெய்'
                : 'e.g. 2 rice, half oil'
            }
            className="flex-1 text-sm"
            aria-label="Voice transcript"
          />
          <Button variant="outline" onClick={handleManualMatch} disabled={!transcript.trim()}>
            Match
          </Button>
        </div>

        {candidates.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="text-xs font-bold uppercase text-muted-foreground">
              {locale === 'ta' ? 'பொருட்களைச் சரிபார்க்கவும்' : 'Confirm matched items'}
            </div>
            <ul className="m-0 list-none divide-y divide-border overflow-hidden rounded-md border border-border bg-card p-0">
              {candidates.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold">
                      {locale === 'ta' && c.product.name_ta ? c.product.name_ta : c.product.name}
                    </div>
                    <div className="text-[11px] text-muted-foreground tabular-nums">
                      {formatPaise(c.product.price_paise)}/{c.product.unit}
                    </div>
                  </div>
                  <Input
                    type="number"
                    step="0.001"
                    min="0.001"
                    value={c.qty}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      if (!Number.isFinite(next) || next <= 0) return;
                      setCandidates((prev) =>
                        prev.map((x) => (x.id === c.id ? { ...x, qty: next } : x))
                      );
                    }}
                    className="min-h-10 w-20 px-2 text-right text-sm font-bold tabular-nums"
                    aria-label={`Qty for ${c.product.name}`}
                  />
                  <button
                    type="button"
                    onClick={() => setCandidates((prev) => prev.filter((x) => x.id !== c.id))}
                    aria-label={`Remove ${c.product.name}`}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border text-muted-foreground hover:text-kb-due"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            <Button variant="pay" onClick={handleConfirm} className="w-full">
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>
                {locale === 'ta'
                  ? `${candidates.length} பொருட்களை கார்ட்டில் சேர்`
                  : `Add ${candidates.length} item(s) to cart`}
              </span>
            </Button>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
