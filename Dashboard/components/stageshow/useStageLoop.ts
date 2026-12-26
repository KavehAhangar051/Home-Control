"use client";

import { useEffect, useRef, useState } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";

interface UseStageLoopOptions {
  /** Duration in ms for each choreography beat in order. */
  readonly durations: readonly number[];
  /** Settled payoff beat shown for reduced motion and before viewport entry. */
  readonly posterBeat: number;
  /** Optional scene key that resets the loop cleanly when switched. */
  readonly sceneKey?: string;
  /** Freeze the scene on posterBeat while keeping its presentation interactive. */
  readonly paused?: boolean;
  /** Hold the current beat instead of jumping to posterBeat when manually paused. */
  readonly holdWhenPaused?: boolean;
}

/**
 * Visibility- and motion-preference-aware beat scheduler for Stageshow demos.
 * Pauses timers automatically when off-screen, when the tab is hidden, or when
 * dashboard animations are disabled, always settling on the calm poster beat.
 */
export function useStageLoop({
  durations,
  posterBeat,
  sceneKey = "default",
  paused = false,
  holdWhenPaused = false,
}: UseStageLoopOptions) {
  const reducedMotion = useDashboardReducedMotion();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);

  const [beatState, setBeatState] = useState<{ key: string; index: number }>(() => ({
    key: sceneKey,
    index: posterBeat,
  }));

  useEffect(() => {
    const node = stageRef.current;

    if (!node || typeof IntersectionObserver === "undefined") {
      setInView(true);

      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        setInView(visible);
      },
      { threshold: 0.2 },
    );

    observer.observe(node);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;

    const handleVisibility = () => {
      setPageVisible(!document.hidden);
    };

    handleVisibility();
    document.addEventListener("visibilitychange", handleVisibility);

    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  const totalBeats = durations.length;

  useEffect(() => {
    if (paused && holdWhenPaused && !reducedMotion && inView && pageVisible) return;

    if (paused || reducedMotion || !inView || !pageVisible || totalBeats <= 1) {
      setBeatState({ key: sceneKey, index: posterBeat });

      return;
    }

    setBeatState({ key: sceneKey, index: 0 });
    let current = 0;
    let timerId = 0;

    const scheduleNext = () => {
      const delay = durations[current] ?? 1200;
      timerId = window.setTimeout(() => {
        current = (current + 1) % totalBeats;
        setBeatState({ key: sceneKey, index: current });
        scheduleNext();
      }, delay);
    };

    scheduleNext();

    return () => {
      window.clearTimeout(timerId);
    };
  }, [
    durations,
    holdWhenPaused,
    inView,
    pageVisible,
    paused,
    posterBeat,
    reducedMotion,
    sceneKey,
    totalBeats,
  ]);

  const canHoldCurrentBeat = paused && holdWhenPaused && !reducedMotion && inView && pageVisible;

  const activeBeat =
    reducedMotion || !inView || !pageVisible || (paused && !canHoldCurrentBeat)
      ? posterBeat
      : beatState.key === sceneKey
        ? beatState.index
        : posterBeat;

  return {
    stageRef,
    beat: activeBeat,
    reducedMotion,
  };
}
