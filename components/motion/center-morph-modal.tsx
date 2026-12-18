"use client";

import { forwardRef, type ComponentProps } from "react";
import { m, useIsPresent } from "motion/react";
import { cn } from "@/lib/utils";

const CENTER_FOLDED_CLIP = "inset(48% 48% 48% 48% round 16px)";
const CENTER_OPEN_CLIP = "inset(0% 0% 0% 0% round 16px)";
const CENTER_UNFOLD_EASE = [0.2, 0, 0.2, 1] as const;
const CENTER_UNFOLD_TRANSITION = { duration: 0.43, ease: CENTER_UNFOLD_EASE } as const;
const CENTER_FOLD_TRANSITION = { duration: 0.3, ease: CENTER_UNFOLD_EASE } as const;

type CenterMorphModalProps = Omit<
  ComponentProps<typeof m.div>,
  "initial" | "animate" | "exit" | "transition"
> & {
  /** Follows the dashboard's explicit animation preference. */
  reducedMotion: boolean;
};

/**
 * Shared Center Morph surface: unfolds from its own center while leaving
 * backdrop, responsive placement, focus management and modal state to callers.
 */
export const CenterMorphModal = forwardRef<HTMLDivElement, CenterMorphModalProps>(
  function CenterMorphModal({ reducedMotion, className, ...props }, ref) {
    // Read presence explicitly so the reverse morph also runs when an ancestor
    // AnimatePresence removes a larger overlay containing this surface.
    const isPresent = useIsPresent();

    const foldedState = reducedMotion
      ? { opacity: 0, clipPath: CENTER_OPEN_CLIP }
      : { opacity: 1, clipPath: CENTER_FOLDED_CLIP };

    const openedState = { opacity: 1, clipPath: CENTER_OPEN_CLIP };

    const animationProps = {
      initial: reducedMotion
        ? { opacity: 0, clipPath: CENTER_OPEN_CLIP }
        : { opacity: 1, clipPath: CENTER_FOLDED_CLIP },
      animate: isPresent ? openedState : foldedState,
      exit: reducedMotion
        ? { opacity: 0, clipPath: CENTER_OPEN_CLIP, transition: { duration: 0.14 } }
        : {
            opacity: 1,
            clipPath: CENTER_FOLDED_CLIP,
            transition: CENTER_FOLD_TRANSITION,
          },
      transition:
        !isPresent && !reducedMotion
          ? CENTER_FOLD_TRANSITION
          : reducedMotion
            ? { duration: 0.14, ease: CENTER_UNFOLD_EASE }
            : CENTER_UNFOLD_TRANSITION,
    };

    return (
      <m.div
        ref={ref}
        {...animationProps}
        className={cn("will-change-[clip-path]", className)}
        {...props}
      />
    );
  },
);

CenterMorphModal.displayName = "CenterMorphModal";
