"use client";

import { useIoTStore } from "@/features/iot/hooks/useIoTStore";

/** The explicit dashboard animation setting is the single app-wide motion authority. */
export function useDashboardReducedMotion(): boolean {
  return !useIoTStore((state) => state.animationsEnabled);
}
