"use client";

import { forwardRef, type ComponentProps } from "react";
import { m } from "motion/react";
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
                transition: { duration: 0.28, ease: [0.2, 0, 0.2, 1] },
              }
        }
        transition={
          reducedMotion ? { duration: 0 } : { duration: 0.43, ease: [0.2, 0, 0.2, 1] }
        }
        className={cn("will-change-[clip-path]", className)}
        {...props}
      />
    );
  },
);

CenterMorphModal.displayName = "CenterMorphModal";
