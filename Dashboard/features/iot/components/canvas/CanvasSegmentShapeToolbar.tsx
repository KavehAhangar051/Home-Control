"use client";

import {
  ArrowUpDown,
  Columns2,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Rows2,
  SlidersHorizontal,
  Square,
  X,
} from "@/components/ui/dashboard-direct-icons";
import React from "react";
import {
  type CanvasSegmentEdgeSide,
  type CanvasSegmentShapeConfig,
  cycleEdgeShape,
  type EdgeShapeKind,
  hasCustomEdgeShapes,
  invertSegmentEdges,
  isDefaultSegmentShapeConfig,
  MAX_SKEW_DEG,
  MAX_TAB_DEPTH_PX,
  MAX_TAB_OFFSET_RATIO,
  MAX_TAB_RATIO,
  MIN_SKEW_DEG,
  MIN_TAB_DEPTH_PX,
  MIN_TAB_OFFSET_RATIO,
  MIN_TAB_RATIO,
  ROTATION_ANGLE_PRESETS,
  SEGMENT_SHAPE_PRESETS,
} from "./canvasSegmentShape";

interface CanvasSegmentShapeToolbarProps {
  nodeId: string;
  segmentTitle: string;
  supportsOrientation: boolean;
  config: CanvasSegmentShapeConfig;
  defaultExpanded?: boolean;
  embedded?: boolean;
  onUpdate: (
    nodeId: string,
    updater: (prev: CanvasSegmentShapeConfig) => CanvasSegmentShapeConfig,
  ) => void;
  onReset: (nodeId: string) => void;
}

const EDGE_LABELS: Record<CanvasSegmentEdgeSide, string> = {
  top: "بالا",
  right: "راست",
  bottom: "پایین",
  left: "چپ",
};

const SHAPE_LABELS: Record<EdgeShapeKind, string> = {
  flat: "صاف",
  tab: "برآمدگی",
  notch: "تورفتگی",
};

function edgeButtonTone(kind: EdgeShapeKind): string {
  if (kind === "tab") {
    return "border-accent3 bg-accent3/20 text-accent3";
  }

  if (kind === "notch") {
    return "border-accent4 bg-accent4-transparent text-accent4";
  }

  return "border-border-color bg-secondary/70 text-text-muted hover:text-text-primary hover:border-border-color";
}

function EdgeKindIcon({ kind }: { kind: EdgeShapeKind }) {
  if (kind === "tab") return <Plus className="size-3" strokeWidth={2.5} aria-hidden="true" />;

  if (kind === "notch") return <Minus className="size-3" strokeWidth={2.5} aria-hidden="true" />;

  return <Square className="size-2.5" strokeWidth={2} aria-hidden="true" />;
}

/**
 * Compact floating shape inspector anchored beneath the selected unlocked segment.
 * Lets users configure interlocking edge tabs/notches, tab depth/width/offset,
 * vertical vs horizontal orientation, free rotation, and diagonal slant/skew.
 */
export const CanvasSegmentShapeToolbar = React.memo(function CanvasSegmentShapeToolbar({
  nodeId,
  segmentTitle,
  supportsOrientation,
  config,
  defaultExpanded = false,
  embedded = false,
  onUpdate,
  onReset,
}: CanvasSegmentShapeToolbarProps) {
  const [expanded, setExpanded] = React.useState(defaultExpanded);

  React.useEffect(() => {
    setExpanded(defaultExpanded);
  }, [defaultExpanded]);

  const customEdges = hasCustomEdgeShapes(config);
  const isDefault = isDefaultSegmentShapeConfig(config);
  const isVertical = config.orientation === "vertical";

  const counterTransform = React.useMemo(() => {
    const parts: string[] = [];

    if (Math.abs(config.skewYDeg) >= 0.01) parts.push(`skewY(${-config.skewYDeg}deg)`);

    if (Math.abs(config.skewXDeg) >= 0.01) parts.push(`skewX(${-config.skewXDeg}deg)`);

    if (Math.abs(config.rotationDeg) >= 0.01) parts.push(`rotate(${-config.rotationDeg}deg)`);

    return parts.length > 0 ? parts.join(" ") : undefined;
  }, [config.rotationDeg, config.skewXDeg, config.skewYDeg]);

  const handleCycleEdge = (side: CanvasSegmentEdgeSide) => {
    onUpdate(nodeId, (prev) => ({
      ...prev,
      edges: {
        ...prev.edges,
        [side]: cycleEdgeShape(prev.edges[side]),
      },
    }));
  };

  const handleToggleOrientation = () => {
    onUpdate(nodeId, (prev) => ({
      ...prev,
      orientation: prev.orientation === "vertical" ? "horizontal" : "vertical",
    }));
  };

  const handleInvertEdges = () => {
    onUpdate(nodeId, (prev) => ({
      ...prev,
      edges: invertSegmentEdges(prev.edges),
    }));
  };

  const depthInputId = React.useId();
  const ratioInputId = React.useId();
  const offsetInputId = React.useId();

  return (
    <div
      dir="rtl"
      role="toolbar"
      data-canvas-shape-toolbar="true"
      aria-label={`شخصی‌سازی شکل ${segmentTitle}`}
      onPointerDown={(e) => e.stopPropagation()}
      className={
        embedded
          ? "relative w-full"
          : "pointer-events-auto absolute top-full left-1/2 z-50 mt-2.5 -translate-x-1/2"
      }
    >
      <div
        style={
          embedded
            ? undefined
            : {
                transform: counterTransform,
                transformOrigin: "center top",
              }
        }
        className={
          embedded
            ? "flex w-full flex-col gap-2 rounded-xl border border-border-color bg-secondary/45 p-2 text-micro"
            : "flex flex-col gap-2 rounded-2xl border border-accent3/45 bg-card-bg-solid p-1.5 text-micro shadow-2xl"
        }
      >
        {/* Compact quick bar */}
        <div
          className={
            embedded
              ? "flex flex-wrap items-center gap-1"
              : "flex items-center gap-1 whitespace-nowrap"
          }
        >
          {(["top", "right", "bottom", "left"] as const).map((side) => {
            const kind = config.edges[side];

            return (
              <button
                key={side}
                type="button"
                onClick={() => handleCycleEdge(side)}
                aria-label={`لبه ${EDGE_LABELS[side]}: ${SHAPE_LABELS[kind]} (تغییر حالت)`}
                title={`${EDGE_LABELS[side]}: ${SHAPE_LABELS[kind]}`}
                className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border px-1.5 text-nano font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${edgeButtonTone(kind)}`}
              >
                <EdgeKindIcon kind={kind} />
                <span>{EDGE_LABELS[side]}</span>
              </button>
            );
          })}

          {supportsOrientation && (
            <button
              type="button"
              onClick={handleToggleOrientation}
              aria-pressed={isVertical}
              aria-label={`تغییر جهت کنترل ${segmentTitle} به ${isVertical ? "افقی" : "عمودی"}`}
              title={isVertical ? "حالت عمودی (تغییر به افقی)" : "حالت افقی (تغییر به عمودی)"}
              className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border px-2 text-nano font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
                isVertical
                  ? "border-accent3 bg-accent3 text-accent3-foreground"
                  : "border-border-color bg-secondary/70 text-text-secondary hover:text-text-primary"
              }`}
            >
              {isVertical ? (
                <Columns2 className="size-3.5" aria-hidden="true" />
              ) : (
                <Rows2 className="size-3.5" aria-hidden="true" />
              )}
              <span>{isVertical ? "عمودی" : "افقی"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            aria-label={expanded ? "بستن تنظیمات پیشرفته شکل" : "باز کردن تنظیمات پیشرفته شکل"}
            title="تنظیمات عمق، زاویه و مورب"
            className={`inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
              expanded
                ? "border-accent3 bg-accent3/20 text-accent3"
                : "border-border-color bg-secondary/70 text-text-secondary hover:text-text-primary"
            }`}
          >
            {expanded ? (
              <X className="size-3.5" aria-hidden="true" />
            ) : (
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
            )}
          </button>

          {!isDefault && (
            <button
              type="button"
              onClick={() => onReset(nodeId)}
              aria-label={`بازنشانی شکل ${segmentTitle}`}
              title="بازنشانی شکل و زاویه"
              className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-secondary/70 text-text-muted transition-colors hover:border-destructive/60 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Expanded shape, angle & slant controls */}
        {expanded && (
          <div
            className={`flex ${embedded ? "w-full" : "w-[276px]"} flex-col gap-2.5 border-t border-border-color/70 px-1 pt-2 pb-1`}
          >
            {/* Quick interlocking & geometric presets */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-nano font-semibold text-text-muted">الگوهای آماده</span>
                {customEdges && (
                  <button
                    type="button"
                    onClick={handleInvertEdges}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-accent4/40 bg-accent4-transparent px-1.5 py-0.5 text-nano font-semibold text-accent4 hover:opacity-90"
                  >
                    <ArrowUpDown className="size-3" aria-hidden="true" />
                    <span>معکوس مکمل</span>
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                {SEGMENT_SHAPE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onUpdate(nodeId, (prev) => ({ ...prev, ...preset.patch }))}
                    className="cursor-pointer rounded-md border border-border-color bg-secondary/80 px-2 py-1 text-nano font-semibold text-text-secondary transition-colors hover:border-accent3/60 hover:text-text-primary"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Tab / Notch geometry sliders */}
            {customEdges && (
              <div className="flex flex-col gap-1.5 rounded-xl border border-border-color/60 bg-secondary/35 p-2">
                <label
                  htmlFor={depthInputId}
                  className="flex items-center justify-between gap-2 text-nano font-medium text-text-secondary"
                >
                  <span>عمق برآمدگی</span>
                  <span
                    dir="ltr"
                    className="font-mono font-semibold text-text-primary tabular-nums"
                  >
                    {config.tabDepthPx}px
                  </span>
                </label>
                <input
                  id={depthInputId}
                  type="range"
                  aria-label="عمق برآمدگی و تورفتگی"
                  min={MIN_TAB_DEPTH_PX}
                  max={MAX_TAB_DEPTH_PX}
                  step={2}
                  value={config.tabDepthPx}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    onUpdate(nodeId, (prev) => ({ ...prev, tabDepthPx: next }));
                  }}
                  className="h-1.5 w-full cursor-pointer accent-[var(--accent3)]"
                />

                <label
                  htmlFor={ratioInputId}
                  className="mt-1 flex items-center justify-between gap-2 text-nano font-medium text-text-secondary"
                >
                  <span>پهنای لبه</span>
                  <span
                    dir="ltr"
                    className="font-mono font-semibold text-text-primary tabular-nums"
                  >
                    {Math.round(config.tabRatio * 100)}%
                  </span>
                </label>
                <input
                  id={ratioInputId}
                  type="range"
                  aria-label="پهنای برآمدگی و تورفتگی"
                  min={Math.round(MIN_TAB_RATIO * 100)}
                  max={Math.round(MAX_TAB_RATIO * 100)}
                  step={2}
                  value={Math.round(config.tabRatio * 100)}
                  onChange={(e) => {
                    const next = Number(e.target.value) / 100;
                    onUpdate(nodeId, (prev) => ({ ...prev, tabRatio: next }));
                  }}
                  className="h-1.5 w-full cursor-pointer accent-[var(--accent3)]"
                />

                <label
                  htmlFor={offsetInputId}
                  className="mt-1 flex items-center justify-between gap-2 text-nano font-medium text-text-secondary"
                >
                  <span>جابجایی روی لبه</span>
                  <span
                    dir="ltr"
                    className="font-mono font-semibold text-text-primary tabular-nums"
                  >
                    {Math.round(config.tabOffsetRatio * 100)}%
                  </span>
                </label>
                <input
                  id={offsetInputId}
                  type="range"
                  aria-label="جابجایی برآمدگی روی لبه"
                  min={Math.round(MIN_TAB_OFFSET_RATIO * 100)}
                  max={Math.round(MAX_TAB_OFFSET_RATIO * 100)}
                  step={5}
                  value={Math.round(config.tabOffsetRatio * 100)}
                  onChange={(e) => {
                    const next = Number(e.target.value) / 100;
                    onUpdate(nodeId, (prev) => ({ ...prev, tabOffsetRatio: next }));
                  }}
                  className="h-1.5 w-full cursor-pointer accent-[var(--accent3)]"
                />
              </div>
            )}

            {/* Rotation presets + slider */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-nano font-semibold text-text-muted">
                  <RefreshCw className="size-3" aria-hidden="true" />
                  <span>زاویه چرخش</span>
                </span>
                <span
                  dir="ltr"
                  className="font-mono text-nano font-bold text-text-primary tabular-nums"
                >
                  {Math.round(config.rotationDeg)}°
                </span>
              </div>
              <div className="flex items-center gap-1">
                {ROTATION_ANGLE_PRESETS.map((angle) => {
                  const active = Math.round(config.rotationDeg) === angle;

                  return (
                    <button
                      key={angle}
                      type="button"
                      dir="ltr"
                      onClick={() => onUpdate(nodeId, (prev) => ({ ...prev, rotationDeg: angle }))}
                      className={`flex-1 cursor-pointer rounded-md border py-1 font-mono text-nano font-semibold tabular-nums transition-colors ${
                        active
                          ? "border-accent3 bg-accent3 text-accent3-foreground"
                          : "border-border-color bg-secondary/75 text-text-secondary hover:text-text-primary"
                      }`}
                    >
                      {angle}°
                    </button>
                  );
                })}
              </div>
              <input
                type="range"
                aria-label="زاویه چرخش سگمنت"
                min={-180}
                max={180}
                step={1}
                value={Math.round(config.rotationDeg)}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  onUpdate(nodeId, (prev) => ({ ...prev, rotationDeg: next }));
                }}
                className="h-1.5 w-full cursor-pointer accent-[var(--accent3)]"
              />
            </div>

            {/* Diagonal slant / skew controls */}
            <div className="grid grid-cols-2 gap-2 border-t border-border-color/60 pt-2">
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-nano text-text-muted">
                  <span>شیب افقی</span>
                  <span
                    dir="ltr"
                    className="font-mono font-semibold text-text-primary tabular-nums"
                  >
                    {config.skewXDeg}°
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="شیب افقی سگمنت"
                  min={MIN_SKEW_DEG}
                  max={MAX_SKEW_DEG}
                  step={2}
                  value={config.skewXDeg}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    onUpdate(nodeId, (prev) => ({ ...prev, skewXDeg: next }));
                  }}
                  className="h-1.5 w-full cursor-pointer accent-[var(--accent4)]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-nano text-text-muted">
                  <span>شیب عمودی</span>
                  <span
                    dir="ltr"
                    className="font-mono font-semibold text-text-primary tabular-nums"
                  >
                    {config.skewYDeg}°
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="شیب عمودی سگمنت"
                  min={MIN_SKEW_DEG}
                  max={MAX_SKEW_DEG}
                  step={2}
                  value={config.skewYDeg}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    onUpdate(nodeId, (prev) => ({ ...prev, skewYDeg: next }));
                  }}
                  className="h-1.5 w-full cursor-pointer accent-[var(--accent4)]"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
