"use client";

import { useReducedMotion } from "motion/react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";

/** Combines OS accessibility preference with the persisted dashboard motion setting. */
export function useDashboardReducedMotion(): boolean {
  const prefersReducedMotion = useReducedMotion();
  const animationsEnabled = useIoTStore((state) => state.animationsEnabled);

  return Boolean(prefersReducedMotion) || !animationsEnabled;
}
