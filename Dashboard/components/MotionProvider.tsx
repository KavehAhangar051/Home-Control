"use client";

import { LazyMotion, MotionConfig, useReducedMotion } from "motion/react";
import { type ReactNode, useLayoutEffect } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePerformanceTierObserver } from "@/lib/hooks/use-performance-tier";
import { usePreferencesHydrated } from "@/components/motion/use-preferences-hydrated";
import { readDomDashboardMotion } from "@/components/motion/use-dashboard-reduced-motion";

interface MotionProviderProps {
  children: ReactNode;
}

const loadDomMax = () => import("@/lib/motion/domMaxFeature").then((mod) => mod.domMax);

/**
 * Keeps CSS, Motion and imperative animation engines aligned with the saved
 * dashboard preference. The boot script reflects that preference onto
 * `html[data-dashboard-motion]` from localStorage before React mounts, so it is
 * the single app-wide motion authority. Until it is known to this React tree we
 * fall back to the OS `prefers-reduced-motion` preference (see the project's
 * motion-design skill override), after which the dashboard setting always wins.
 */
export function MotionProvider({ children }: MotionProviderProps) {
  const animationsEnabled = useIoTStore((state) => state.animationsEnabled);
  const hydrated = usePreferencesHydrated();
  const osReduced = useReducedMotion();

  // The dashboard preference, reflected on the DOM by the boot script, wins
  // whenever it is available. The OS preference is the fallback only when it is
  // not (e.g. the boot script could not determine one yet).
  const domReduced = readDomDashboardMotion();

  const reduceMotion = hydrated
    ? !animationsEnabled
    : (domReduced ?? osReduced ?? !animationsEnabled);

  usePerformanceTierObserver({ animationsEnabled: !reduceMotion });

  // Keep the DOM attribute in sync with the hydrated dashboard preference; before
  // hydration we leave the boot script's value untouched so it stays authoritative.
  useLayoutEffect(() => {
    if (!hydrated) return;
    document.documentElement.dataset["dashboardMotion"] = !animationsEnabled ? "reduced" : "enabled";
  }, [hydrated, animationsEnabled]);

  return (
    <MotionConfig
      reducedMotion={reduceMotion ? "always" : "never"}
      {...(reduceMotion ? { transition: { duration: 0 } } : {})}
    >
      {/* Keep strict off: @animate-ui/react/icons internally uses motion.create inside Slot; first-party code still uses m.* */}
      <LazyMotion features={loadDomMax}>{children}</LazyMotion>
    </MotionConfig>
  );
}
