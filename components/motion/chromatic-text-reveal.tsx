"use client";
// Adapted from https://beui.dev/components/motion/text-animation

import { useCallback, useEffect, useRef, useState } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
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
  inViewMargin?: string;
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
  const [isInView, setIsInView] = useState(!startOnView);
  const [isVisibleWord, setIsVisibleWord] = useState(true);
  const reduceMotion = useDashboardReducedMotion();

  useEffect(() => {
    if (!startOnView) {
      setIsInView(true);

      return;
    }

    const node = ref.current;

    if (!node || typeof IntersectionObserver === "undefined") {
      setIsInView(true);

      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const intersecting = entries.some((entry) => entry.isIntersecting);

        if (intersecting) {
          setIsInView(true);

          if (once) observer.disconnect();
        } else if (!once) {
          setIsInView(false);
        }
      },
      { threshold: 0.4, ...(inViewMargin !== undefined ? { rootMargin: inViewMargin } : {}) },
    );

    observer.observe(node);

    return () => observer.disconnect();
  }, [inViewMargin, once, startOnView]);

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
      setIsVisibleWord(false);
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

  useEffect(() => {
    if (cycleCount === 0 || reduceMotion) {
      setIsVisibleWord(true);

      return;
    }

    const frameId = window.requestAnimationFrame(() => {
      setIsVisibleWord(true);
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [cycleCount, reduceMotion]);

  const transitionMs = Math.round(Math.min(duration, 0.45) * 1000);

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
          <span
            key={`${activeWord}-${cycleCount}`}
            aria-hidden
            className="absolute start-0 top-0 whitespace-nowrap"
            style={{
              color: foregroundColor,
              opacity: isVisibleWord ? 1 : 0,
              transform: isVisibleWord ? "translate3d(0, 0, 0)" : "translate3d(0, 6px, 0)",
              transition:
                reduceMotion || isInitialWord
                  ? "none"
                  : `opacity ${transitionMs}ms var(--ease-out), transform ${transitionMs}ms var(--ease-out)`,
            }}
          >
            {activeWord}
          </span>
          <span className="sr-only">{activeWord}</span>
        </span>
      ) : null}
    </span>
  );
}
