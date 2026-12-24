"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Globe,
  Network,
  SlidersHorizontal,
  X,
} from "@/components/ui/dashboard-direct-icons";
import type { Segment, SegmentRule } from "@/features/iot";
import { getSegmentIcon, isAnalogInputSegment } from "@/features/iot";
import {
  buildGlobalConnectionsMatrix,
  type GlobalMatrixEdge,
  summarizeSegmentRule,
} from "./conditionCircuitModel";

interface ConditionNetworkMatrixProps {
  inputSegments: readonly Segment[];
  allSegments: readonly Segment[];
  draftRules: Record<string, SegmentRule>;
  dirtySegmentIds: ReadonlySet<string>;
  onOpenInputCircuit: (segmentId: string) => void;
}

interface MeasuredEdgeCoords {
  edge: GlobalMatrixEdge;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function ConditionNetworkMatrix({
  inputSegments,
  allSegments,
  draftRules,
  dirtySegmentIds,
  onOpenInputCircuit,
}: ConditionNetworkMatrixProps) {
  const [focusedInputId, setFocusedInputId] = useState<string | null>(null);
  const [focusedOutputKey, setFocusedOutputKey] = useState<string | null>(null);
  const [onlyConnectedOutputs, setOnlyConnectedOutputs] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const outputRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [wireCoords, setWireCoords] = useState<MeasuredEdgeCoords[]>([]);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 800,
    height: 400,
  });

  const matrix = useMemo(
    () => buildGlobalConnectionsMatrix(inputSegments, allSegments, draftRules),
    [allSegments, draftRules, inputSegments],
  );

  const visibleOutputs = useMemo(() => {
    if (!onlyConnectedOutputs) return matrix.outputs;
    return matrix.outputs.filter((out) => out.incomingCount > 0);
  }, [matrix.outputs, onlyConnectedOutputs]);

  const visibleOutputSet = useMemo(
    () => new Set(visibleOutputs.map((o) => o.key)),
    [visibleOutputs],
  );

  const visibleEdges = useMemo(
    () =>
      matrix.edges.filter((edge) => {
        if (!visibleOutputSet.has(edge.targetKey)) return false;
        if (focusedInputId && edge.inputSegmentId !== focusedInputId) return false;
        if (focusedOutputKey && edge.targetKey !== focusedOutputKey) return false;
        return true;
      }),
    [focusedInputId, focusedOutputKey, matrix.edges, visibleOutputSet],
  );

  const measureWires = useCallback(() => {
    const root = containerRef.current;
    if (!root) return;

    const rootRect = root.getBoundingClientRect();
    const nextCoords: MeasuredEdgeCoords[] = [];

    for (const edge of visibleEdges) {
      const inEl = inputRefs.current.get(edge.inputSegmentId);
      const outEl = outputRefs.current.get(edge.targetKey);
      if (!inEl || !outEl) continue;

      const inRect = inEl.getBoundingClientRect();
      const outRect = outEl.getBoundingClientRect();

      const x1 =
        inRect.left > outRect.right ? inRect.left - rootRect.left : inRect.right - rootRect.left;
      const y1 = inRect.top - rootRect.top + inRect.height / 2;
      const x2 =
        inRect.left > outRect.right ? outRect.right - rootRect.left : outRect.left - rootRect.left;
      const y2 = outRect.top - rootRect.top + outRect.height / 2;

      nextCoords.push({ edge, x1, y1, x2, y2 });
    }

    setCanvasSize({ width: rootRect.width, height: rootRect.height });
    setWireCoords(nextCoords);
  }, [visibleEdges]);

  useEffect(() => {
    const raf = window.requestAnimationFrame(measureWires);
    const root = containerRef.current;
    if (!root || typeof ResizeObserver === "undefined") {
      return () => window.cancelAnimationFrame(raf);
    }

    const observer = new ResizeObserver(() => {
      measureWires();
    });
    observer.observe(root);

    return () => {
      window.cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [measureWires]);

  const connectedInputIds = useMemo(
    () => new Set(visibleEdges.map((e) => e.inputSegmentId)),
    [visibleEdges],
  );
  const connectedOutputKeys = useMemo(
    () => new Set(visibleEdges.map((e) => e.targetKey)),
    [visibleEdges],
  );

  // Narrow layouts cannot draw the wires, so each input lists its outputs as chips.
  const outputsByInput = useMemo(() => {
    const outputByKey = new Map(matrix.outputs.map((output) => [output.key, output]));
    const byInput = new Map<string, Array<{ key: string; title: string }>>();

    for (const edge of matrix.edges) {
      const output = outputByKey.get(edge.targetKey);

      if (!output) continue;

      const list = byInput.get(edge.inputSegmentId) ?? [];

      if (!list.some((entry) => entry.key === output.key)) {
        list.push({ key: output.key, title: output.title });
      }

      byInput.set(edge.inputSegmentId, list);
    }

    return byInput;
  }, [matrix]);

  return (
    <div className="@container/matrix space-y-3 rounded-xl border border-border-color bg-card-bg-solid p-3 @min-[680px]/matrix:p-4">
      <div className="flex flex-col gap-2 border-b border-border-color pb-3 @min-[680px]/matrix:flex-row @min-[680px]/matrix:items-center @min-[680px]/matrix:justify-between">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Network className="size-4 text-accent3" aria-hidden="true" />
            <h3 className="heading-group text-balance text-text-primary">نقشهٔ سراسری اتصال‌ها</h3>
          </div>
          <p className="text-xs leading-relaxed text-pretty text-text-secondary">
            روی یک ورودی یا خروجی بزنید تا فقط مسیرهای همان ورودی بمانند. برای ویرایش، «مدار» را باز
            کنید.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={onlyConnectedOutputs}
            onClick={() => setOnlyConnectedOutputs((prev) => !prev)}
            className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors @min-[680px]/matrix:min-h-9 @min-[680px]/matrix:py-1 ${
              onlyConnectedOutputs
                ? "border-accent3 bg-accent3/15 text-accent3"
                : "border-border-color bg-bg-primary text-text-secondary hover:text-text-primary"
            }`}
          >
            <SlidersHorizontal className="size-3.5" aria-hidden="true" />
            <span>فقط خروجی‌های متصل</span>
          </button>

          {(focusedInputId || focusedOutputKey) && (
            <button
              type="button"
              onClick={() => {
                setFocusedInputId(null);
                setFocusedOutputKey(null);
              }}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-lg border border-border-color bg-bg-primary px-2.5 text-xs font-semibold text-text-primary hover:border-accent3 @min-[680px]/matrix:min-h-9 @min-[680px]/matrix:py-1"
            >
              <X className="size-3.5" aria-hidden="true" />
              <span>نمایش همه سیم‌ها</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-secondary">
        <span>
          <strong className="font-mono tabular-nums text-text-primary">
            {inputSegments.length}
          </strong>{" "}
          ورودی
        </span>
        <span aria-hidden="true">·</span>
        <span>
          <strong className="font-mono tabular-nums text-text-primary">
            {visibleOutputs.length}
          </strong>{" "}
          خروجی
        </span>
        <span aria-hidden="true">·</span>
        <span>
          <strong className="font-mono tabular-nums text-accent3">{visibleEdges.length}</strong>{" "}
          اتصال فعال
        </span>
      </div>

      <div ref={containerRef} className="relative min-h-[280px]">
        <svg
          aria-hidden="true"
          width={canvasSize.width}
          height={canvasSize.height}
          className="pointer-events-none absolute inset-0 hidden @min-[680px]/matrix:block"
        >
          {wireCoords.map(({ edge, x1, y1, x2, y2 }) => {
            const dx = Math.abs(x2 - x1) * 0.45;
            const c1x = x1 > x2 ? x1 - dx : x1 + dx;
            const c2x = x1 > x2 ? x2 + dx : x2 - dx;
            const isHighlighted =
              focusedInputId === edge.inputSegmentId || focusedOutputKey === edge.targetKey;
            const strokeColor = edge.isAnalog ? "var(--warning)" : "var(--accent3)";

            return (
              <g key={edge.id}>
                <path
                  d={`M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}`}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={isHighlighted ? 2.5 : 1.75}
                  strokeOpacity={isHighlighted ? 0.95 : 0.45}
                  strokeDasharray={edge.requiresWorker ? "5 4" : undefined}
                />
                <circle cx={x1} cy={y1} r={3.5} fill={strokeColor} />
                <circle cx={x2} cy={y2} r={3.5} fill={strokeColor} />
              </g>
            );
          })}
        </svg>

        <div className="relative z-10 grid grid-cols-1 gap-3 @min-[680px]/matrix:grid-cols-[minmax(0,1fr)_120px_minmax(0,1fr)] @min-[980px]/matrix:grid-cols-[minmax(0,1fr)_180px_minmax(0,1fr)] @min-[680px]/matrix:gap-4">
          <div className="space-y-1.5">
            <div className="heading-eyebrow font-bold">بلوک‌های ورودی (AI / DI)</div>
            <div className="space-y-1.5">
              {inputSegments.map((seg) => {
                const effectiveRule = draftRules[seg.id] ?? seg.rule;
                const summary = summarizeSegmentRule(seg, effectiveRule);
                const IconComp = getSegmentIcon(seg.icon);
                const isFocused = focusedInputId === seg.id;
                const hasEdge = connectedInputIds.has(seg.id);
                const isDimmed =
                  Boolean(focusedInputId || focusedOutputKey) && !isFocused && !hasEdge;
                const isDirty = dirtySegmentIds.has(seg.id);
                const linkedOutputs = outputsByInput.get(seg.id) ?? [];

                return (
                  <div
                    key={seg.id}
                    className={`flex min-h-12 flex-col gap-1.5 rounded-xl border bg-bg-primary/65 p-2 transition-opacity @min-[680px]/matrix:min-h-0 @min-[680px]/matrix:gap-0 ${
                      isFocused ? "border-accent3 ring-1 ring-accent3/40" : "border-border-color/70"
                    } ${isDimmed ? "opacity-45" : "opacity-100"}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        ref={(el) => {
                          if (el) inputRefs.current.set(seg.id, el);
                          else inputRefs.current.delete(seg.id);
                        }}
                        type="button"
                        onClick={() =>
                          setFocusedInputId((prev) => (prev === seg.id ? null : seg.id))
                        }
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-start"
                      >
                        <span
                          className={`grid size-7 shrink-0 place-items-center rounded-lg ${
                            isAnalogInputSegment(seg)
                              ? "bg-warning/15 text-warning"
                              : "bg-accent3/15 text-accent3"
                          }`}
                        >
                          <IconComp className="size-3.5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-bold text-text-primary">
                              {seg.title}
                            </span>
                            {isDirty && (
                              <span
                                className="size-1.5 shrink-0 rounded-full bg-warning"
                                title="ویرایش‌شده"
                              />
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
                            <span dir="ltr" className="font-mono tabular-nums">
                              GPIO {seg.pin}
                            </span>
                            <span>·</span>
                            <span>
                              {summary.hasRules ? `${summary.totalOutputs} اتصال` : "بدون شرط"}
                            </span>
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenInputCircuit(seg.id)}
                        title={`باز کردن مدار ${seg.title}`}
                        className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border-color bg-card-bg-solid px-2 text-[11px] font-semibold text-accent3 hover:border-accent3 hover:bg-accent3 hover:text-accent3-foreground @min-[680px]/matrix:min-h-8 @min-[680px]/matrix:py-1"
                      >
                        <span>مدار</span>
                        <ArrowRight className="size-3 rotate-180" aria-hidden="true" />
                      </button>
                    </div>

                    {linkedOutputs.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 ps-9 @min-[680px]/matrix:hidden">
                        <span className="text-[10px] font-semibold text-text-muted">به:</span>
                        {linkedOutputs.slice(0, 3).map((output) => (
                          <span
                            key={output.key}
                            className="max-w-32 truncate rounded-md border border-accent3/30 bg-accent3/10 px-1.5 py-0.5 text-[10px] font-semibold text-accent3"
                          >
                            {output.title}
                          </span>
                        ))}
                        {linkedOutputs.length > 3 && (
                          <span className="text-[10px] font-semibold text-text-muted">
                            +{linkedOutputs.length - 3}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="hidden @min-[680px]/matrix:block" aria-hidden="true" />

          <div className="space-y-1.5">
            <div className="heading-eyebrow font-bold">عملگرها و خروجی‌ها (Q / HTTP)</div>
            {visibleOutputs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border-color p-4 text-center text-xs text-text-muted">
                خروجی‌ای برای نمایش نیست.
              </div>
            ) : (
              <div className="space-y-1.5">
                {visibleOutputs.map((out, idx) => {
                  const isFocused = focusedOutputKey === out.key;
                  const hasEdge = connectedOutputKeys.has(out.key);
                  const isDimmed =
                    Boolean(focusedInputId || focusedOutputKey) && !isFocused && !hasEdge;

                  return (
                    <button
                      key={out.key}
                      ref={(el) => {
                        if (el) outputRefs.current.set(out.key, el);
                        else outputRefs.current.delete(out.key);
                      }}
                      type="button"
                      onClick={() =>
                        setFocusedOutputKey((prev) => (prev === out.key ? null : out.key))
                      }
                      className={`flex min-h-12 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border bg-bg-primary/65 p-2 text-start transition-opacity @min-[680px]/matrix:min-h-0 ${
                        isFocused
                          ? "border-accent3 ring-1 ring-accent3/40"
                          : "border-border-color/70 hover:border-accent3/50"
                      } ${isDimmed ? "opacity-45" : "opacity-100"}`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-card-bg-solid font-mono text-[11px] font-bold text-text-primary">
                          {out.isHttp ? (
                            <Globe className="size-3.5 text-accent3" aria-hidden="true" />
                          ) : (
                            `Q${idx + 1}`
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-text-primary">
                            {out.title}
                          </div>
                          <div className="text-[11px] text-text-muted">
                            {out.isHttp ? "سرویس ابری HTTP" : `GPIO ${out.pin}`}
                            {out.isAnalog ? " · دیمر/PWM" : ""}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`shrink-0 font-mono text-xs font-bold tabular-nums ${
                          out.incomingCount > 0 ? "text-accent3" : "text-text-muted"
                        }`}
                      >
                        {out.incomingCount} ورودی
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
