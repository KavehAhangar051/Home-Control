"use client";

import { useReducedMotion } from "motion/react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";

/** Keep React, CSS and imperative motion aligned with both motion preferences. */
export function useDashboardReducedMotion(): boolean {
  const animationsEnabled = useIoTStore((state) => state.animationsEnabled);
  const systemReducedMotion = useReducedMotion();

  return !animationsEnabled || systemReducedMotion === true;
}
