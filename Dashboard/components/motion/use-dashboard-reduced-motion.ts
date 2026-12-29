"use client";

import { useReducedMotion } from "motion/react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePreferencesHydrated } from "./use-preferences-hydrated";

/**
 * Reads the explicit dashboard motion preference from the DOM. The boot script
 * reflects the saved setting onto `<html data-dashboard-motion>` from
 * localStorage before React mounts, and `MotionProvider` keeps it in sync, so
 * this is the single app-wide motion authority. Returns `null` when the
 * preference is not yet available (the attribute is absent).
 */
export function readDomDashboardMotion(): boolean | null {
  if (typeof document === "undefined") return null;

  const value = document.documentElement.dataset["dashboardMotion"];

  if (value === "reduced") return true;

  if (value === "enabled") return false;

  return null;
}

/**
 * The saved dashboard animation setting is the single app-wide motion authority.
 * It is reflected on `<html data-dashboard-motion>` by the boot script and kept
 * in sync by `MotionProvider`, so we read that attribute as the authority. Only
 * when it is absent — no dashboard preference available yet — do we fall back to
 * the OS `prefers-reduced-motion` preference, per the project's motion-design
 * skill override.
 */
export function useDashboardReducedMotion(): boolean {
  const animationsEnabled = useIoTStore((state) => state.animationsEnabled);
  const osReduced = useReducedMotion();
  const hydrated = usePreferencesHydrated();

  const domReduced = readDomDashboardMotion();

  if (domReduced !== null) return domReduced;

  // No dashboard preference reflected yet: use the hydrated store value once it
  // is known, otherwise fall back to the OS preference.
  return hydrated ? !animationsEnabled : (osReduced ?? !animationsEnabled);
}
