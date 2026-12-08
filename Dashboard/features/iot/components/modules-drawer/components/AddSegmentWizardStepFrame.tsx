"use client";

import { m } from "motion/react";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { EASE_OUT } from "@/lib/ease";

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

    frame.closest<HTMLElement>("[data-wizard-scroll]")?.scrollTo({ top: 0, behavior: "auto" });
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
      animate={{ opacity: 1, x: 0 }}
      exit={
        reduceMotion
          ? { opacity: 0, transition: { duration: 0 } }
          : {
              opacity: 0,
              x: -slideOffset,
              transition: { duration: 0.14, ease: EASE_OUT },
            }
      }
      transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: EASE_OUT }}
    >
      {children}
    </m.div>
  );
}
