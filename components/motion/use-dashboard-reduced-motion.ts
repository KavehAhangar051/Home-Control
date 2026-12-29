"use client";

import { useReducedMotion } from "motion/react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePreferencesHydrated } from "./use-preferences-hydrated";

/**
 * Reads the explicit dashboard motion preference from the DOM. The boot script
 * reflects the saved setting onto `<html data-dashboard-motion>` from
 * localStorage before React mounts, so this value is available before the
 * stores hydrate. Returns `null` when the attribute is absent.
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
 * Once the preferences store has hydrated, read the live store value directly:
 * `MotionProvider` updates the `<html data-dashboard-motion>` attribute in a
 * layout effect after a toggle, and that attribute change does not trigger a
 * re-render, so reading the DOM first would leave consumers stuck on the
 * previous value. Before hydration, the boot script attribute and the OS
 * `prefers-reduced-motion` preference are the fallbacks.
 */
export function useDashboardReducedMotion(): boolean {
  const animationsEnabled = useIoTStore((state) => state.animationsEnabled);
  const osReduced = useReducedMotion();
  const hydrated = usePreferencesHydrated();

  if (hydrated) return !animationsEnabled;

  const domReduced = readDomDashboardMotion();

  return domReduced ?? osReduced ?? !animationsEnabled;
}
