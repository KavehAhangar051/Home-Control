"use client";
// Adapted from https://beui.dev/components/motion/text-animation

import { m, type UseInViewOptions, useInView } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { EASE_OUT } from "@/lib/ease";
import { cn } from "@/lib/utils";

interface ChromaticTextRevealProps {
  /** Sentence fragment that remains fixed while the final word changes. */
  prefix: string;
  /** Words revealed one after another after the fixed prefix. */
  words: readonly string[];
  /** Colors used along the moving chromatic edge. */
  colors?: readonly string[];
  /** Final text color after the sweep passes. */
  foregroundColor?: string;
  /** Sweep direction; "rtl" sweeps right-to-left along Persian words. Default: "rtl" */
  sweepDirection?: "rtl" | "ltr";
  /** Transition duration in seconds. Default: 0.36 */
  duration?: number;
  /** Delay before the first transition, in seconds. Default: 0 */
  delay?: number;
  /** Rest after a word finishes revealing, in seconds. Default: 1.4 */
  pauseDuration?: number;
  /** Returns to the first word after the final word. Default: true */
  loop?: boolean;
  /** Starts when the text enters the viewport. Default: true */
  startOnView?: boolean;
  /** Only starts on the first viewport entry. Default: true */
  once?: boolean;
  /** IntersectionObserver root margin used by the viewport trigger. */
  inViewMargin?: UseInViewOptions["margin"];
  className?: string;
}

export function ChromaticTextReveal({
  prefix,
  words,
  foregroundColor = "var(--text-primary)",
  duration = 0.36,
  delay = 0,
  pauseDuration = 1.4,
  loop = true,
  startOnView = true,
  once = true,
  inViewMargin,
  className,
}: ChromaticTextRevealProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<number | null>(null);
  const [cycleCount, setCycleCount] = useState(0);
  const reduceMotion = useDashboardReducedMotion();

  const isInView = useInView(ref, {
    once,
    margin: inViewMargin,
    amount: 0.4,
  });

  const shouldReveal = !startOnView || isInView || reduceMotion;
  const hasWords = words.length > 0;
  const activeIndex = hasWords ? cycleCount % words.length : 0;
  const activeWord = words[activeIndex] ?? "";
  const sizingWords = Array.from(new Set(words));
  const isInitialWord = cycleCount === 0;

  const clearPendingWord = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    clearPendingWord();

    const isLastWord = activeIndex === words.length - 1;

    if (reduceMotion || !shouldReveal || words.length < 2 || (isLastWord && !loop)) {
      return;
    }

    const waitMs = (isInitialWord ? pauseDuration + delay : pauseDuration) * 1000;
    timerRef.current = window.setTimeout(() => {
      setCycleCount((count) => count + 1);
    }, waitMs);

    return clearPendingWord;
  }, [
    activeIndex,
    clearPendingWord,
    delay,
    isInitialWord,
    loop,
    pauseDuration,
    reduceMotion,
    shouldReveal,
    words.length,
  ]);

  return (
    <span ref={ref} className={cn("inline-flex flex-wrap items-baseline", className)}>
      <span className="whitespace-nowrap">
        {prefix}
        {hasWords ? "\u00A0" : null}
      </span>
      {hasWords ? (
        <span className="relative inline-grid">
          {sizingWords.map((word) => (
            <span
              key={word}
              aria-hidden
              className="invisible col-start-1 row-start-1 whitespace-nowrap"
            >
              {word}
            </span>
          ))}
          <m.span
            key={`${activeWord}-${cycleCount}`}
            aria-hidden
            initial={
              reduceMotion || isInitialWord
                ? false
                : {
                    opacity: 0,
                    y: 6,
                  }
            }
            animate={{ opacity: 1, y: 0 }}
            transition={
              reduceMotion || isInitialWord
                ? { duration: 0 }
                : { duration: Math.min(duration, 0.45), ease: EASE_OUT }
            }
            className="absolute start-0 top-0 whitespace-nowrap"
            style={{ color: foregroundColor }}
          >
            {activeWord}
          </m.span>
          <span className="sr-only">{activeWord}</span>
        </span>
      ) : null}
    </span>
  );
}
