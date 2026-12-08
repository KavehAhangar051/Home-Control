"use client";
// Adapted from https://beui.dev/components/motion/text-animation

import { AnimatePresence, m, type Variants } from "motion/react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { EASE_OUT, EXIT_DURATION, SPRING_SWAP } from "@/lib/ease";
import { cn } from "@/lib/utils";

interface TextCascadeProps {
  /** Current text. Changing it cascades glyphs/tokens to the new value. */
  text: string;
  /** Classes merged onto the root element. */
  className?: string;
}

const ARABIC_SCRIPT_PATTERN = /[\u0600-\u06FF]/;
const CASCADE_LETTER_STAGGER = 0.028;

const CASCADE_ITEM_VARIANTS: Variants = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: SPRING_SWAP },
  exit: {
    opacity: 0,
    y: -10,
    transition: { duration: EXIT_DURATION.quick, ease: EASE_OUT },
  },
};

const CASCADE_CONTAINER_VARIANTS: Variants = {
  initial: {},
  animate: (step: number) => ({
    transition: { staggerChildren: step },
  }),
  exit: (step: number) => ({
    transition: { staggerChildren: Number((step * 0.7).toFixed(4)) },
  }),
};

/**
 * Slot-roll cascade for standalone short text.
 * Latin and numeric tokens roll character-by-character; Persian strings roll whole
 * words so cursive ligatures remain unbroken.
 */
export function TextCascade({ text, className }: TextCascadeProps) {
  const reduce = useDashboardReducedMotion();

  if (reduce) {
    return <span className={cn("inline-block", className)}>{text}</span>;
  }

  const units = ARABIC_SCRIPT_PATTERN.test(text) ? [text] : Array.from(text);

  const staggerStep =
    units.length > 1
      ? Math.min(CASCADE_LETTER_STAGGER, Number((0.2 / (units.length - 1)).toFixed(4)))
      : 0;

  const unitCounts = new Map<string, number>();

  return (
    <span className={cn("relative inline-grid place-items-center overflow-hidden", className)}>
      <span className="sr-only">{text}</span>
      <AnimatePresence mode="popLayout" initial={false}>
        <m.span
          key={text}
          aria-hidden="true"
          custom={staggerStep}
          variants={CASCADE_CONTAINER_VARIANTS}
          initial="initial"
          animate="animate"
          exit="exit"
          className="col-start-1 row-start-1 inline-flex items-center justify-center whitespace-pre"
        >
          {units.map((unit) => {
            const count = unitCounts.get(unit) ?? 0;
            unitCounts.set(unit, count + 1);

            return (
              <m.span
                key={`${unit}-${count}`}
                variants={CASCADE_ITEM_VARIANTS}
                className="inline-block whitespace-pre"
              >
                {unit}
              </m.span>
            );
          })}
        </m.span>
      </AnimatePresence>
    </span>
  );
}
