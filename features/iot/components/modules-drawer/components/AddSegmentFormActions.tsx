"use client";

import { AnimatePresence, m } from "motion/react";
import type { MouseEvent } from "react";
// Source: https://microinteractions.dev/chevron-morph/
import {
  CHEVRON_MORPH_HOST_CLASSES,
  ChevronMorphIcon,
} from "@/components/microinteractions/chevron-morph";
import { Info } from "@/components/ui/hugeicons-groups/controls";
import { Plus } from "@/components/ui/hugeicons-groups/shell";
import {
  DURATION,
  EASE_IN_OUT,
  ERROR_SHAKE_KEYFRAMES,
  SPRING_PRESS,
  TRANSITION_ENTER_QUICK,
  TRANSITION_EXIT_QUICK,
} from "@/lib/ease";
import { cn } from "@/lib/utils";
import type { AddSegmentErrorField } from "../hooks/useAddSegmentForm";

interface AddSegmentFormActionsProps {
  step: 0 | 1 | 2;
  errorText: string;
  errorField: AddSegmentErrorField;
  reduceMotion: boolean;
  animationsEnabled: boolean;
  onPrevious: () => void;
  onNext: (event: MouseEvent<HTMLButtonElement>) => void;
  onNextIntent: () => void;
}

export default function AddSegmentFormActions({
  step,
  errorText,
  errorField,
  reduceMotion,
  animationsEnabled,
  onPrevious,
  onNext,
  onNextIntent,
}: AddSegmentFormActionsProps) {
  return (
    <div className="shrink-0 space-y-fluid-sm">
      <AnimatePresence mode="wait">
        {errorText && errorField === "form" && (
          <m.div
            key="add-segment-form-error"
            role="alert"
            initial={reduceMotion ? false : { opacity: 0, y: -4 }}
            animate={{
              opacity: 1,
              y: 0,
              x: reduceMotion ? 0 : [...ERROR_SHAKE_KEYFRAMES],
            }}
            exit={
              reduceMotion
                ? { opacity: 0, transition: { duration: 0 } }
                : { opacity: 0, y: -4, transition: TRANSITION_EXIT_QUICK }
            }
            transition={
              reduceMotion
                ? { duration: 0 }
                : {
                    ...TRANSITION_ENTER_QUICK,
                    x: { duration: DURATION.standard, ease: EASE_IN_OUT },
                  }
            }
            className="flex items-start gap-2.5 rounded-xl border border-destructive bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            <Info className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="font-sans leading-6">{errorText}</span>
          </m.div>
        )}
      </AnimatePresence>

      <div
        className={cn(
          "flex flex-col gap-fluid-xs border-t border-border-color/80 pt-fluid-sm @xl/workspace:flex-row @xl/workspace:items-center",
          step > 0 ? "justify-between" : "justify-end",
        )}
      >
        {step > 0 && (
          <button
            type="button"
            onClick={onPrevious}
            className={cn(
              CHEVRON_MORPH_HOST_CLASSES,
              "inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-input bg-bg-main px-4 text-sm font-semibold text-text-primary hover:bg-card-hover-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring @xl/workspace:w-auto",
              animationsEnabled ? "transition-colors" : "transition-none",
              "motion-reduce:transition-none",
            )}
          >
            <ChevronMorphIcon direction="previous" className="size-4" />
            <span>مرحله قبل</span>
          </button>
        )}

        {step < 2 ? (
          <m.button
            key="add-segment-next-btn"
            type="button"
            onClick={onNext}
            onPointerEnter={onNextIntent}
            onPointerDown={onNextIntent}
            onFocus={onNextIntent}
            {...(!reduceMotion ? { whileTap: { scale: 0.96 } } : {})}
            transition={SPRING_PRESS}
            className={cn(
              CHEVRON_MORPH_HOST_CLASSES,
              "inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-accent3 px-5 font-sans text-sm font-bold text-accent3-foreground pointer-fine:hover:bg-accent3-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none @xl/workspace:w-auto",
            )}
          >
            <span>{step === 0 ? "ادامه: اتصال سخت‌افزاری" : "ادامه: نام‌گذاری"}</span>
            <ChevronMorphIcon direction="next" className="size-4" />
          </m.button>
        ) : (
          <m.button
            key="add-segment-submit-btn"
            type="submit"
            {...(!reduceMotion ? { whileTap: { scale: 0.96 } } : {})}
            transition={SPRING_PRESS}
            className="group inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-accent3 py-2 ps-5 pe-2.5 font-sans text-sm font-bold text-accent3-foreground pointer-fine:hover:bg-accent3-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none @xl/workspace:w-auto"
          >
            <span>ایجاد قطعه</span>
            <span
              className={cn(
                "flex size-7 items-center justify-center rounded-lg bg-accent3-foreground/15",
                animationsEnabled
                  ? "transition-transform duration-200 ease-[var(--ease-out)]"
                  : "transition-none",
                "motion-reduce:transition-none",
                !reduceMotion && "can-hover:group-hover:scale-105",
              )}
            >
              <Plus strokeWidth={2.25} className="size-4" aria-hidden="true" />
            </span>
          </m.button>
        )}
      </div>
    </div>
  );
}
