import type { ComponentPropsWithRef, CSSProperties } from "react";
import { cn } from "@/lib/utils";

type Viewport = { x: number; y: number; zoom: number };

export function GraphCanvas({ className, ...props }: ComponentPropsWithRef<"section">) {
  return (
    <section
      {...props}
      dir="ltr"
      className={cn("relative w-full flex-1 overflow-clip", className)}
      style={{ touchAction: "none", overscrollBehavior: "none" }}
    />
  );
}

export function GraphCanvasGrid({
  ref,
  className,
  style,
}: Pick<ComponentPropsWithRef<"div">, "ref" | "className"> & { style: CSSProperties }) {
  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={cn("pointer-events-none absolute z-0", className)}
      style={style}
    />
  );
}

export function GraphCanvasPlane({
  ref,
  viewport,
  children,
}: Pick<ComponentPropsWithRef<"div">, "ref" | "children"> & { viewport: Viewport }) {
  const { x, y, zoom } = viewport;
  return (
    <div
      ref={ref}
      className="pointer-events-none absolute top-0 left-0 size-0 overflow-visible"
      style={{
        transform: `translate3d(${x}px, ${y}px, 0) scale3d(${zoom}, ${zoom}, 1)`,
        transformOrigin: "0 0",
        willChange: "transform",
        backfaceVisibility: "hidden",
      }}
    >
      {children}
    </div>
  );
}
