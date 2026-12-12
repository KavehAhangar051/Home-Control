"use client";

/**
 * @file components/motion/dock.tsx
 * @description Floating dock toolbar with a shared-layout gliding active pill and grouped separators.
 * Adapted from beui.dev Dock for Motion LazyMotion (`m.*`), RTL, and dashboard semantic tokens.
 */

import { m } from "motion/react";
import {
  type CSSProperties,
  createContext,
  type PointerEvent,
  type ReactNode,
  useContext,
  useId,
} from "react";
import { SPRING_LAYOUT } from "@/lib/ease";
import { cn } from "@/lib/utils";
import { useDashboardReducedMotion } from "./use-dashboard-reduced-motion";

type DockContextValue = {
  size: number;
  pillLayoutId: string;
};

const DockContext = createContext<DockContextValue | null>(null);

export interface DockItemProps {
  children: ReactNode;
  className?: string;
  /** When set, the item renders as a <button>. Omit when children carry their own link or button. */
  onClick?: () => void;
  onPointerDown?: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerUp?: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerCancel?: (event: PointerEvent<HTMLButtonElement>) => void;
  onContextMenu?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  active?: boolean;
  "aria-label"?: string;
  touchAction?: "none" | "manipulation";
}

/**
 * Individual interactive or wrapped item inside a Dock.
 */
export function DockItem({
  children,
  className,
  onClick,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
  onContextMenu,
  active,
  touchAction,
  ...rest
}: DockItemProps) {
  const dock = useContext(DockContext);
  const fallbackPillId = useId();
  const reduce = useDashboardReducedMotion();
  const size = dock?.size ?? 44;
  const pillLayoutId = dock?.pillLayoutId ?? `dock-pill-${fallbackPillId}`;

  const pill = active ? (
    <m.span
      layoutId={pillLayoutId}
      transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
      style={{ backfaceVisibility: "hidden" }}
      className="absolute inset-0.5 -z-10 rounded-[18px] bg-sidebar-hover"
    />
  ) : null;

  const sharedStyle: CSSProperties = {
    width: size,
    height: size,
  };

  if (touchAction) sharedStyle.touchAction = touchAction;

  const sharedClass = cn(
    "relative isolate flex shrink-0 items-center justify-center rounded-[18px] text-text-secondary",
    reduce ? "transition-none" : "transition-colors duration-150",
    active ? "text-text-primary" : "hover:text-text-primary",
    className,
  );

  const isButton = Boolean(onClick || onPointerDown || onPointerUp);

  if (isButton) {
    return (
      <button
        type="button"
        onClick={onClick}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onContextMenu={onContextMenu}
        aria-label={rest["aria-label"]}
        aria-pressed={active}
        style={sharedStyle}
        className={cn(
          "cursor-pointer select-none border-0 bg-transparent p-0 outline-none",
          "focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-main",
          sharedClass,
        )}
      >
        {pill}
        {children}
      </button>
    );
  }

  // Children carry their own link or button (and its accessible name).
  return (
    <div style={sharedStyle} className={sharedClass}>
      {pill}
      {children}
    </div>
  );
}

/**
 * Subtle vertical hairline separating action groups inside a Dock.
 */
export function DockSeparator({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("mx-0.5 h-5 w-px shrink-0 self-center bg-border-color", className)}
    />
  );
}
