"use client";

import { LazyMotion, MotionConfig } from "motion/react";
import { useLayoutEffect, type ReactNode } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePerfObserver } from "@/lib/perfObserver";
import { usePerformanceTierObserver } from "@/lib/hooks/use-performance-tier";

interface MotionProviderProps {
  children: ReactNode;
}

const loadDomMax = () => import("motion/react").then((mod) => mod.domMax);

/** Keeps CSS, Motion and imperative animation engines on the same persisted dashboard preference. */
export function MotionProvider({ children }: MotionProviderProps) {
  const animationsEnabled = useIoTStore((state) => state.animationsEnabled);

  usePerformanceTierObserver({ animationsEnabled });
  usePerfObserver();

  useLayoutEffect(() => {
    document.documentElement.dataset.dashboardMotion = animationsEnabled ? "enabled" : "reduced";
  }, [animationsEnabled]);

  return (
    <MotionConfig
      reducedMotion={animationsEnabled ? "never" : "always"}
      transition={animationsEnabled ? undefined : { duration: 0 }}
    >
      {/* Keep strict off: @animate-ui/react/icons internally uses motion.create inside Slot; first-party code still uses m.* */}
      <LazyMotion features={loadDomMax}>{children}</LazyMotion>
    </MotionConfig>
  );
}
