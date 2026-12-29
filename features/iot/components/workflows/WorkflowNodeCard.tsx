"use client";

import { m } from "motion/react";
import React from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Play } from "@/components/ui/dashboard-direct-icons";
import { getCanvasNodeDomStyle } from "@/features/iot/components/canvas/canvasNodeDom";
import NodePerimeterSpark from "@/features/iot/components/canvas/NodePerimeterSpark";
import { resolveCanvasNodeMotionState } from "@/features/iot/components/canvas/nodeMotion";
import type { Segment } from "@/features/iot/hooks/store/types";
import { isReadOnlyInputSegment } from "@/features/iot/utils/analogInput";
import { SPRING_MOUSE, SPRING_PANEL } from "@/lib/ease";
import {
  GroupNodeBody,
  LogicNodeBody,
  ScheduleNodeBody,
  SegmentNodeBody,
  TimerNodeBody,
  TimeWindowNodeBody,
} from "./WorkflowNodeBodies";
import WorkflowNodeHeader from "./WorkflowNodeHeader";
import WorkflowNodePorts, { type WorkflowInputPortSlot } from "./WorkflowNodePorts";
import {
  collectGroupMemberSegmentIds,
  getInputPortOffsetY,
  getNodeInputCount,
  getNodeMinInputCount,
  isTriggerWorkflowNodeKind,
} from "./workflowEngine";
import { WORKFLOW_PALETTE_MIME } from "./workflowPaletteData";
import type { WorkflowNode, WorkflowPaletteDragPayload } from "./workflowTypes";

interface WorkflowNodeCardProps {
  node: WorkflowNode;
  segments: Segment[];
  pinsState: Record<string, boolean>;
  outputSignal: boolean;
  incomingCount: number;
  timerCountdown: number | null;
  isSelected: boolean;
  isDragging?: boolean;
  isLocked: boolean;
  animationsEnabled?: boolean;
  isConnectingSource: boolean;
  isMagneticTarget?: boolean;
  isConnectTargetHighlight: boolean;
  onSelect: (nodeId: string) => void;
  onStartDrag: (nodeId: string, e: React.PointerEvent<HTMLElement>) => void;
  onStartResize: (nodeId: string, e: React.PointerEvent<HTMLElement>) => void;
  onDeleteNode: (nodeId: string) => void;
  onUpdateNode: (nodeId: string, patch: Partial<WorkflowNode>) => void;
  onActivateOutput: (nodeId: string) => void;
  onStartPortConnect: (nodeId: string, e: React.PointerEvent<HTMLButtonElement>) => void;
  onCompletePortConnect: (
    targetNodeId: string,
    e: React.MouseEvent<HTMLButtonElement>,
    targetPortIndex?: number,
  ) => void;
  onTogglePin: (pin: string) => void;
  onTriggerManualPulse: (nodeId: string) => void;
  subflowChildCount?: number;
  onToggleSubflowGroup?: (nodeId: string) => void;
}

const WORKFLOW_NODE_INITIAL = { opacity: 0, scale: 0.95, y: 6 } as const;
const TOUCH_ACTION_NONE_STYLE: React.CSSProperties = { touchAction: "none" };
const EMPTY_SEGMENTS: Segment[] = [];
const EMPTY_INPUT_PORT_SLOTS: WorkflowInputPortSlot[] = [];

const STOP_NON_TOUCH_POINTER_DOWN = (e: React.PointerEvent<HTMLElement>) => {
  if (e.button !== 2 && e.pointerType !== "touch") e.stopPropagation();
};

function resolveNodeBorderClass(
  isDragging: boolean,
  isSelected: boolean,
  isHighlighted: boolean,
  outputSignal: boolean,
): string {
  if (isDragging) return "border-accent3 ring-2 ring-accent3/40 shadow-2xl";

  if (isSelected) return "border-accent3 ring-2 ring-accent3/35 shadow-lg";

  if (isHighlighted) return "border-success ring-2 ring-success/40 shadow-lg";

  if (outputSignal) return "border-success/80 shadow-sm";

  return "border-border-color shadow-xs";
}

function resolveNodeMeta(node: WorkflowNode) {
  const hasInputPort = !isTriggerWorkflowNodeKind(node.kind);

  const isLogicGate =
    node.kind === "logic_and" || node.kind === "logic_or" || node.kind === "logic_not";

  return {
    hasInputPort,
    isLogicGate,
    minInputCount: getNodeMinInputCount(node.kind),
    inputCount: getNodeInputCount(node),
  };
}

function buildInputPortSlots(
  hasInputPort: boolean,
  inputCount: number,
  nodeId: string,
  nodeHeight: number,
): WorkflowInputPortSlot[] {
  if (!hasInputPort || inputCount <= 0) return EMPTY_INPUT_PORT_SLOTS;
  const slots: WorkflowInputPortSlot[] = [];

  for (let i = 0; i < inputCount; i += 1) {
    slots.push({
      key: `${nodeId}:in:${i}`,
      index: i,
      offsetY: getInputPortOffsetY(nodeHeight, i, inputCount),
    });
  }

  return slots;
}

function parseGroupSegmentDropId(raw: string): string | null {
  try {
    // SAFETY: Drag payload is serialized from WorkflowPaletteDragPayload
    const payload = JSON.parse(raw) as WorkflowPaletteDragPayload;

    return payload.kind === "segment" && payload.segmentId ? payload.segmentId : null;
  } catch {
    return null;
  }
}

interface WorkflowNodeBodyRouterProps {
  node: WorkflowNode;
  linkedSegment?: Segment;
  groupMemberSegments: Segment[];
  availableSegmentsForGroup: Segment[];
  pinsState: Record<string, boolean>;
  incomingCount: number;
  inputCount: number;
  minInputCount: number;
  outputSignal: boolean;
  timerCountdown: number | null;
  onUpdateNode: (nodeId: string, patch: Partial<WorkflowNode>) => void;
  onAddSegmentToGroup: (segmentId: string) => void;
  onRemoveSegmentFromGroup: (segmentId: string) => void;
  onSyncGroupFromModules: () => void;
  onTogglePin: (pin: string) => void;
  onChangeInputCount: (delta: number) => void;
  onTriggerManualPulse: (nodeId: string) => void;
}

const WorkflowNodeBodyRouter = React.memo(function WorkflowNodeBodyRouter({
  node,
  linkedSegment,
  groupMemberSegments,
  availableSegmentsForGroup,
  pinsState,
  incomingCount,
  inputCount,
  minInputCount,
  outputSignal,
  timerCountdown,
  onUpdateNode,
  onAddSegmentToGroup,
  onRemoveSegmentFromGroup,
  onSyncGroupFromModules,
  onTogglePin,
  onChangeInputCount,
  onTriggerManualPulse,
}: WorkflowNodeBodyRouterProps) {
  const handleTriggerPulseClick = React.useCallback(() => {
    onTriggerManualPulse(node.id);
  }, [node.id, onTriggerManualPulse]);

  switch (node.kind) {
    case "segment":
      return (
        <SegmentNodeBody
          node={node}
          linkedSegment={linkedSegment}
          isPinOn={Boolean(linkedSegment?.pin && pinsState[linkedSegment.pin])}
          onTogglePin={onTogglePin}
          onUpdateNode={onUpdateNode}
        />
      );
    case "group":
      return (
        <GroupNodeBody
          node={node}
          memberSegments={groupMemberSegments}
          availableSegments={availableSegmentsForGroup}
          pinsState={pinsState}
          onUpdateNode={onUpdateNode}
          onAddSegment={onAddSegmentToGroup}
          onRemoveSegment={onRemoveSegmentFromGroup}
          onSyncFromModules={onSyncGroupFromModules}
          onTogglePin={onTogglePin}
        />
      );
    case "logic_and":
    case "logic_or":
    case "logic_not":
      if (node.kind === "logic_and" && node.timeWindow)
        return <TimeWindowNodeBody node={node} onUpdateNode={onUpdateNode} />;
      return (
        <LogicNodeBody
          kind={node.kind}
          incomingCount={incomingCount}
          inputCount={inputCount}
          minInputCount={minInputCount}
          outputSignal={outputSignal}
          onChangeInputCount={onChangeInputCount}
        />
      );
    case "timer":
      return (
        <TimerNodeBody node={node} timerCountdown={timerCountdown} onUpdateNode={onUpdateNode} />
      );
    case "trigger_manual":
      return (
        <div className="flex flex-1 items-center justify-center">
          <button
            type="button"
            onClick={handleTriggerPulseClick}
            className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-success px-3 text-xs font-bold text-success-foreground transition-[background-color,transform] duration-150 hover:bg-success/90 [-webkit-tap-highlight-color:transparent] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-success"
          >
            <Play className="size-3.5" aria-hidden="true" />
            <span>ارسال پالس</span>
          </button>
        </div>
      );
    case "trigger_schedule":
      return <ScheduleNodeBody node={node} onUpdateNode={onUpdateNode} />;
  }
});

const WorkflowNodeResizeGrip = React.memo(function WorkflowNodeResizeGrip({
  nodeId,
  label,
  isSelected,
  onStartResize,
}: {
  nodeId: string;
  label: string;
  isSelected: boolean;
  onStartResize: (nodeId: string, e: React.PointerEvent<HTMLElement>) => void;
}) {
  const handlePointerDown = React.useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button === 0) onStartResize(nodeId, e);
    },
    [nodeId, onStartResize],
  );

  return (
    <button
      type="button"
      tabIndex={-1}
      data-canvas-resize="true"
      aria-label={`تغییر اندازه ${label}`}
      onPointerDown={handlePointerDown}
      style={TOUCH_ACTION_NONE_STYLE}
      className="group/resize absolute -bottom-1.5 -left-1.5 z-30 size-9 cursor-nesw-resize sm:-bottom-1 sm:-left-1 sm:size-7"
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-2 left-2 size-3.5 rounded-bl-[10px] border-b-2 border-l-2 transition-colors sm:bottom-1.5 sm:left-1.5 ${
          isSelected ? "border-accent3" : "border-text-muted/45 group-hover/resize:border-accent3"
        }`}
      />
    </button>
  );
});

function useWorkflowNodeSegments(
  segments: Segment[],
  node: WorkflowNode,
  onUpdateNode: (nodeId: string, patch: Partial<WorkflowNode>) => void,
) {
  const isGroupNode = node.kind === "group";
  const isSegmentNode = node.kind === "segment";
  const memberIds = node.memberSegmentIds;

  const linkedSegment = React.useMemo(() => {
    if (!isSegmentNode || !node.segmentId) return undefined;

    for (let i = 0; i < segments.length; i += 1) {
      const seg = segments[i];
      if (seg && seg.id === node.segmentId) return seg;
    }

    return undefined;
  }, [isSegmentNode, node.segmentId, segments]);

  const groupSegmentData = React.useMemo(() => {
    if (!isGroupNode) {
      return {
        groupMemberSegments: EMPTY_SEGMENTS,
        availableSegmentsForGroup: EMPTY_SEGMENTS,
      };
    }

    const segmentById = new Map<string, Segment>();

    for (let i = 0; i < segments.length; i += 1) {
      const seg = segments[i];
      if (seg) segmentById.set(seg.id, seg);
    }

    const memberSet = new Set<string>();
    const members: Segment[] = [];

    if (memberIds) {
      for (let i = 0; i < memberIds.length; i += 1) {
        const id = memberIds[i];
        if (id === undefined) continue;
        memberSet.add(id);
        const seg = segmentById.get(id);

        if (seg && seg.type !== "placeholder") members.push(seg);
      }
    }

    const available: Segment[] = [];

    for (let i = 0; i < segments.length; i += 1) {
      const seg = segments[i];

      if (seg && seg.type !== "placeholder" && !memberSet.has(seg.id)) {
        available.push(seg);
      }
    }

    return {
      groupMemberSegments: members,
      availableSegmentsForGroup: available,
    };
  }, [isGroupNode, memberIds, segments]);

  const addSegmentToGroup = React.useCallback(
    (segmentId: string) => {
      if (!segmentId) return;
      const current = memberIds ?? [];

      if (!current.includes(segmentId)) {
        onUpdateNode(node.id, { memberSegmentIds: [...current, segmentId] });
      }
    },
    [memberIds, node.id, onUpdateNode],
  );

  const removeSegmentFromGroup = React.useCallback(
    (segmentId: string) => {
      onUpdateNode(node.id, {
        memberSegmentIds: (memberIds ?? []).filter((id) => id !== segmentId),
      });
    },
    [memberIds, node.id, onUpdateNode],
  );

  const syncGroupFromModules = React.useCallback(() => {
    if (!node.groupName) return;
    onUpdateNode(node.id, {
      memberSegmentIds: collectGroupMemberSegmentIds(segments, node.groupName),
    });
  }, [node.groupName, node.id, onUpdateNode, segments]);

  return {
    linkedSegment,
    groupMemberSegments: groupSegmentData.groupMemberSegments,
    availableSegmentsForGroup: groupSegmentData.availableSegmentsForGroup,
    addSegmentToGroup,
    removeSegmentFromGroup,
    syncGroupFromModules,
  };
}

export default React.memo(function WorkflowNodeCard({
  node,
  segments,
  pinsState,
  outputSignal,
  incomingCount,
  timerCountdown,
  isSelected,
  isDragging = false,
  isLocked,
  animationsEnabled = true,
  isConnectingSource,
  isMagneticTarget = false,
  isConnectTargetHighlight,
  onSelect,
  onStartDrag,
  onStartResize,
  onDeleteNode,
  onUpdateNode,
  onActivateOutput,
  onStartPortConnect,
  onCompletePortConnect,
  onTogglePin,
  onTriggerManualPulse,
}: WorkflowNodeCardProps) {
  const [isDragOverGroup, setIsDragOverGroup] = React.useState(false);
  const dashboardReduced = useDashboardReducedMotion();
  const shouldAnimateMotion = animationsEnabled && !dashboardReduced;
  const { hasInputPort, isLogicGate, minInputCount, inputCount } = resolveNodeMeta(node);

  const {
    linkedSegment,
    groupMemberSegments,
    availableSegmentsForGroup,
    addSegmentToGroup,
    removeSegmentFromGroup,
    syncGroupFromModules,
  } = useWorkflowNodeSegments(segments, node, onUpdateNode);

  const handleChangeInputCount = React.useCallback(
    (delta: number) => {
      const next = Math.max(minInputCount, Math.min(8, inputCount + delta));
      onUpdateNode(node.id, { inputCount: next });
    },
    [inputCount, minInputCount, node.id, onUpdateNode],
  );

  const handleGroupDrop = React.useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (node.kind !== "group") return;
      const raw = e.dataTransfer.getData(WORKFLOW_PALETTE_MIME);

      if (!raw) return;

      const droppedSegmentId = parseGroupSegmentDropId(raw);
      setIsDragOverGroup(false);

      if (droppedSegmentId) {
        e.preventDefault();
        e.stopPropagation();
        addSegmentToGroup(droppedSegmentId);
      }
    },
    [addSegmentToGroup, node.kind],
  );

  const handlePointerDown = React.useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 2 && e.pointerType !== "touch") onSelect(node.id);
    },
    [node.id, onSelect],
  );

  const handleDragOver = React.useCallback(
    (e: React.DragEvent<HTMLElement>) => {
      if (node.kind === "group") {
        e.preventDefault();
        setIsDragOverGroup(true);
      }
    },
    [node.kind],
  );

  const handleDragLeave = React.useCallback(() => {
    setIsDragOverGroup(false);
  }, []);

  const borderClass = resolveNodeBorderClass(
    isDragging,
    isSelected,
    isDragOverGroup || isMagneticTarget,
    outputSignal,
  );

  const inputPortSlots = React.useMemo(
    () => buildInputPortSlots(hasInputPort, inputCount, node.id, node.height),
    [hasInputPort, inputCount, node.height, node.id],
  );

  const nodeStyle = React.useMemo<React.CSSProperties>(
    () => ({
      ...getCanvasNodeDomStyle({
        x: node.x,
        y: node.y,
        width: node.width,
        height: node.height,
        zIndex: node.zIndex,
      }),
      zIndex: isDragging ? 950 : isSelected ? 900 : node.zIndex,
      contain: "layout style",
      backfaceVisibility: "hidden",
      willChange: isDragging ? "transform" : undefined,
    }),
    [isDragging, isSelected, node.height, node.width, node.x, node.y, node.zIndex],
  );

  return (
    <section
      aria-label={node.label}
      data-canvas-node="true"
      data-canvas-node-id={node.id}
      dir="rtl"
      onPointerDown={handlePointerDown}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleGroupDrop}
      style={nodeStyle}
      className="absolute top-0 left-0 select-none"
    >
      <m.div
        data-canvas-node-motion="true"
        initial={shouldAnimateMotion ? WORKFLOW_NODE_INITIAL : false}
        animate={resolveCanvasNodeMotionState(shouldAnimateMotion, isDragging, 0, 1.018)}
        transition={isDragging ? SPRING_MOUSE : SPRING_PANEL}
        className={`relative flex size-full flex-col rounded-2xl border bg-card-bg-solid text-start transition-colors duration-150 ease-[var(--ease-out)] motion-reduce:transition-none [backface-visibility:hidden] ${borderClass}`}
      >
        <NodePerimeterSpark
          active={outputSignal}
          animationsEnabled={shouldAnimateMotion}
          radius={16}
          color="var(--success)"
          speed="flow"
        />

        <WorkflowNodePorts
          nodeId={node.id}
          nodeLabel={node.label}
          inputPortSlots={inputPortSlots}
          incomingCount={incomingCount}
          outputSignal={outputSignal}
          isConnectingSource={isConnectingSource}
          isMagneticTarget={isMagneticTarget}
          isConnectTargetHighlight={isConnectTargetHighlight}
          shouldAnimateMotion={shouldAnimateMotion}
          onActivateOutput={onActivateOutput}
          onStartPortConnect={onStartPortConnect}
          onCompletePortConnect={onCompletePortConnect}
        />

        <WorkflowNodeHeader
          node={node}
          isLocked={isLocked}
          isLogicGate={isLogicGate}
          hasInputPort={hasInputPort}
          isInputSegment={isReadOnlyInputSegment(linkedSegment)}
          outputSignal={outputSignal}
          inputCount={inputCount}
          minInputCount={minInputCount}
          onSelect={onSelect}
          onStartDrag={onStartDrag}
          onChangeInputCount={handleChangeInputCount}
          onDeleteNode={onDeleteNode}
        />

        <div
          className="flex min-h-0 flex-1 flex-col justify-between gap-2 p-3 text-xs"
          onPointerDown={STOP_NON_TOUCH_POINTER_DOWN}
        >
          <WorkflowNodeBodyRouter
            node={node}
            {...(linkedSegment !== undefined ? { linkedSegment } : {})}
            groupMemberSegments={groupMemberSegments}
            availableSegmentsForGroup={availableSegmentsForGroup}
            pinsState={pinsState}
            incomingCount={incomingCount}
            inputCount={inputCount}
            minInputCount={minInputCount}
            outputSignal={outputSignal}
            timerCountdown={timerCountdown}
            onUpdateNode={onUpdateNode}
            onAddSegmentToGroup={addSegmentToGroup}
            onRemoveSegmentFromGroup={removeSegmentFromGroup}
            onSyncGroupFromModules={syncGroupFromModules}
            onTogglePin={onTogglePin}
            onChangeInputCount={handleChangeInputCount}
            onTriggerManualPulse={onTriggerManualPulse}
          />
        </div>

        {!isLocked && (
          <WorkflowNodeResizeGrip
            nodeId={node.id}
            label={node.label}
            isSelected={isSelected}
            onStartResize={onStartResize}
          />
        )}
      </m.div>
    </section>
  );
});
