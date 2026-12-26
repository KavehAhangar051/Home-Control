"use client";

import { RefreshCw } from "@/components/ui/dashboard-direct-icons";
import React from "react";
import type { SegmentShapeSvgGeometry } from "./canvasSegmentShape";

interface CanvasSegmentShapeLayerProps {
  geometry: SegmentShapeSvgGeometry;
  clipPathId: string;
  isPinOn: boolean;
}

interface CanvasSegmentShapeStrokeLayerProps {
  geometry: SegmentShapeSvgGeometry;
  isPinOn: boolean;
  isSelected: boolean;
  isDragging: boolean;
}

/**
 * Renders the continuous SVG silhouette fill, active tint, and outer border stroke
 * when a segment has any non-flat edge protrusion (`tab`) or indentation (`notch`).
 */
export const CanvasSegmentShapeLayer = React.memo(function CanvasSegmentShapeLayer({
  geometry,
  clipPathId,
  isPinOn,
}: CanvasSegmentShapeLayerProps) {
  const { outsetPx, svgWidth, svgHeight, viewBox, path } = geometry;

  return (
    <svg
      aria-hidden="true"
      width={svgWidth}
      height={svgHeight}
      viewBox={viewBox}
      style={{
        left: -outsetPx,
        top: -outsetPx,
        width: svgWidth,
        height: svgHeight,
        overflow: "visible",
      }}
      className="pointer-events-none absolute z-0"
    >
      <defs>
        <clipPath id={clipPathId}>
          <path d={path} />
        </clipPath>
      </defs>

      {/* Solid card base silhouette */}
      <path d={path} fill="var(--card-bg-solid)" />

      {/* Active pin subtle accent tint across tabs & body */}
      {isPinOn && <path d={path} fill="var(--accent3-transparent)" />}
    </svg>
  );
});

/**
 * Renders the continuous outer border stroke above the clipped Card body
 * so flat edges, tabs, and notches keep an unbroken, sharp outline.
 */
export const CanvasSegmentShapeStrokeLayer = React.memo(function CanvasSegmentShapeStrokeLayer({
  geometry,
  isPinOn,
  isSelected,
  isDragging,
}: CanvasSegmentShapeStrokeLayerProps) {
  const strokeColor =
    isDragging || isSelected || isPinOn ? "var(--accent3)" : "var(--border-color)";
  const strokeWidth = isDragging || isSelected ? 2 : 1.25;
  const { outsetPx, svgWidth, svgHeight, viewBox, path } = geometry;

  return (
    <svg
      aria-hidden="true"
      width={svgWidth}
      height={svgHeight}
      viewBox={viewBox}
      style={{
        left: -outsetPx,
        top: -outsetPx,
        width: svgWidth,
        height: svgHeight,
        overflow: "visible",
      }}
      className="pointer-events-none absolute z-20"
    >
      <path
        d={path}
        fill="none"
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
    </svg>
  );
});

interface CanvasSegmentRotateHandleProps {
  nodeId: string;
  segmentTitle: string;
  rotationDeg: number;
  isRotating: boolean;
  onStartRotate: (nodeId: string, e: React.PointerEvent<HTMLElement>) => void;
}

/**
 * Floating top rotation stem & knob shown on the selected unlocked segment.
 * Hold Shift while dragging to snap in 15° steps.
 */
export const CanvasSegmentRotateHandle = React.memo(function CanvasSegmentRotateHandle({
  nodeId,
  segmentTitle,
  rotationDeg,
  isRotating,
  onStartRotate,
}: CanvasSegmentRotateHandleProps) {
  const displayDeg = Math.round(rotationDeg);

  return (
    <div
      data-canvas-rotate-control="true"
      className="pointer-events-none absolute inset-x-0 -top-11 z-50 flex flex-col items-center"
    >
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          data-canvas-rotate-handle="true"
          aria-label={`چرخش ${segmentTitle} (نگه داشتن Shift برای گام 15 درجه)`}
          title="چرخش آزاد (Shift: گام 15°)"
          onPointerDown={(e) => {
            if (e.button === 0) onStartRotate(nodeId, e);
          }}
          style={{ touchAction: "none" }}
          className={`pointer-events-auto flex size-7 cursor-grab items-center justify-center rounded-full border shadow-md transition-[background-color,border-color,color,transform] active:scale-95 active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
            isRotating
              ? "border-accent3 bg-accent3 text-accent3-foreground"
              : "border-accent3/70 bg-card-bg-solid text-accent3 hover:bg-accent3 hover:text-accent3-foreground"
          }`}
        >
          <RefreshCw className="size-3.5" strokeWidth={2.1} aria-hidden="true" />
        </button>

        <span
          data-canvas-rotate-badge="true"
          dir="ltr"
          className={`rounded-md border border-border-color bg-card-bg-solid/95 px-1.5 py-0.5 font-mono text-nano font-bold tabular-nums text-text-primary shadow-sm transition-opacity ${
            isRotating || displayDeg !== 0 ? "opacity-100" : "opacity-0"
          }`}
        >
          {displayDeg}°
        </span>
      </div>
      <span aria-hidden="true" className="h-4 w-0.5 bg-accent3/75" />
    </div>
  );
});
