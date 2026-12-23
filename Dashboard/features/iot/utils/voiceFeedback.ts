/**
 * Short output-only feedback for voice interactions: a brief tone through the Web Audio
 * output graph plus a gentle vibration. This module never captures audio and stays
 * best-effort: any failure is silently ignored so feedback can never break a command.
 */

export type VoiceFeedbackKind = "wake" | "accepted" | "rejected";

let sharedCtx: AudioContext | null = null;

function getOutputContext(): AudioContext | null {
  if (typeof window === "undefined") {
    return null;
  }

  const Ctor = window.AudioContext;

  if (!Ctor) {
    return null;
  }

  if (!sharedCtx) {
    try {
      sharedCtx = new Ctor();
    } catch {
      return null;
    }
  }

  if (sharedCtx.state === "suspended") {
    void sharedCtx.resume().catch(() => {});
  }

  return sharedCtx;
}

function playTone(freqHz: number, durationMs: number, delaySec: number, gainPeak: number): void {
  const ctx = getOutputContext();

  if (!ctx) {
    return;
  }

  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + delaySec;
    const end = start + durationMs / 1000;

    osc.type = "sine";
    osc.frequency.setValueAtTime(freqHz, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(end + 0.02);
  } catch {
    // Feedback tones are strictly best-effort.
  }
}

export function triggerVoiceFeedback(kind: VoiceFeedbackKind, enabled: boolean): void {
  if (!enabled || typeof window === "undefined") {
    return;
  }

  try {
    if ("vibrate" in navigator) {
      if (kind === "wake") {
        navigator.vibrate(25);
      } else if (kind === "accepted") {
        navigator.vibrate([20, 40, 25]);
      } else {
        navigator.vibrate(60);
      }
    }
  } catch {
    // Ignore vibration denial.
  }

  if (kind === "wake") {
    playTone(660, 75, 0, 0.08);
    playTone(880, 90, 0.085, 0.07);
  } else if (kind === "accepted") {
    playTone(784, 80, 0, 0.07);
    playTone(1046, 110, 0.09, 0.08);
  } else {
    playTone(300, 120, 0, 0.06);
  }
}
