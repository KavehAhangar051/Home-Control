"use client";

import { forwardRef, type ComponentProps, useMemo } from "react";
import { m } from "motion/react";
import { TRANSITION_ENTER_STANDARD, TRANSITION_EXIT_STANDARD } from "@/lib/ease";

const ZERO_DURATION_TRANSITION = { duration: 0 } as const;

const REDUCED_MOTION_EXIT = {
  opacity: 0,
  transition: ZERO_DURATION_TRANSITION,
} as const;

type CenterMorphModalProps = Omit<
  ComponentProps<typeof m.div>,
  "initial" | "animate" | "exit" | "transition"
> & {
  /** Follows the dashboard's explicit animation preference. */
  reducedMotion: boolean;
  /** Radius used by the center-fold clip path. */
  cornerRadius?: number;
};

/**
 * Shared Center Morph surface: unfolds from its own center while leaving
 * backdrop, responsive placement, focus management and modal state to callers.
 */
export const CenterMorphModal = forwardRef<HTMLDivElement, CenterMorphModalProps>(
  function CenterMorphModal({ reducedMotion, cornerRadius = 30, className, ...props }, ref) {
    const animationProps = useMemo(() => {
      const foldedClip = `inset(48% 48% 48% 48% round ${cornerRadius}px)`;
      const openClip = `inset(0% 0% 0% 0% round ${cornerRadius}px)`;

      return {
        initial: reducedMotion ? false : { opacity: 1, clipPath: foldedClip },
        animate: { opacity: 1, clipPath: openClip },
        exit: reducedMotion
          ? REDUCED_MOTION_EXIT
          : { opacity: 1, clipPath: foldedClip, transition: TRANSITION_EXIT_STANDARD },
        transition: reducedMotion ? ZERO_DURATION_TRANSITION : TRANSITION_ENTER_STANDARD,
      };
    }, [cornerRadius, reducedMotion]);

    return <m.div ref={ref} {...animationProps} className={className} {...props} />;
  },
);

CenterMorphModal.displayName = "CenterMorphModal";
