"use client";

import { LazyMotion, MotionConfig, useReducedMotion } from "motion/react";
import { type ReactNode, useLayoutEffect } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePerformanceTierObserver } from "@/lib/hooks/use-performance-tier";

interface MotionProviderProps {
  children: ReactNode;
}

const loadDomMax = () => import("@/lib/motion/domMaxFeature").then((mod) => mod.domMax);

/** Keeps CSS, Motion and imperative animation engines on the same persisted dashboard preference. */
export function MotionProvider({ children }: MotionProviderProps) {
  const animationsEnabled = useIoTStore((state) => state.animationsEnabled);
  const systemReducedMotion = useReducedMotion();
  const reduceMotion = !animationsEnabled || systemReducedMotion === true;

  usePerformanceTierObserver({ animationsEnabled });

  useLayoutEffect(() => {
    document.documentElement.dataset.dashboardMotion = animationsEnabled ? "enabled" : "reduced";
  }, [animationsEnabled]);

  return (
    <MotionConfig
      reducedMotion={reduceMotion ? "always" : "never"}
      transition={reduceMotion ? { duration: 0 } : undefined}
    >
      {/* Keep strict off: @animate-ui/react/icons internally uses motion.create inside Slot; first-party code still uses m.* */}
      <LazyMotion features={loadDomMax}>{children}</LazyMotion>
    </MotionConfig>
  );
}
