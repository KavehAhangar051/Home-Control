
"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { clamp, valueToAngle } from "./math";
import { arcScale, type GaugeScale } from "./scale";

export type GaugeDomainProps = {
  value: number;
  min?: number;
  max?: number;
  startAngle?: number;
  endAngle?: number;
  radius?: number;
  rotate?: number;
  transition?: { duration?: number };
};

type GaugeContextValue = {
  value: number;
  min: number;
  max: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  scale: GaugeScale;
  positionOf: (value: number) => number;
};

export const GaugeContext = createContext<GaugeContextValue | null>(null);

export const useGauge = () => {
  const context = useContext(GaugeContext);

  if (!context) {
    throw new Error("Gauge primitives must be rendered inside <Gauge>.");
  }

  return context;
};

export const useRoundGauge = (_part: string) => useGauge();

export const useGaugeContextValue = ({
  value,
  min = 0,
  max = 100,
  startAngle = 40,
  endAngle = 320,
  radius = 200,
  rotate = 0,
  transition,
}: GaugeDomainProps): GaugeContextValue => {
  const target = clamp(value, min, max);
  const [displayValue, setDisplayValue] = useState(target);
  const displayRef = useRef(target);
  const durationMs = Math.max((transition?.duration ?? 0.28) * 1000, 1);
  const shouldAnimate = transition !== undefined;

  useEffect(() => {
    const reducedMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    if (!shouldAnimate || reducedMotion) {
      displayRef.current = target;
      setDisplayValue(target);

      return;
    }

    const from = displayRef.current;
    const startedAt = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const progress = Math.min((now - startedAt) / durationMs, 1);
      const eased = 1 - (1 - progress) ** 3;
      const next = from + (target - from) * eased;

      displayRef.current = next;
      setDisplayValue(next);

      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        displayRef.current = target;
        setDisplayValue(target);
      }
    };

    frame = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frame);
  }, [durationMs, shouldAnimate, target]);

  const resolvedStart = startAngle + rotate;
  const resolvedEnd = endAngle + rotate;

  const positionOf = (nextValue: number) =>
    valueToAngle(nextValue, min, max, resolvedStart, resolvedEnd);

  return {
    value: displayValue,
    min,
    max,
    radius,
    startAngle: resolvedStart,
    endAngle: resolvedEnd,
    scale: arcScale(radius, resolvedStart, resolvedEnd),
    positionOf,
  };
};
