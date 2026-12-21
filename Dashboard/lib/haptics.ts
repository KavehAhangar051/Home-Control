export type HapticKind = "light" | "medium" | "heavy" | "selection" | "success" | "warning" | "error" | string;

export function triggerHaptic(kind: HapticKind = "light"): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    const ms = kind === "heavy" || kind === "error" ? 20 : kind === "medium" || kind === "warning" ? 12 : 6;
    navigator.vibrate(ms);
  } catch {
    // Ignore unsupported vibration errors
  }
}
