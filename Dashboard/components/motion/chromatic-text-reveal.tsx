"use client";
// Adapted from https://beui.dev/components/motion/text-animation

import { m, type TargetAndTransition, type UseInViewOptions, useInView } from "motion/react";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { EASE_IN_OUT, EASE_OUT } from "@/lib/ease";
import { cn } from "@/lib/utils";

const CHROMATIC_PALETTE = [
  "var(--accent3)",
  "#22d3ee",
  "var(--accent4)",
  "#fb7185",
  "#fbbf24",
] as const;

const TRAIL_HALF_WIDTH = 14;
const REVEAL_START = `-${TRAIL_HALF_WIDTH}%`;
const REVEAL_FINISH = `${100 + TRAIL_HALF_WIDTH}%`;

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
  /** Sweep duration in seconds. Default: 1.15 */
  duration?: number;
  /** Delay before the first sweep, in seconds. Default: 0 */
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

function composeChromaticGradient(
  colors: readonly string[],
  foregroundColor: string,
  sweepDirection: "rtl" | "ltr",
): string {
  const palette = colors.length > 0 ? colors : CHROMATIC_PALETTE;
  const angle = sweepDirection === "rtl" ? "270deg" : "90deg";

  const colorStops = palette.map((color, index) => {
    const offset =
      palette.length === 1
        ? 0
        : -TRAIL_HALF_WIDTH + (index / (palette.length - 1)) * TRAIL_HALF_WIDTH * 2;

    const operator = offset < 0 ? "-" : "+";
    const distance = Number(Math.abs(offset).toFixed(2));

    return `${color} calc(var(--chromatic-sweep) ${operator} ${distance}%)`;
  });

  return `linear-gradient(${angle}, ${foregroundColor} 0%, ${foregroundColor} calc(var(--chromatic-sweep) - ${TRAIL_HALF_WIDTH}%), ${colorStops.join(", ")}, transparent calc(var(--chromatic-sweep) + ${TRAIL_HALF_WIDTH}%), transparent 100%)`;
}

export function ChromaticTextReveal({
  prefix,
  words,
  colors = CHROMATIC_PALETTE,
  foregroundColor = "var(--text-primary)",
  sweepDirection = "rtl",
  duration = 1.15,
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
  const [wordIndex, setWordIndex] = useState(0);
  const reduceMotion = useDashboardReducedMotion();

  const isInView = useInView(ref, {
    once,
    margin: inViewMargin,
    amount: 0.4,
  });

  const shouldReveal = !startOnView || isInView || reduceMotion;
  const backgroundImage = composeChromaticGradient(colors, foregroundColor, sweepDirection);
  const hasWords = words.length > 0;
  const activeIndex = hasWords ? wordIndex % words.length : 0;
  const activeWord = words[activeIndex] ?? "";
  const sizingWords = Array.from(new Set(words));

  const clearPendingWord = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleNextWord = useCallback(() => {
    clearPendingWord();

    const isLastWord = activeIndex === words.length - 1;

    if (reduceMotion || !shouldReveal || words.length < 2 || (isLastWord && !loop)) {
      return;
    }

    timerRef.current = window.setTimeout(() => {
      setWordIndex((index) => (index + 1) % words.length);
    }, pauseDuration * 1000);
  }, [
    activeIndex,
    clearPendingWord,
    loop,
    pauseDuration,
    reduceMotion,
    shouldReveal,
    words.length,
  ]);

  useEffect(() => clearPendingWord, [clearPendingWord]);

  const initialStyle: CSSProperties & {
    "--chromatic-sweep": string;
    "--chromatic-gradient": string;
  } = {
    "--chromatic-sweep": reduceMotion ? REVEAL_FINISH : REVEAL_START,
    "--chromatic-gradient": backgroundImage,
    backgroundSize: "100% 100%",
    backgroundRepeat: "no-repeat",
  };

  // SAFETY: Motion supports animating registered/custom CSS properties (`--chromatic-sweep`) in TargetAndTransition.
  const animateTarget = {
    "--chromatic-sweep": shouldReveal ? REVEAL_FINISH : REVEAL_START,
    opacity: 1,
    filter: "blur(0px)",
    transform: "translateY(0px)",
    transitionEnd: { filter: "none" },
  } as TargetAndTransition;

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
            key={`${activeWord}-${activeIndex}`}
            aria-hidden
            initial={
              reduceMotion
                ? false
                : {
                    opacity: 0.56,
                    filter: "blur(5px)",
                    transform: "translateY(5px)",
                  }
            }
            animate={animateTarget}
            transition={{
              "--chromatic-sweep": reduceMotion
                ? { duration: 0 }
                : { duration, delay, ease: EASE_IN_OUT },
              opacity: reduceMotion ? { duration: 0 } : { duration: 0.28, ease: EASE_OUT },
              filter: reduceMotion ? { duration: 0 } : { duration: 0.34, ease: EASE_OUT },
              transform: reduceMotion ? { duration: 0 } : { duration: 0.34, ease: EASE_OUT },
            }}
            onAnimationComplete={scheduleNextWord}
            className="absolute start-0 top-0 whitespace-nowrap bg-clip-text text-transparent [background-image:var(--chromatic-gradient)] [contain:paint]"
            style={initialStyle}
          >
            {activeWord}
          </m.span>
          <span className="sr-only">{activeWord}</span>
        </span>
      ) : null}
    </span>
  );
}
