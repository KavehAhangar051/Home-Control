"use client";

import type { Transition } from "motion/react";
import type * as React from "react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { isJsonNumber } from "@/lib/json";
import { getDisplayDpr, snapToDevicePixel } from "@/lib/gpuDisplay";

export interface AutoHeightProps extends React.ComponentPropsWithoutRef<"div"> {
  children: React.ReactNode;
  /** Optional dependency list kept for API compatibility; ResizeObserver tracks height automatically. */
  deps?: React.DependencyList;
  /** Animate from 0px on initial mount when `true`. Default: `false` (no mount flash). */
  initial?: boolean;
  /** Optional transition duration override (seconds). Default: `0.28s` ease-out. */
  transition?: Transition;
}

const DEFAULT_DURATION_MS = 280;
const HEIGHT_EPSILON_PX = 0.5;
const HEIGHT_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

function hasNumericTransitionDuration(
  value: Transition,
): value is Transition & { duration: number } {
  return (
    typeof value === "object" &&
    value !== null &&
    "duration" in value &&
    isJsonNumber(value.duration)
  );
}

function resolveDurationMs(transition?: Transition): number {
  if (!transition || !hasNumericTransitionDuration(transition)) return DEFAULT_DURATION_MS;

  return Math.max(0, Math.round(transition.duration * 1000));
}

/**
 * Zero-reflow, native-transition `AutoHeight` primitive.
 *
 * - Observes ONLY the inner `flow-root` content box via `ResizeObserverEntry.borderBoxSize`
 *   (eliminating `@animate-ui/react`'s parent-observer + `getComputedStyle` reflow loop).
 * - Animates height on the browser's native CSS transition engine (`280ms`, `EASE_OUT`) snapped
 *   to physical device pixels (`snapToDevicePixel`), with zero JS per-frame spring ticks.
 * - Coordinates nested `AutoHeight` containers via `data-auto-height-active="true"` so an outer
 *   panel (e.g., Settings card or 3-step wizard) smoothly morphs on tab/step change while yielding
 *   cleanly to an active inner accordion without competing height transitions.
 * - Uses `overflow: clip` + `contain: layout style` only while transitioning and immediately
 *   restores native `height: auto` + `overflow: visible` on `transitionend`.
 */
function AutoHeight({
  children,
  deps: _deps,
  initial = false,
  transition,
  className,
  style,
  ...props
}: AutoHeightProps) {
  const reduceMotion = useDashboardReducedMotion();

  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const lastHeightRef = useRef<number | null>(null);
  const isTransitioningRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const reduceMotionRef = useRef(reduceMotion);
  const durationMsRef = useRef(resolveDurationMs(transition));

  useLayoutEffect(() => {
    reduceMotionRef.current = reduceMotion;
    durationMsRef.current = resolveDurationMs(transition);

    // Stop an in-flight height transition in the same commit that disables dashboard motion.
    if (!reduceMotion) return;

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }

    isTransitioningRef.current = false;
    const outer = outerRef.current;

    if (outer) {
      delete outer.dataset.autoHeightActive;
      outer.style.height = "";
      outer.style.transition = "";
      outer.style.overflow = "";
      outer.style.contain = "";
    }
  }, [reduceMotion, transition]);

  // Measure initial height once on mount without triggering a 0px flash unless `initial={true}`.
  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;

    if (!outer || !inner) return;

    const initialHeight = snapToDevicePixel(inner.offsetHeight, getDisplayDpr());
    lastHeightRef.current = initialHeight;

    if (!initial || reduceMotionRef.current || initialHeight <= 0) {
      return;
    }

    const durationMs = durationMsRef.current;

    if (durationMs <= 0) return;

    isTransitioningRef.current = true;
    outer.dataset.autoHeightActive = "true";
    outer.style.transition = "none";
    outer.style.height = "0px";
    outer.style.overflow = "clip";
    outer.style.contain = "layout style";

    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;

      if (!outerRef.current) return;
      outerRef.current.style.transition = `height ${durationMs}ms ${HEIGHT_EASE}`;
      outerRef.current.style.height = `${initialHeight}px`;
      settleTimerRef.current = window.setTimeout(() => {
        if (!outerRef.current) return;
        isTransitioningRef.current = false;
        delete outerRef.current.dataset.autoHeightActive;
        outerRef.current.style.height = "";
        outerRef.current.style.transition = "";
        outerRef.current.style.overflow = "";
        outerRef.current.style.contain = "";
      }, durationMs + 60);
    });
  }, [initial]);

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;

    if (!outer || !inner || typeof ResizeObserver === "undefined") return;

    const releaseStyles = () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }

      isTransitioningRef.current = false;
      delete outer.dataset.autoHeightActive;
      outer.style.height = "";
      outer.style.transition = "";
      outer.style.overflow = "";
      outer.style.contain = "";
    };

    const handleTransitionEnd = (event: TransitionEvent) => {
      if (event.target === outer && event.propertyName === "height") {
        releaseStyles();
      }
    };

    outer.addEventListener("transitionend", handleTransitionEnd);

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];

      if (!entry) return;

      const rawHeight =
        entry.borderBoxSize && entry.borderBoxSize.length > 0
          ? entry.borderBoxSize[0].blockSize
          : entry.contentRect.height;

      const nextHeight = snapToDevicePixel(Math.max(0, rawHeight), getDisplayDpr());
      const prevHeight = lastHeightRef.current;

      if (prevHeight === null) {
        lastHeightRef.current = nextHeight;

        return;
      }

      if (Math.abs(nextHeight - prevHeight) < HEIGHT_EPSILON_PX) {
        return;
      }

      // If a nested descendant AutoHeight is currently driving its own smooth transition,
      // stay at native `height: auto` and stay synced so both never fight each other.
      if (!isTransitioningRef.current && inner.querySelector('[data-auto-height-active="true"]')) {
        lastHeightRef.current = nextHeight;

        return;
      }

      const durationMs = durationMsRef.current;
      const shouldSnap = reduceMotionRef.current || durationMs <= 0;

      if (shouldSnap) {
        lastHeightRef.current = nextHeight;

        if (isTransitioningRef.current) {
          releaseStyles();
        }

        return;
      }

      // If interrupting an in-flight transition, start smoothly from the current visual height.
      const startHeight = isTransitioningRef.current
        ? snapToDevicePixel(outer.offsetHeight, getDisplayDpr())
        : prevHeight;

      lastHeightRef.current = nextHeight;

      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }

      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }

      isTransitioningRef.current = true;
      outer.dataset.autoHeightActive = "true";
      outer.style.transition = "none";
      outer.style.height = `${startHeight}px`;
      outer.style.overflow = "clip";
      outer.style.contain = "layout style";

      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;

        if (!outerRef.current) return;
        outerRef.current.style.transition = `height ${durationMs}ms ${HEIGHT_EASE}`;
        outerRef.current.style.height = `${nextHeight}px`;
        settleTimerRef.current = window.setTimeout(releaseStyles, durationMs + 60);
      });
    });

    observer.observe(inner, { box: "border-box" });

    return () => {
      observer.disconnect();
      outer.removeEventListener("transitionend", handleTransitionEnd);

      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }

      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }

      releaseStyles();
    };
  }, []);

  return (
    <div ref={outerRef} data-slot="auto-height" className={className} style={style} {...props}>
      <div ref={innerRef} className="flow-root">
        {children}
      </div>
    </div>
  );
}

export { AutoHeight };
