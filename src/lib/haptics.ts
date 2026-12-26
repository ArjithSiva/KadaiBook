/**
 * Safe haptic feedback wrapper for supported Android/mobile browsers.
 * Gracefully no-ops on desktop, iOS Safari, or when vibration is disallowed.
 */
function vibrate(pattern: number | number[]): void {
  if (typeof navigator === 'undefined') return;
  if (typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore blocked vibration calls
  }
}

export const haptics = {
  tap: () => vibrate(10),
  step: () => vibrate(12),
  longPress: () => vibrate(24),
  threshold: () => vibrate(16),
  success: () => vibrate([14, 40, 22]),
  error: () => vibrate([30, 40, 30]),
};
