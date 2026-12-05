"use client";

import { forwardRef, type ComponentProps } from "react";
import { m } from "motion/react";
import { TRANSITION_ENTER_MODAL, TRANSITION_EXIT_MODAL } from "@/lib/ease";
import { cn } from "@/lib/utils";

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
    const foldedClip = `inset(48% 48% 48% 48% round ${cornerRadius}px)`;
    const openClip = `inset(0% 0% 0% 0% round ${cornerRadius}px)`;

    return (
      <m.div
        ref={ref}
        initial={reducedMotion ? false : { opacity: 1, clipPath: foldedClip }}
        animate={{ opacity: 1, clipPath: openClip }}
        exit={
          reducedMotion
            ? { opacity: 0, transition: { duration: 0 } }
            : {
                opacity: 1,
                clipPath: foldedClip,
                transition: TRANSITION_EXIT_MODAL,
              }
        }
        transition={
          reducedMotion ? { duration: 0 } : TRANSITION_ENTER_MODAL
        }
        className={cn("will-change-[clip-path]", className)}
        {...props}
      />
    );
  },
);

CenterMorphModal.displayName = "CenterMorphModal";
