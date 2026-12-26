/**
 * @file components/motion/action-swap-types.ts
 * @description Type definitions for ActionSwap motion components.
 */

import type { ReactNode } from "react";

export type ActionSwapAnimation = "blur" | "roll" | "cascade";

export interface ActionSwapIconProps {
  value: string;
  children: ReactNode;
  animation?: ActionSwapAnimation;
  className?: string;
}
