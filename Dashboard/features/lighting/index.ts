"use client";
import { useSyncExternalStore } from "react";

export interface LightingEngineSnapshot {
  active: boolean;
  running: boolean;
  effect: string;
  intervalMs: number;
  speedMs: number;
  stopBehavior: "restore" | "off" | "keep" | string;
  brightness: number;
  color: string;
  [key: string]: unknown;
}

export const MIN_FLASHER_INTERVAL_MS = 100;
export const MAX_FLASHER_INTERVAL_MS = 5000;

export const SPEED_PRESETS = [
  { id: "slow", label: "کند", intervalMs: 1200 },
  { id: "normal", label: "معمولی", intervalMs: 600 },
  { id: "fast", label: "تند", intervalMs: 250 },
] as const;

export const STOP_BEHAVIOR_OPTIONS = [
  { value: "restore", label: "بازگشت به حالت قبل" },
  { value: "off", label: "خاموش کردن همه" },
  { value: "keep", label: "حفظ وضعیت فعلی" },
] as const;

export const FLASHER_EFFECT_META: Record<
  string,
  { id: string; label: string; description: string }
> = {
  pulse: { id: "pulse", label: "ضربان", description: "افزایش و کاهش نرم روشنایی" },
  strobe: { id: "strobe", label: "فلشر", description: "روشن و خاموش شدن متناوب" },
  chase: { id: "chase", label: "تعقیب", description: "حرکت ترتیبی بین کانال‌ها" },
  alternate: { id: "alternate", label: "متناوب", description: "تغییر یکی‌درمیان خروجی‌ها" },
};

let snapshot: LightingEngineSnapshot = {
  active: false,
  running: false,
  effect: "pulse",
  intervalMs: 600,
  speedMs: 600,
  stopBehavior: "restore",
  brightness: 100,
  color: "#ededed",
};

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function startFlasher(patch?: Partial<LightingEngineSnapshot>): void {
  snapshot = { ...snapshot, ...patch, active: true, running: true };
  emit();
}
export function stopFlasher(): void {
  snapshot = { ...snapshot, active: false, running: false };
  emit();
}
export function updateFlasherConfig(patch: Partial<LightingEngineSnapshot>): void {
  snapshot = { ...snapshot, ...patch };
  emit();
}
export function getLightingEngineSnapshot(): LightingEngineSnapshot {
  return snapshot;
}
export function useLightingEngineSnapshot(): LightingEngineSnapshot {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => snapshot,
    () => snapshot,
  );
}
