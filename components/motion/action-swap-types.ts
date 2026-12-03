/**
 * @file components/motion/action-swap-types.ts
 * @description Type definitions for ActionSwap motion components.
 */

import type { HTMLMotionProps } from "motion/react";
import type { ReactNode } from "react";

export type ActionSwapItem = {
  id: string;
  label: ReactNode;
  icon?: ReactNode;
  ariaLabel?: string;
};

export type ActionSwapButtonVariant = "primary" | "secondary" | "outline" | "ghost";

export type ActionSwapButtonSize = "sm" | "md" | "lg" | "icon";

export type ActionSwapAnimation = "blur" | "roll" | "cascade";

export interface ActionSwapIconProps {
  value: string;
  children: ReactNode;
  animation?: ActionSwapAnimation;
  className?: string;
}
