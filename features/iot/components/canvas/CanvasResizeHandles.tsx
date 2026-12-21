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

const TOUCH_NONE_STYLE: React.CSSProperties = { touchAction: "none" };

interface CornerHandleSpec {
  dir: "nw" | "ne" | "sw" | "se";
  labelSuffix: string;
  positionClass: string;
  cursorClass: string;
  tickClass: string;
}

const CORNER_HANDLES: readonly CornerHandleSpec[] = [
  {
    dir: "nw",
    labelSuffix: "بالا چپ",
    positionClass: "-top-1.5 -left-1.5",
    cursorClass: "cursor-nwse-resize",
    tickClass: "top-1.5 left-1.5 border-t-2 border-l-2 rounded-tl-[10px]",
  },
  {
    dir: "ne",
    labelSuffix: "بالا راست",
    positionClass: "-top-1.5 -right-1.5",
    cursorClass: "cursor-nesw-resize",
    tickClass: "top-1.5 right-1.5 border-t-2 border-r-2 rounded-tr-[10px]",
  },
  {
    dir: "sw",
    labelSuffix: "پایین چپ",
    positionClass: "-bottom-1.5 -left-1.5",
    cursorClass: "cursor-nesw-resize",
    tickClass: "bottom-1.5 left-1.5 border-b-2 border-l-2 rounded-bl-[10px]",
  },
  {
    dir: "se",
    labelSuffix: "پایین راست",
    positionClass: "-bottom-1.5 -right-1.5",
    cursorClass: "cursor-nwse-resize",
    tickClass: "bottom-1.5 right-1.5 border-b-2 border-r-2 rounded-br-[10px]",
  },
] as const;

interface EdgeHandleSpec {
  dir: "n" | "s" | "e" | "w";
  className: string;
}

const EDGE_HANDLES: readonly EdgeHandleSpec[] = [
  {
    dir: "n",
    className: "inset-x-6 -top-1.5 h-3 cursor-ns-resize",
  },
  {
    dir: "s",
    className: "inset-x-6 -bottom-1.5 h-3 cursor-ns-resize",
  },
  {
    dir: "e",
    className: "inset-y-6 -right-1.5 w-3 cursor-ew-resize",
  },
  {
    dir: "w",
    className: "inset-y-6 -left-1.5 w-3 cursor-ew-resize",
  },
] as const;

/**
 * Touch- and mouse-friendly 4-corner and 4-edge resize handles
 * for canvas group and segment nodes.
 */
export default function CanvasResizeHandles({
  nodeId,
  kind,
  ariaLabel,
  isSelected,
  cornerRadiusClass = "size-3.5",
  onStartResize,
}: CanvasResizeHandlesProps) {
  const tickColorClass = isSelected
    ? "border-accent3 opacity-100"
    : "border-text-muted/45 opacity-70 group-hover/resize:border-accent3 group-hover/resize:opacity-100";

  return (
    <>
      {CORNER_HANDLES.map((corner) => (
        <button
          key={corner.dir}
          type="button"
          tabIndex={-1}
          data-canvas-resize="true"
          data-canvas-resize-dir={corner.dir}
          aria-label={`${ariaLabel} (${corner.labelSuffix})`}
          onPointerDown={(e) => {
            if (e.button === 0) onStartResize(nodeId, kind, corner.dir, e);
          }}
          style={TOUCH_NONE_STYLE}
          className={`group/resize absolute z-40 size-6 ${corner.positionClass} ${corner.cursorClass} border-0 bg-transparent p-0 after:absolute after:-inset-1 after:content-['']`}
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute transition-[border-color,opacity] ${cornerRadiusClass} ${corner.tickClass} ${tickColorClass}`}
          />
        </button>
      ))}

      {EDGE_HANDLES.map((edge) => (
        <div
          key={edge.dir}
          data-canvas-resize="true"
          data-canvas-resize-dir={edge.dir}
          onPointerDown={(e) => {
            if (e.button === 0) onStartResize(nodeId, kind, edge.dir, e);
          }}
          style={TOUCH_NONE_STYLE}
          className={`absolute z-30 ${edge.className}`}
        />
      ))}
    </>
  );
}
