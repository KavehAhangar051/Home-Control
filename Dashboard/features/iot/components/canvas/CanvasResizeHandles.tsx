"use client";

import type React from "react";
import type { CanvasResizeDirection } from "./canvasTypes";

interface CanvasResizeHandlesProps {
  nodeId: string;
  kind: "group" | "segment";
  ariaLabel: string;
  isSelected: boolean;
  cornerRadiusClass?: string;
  onStartResize: (
    nodeId: string,
    kind: "group" | "segment",
    direction: CanvasResizeDirection,
    e: React.PointerEvent<HTMLElement>,
  ) => void;
}

/**
 * Shared touch- and mouse-friendly RTL corner & bottom-edge resize handles
 * for canvas group and segment nodes.
 */
export default function CanvasResizeHandles({
  nodeId,
  kind,
  ariaLabel,
  isSelected,
  cornerRadiusClass = "size-3.5 rounded-bl-[10px]",
  onStartResize,
}: CanvasResizeHandlesProps) {
  return (
    <>
      <button
        type="button"
        tabIndex={-1}
        data-canvas-resize="true"
        aria-label={ariaLabel}
        onPointerDown={(e) => {
          if (e.button === 0) onStartResize(nodeId, kind, "sw", e);
        }}
        style={{ touchAction: "none" }}
        className="group/resize absolute bottom-0 left-0 z-30 size-9 cursor-nesw-resize after:absolute after:-inset-1 after:content-['']"
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-0.5 left-0.5 border-b-2 border-l-2 transition-colors ${cornerRadiusClass} ${
            isSelected ? "border-accent3" : "border-text-muted/45 group-hover/resize:border-accent3"
          }`}
        />
      </button>

      <div
        data-canvas-resize="true"
        onPointerDown={(e) => {
          if (e.button === 0) onStartResize(nodeId, kind, "se", e);
        }}
        style={{ touchAction: "none" }}
        className="absolute right-0 bottom-0 z-30 size-9 cursor-nwse-resize after:absolute after:-inset-1 after:content-['']"
      />

      <div
        data-canvas-resize="true"
        onPointerDown={(e) => {
          if (e.button === 0) onStartResize(nodeId, kind, "s", e);
        }}
        style={{ touchAction: "none" }}
        className="absolute inset-x-9 bottom-0 z-20 h-5 cursor-ns-resize before:absolute before:inset-x-0 before:-bottom-2 before:h-9 before:content-[''] sm:h-3"
      />
    </>
  );
}
