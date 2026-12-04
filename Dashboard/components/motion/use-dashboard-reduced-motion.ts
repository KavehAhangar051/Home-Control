"use client";

import { useIoTStore } from "@/features/iot/hooks/useIoTStore";

/** The explicit dashboard preference is authoritative for all interface motion. */
export function useDashboardReducedMotion(): boolean {
  return !useIoTStore((state) => state.animationsEnabled);
}
