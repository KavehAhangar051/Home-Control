"use client";

import { m } from "motion/react";
import type { ReactNode } from "react";
import { EASE_IN, EASE_OUT } from "@/lib/ease";

interface AddSegmentWizardStepFrameProps {
  children: ReactNode;
  slideOffset: number;
  reduceMotion: boolean;
}

export default function AddSegmentWizardStepFrame({
  children,
  slideOffset,
  reduceMotion,
}: AddSegmentWizardStepFrameProps) {
  return (
    <m.div
      initial={reduceMotion ? false : { opacity: 0, x: slideOffset }}
      animate={{ opacity: 1, x: 0 }}
      exit={
        reduceMotion
          ? { opacity: 0, transition: { duration: 0 } }
          : {
              opacity: 0,
              x: -slideOffset,
              transition: { duration: 0.14, ease: EASE_IN },
            }
      }
      transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: EASE_OUT }}
    >
      {children}
    </m.div>
  );
}
