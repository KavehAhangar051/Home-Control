"use client";

/** Motion-animated icon transitions used by dashboard action controls. */
import { AnimatePresence, m } from "motion/react";
import { useDashboardReducedMotion } from "./use-dashboard-reduced-motion";
import { cn } from "@/lib/utils";
import type { ActionSwapIconProps } from "./action-swap-types";
import { type CoreAnimation, ICON_VARIANTS } from "./action-swap-variants";

export type { ActionSwapIconProps } from "./action-swap-types";

export function ActionSwapIcon({
  value,
  children,
  animation = "blur",
  className,
}: ActionSwapIconProps) {
  const reduce = useDashboardReducedMotion();
  const coreAnimation: CoreAnimation = animation === "cascade" ? "roll" : animation;

  return (
    <span
      className={cn("relative inline-grid shrink-0 place-items-center overflow-hidden", className)}
    >
      {/* Both states share this grid cell; popLayout would add unnecessary layout projection. */}
      <AnimatePresence mode="sync" initial={false}>
        <m.span
          key={`${animation}-${value}`}
          aria-hidden
          variants={ICON_VARIANTS[coreAnimation]}
          initial={reduce ? false : "initial"}
          animate={reduce ? { opacity: 1, scale: 1, y: 0 } : "animate"}
          {...(!reduce ? { exit: "exit" } : {})}
          className={cn("col-start-1 row-start-1 inline-flex items-center justify-center")}
        >
          {children}
        </m.span>
      </AnimatePresence>
    </span>
  );
}
