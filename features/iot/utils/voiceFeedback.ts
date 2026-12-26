/**
 * Short output-only feedback for voice interactions: a brief tone through the Web Audio
 * output graph plus a gentle vibration. This module never captures audio and stays
 * best-effort: any failure is silently ignored so feedback can never break a command.
 *
 * Every operation here is async and non-blocking, so wake acknowledgment fires promptly
 * while the microphone/ASR session keeps listening for the user's command.
 */

import { triggerSoftWakeHaptic } from "@/lib/capacitor/tinyasr-simulation";

export type VoiceFeedbackKind = "wake" | "accepted" | "rejected";

let sharedCtx: AudioContext | null = null;

async function getOutputContext(): Promise<AudioContext | null> {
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
    await sharedCtx.resume().catch(() => undefined);
  }

  return sharedCtx;
}

async function playTone(
  freqHz: number,
  durationMs: number,
  delaySec: number,
  gainPeak: number,
): Promise<void> {
  const ctx = await getOutputContext();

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

async function vibrate(pattern: number | number[]): Promise<void> {
  if (typeof navigator === "undefined" || !("vibrate" in navigator)) {
    return;
  }

  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore vibration denial.
  }
}

/**
 * Gentle, soft haptic pulse for wake detection: low-amplitude native pulse on Android,
 * with a short light Web Vibration fallback on other runtimes. Never blocks callers.
 */
export async function playSoftWakeHaptic(): Promise<void> {
  if (typeof window === "undefined") {
    return;
  }

  try {
    if (await triggerSoftWakeHaptic()) {
      return;
    }
  } catch {
    // Fall through to the Web Vibration API fallback.
  }

  await vibrate(35);
}

export async function triggerVoiceFeedback(
  kind: VoiceFeedbackKind,
  enabled: boolean,
  options?: { haptic?: boolean },
): Promise<void> {
  if (!enabled || typeof window === "undefined") {
    return;
  }

  // Always-on wake is already acknowledged by the native controller buzz, so the
  // bridge passes { haptic: false } there to avoid a double pulse (tone remains).
  const haptic =
    options?.haptic === false
      ? Promise.resolve()
      : kind === "wake"
        ? playSoftWakeHaptic()
        : kind === "accepted"
          ? vibrate([20, 40, 25])
          : vibrate(60);

  const tones =
    kind === "wake"
      ? Promise.all([playTone(660, 75, 0, 0.08), playTone(880, 90, 0.085, 0.07)])
      : kind === "accepted"
        ? Promise.all([playTone(784, 80, 0, 0.07), playTone(1046, 110, 0.09, 0.08)])
        : playTone(300, 120, 0, 0.06);

  await Promise.all([haptic, tones]);
}
