"use client";

import { m } from "motion/react";
import { SPRING_LAYOUT } from "@/lib/ease";
import { cn } from "@/lib/utils";

export const MENU_ITEM_CLASS =
  "relative isolate flex w-full select-none items-center rounded-lg px-3 py-2 text-start text-xs font-medium outline-none";

export interface MenuItemHighlightProps {
  layoutId: string;
  reduce: boolean;
  instant?: boolean;
}

export function MenuItemHighlight({ layoutId, reduce, instant = false }: MenuItemHighlightProps) {
  return (
    <m.span
      aria-hidden="true"
      layoutId={layoutId}
      className={cn("absolute inset-0 -z-10 rounded-lg bg-sidebar-hover")}
      transition={reduce || instant ? { duration: 0 } : SPRING_LAYOUT}
    />
  );
}
