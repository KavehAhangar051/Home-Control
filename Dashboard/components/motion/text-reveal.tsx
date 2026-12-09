"use client";
// Adapted from https://beui.dev/components/motion/text-animation

import { m, type Transition, useInView } from "motion/react";
import { type ElementType, type ReactNode, useMemo, useRef } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { EASE_OUT, getStaggerDelay } from "@/lib/ease";
import { useIsLitePerformanceTier } from "@/lib/hooks/use-performance-tier";
import { cn } from "@/lib/utils";

type SplitMode = "word" | "char";

interface TextRevealProps {
  /** Text to reveal. Pass an array to put each string on its own line. */
  text: string | readonly string[];
  /** Element to render as the root. Default: "span" */
  as?: ElementType;
  /** Classes merged onto the root element. */
  className?: string;
  /** Animate word by word (preserves Persian ligatures) or character by character. Default: "word" */
  split?: SplitMode;
  /** Delay between each word or character, in seconds. Default: 0.055 */
  stagger?: number;
  /** Delay before the first word or character, in seconds. Default: 0 */
  delay?: number;
  /** Starting blur of each unit, in pixels. Default: 8 */
  blur?: number;
  /** How far below each unit starts, as a length or pixels. Default: "24%" */
  yOffset?: string | number;
  /** Overrides the rise spring. Default: { stiffness: 180, damping: 28, mass: 1.0 } */
  spring?: { stiffness?: number; damping?: number; mass?: number };
  /** With `whileInView`, plays only the first time the text scrolls in. Default: true */
  once?: boolean;
  /** Waits until the text scrolls into view before playing. Default: false */
  whileInView?: boolean;
  children?: ReactNode;
}

const DEFAULT_SPRING = { stiffness: 180, damping: 28, mass: 1.0 } as const;
const REDUCED_ANIMATE = { opacity: 1 } as const;
const REDUCED_TRANSITION: Transition = { duration: 0 };
const VISIBLE_NO_BLUR = { y: 0, opacity: 1 } as const;

const VISIBLE_WITH_BLUR = {
  y: 0,
  opacity: 1,
  filter: "blur(0px)",
  transitionEnd: { filter: "none" },
} as const;

interface WordGroup {
  text: string;
  trailing: string;
}

function toWordGroups(line: string): WordGroup[] {
  const groups: WordGroup[] = [];
  const len = line.length;
  let i = 0;

  while (i < len) {
    const start = i;

    while (i < len && line.charCodeAt(i) > 32) {
      i++;
    }

    const wordEnd = i;

    while (i < len && line.charCodeAt(i) <= 32) {
      i++;
    }

    groups.push({
      text: line.slice(start, wordEnd),
      trailing: line.slice(wordEnd, i),
    });
  }

  return groups;
}

interface TextRevealContentProps extends Omit<TextRevealProps, "whileInView" | "once"> {
  shouldAnimate: boolean;
  rootRef?: React.RefObject<HTMLElement | null>;
}

function TextRevealContent({
  text,
  as: Comp = "span",
  className,
  split = "word",
  stagger = 0.055,
  delay = 0,
  blur = 8,
  yOffset = "24%",
  spring,
  shouldAnimate,
  rootRef,
  children,
}: TextRevealContentProps) {
  const reduce = useDashboardReducedMotion();
  const isLiteTier = useIsLitePerformanceTier();

  const lines = useMemo(() => (Array.isArray(text) ? text : [text]), [text]);

  const springConfig = useMemo(
    () =>
      spring
        ? {
            stiffness: spring.stiffness ?? DEFAULT_SPRING.stiffness,
            damping: spring.damping ?? DEFAULT_SPRING.damping,
            mass: spring.mass ?? DEFAULT_SPRING.mass,
          }
        : DEFAULT_SPRING,
    [spring],
  );

  // Skip per-unit GPU Gaussian blur in lite performance tier or character-split mode to lock 60 FPS
  const hasBlur = !isLiteTier && blur > 0 && split !== "char";

  const hiddenTarget = useMemo(
    () =>
      hasBlur ? { y: yOffset, opacity: 0, filter: `blur(${blur}px)` } : { y: yOffset, opacity: 0 },
    [blur, hasBlur, yOffset],
  );

  const visibleTarget = hasBlur ? VISIBLE_WITH_BLUR : VISIBLE_NO_BLUR;

  let unitIndex = 0;
  const lineCounts = new Map<string, number>();

  return (
    <Comp ref={rootRef} className={cn("block", className)}>
      {lines.map((line) => {
        const lineCount = lineCounts.get(line) ?? 0;
        lineCounts.set(line, lineCount + 1);
        const lineKey = `${line}-${lineCount}`;
        const unitCounts = new Map<string, number>();

        const renderUnit = (unit: string) => {
          const d = delay + getStaggerDelay(unitIndex, stagger, 0.4);
          unitIndex += 1;
          const unitCount = unitCounts.get(unit) ?? 0;
          unitCounts.set(unit, unitCount + 1);
          const unitKey = `${unit}-${unitCount}`;

          const transition: Transition = reduce
            ? REDUCED_TRANSITION
            : hasBlur
              ? {
                  y: { type: "spring" as const, ...springConfig, delay: d },
                  opacity: { duration: 0.42, ease: EASE_OUT, delay: d },
                  filter: { duration: 0.5, ease: EASE_OUT, delay: d },
                }
              : {
                  y: { type: "spring" as const, ...springConfig, delay: d },
                  opacity: { duration: 0.42, ease: EASE_OUT, delay: d },
                };

          return (
            <m.span
              key={unitKey}
              initial={reduce ? false : hiddenTarget}
              animate={reduce ? REDUCED_ANIMATE : shouldAnimate ? visibleTarget : hiddenTarget}
              transition={transition}
              className="inline-block whitespace-pre"
            >
              {unit}
            </m.span>
          );
        };

        const groups = toWordGroups(line);
        const groupCounts = new Map<string, number>();

        return (
          <span key={lineKey} className="block">
            {groups.map((group) => {
              const whole = group.text + group.trailing;

              if (split !== "char") return renderUnit(whole);

              const groupCount = groupCounts.get(whole) ?? 0;
              groupCounts.set(whole, groupCount + 1);

              return (
                <span key={`${whole}-${groupCount}`} className="inline-block whitespace-pre">
                  {Array.from(whole).map((char) => renderUnit(char))}
                </span>
              );
            })}
          </span>
        );
      })}
      {children}
    </Comp>
  );
}

function TextRevealInView({ once = true, ...rest }: Omit<TextRevealProps, "whileInView">) {
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref, { once, amount: 0.4 });

  return <TextRevealContent {...rest} rootRef={ref} shouldAnimate={inView} />;
}

export function TextReveal({ whileInView = false, once = true, ...rest }: TextRevealProps) {
  if (whileInView) {
    return <TextRevealInView once={once} {...rest} />;
  }

  return <TextRevealContent {...rest} shouldAnimate={true} />;
}
