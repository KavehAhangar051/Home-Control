"use client";

import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { ArrowUp } from "@/components/ui/hugeicons-groups/shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIoTStore } from "@/features/iot";
import { DURATION, EASE_OUT, EXIT_DURATION, SPRING_PRESS } from "@/lib/ease";
import { PresenceGate } from "@/lib/presence-gate";

export default function ScrollToTopButton() {
  const [isVisible, setIsVisible] = useState(false);
  const systemReduced = useReducedMotion();
  const reduceMotion = useDashboardReducedMotion() || systemReduced === true;
  const activeGroupId = useIoTStore((s) => s.activeGroupId);
  const activeSegmentId = useIoTStore((s) => s.activeSegmentId);
  const isDragging = !!activeGroupId || !!activeSegmentId;

  // Set the top scroll coordinates
  const scrollToTop = () => {
    const scrollContainer = document.getElementById("dashboard-workspace-scroll");

    if (scrollContainer) {
      scrollContainer.scrollTo({
        top: 0,
        behavior: reduceMotion ? "auto" : "smooth",
      });
    }

    window.scrollTo({
      top: 0,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  };

  useEffect(() => {
    let rafId: number | null = null;
    const scrollContainer = document.getElementById("dashboard-workspace-scroll");

    const checkScroll = () => {
      rafId = null;
      const scrollTop = scrollContainer ? scrollContainer.scrollTop : window.scrollY;
      const shouldShow = scrollTop > 300;
      setIsVisible((prev) => (prev === shouldShow ? prev : shouldShow));
    };

    const toggleVisibility = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(checkScroll);
    };

    window.addEventListener("scroll", toggleVisibility, { passive: true });
    scrollContainer?.addEventListener("scroll", toggleVisibility, { passive: true });

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", toggleVisibility);
      scrollContainer?.removeEventListener("scroll", toggleVisibility);
    };
  }, []);

  return (
    <AnimatePresence initial={false}>
      {isVisible && !isDragging && (
        <m.div
          key="scroll-to-top"
          initial={reduceMotion ? false : { opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={
            reduceMotion
              ? { opacity: 0, transition: { duration: 0 } }
              : {
                  opacity: 0,
                  scale: 0.96,
                  y: 12,
                  transition: { duration: EXIT_DURATION.standard, ease: EASE_OUT },
                }
          }
          transition={
            reduceMotion ? { duration: 0 } : { duration: DURATION.standard, ease: EASE_OUT }
          }
          className="fixed bottom-[var(--workspace-dock-clearance)] left-[max(1rem,env(safe-area-inset-left,0px))] rtl:left-auto rtl:right-[max(1rem,env(safe-area-inset-right,0px))] z-30 md:bottom-6 md:left-[max(1.5rem,env(safe-area-inset-left,0px))] md:rtl:left-auto md:rtl:right-[max(1.5rem,env(safe-area-inset-right,0px))] md:z-50"
        >
          <PresenceGate>
            {({ gate }) => (
              <div inert={gate.inert} style={gate.style}>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <m.button
                        type="button"
                        whileTap={
                          reduceMotion ? undefined : { scale: 0.96, transition: SPRING_PRESS }
                        }
                        onClick={scrollToTop}
                        className="inline-flex size-11 min-h-11 min-w-11 items-center justify-center rounded-xl border border-border-color bg-card-hover-bg text-text-secondary hover:text-text-primary hover:bg-accent transition-[background-color,color,border-color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-ring group"
                        aria-label="بازگشت به بالا"
                      >
                        <ArrowUp
                          strokeWidth={1.5}
                          className="size-5 group-hover:-translate-y-0.5 transition-transform duration-150 ease-[var(--ease-out)] motion-reduce:transform-none motion-reduce:transition-none"
                        />
                      </m.button>
                    }
                  />
                  <TooltipContent>بازگشت به بالا</TooltipContent>
                </Tooltip>
              </div>
            )}
          </PresenceGate>
        </m.div>
      )}
    </AnimatePresence>
  );
}
