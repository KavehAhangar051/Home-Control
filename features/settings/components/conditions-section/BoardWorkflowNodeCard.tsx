"use client";

import type React from "react";
import { Minus, Plus, Trash2 } from "@/components/ui/dashboard-direct-icons";
import { GraphNodeDragHandle, GraphNodeHeader, GraphNodePort } from "@/components/ui/graph-node";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Segment } from "@/features/iot";
import {
  DEFAULT_HOLD_REPEAT_INTERVAL_MS,
  getAdcMaxValue,
  isAnalogInputSegment,
  isAnalogOutputSegment,
  isDigitalSensorInput,
  NodePerimeterSpark,
  RULE_TRIGGER_DOUBLE_CLICK,
} from "@/features/iot";
import {
  type AnalogSegmentMeta,
  resolveBoardNodeBorderClass,
  resolveBoardNodeIcon,
} from "./boardCanvasHelpers";
import {
  type ConditionFlowGraph,
  canConnectFlowPorts,
  describeFlowNodeCard,
  type FlowAnalogRangeData,
  type FlowDigitalStateData,
  type FlowGuardData,
  type FlowNode,
  type FlowOutputData,
  type FlowSelection,
  type FlowTimerData,
  getFlowNodePorts,
} from "./conditionFlowGraph";
import { computeRangeTrackGeometry } from "./rangeSliderMath";

interface WireEndpoint {
  nodeId: string;
  portId: string;
}

interface BoardWorkflowNodeCardProps {
  node: FlowNode;
  nodeSegment: Segment;
  flowGraph: ConditionFlowGraph;
  nodeMap: ReadonlyMap<string, FlowNode>;
  allSegments: readonly Segment[];
  pinsPwmResolution: Readonly<Record<string, number>>;
  nodeAnalogMeta: AnalogSegmentMeta | null;
  isSelected: boolean;
  isSimActive: boolean;
  isUnwired: boolean;
  isDangling: boolean;
  isLocked: boolean;
  shouldAnimateMotion: boolean;
  connectingSource: WireEndpoint | null;
  wireSource: WireEndpoint | null;
  magneticPortId: string | null;
  isMagneticTarget: boolean;
  getNodeSegment: (node: FlowNode) => Segment;
  onSelect: (next: FlowSelection, openInspector?: boolean) => void;
  onNodePointerDown: (node: FlowNode, e: React.PointerEvent<HTMLElement>) => void;
  onStartOutputPort: (
    node: FlowNode,
    portId: string,
    e: React.PointerEvent<HTMLButtonElement>,
  ) => void;
  onToggleConnectSource: (source: WireEndpoint) => void;
  onCompleteInputPort: (
    targetNode: FlowNode,
    targetPortId: string,
    e: React.MouseEvent<HTMLButtonElement>,
  ) => void;
  onUpdateNodeData: (nodeId: string, updater: (node: FlowNode) => FlowNode["data"]) => void;
  onDeleteNode: (nodeId: string) => void;
  stopPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
}

function AnalogRangeNodeBody({
  node,
  nodeAnalogMeta,
  isSimActive,
  onUpdateNodeData,
  stopPointerDown,
}: {
  node: FlowNode;
  nodeAnalogMeta: AnalogSegmentMeta | null;
  isSimActive: boolean;
  onUpdateNodeData: (nodeId: string, updater: (node: FlowNode) => FlowNode["data"]) => void;
  stopPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
}) {
  // SAFETY: Caller renders this subcomponent only when `node.kind === "analog_range"`.
  const ar = node.data as FlowAnalogRangeData;
  const maxAdc = getAdcMaxValue(nodeAnalogMeta?.resolution ?? 12);
  const dispD1 = nodeAnalogMeta ? nodeAnalogMeta.toDisp(ar.minValue) : ar.minValue;
  const dispD2 = nodeAnalogMeta ? nodeAnalogMeta.toDisp(ar.maxValue) : ar.maxValue;

  const miniGeom = computeRangeTrackGeometry({
    domainMin: nodeAnalogMeta?.displayRange.min ?? 0,
    domainMax: nodeAnalogMeta?.displayRange.max ?? maxAdc,
    minValue: Math.min(dispD1, dispD2),
    maxValue: Math.max(dispD1, dispD2),
    hysteresis: ar.hysteresis,
  });

  return (
    <div className="space-y-1.5 pt-0.5">
      <div className="space-y-1 text-nano font-bold">
        <div className="flex items-center justify-end gap-1 text-success">
          <span>{ar.triggerOnBoot ? "ورود / درون بازه" : "ورود"}</span>
          <span className="size-1.5 rounded-full bg-success" />
        </div>
        <div className="flex items-center justify-end gap-1 text-warning">
          <span>خروج</span>
          <span className="size-1.5 rounded-full bg-warning" />
        </div>
        <div className="flex items-center justify-end gap-1 text-accent3">
          <span>تناسب</span>
          <span className="size-1.5 rounded-full bg-accent3" />
        </div>
      </div>

      <div
        dir="ltr"
        aria-hidden="true"
        className="relative h-2 w-full overflow-hidden rounded-full border border-border-color bg-bg-main"
      >
        <div
          className={`absolute inset-y-0 rounded-full ${
            isSimActive ? "bg-success/85" : "bg-accent3/65"
          }`}
          style={{
            left: `${miniGeom.minPct}%`,
            width: `${Math.max(3, miniGeom.bandWidthPct)}%`,
          }}
        />
        {nodeAnalogMeta && (
          <span
            className="absolute inset-y-[-1px] w-0.5 bg-text-primary"
            style={{ left: `${nodeAnalogMeta.markerPct}%` }}
          />
        )}
      </div>

      <button
        type="button"
        onPointerDown={stopPointerDown}
        onClick={(e) => {
          e.stopPropagation();
          onUpdateNodeData(node.id, () => ({
            ...ar,
            triggerOnBoot: !ar.triggerOnBoot,
          }));
        }}
        className={`pointer-events-auto flex h-5 w-full cursor-pointer items-center justify-center rounded-md border text-nano font-bold transition-colors ${
          ar.triggerOnBoot
            ? "border-success/55 bg-success/15 text-success"
            : "border-border-color bg-bg-main text-text-muted hover:border-accent3 hover:text-text-primary"
        }`}
      >
        {ar.triggerOnBoot ? "شروع درون بازه: فعال" : "شروع درون بازه: خاموش"}
      </button>
    </div>
  );
}

export function BoardWorkflowNodeCard({
  node,
  nodeSegment,
  flowGraph,
  nodeMap,
  allSegments,
  pinsPwmResolution,
  nodeAnalogMeta,
  isSelected,
  isSimActive,
  isUnwired,
  isDangling,
  isLocked,
  shouldAnimateMotion,
  connectingSource,
  wireSource,
  magneticPortId,
  isMagneticTarget,
  getNodeSegment,
  onSelect,
  onNodePointerDown,
  onStartOutputPort,
  onToggleConnectSource,
  onCompleteInputPort,
  onUpdateNodeData,
  onDeleteNode,
  stopPointerDown,
}: BoardWorkflowNodeCardProps) {
  const nodeIsAnalog = isAnalogInputSegment(nodeSegment);

  const nodeIsSensor =
    !nodeIsAnalog && isDigitalSensorInput(nodeSegment.type, nodeSegment.digitalInputSource);

  const ports = getFlowNodePorts(node, nodeIsAnalog);
  const cardMeta = describeFlowNodeCard(node, nodeSegment, allSegments, pinsPwmResolution);

  // SAFETY: When `node.kind === "analog_range"`, `node.data` is `FlowAnalogRangeData`.
  const isDisabledAnalogRange =
    node.kind === "analog_range" && !(node.data as FlowAnalogRangeData).enabled;

  const IconComp = resolveBoardNodeIcon(node, nodeSegment);

  const borderClass = resolveBoardNodeBorderClass({
    isMagneticTarget,
    isSimActive,
    isSelected,
    isUnwired,
  });

  return (
    <div
      dir="rtl"
      data-canvas-drag-handle="true"
      data-flow-node-id={node.id}
      data-flow-node-kind={node.kind}
      data-block-interactive="true"
      style={{
        left: node.x,
        top: node.y,
        width: node.width,
        minHeight: node.height,
      }}
      className={`pointer-events-auto absolute flex flex-col justify-between rounded-2xl border bg-card-bg-solid text-start transition-colors select-none ${borderClass} ${
        isDisabledAnalogRange ? "opacity-60" : ""
      }`}
    >
      <NodePerimeterSpark
        active={isSimActive}
        animationsEnabled={shouldAnimateMotion}
        radius={16}
        color="var(--success)"
        speed="flow"
      />

      {ports.inPorts.map((inPort) => {
        const isCompatibleTarget =
          wireSource !== null &&
          wireSource.nodeId !== node.id &&
          canConnectFlowPorts(
            flowGraph,
            getNodeSegment(nodeMap.get(wireSource.nodeId) ?? node),
            wireSource.nodeId,
            wireSource.portId,
            node.id,
            inPort.id,
            allSegments,
          ).ok;

        const isMagneticPort = magneticPortId === inPort.id;

        let inPortClass = "border-border-color text-text-muted hover:border-accent3";

        if (isMagneticPort) {
          inPortClass = "scale-125 border-success bg-success text-white ring-2 ring-success/40";
        } else if (isCompatibleTarget) {
          inPortClass = "scale-110 border-accent3 text-accent3 ring-2 ring-accent3/35";
        } else if (isSimActive) {
          inPortClass = "border-success text-success";
        } else if (isSelected) {
          inPortClass = "border-accent3 text-accent3";
        }

        return (
          <GraphNodePort
            key={inPort.id}
            side="in"
            data-cond-port="in"
            data-node-id={node.id}
            data-port-id={inPort.id}
            aria-label={`پورت ورودی ${cardMeta.title}`}
            onPointerDown={(e) => {
              if (connectingSource) e.stopPropagation();
            }}
            onClick={(e) => onCompleteInputPort(node, inPort.id, e)}
            style={{ top: inPort.offsetY }}
            className={`size-5 bg-card-bg-solid ${inPortClass}`}
          />
        );
      })}

      {ports.outPorts.map((outPort) => {
        const isSourceActive = wireSource?.nodeId === node.id && wireSource.portId === outPort.id;

        let portToneClass =
          "border-border-color bg-card-bg-solid text-accent3 hover:border-accent3";

        if (isSourceActive) {
          portToneClass =
            "scale-125 border-accent3 bg-accent3 text-accent3-foreground ring-2 ring-accent3/40";
        } else if (isSimActive) {
          portToneClass =
            "border-success bg-success text-success-foreground shadow-[0_0_8px_var(--success)]";
        } else if (outPort.tone === "success") {
          portToneClass = "border-success/75 bg-card-bg-solid text-success hover:border-success";
        } else if (outPort.tone === "warning") {
          portToneClass = "border-warning/80 bg-card-bg-solid text-warning hover:border-warning";
        }

        return (
          <Tooltip key={outPort.id}>
            <TooltipTrigger
              render={
                <GraphNodePort
                  side="out"
                  data-cond-port="out"
                  data-node-id={node.id}
                  data-port-id={outPort.id}
                  aria-label={`خروجی ${outPort.label} ${cardMeta.title}`}
                  onPointerDown={(e) => onStartOutputPort(node, outPort.id, e)}
                  onClick={(event) => {
                    if (event.detail !== 0 || isLocked) return;

                    onToggleConnectSource({ nodeId: node.id, portId: outPort.id });
                  }}
                  style={{ top: outPort.offsetY }}
                  className={`size-5 ${portToneClass}`}
                />
              }
            />
            <TooltipContent>بکش یا کلیک کن: {outPort.label}</TooltipContent>
          </Tooltip>
        );
      })}

      <button
        type="button"
        aria-label={`انتخاب گره ${cardMeta.title}`}
        onClick={(e) => {
          e.stopPropagation();
          onSelect({ kind: "node", nodeId: node.id }, true);
        }}
        className="absolute inset-0 z-0 cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
      />

      <GraphNodeHeader
        locked={isLocked}
        active={isSimActive}
        className="pointer-events-none relative z-10"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <GraphNodeDragHandle
            locked={isLocked}
            className={isLocked ? undefined : "pointer-events-auto"}
            onPointerDown={(e) => onNodePointerDown(node, e)}
          />
          <IconComp
            className={`size-3.5 shrink-0 ${isSimActive ? "text-success" : "text-accent3"}`}
            aria-hidden="true"
          />
          <span dir="ltr" className="truncate font-mono text-nano font-bold text-text-secondary">
            {cardMeta.code}
          </span>
        </span>

        <span className="flex shrink-0 items-center gap-1">
          {node.kind !== "input" && isUnwired && (
            <span className="rounded bg-bg-main px-1 py-0.5 text-nano font-bold text-text-muted">
              بی‌اتصال
            </span>
          )}
          {node.kind !== "input" && !isUnwired && isDangling && (
            <span className="rounded bg-warning/15 px-1 py-0.5 text-nano font-bold text-warning">
              بی‌خروجی
            </span>
          )}
          {node.kind !== "input" && (
            <button
              type="button"
              aria-label={`حذف ${cardMeta.title}`}
              onPointerDown={stopPointerDown}
              onClick={(e) => {
                e.stopPropagation();
                onDeleteNode(node.id);
              }}
              className="pointer-events-auto inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-muted transition-colors hover:bg-destructive-soft hover:text-destructive"
            >
              <Trash2 className="size-3" aria-hidden="true" />
            </button>
          )}
        </span>
      </GraphNodeHeader>

      <div className="pointer-events-none relative z-10 flex flex-1 flex-col justify-between gap-1.5 p-2.5 text-start">
        <div>
          <div className="truncate text-xs font-bold text-text-primary">{cardMeta.title}</div>
          <div className="mt-0.5 truncate text-nano text-text-secondary">{cardMeta.subtitle}</div>
        </div>

        {node.kind === "input" && !nodeIsAnalog && (
          <div className="space-y-1.5 pt-1 text-nano font-bold">
            <div className="flex items-center justify-end gap-1.5 text-success">
              <span>فعال (HIGH)</span>
              <span className="size-1.5 rounded-full bg-success" />
            </div>
            <div className="flex items-center justify-end gap-1.5 text-warning">
              <span>غیرفعال (LOW)</span>
              <span className="size-1.5 rounded-full bg-warning" />
            </div>
          </div>
        )}

        {node.kind === "input" && nodeIsAnalog && (
          <div className="flex items-center justify-end gap-1.5 pt-1 text-nano font-bold text-accent3">
            <span>سیگنال آنالوگ (AI)</span>
            <span className="size-1.5 rounded-full bg-accent3" />
          </div>
        )}

        {node.kind === "analog_range" && (
          <AnalogRangeNodeBody
            node={node}
            nodeAnalogMeta={nodeAnalogMeta}
            isSimActive={isSimActive}
            onUpdateNodeData={onUpdateNodeData}
            stopPointerDown={stopPointerDown}
          />
        )}

        {node.kind === "digital_state" && !nodeIsSensor && (
          <div className="pointer-events-auto" onPointerDown={stopPointerDown}>
            <select
              aria-label="الگوی محرک دیجیتال"
              // SAFETY: `node.kind === "digital_state"` narrows `node.data` to `FlowDigitalStateData`.
              value={(node.data as FlowDigitalStateData).reqHold}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                const reqHold = Number.parseInt(e.target.value, 10);

                onUpdateNodeData(node.id, () => ({
                  reqHold: Number.isFinite(reqHold) ? reqHold : 0,
                }));
              }}
              className="h-7 w-full cursor-pointer rounded-lg border border-border-color bg-bg-main px-2 text-micro font-semibold text-text-primary outline-none focus:border-accent3"
            >
              <option value={0}>تک‌کلیک لحظه‌ای</option>
              <option value={RULE_TRIGGER_DOUBLE_CLICK}>دو کلیک سریع</option>
              <option value={3}>نگه‌داشتن 3 ثانیه</option>
              <option value={5}>نگه‌داشتن 5 ثانیه</option>
              <option value={10}>نگه‌داشتن 10 ثانیه</option>
              <option value={-DEFAULT_HOLD_REPEAT_INTERVAL_MS}>تکرار دوره‌ای</option>
            </select>
          </div>
        )}

        {node.kind === "timer" &&
          (() => {
            // SAFETY: `node.kind === "timer"` narrows `node.data` to `FlowTimerData`.
            const timerData = node.data as FlowTimerData;

            return (
              <div
                className="pointer-events-auto flex items-center justify-between gap-1.5"
                onPointerDown={stopPointerDown}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateNodeData(node.id, () => ({
                      actionType: timerData.actionType === 1 ? 2 : 1,
                      delay: timerData.delay,
                    }));
                  }}
                  className="h-6 cursor-pointer rounded-md border border-warning/45 bg-warning/10 px-2 text-nano font-bold text-warning hover:bg-warning hover:text-black"
                >
                  {timerData.actionType === 1 ? "تأخیر" : "مدت‌دار"}
                </button>

                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    aria-label="کاهش ثانیه"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateNodeData(node.id, () => ({
                        ...timerData,
                        delay: Math.max(1, timerData.delay - 1),
                      }));
                    }}
                    className="grid size-6 cursor-pointer place-items-center rounded border border-border-color bg-bg-main text-text-secondary hover:border-accent3"
                  >
                    <Minus className="size-3" aria-hidden="true" />
                  </button>
                  <span
                    dir="ltr"
                    className="min-w-8 text-center font-mono text-micro font-bold tabular-nums text-text-primary"
                  >
                    {timerData.delay}s
                  </span>
                  <button
                    type="button"
                    aria-label="افزایش ثانیه"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateNodeData(node.id, () => ({
                        ...timerData,
                        delay: Math.min(60, timerData.delay + 1),
                      }));
                    }}
                    className="grid size-6 cursor-pointer place-items-center rounded border border-border-color bg-bg-main text-text-secondary hover:border-accent3"
                  >
                    <Plus className="size-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })()}

        {node.kind === "guard" &&
          (() => {
            // SAFETY: `node.kind === "guard"` narrows `node.data` to `FlowGuardData`.
            const guardData = node.data as FlowGuardData;

            return (
              <div
                className="pointer-events-auto flex items-center justify-between gap-1.5"
                onPointerDown={stopPointerDown}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateNodeData(node.id, () => ({
                      ...guardData,
                      conditionLogic: guardData.conditionLogic === "and" ? "or" : "and",
                    }));
                  }}
                  className="h-6 cursor-pointer rounded-md border border-accent3/45 bg-accent3/10 px-2 font-mono text-nano font-bold text-accent3 hover:bg-accent3 hover:text-accent3-foreground"
                >
                  {guardData.conditionLogic.toUpperCase()}
                </button>
                <span className="text-nano text-text-muted">
                  {guardData.conditions.length === 0
                    ? "تنظیم در بازرس"
                    : `${guardData.conditions.filter((c) => c.enabled !== false).length} پیش‌شرط`}
                </span>
              </div>
            );
          })()}

        {node.kind === "output" &&
          (() => {
            // SAFETY: `node.kind === "output"` narrows `node.data` to `FlowOutputData`.
            const outputData = node.data as FlowOutputData;

            const isToggleableDigitalOutput =
              outputData.actionKind === "segment" &&
              !outputData.isProportional &&
              !isAnalogOutputSegment(
                allSegments.find((s) => s.pin.trim() === outputData.targetPin.trim()),
              );

            return (
              <div
                className="pointer-events-auto flex items-center justify-between gap-1.5"
                onPointerDown={stopPointerDown}
              >
                {isToggleableDigitalOutput ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateNodeData(node.id, () => ({
                        ...outputData,
                        actionOn: !outputData.actionOn,
                      }));
                    }}
                    className={`h-6 cursor-pointer rounded-md border px-2 text-nano font-bold ${
                      outputData.actionOn
                        ? "border-success/50 bg-success/15 text-success"
                        : "border-warning/50 bg-warning/15 text-warning"
                    }`}
                  >
                    {outputData.actionOn ? "روشن (ON)" : "خاموش (OFF)"}
                  </button>
                ) : (
                  <span className="text-nano text-text-muted">تنظیم در بازرس</span>
                )}
                <span className="text-nano font-semibold text-accent3">ویرایش ◂</span>
              </div>
            );
          })()}
      </div>
    </div>
  );
}
