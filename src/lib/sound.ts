/**
 * Zero-asset Web Audio API oscillator cues for counter POS feedback.
 * Off by default; persisted in localStorage.
 */

const SOUND_KEY = 'kadaibook.sound';

let audioCtx: AudioContext | null = null;

export function readSoundEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(SOUND_KEY) === 'true';
}

export function setSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SOUND_KEY, String(enabled));
}

function playTone(
  freq: number,
  durationMs: number,
  type: OscillatorType = 'sine',
  volume = 0.06,
  delayMs = 0
): void {
  if (!readSoundEnabled() || typeof window === 'undefined') return;
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {});
    }

    const startAt = audioCtx.currentTime + delayMs / 1000;
    const stopAt = startAt + durationMs / 1000;

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startAt);

    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, stopAt);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(startAt);
    osc.stop(stopAt + 0.01);
  } catch {
    // Ignore blocked audio contexts
  }
}

export const sound = {
  beepAdd: () => playTone(660, 55, 'triangle', 0.05),
  beepScan: () => playTone(920, 75, 'sine', 0.06),
  beepPaid: () => {
    playTone(587, 70, 'triangle', 0.055, 0);
    playTone(880, 110, 'triangle', 0.06, 75);
  },
  beepError: () => playTone(220, 130, 'sawtooth', 0.04),
};
