"use client";

import { AnimatePresence, m } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Button } from "@/components/ui/button";
import { SlidersHorizontal, Trash2, X } from "@/components/ui/dashboard-direct-icons";
import type { Segment, SegmentRule } from "@/features/iot";
import { isAnalogInputSegment, isDigitalSensorInput, isReadOnlyInputSegment, useIoTStore } from "@/features/iot";
import { ANDROID_BACK_PRIORITY } from "@/lib/capacitor/androidBackNavigation";
import { useAndroidBackHandler } from "@/lib/capacitor/useAndroidBackButton";
import { DURATION, EASE_DRAWER, EASE_OUT, EXIT_DURATION } from "@/lib/ease";
import { PresenceGate } from "@/lib/presence-gate";
import {
  AnalogRangeInspectorPanel,
  DigitalStateInspectorPanel,
  OverviewInspectorPanel,
} from "./ConditionInspectorInputPanels";
import {
  EdgeInspectorPanel,
  GuardInspectorPanel,
  OutputInspectorPanel,
  TimerInspectorPanel,
} from "./ConditionInspectorNodePanels";
import { ConditionSegment } from "./ConditionSegment";
import type {
  ConditionFlowGraph,
  ConditionPaletteDragPayload,
  FlowNode,
  FlowSelection,
} from "./conditionFlowGraph";

interface ConditionBlockInspectorProps {
  isOpen?: boolean;
  embedded?: boolean;
  /** Narrow panels get a bottom sheet instead of a side drawer. */
  sheetMode?: boolean;
  onClose?: () => void;
  segment: Segment;
  rule: SegmentRule;
  flowGraph: ConditionFlowGraph;
  selection: FlowSelection;
  isDirty: boolean;
  onSelect: (next: FlowSelection) => void;
  onUpdateNodeData: (nodeId: string, updater: (node: FlowNode) => FlowNode["data"]) => void;
  onDeleteNode: (nodeId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
  onAddFlowNode: (payload: ConditionPaletteDragPayload) => void;
  onUpdateRule: (patch: Partial<SegmentRule>) => void;
  saving?: boolean;
  onSaveSegment: () => void;
  onDiscardSegment: () => void;
}

function resolveActiveStageIndex(
  selectedNode: FlowNode | undefined,
  hasSelectedEdge: boolean,
): number {
  if (hasSelectedEdge) return 3;

  switch (selectedNode?.kind) {
    case "digital_state":
    case "analog_range":
      return 1;
    case "timer":
    case "guard":
      return 2;
    case "output":
      return 3;
    default:
      return 0;
  }
}

export function ConditionBlockInspector({
  isOpen = true,
  embedded = true,
  sheetMode = false,
  onClose,
  segment,
  rule,
  flowGraph,
  selection,
  isDirty,
  onSelect,
  onUpdateNodeData,
  onDeleteNode,
  onDeleteEdge,
  onAddFlowNode,
  onUpdateRule,
  saving = false,
  onSaveSegment,
  onDiscardSegment,
}: ConditionBlockInspectorProps) {
  const [showRuleFields, setShowRuleFields] = useState(false);
  const reduceMotion = useDashboardReducedMotion();
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const shouldAnimateMotion = animationsEnabled && !reduceMotion;
  const segments = useIoTStore((s) => s.segments);
  const pinsPwmResolution = useIoTStore((s) => s.pinsPwmResolution);
  const liveAnalogValue = useIoTStore((s) => s.pinsAnalogValue[segment.pin]);

  useAndroidBackHandler(
    ANDROID_BACK_PRIORITY.DRAWER,
    !embedded && isOpen && Boolean(onClose),
    () => {
      onClose?.();

      return true;
    },
  );

  const isAnalog = isAnalogInputSegment(segment);
  const isSensor = !isAnalog && isDigitalSensorInput(segment.type, segment.digitalInputSource);

  const outputSegments = segments.filter(
    (s) =>
      s.type !== "placeholder" &&
      !isReadOnlyInputSegment(s) &&
      s.pin.trim().length > 0 &&
      s.pin.trim() !== segment.pin.trim(),
  );

  const selectedNode =
    selection.kind === "node" ? flowGraph.nodes.find((n) => n.id === selection.nodeId) : undefined;

  const selectedEdge =
    selection.kind === "edge" ? flowGraph.edges.find((e) => e.id === selection.edgeId) : undefined;

  const handleBackToInput = () => onSelect({ kind: "node", nodeId: "input-root" });

  const renderInspectorBody = () => {
    if (selectedEdge) {
      return (
        <EdgeInspectorPanel
          edge={selectedEdge}
          flowGraph={flowGraph}
          segment={segment}
          segments={segments}
          pinsPwmResolution={pinsPwmResolution}
          onBack={handleBackToInput}
          onDeleteEdge={onDeleteEdge}
        />
      );
    }

    switch (selectedNode?.kind) {
      case "digital_state":
        return (
          <DigitalStateInspectorPanel
            node={selectedNode}
            flowGraph={flowGraph}
            isSensor={isSensor}
            onBack={handleBackToInput}
            onUpdateNodeData={onUpdateNodeData}
            onDeleteNode={onDeleteNode}
          />
        );
      case "analog_range":
        return (
          <AnalogRangeInspectorPanel
            node={selectedNode}
            segment={segment}
            pinsPwmResolution={pinsPwmResolution}
            liveAnalogValue={liveAnalogValue}
            reduceMotion={reduceMotion}
            onBack={handleBackToInput}
            onUpdateNodeData={onUpdateNodeData}
            onDeleteNode={onDeleteNode}
          />
        );
      case "timer":
        return (
          <TimerInspectorPanel
            node={selectedNode}
            onBack={handleBackToInput}
            onUpdateNodeData={onUpdateNodeData}
            onDeleteNode={onDeleteNode}
          />
        );
      case "guard":
        return (
          <GuardInspectorPanel
            node={selectedNode}
            segment={segment}
            segments={segments}
            onBack={handleBackToInput}
            onUpdateNodeData={onUpdateNodeData}
            onDeleteNode={onDeleteNode}
          />
        );
      case "output":
        return (
          <OutputInspectorPanel
            node={selectedNode}
            flowGraph={flowGraph}
            segments={segments}
            outputSegments={outputSegments}
            pinsPwmResolution={pinsPwmResolution}
            onBack={handleBackToInput}
            onUpdateNodeData={onUpdateNodeData}
            onDeleteNode={onDeleteNode}
          />
        );
      default:
        return (
          <OverviewInspectorPanel
            segment={segment}
            rule={rule}
            flowGraph={flowGraph}
            outputSegments={outputSegments}
            pinsPwmResolution={pinsPwmResolution}
            liveAnalogValue={liveAnalogValue}
            onAddFlowNode={onAddFlowNode}
          />
        );
    }
  };

  const activeStageIndex = resolveActiveStageIndex(selectedNode, Boolean(selectedEdge));

  const stageLabels = isAnalog
    ? (["ورودی", "بازه", "تایمر/شرط", "خروجی"] as const)
    : (["ورودی", "حالت", "تایمر/شرط", "خروجی"] as const);

  const asideRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen || embedded) return;

    const timer = window.setTimeout(() => asideRef.current?.focus(), 0);

    return () => window.clearTimeout(timer);
  }, [isOpen, embedded]);

  const inspectorInner = (
    <>
      <div className="shrink-0 space-y-2 border-b border-border-color px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <SlidersHorizontal className="size-4 shrink-0 text-accent3" aria-hidden="true" />
            <h3 className="heading-group min-w-0 truncate text-text-primary">
              {showRuleFields ? "تنظیمات کامل قاعده" : "تنظیمات گره"}
            </h3>
            {isDirty && (
              <span className="shrink-0 text-xs font-bold text-warning">· ذخیره‌نشده</span>
            )}
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن پنل تنظیمات گره"
              className="touch-target inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-secondary hover:text-text-primary md:min-h-0 md:min-w-0 md:size-8"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <Button
          size="sm"
          variant="outline"
          type="button"
          aria-pressed={showRuleFields}
          onClick={() => setShowRuleFields((value) => !value)}
        >
          {showRuleFields ? "بازگشت به تنظیمات گره" : "تنظیمات کامل قاعده"}
        </Button>

        {/* 4-Stage Pipeline Indicator */}
        {!showRuleFields && (
          <div className="grid grid-cols-4 gap-1 rounded-lg border border-border-color bg-bg-main p-0.5 text-xs font-semibold">
            {stageLabels.map((label, idx) => {
              const isCurrent = activeStageIndex === idx;
              const isPast = idx < activeStageIndex;

              let stageClassName = "text-text-muted";

              if (isCurrent) {
                stageClassName = "bg-accent3 text-accent3-foreground shadow-2xs";
              } else if (isPast) {
                stageClassName = "text-accent3 hover:bg-card-bg-solid";
              }

              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    if (idx === 0) onSelect({ kind: "node", nodeId: "input-root" });
                  }}
                  className={`cursor-pointer truncate rounded-md px-1 py-1 text-center transition-colors ${stageClassName}`}
                >
                  {idx + 1}. {label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div
        data-canvas-scroll-area="true"
        className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-3"
      >
        {showRuleFields ? (
          <ConditionSegment
            segment={segment}
            rule={rule}
            updateLocalRule={(type, actions) =>
              onUpdateRule({ [type === "high" ? "highActions" : "lowActions"]: actions })
            }
            updateAnalogRanges={(ranges) => onUpdateRule({ analogRanges: ranges })}
          />
        ) : (
          renderInspectorBody()
        )}
      </div>

      <div
        className={`flex shrink-0 flex-wrap items-center gap-2 border-t border-border-color bg-bg-main/70 p-2.5 ${
          embedded || sheetMode
            ? "pb-[max(0.625rem,env(safe-area-inset-bottom,0px))]"
            : "pb-[var(--workspace-dock-clearance)] md:pb-2.5"
        }`}
      >
        <Button
          type="button"
          variant="accent"
          size="sm"
          disabled={saving}
          onClick={onSaveSegment}
          className="min-h-10 flex-1 rounded-xl px-3 text-xs font-bold"
        >
          {saving ? "در حال ثبت…" : "ثبت قاعده"}
        </Button>
        {isDirty && (
          <button
            type="button"
            aria-label="لغو تغییرات این ورودی"
            disabled={saving}
            onClick={onDiscardSegment}
            className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-1 rounded-xl border border-border-color bg-card-bg-solid px-2.5 text-xs font-semibold text-text-secondary hover:border-destructive/50 hover:text-destructive"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            <span>بازگردانی</span>
          </button>
        )}
      </div>
    </>
  );

  if (embedded) {
    if (!isOpen) return null;

    return (
      <aside
        dir="rtl"
        aria-label="بازرس تنظیمات گره"
        onPointerDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.stopPropagation()}
        className="flex h-full min-h-0 w-[clamp(17rem,26vw,21rem)] shrink-0 flex-col border-s border-border-color bg-card-bg-solid"
      >
        {inspectorInner}
      </aside>
    );
  }

  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <m.aside
          key="conditions-inspector-drawer"
          ref={asideRef}
          tabIndex={-1}
          dir="rtl"
          role="dialog"
          aria-modal="true"
          aria-label="بازرس تنظیمات گره"
          initial={
            shouldAnimateMotion
              ? { opacity: 0, ...(sheetMode ? { y: "100%" } : { x: "100%" }) }
              : false
          }
          animate={{
            opacity: 1,
            x: 0,
            y: 0,
            transition: {
              duration: shouldAnimateMotion ? DURATION.standard : 0,
              ease: EASE_DRAWER,
            },
          }}
          exit={
            shouldAnimateMotion
              ? {
                  opacity: 0,
                  ...(sheetMode ? { y: "100%" } : { x: "100%" }),
                  transition: {
                    duration: EXIT_DURATION.standard,
                    ease: EASE_OUT,
                  },
                }
              : { opacity: 0, transition: { duration: 0 } }
          }
          onPointerDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.stopPropagation()}
          className={
            sheetMode
              ? // Floating sheet: clears the mobile dock and never outgrows the canvas area.
                "absolute inset-x-0 bottom-[var(--workspace-dock-clearance)] z-30 flex max-h-[86%] w-full flex-col rounded-2xl border border-border-color bg-card-bg-solid shadow-2xl outline-none md:bottom-0"
              : "absolute inset-y-0 right-0 z-30 flex max-h-[100dvh] w-[min(20rem,92vw)] flex-col border-l border-border-color bg-card-bg-solid shadow-xl outline-none"
          }
        >
          {sheetMode && (
            <div
              aria-hidden="true"
              className="mx-auto mt-1.5 h-1 w-10 shrink-0 rounded-full bg-border-color"
            />
          )}
          <PresenceGate>
            {({ gate }) => (
              <div inert={gate.inert} style={gate.style} className="flex min-h-0 flex-1 flex-col">
                {inspectorInner}
              </div>
            )}
          </PresenceGate>
        </m.aside>
      )}
    </AnimatePresence>
  );
}
