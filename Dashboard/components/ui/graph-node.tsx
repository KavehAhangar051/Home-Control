import type { ComponentPropsWithRef } from "react";
import { cn } from "@/lib/utils";
import { GripHorizontal } from "./dashboard-direct-icons";

export function GraphNodeHeader({
  className,
  locked,
  active,
  ...props
}: ComponentPropsWithRef<"div"> & { locked?: boolean; active?: boolean }) {
  return (
    <div
      {...props}
      className={cn(
        "flex h-8 shrink-0 items-center justify-between gap-2 rounded-t-2xl border-b border-border-color/70 px-2.5",
        active ? "bg-success/12" : "bg-secondary/70",
        locked ? "cursor-default" : "md:cursor-grab md:active:cursor-grabbing",
        className,
      )}
    />
  );
}

export function GraphNodeDragHandle({
  locked,
  className,
  ...props
}: ComponentPropsWithRef<"span"> & { locked?: boolean }) {
  return (
    <span
      {...props}
      data-canvas-drag-handle={locked ? undefined : "true"}
      className={cn(
        "inline-flex size-6 shrink-0 items-center justify-center rounded-md text-text-muted",
        !locked && "cursor-grab active:cursor-grabbing [touch-action:none]",
        className,
      )}
    >
      <GripHorizontal className="size-3.5" aria-hidden="true" />
    </span>
  );
}

export function GraphNodePort({
  side,
  className,
  children,
  ...props
}: Omit<ComponentPropsWithRef<"button">, "type"> & { side: "in" | "out" }) {
  return (
    <button
      {...props}
      type="button"
      data-canvas-drag-handle="true"
      className={cn(
        "absolute z-30 flex -translate-y-1/2 cursor-crosshair items-center justify-center rounded-md border-2 transition-[transform,border-color,background-color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none can-hover:hover:scale-115 active:scale-95 pointer-coarse:before:absolute pointer-coarse:before:-inset-3 pointer-coarse:before:content-['']",
        side === "in" ? "-left-2.5" : "-right-2.5",
        className,
      )}
    >
      <span aria-hidden="true" className="size-1.5 rounded-[2px] bg-current" />
      {children}
    </button>
  );
}
