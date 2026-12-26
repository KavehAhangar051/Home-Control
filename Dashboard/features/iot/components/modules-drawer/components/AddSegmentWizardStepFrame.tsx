"use client";

import { m } from "motion/react";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { EASE_OUT } from "@/lib/ease";

const STEP_VISIBLE = { opacity: 1, x: 0 } as const;
const STEP_ENTER = { duration: 0.2, ease: EASE_OUT } as const;
const STEP_EXIT = { duration: 0.14, ease: EASE_OUT } as const;
const INSTANT = { duration: 0 } as const;

interface AddSegmentWizardStepFrameProps {
  children: ReactNode;
  slideOffset: number;
  reduceMotion: boolean;
  label: string;
  focusTargetId?: string;
}

export default function AddSegmentWizardStepFrame({
  children,
  slideOffset,
  reduceMotion,
  label,
  focusTargetId,
}: AddSegmentWizardStepFrameProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const focusTargetRef = useRef(focusTargetId);

  useEffect(() => {
    const frame = frameRef.current;

    if (!frame) return;

    frame.closest<HTMLElement>("[data-wizard-root]")?.scrollIntoView({ block: "start" });
    const targetId = focusTargetRef.current;
    const focusTarget = targetId ? document.getElementById(targetId) : null;

    if (focusTarget instanceof HTMLElement) {
      focusTarget.focus({ preventScroll: true });
    } else {
      frame.focus({ preventScroll: true });
    }
  }, []);

  return (
    <m.div
      ref={frameRef}
      role="group"
      aria-label={label}
      tabIndex={-1}
      data-wizard-step
      initial={reduceMotion ? false : { opacity: 0, x: slideOffset }}
      animate={STEP_VISIBLE}
      exit={
        reduceMotion
          ? { opacity: 0, transition: INSTANT }
          : {
              opacity: 0,
              x: -slideOffset,
              transition: STEP_EXIT,
            }
      }
      transition={reduceMotion ? INSTANT : STEP_ENTER}
    >
      {children}
    </m.div>
  );
}
