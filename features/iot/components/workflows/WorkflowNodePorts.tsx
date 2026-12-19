"use client";

import type React from "react";
import { GraphNodePort } from "@/components/ui/graph-node";

export interface WorkflowInputPortSlot {
  key: string;
  index: number;
  offsetY: number;
}

interface WorkflowNodePortsProps {
  nodeId: string;
  nodeLabel: string;
  inputPortSlots: WorkflowInputPortSlot[];
  incomingCount: number;
  outputSignal: boolean;
  isConnectingSource: boolean;
  isMagneticTarget: boolean;
  isConnectTargetHighlight: boolean;
  shouldAnimateMotion: boolean;
  onActivateOutput: (nodeId: string) => void;
  onStartPortConnect: (nodeId: string, e: React.PointerEvent<HTMLButtonElement>) => void;
  onCompletePortConnect: (
    targetNodeId: string,
    e: React.MouseEvent<HTMLButtonElement>,
    targetPortIndex?: number,
  ) => void;
}

function resolveInputPortClassName(
  isMagneticTarget: boolean,
  isConnectTargetHighlight: boolean,
  isPortConnected: boolean,
): string {
  if (isMagneticTarget) {
    return "scale-120 border-success bg-success text-success-foreground shadow-[0_0_10px_var(--success)]";
  }

  if (isConnectTargetHighlight) {
    return "animate-pulse border-accent3 bg-accent3 text-accent3-foreground shadow-xs";
  }

  if (isPortConnected) {
    return "border-accent3 bg-card-bg-solid";
  }

  return "border-border-color bg-card-bg-solid hover:border-accent3";
}

function resolveOutputPortClassName(isConnectingSource: boolean, outputSignal: boolean): string {
  if (isConnectingSource) {
    return "scale-115 border-accent3 bg-accent3 text-accent3-foreground shadow-xs";
  }

  if (outputSignal) {
    return "border-success bg-success text-success-foreground shadow-[0_0_8px_var(--success)]";
  }

  return "border-border-color bg-card-bg-solid text-text-muted hover:border-accent3";
}

/**
 * Renders the left input terminals and right output terminal for a workflow node.
 */
export default function WorkflowNodePorts({
  nodeId,
  nodeLabel,
  inputPortSlots,
  incomingCount,
  outputSignal,
  isConnectingSource,
  isMagneticTarget,
  isConnectTargetHighlight,
  shouldAnimateMotion,
  onActivateOutput,
  onStartPortConnect,
  onCompletePortConnect,
}: WorkflowNodePortsProps) {
  const outputClass = resolveOutputPortClassName(isConnectingSource, outputSignal);

  return (
    <>
      {inputPortSlots.map((slot) => {
        const isPortConnected = slot.index < incomingCount;

        const inputClass = resolveInputPortClassName(
          isMagneticTarget,
          isConnectTargetHighlight,
          isPortConnected,
        );

        return (
          <GraphNodePort
            key={slot.key}
            side="in"
            data-workflow-port="in"
            data-node-id={nodeId}
            data-port-index={slot.index}
            aria-label={`پورت ورودی ${slot.index + 1} ${nodeLabel}`}
            onPointerDown={(e) => {
              if (e.button !== 2) e.stopPropagation();
            }}
            onClick={(e) => onCompletePortConnect(nodeId, e, slot.index)}
            style={{ top: inputPortSlots.length === 1 ? "50%" : `${slot.offsetY}px` }}
            className={`size-4.5 ${inputClass}`}
          >
            {isMagneticTarget && shouldAnimateMotion && (
              <span
                aria-hidden="true"
                className="animate-port-wakeup pointer-events-none absolute inset-0 rounded-md border border-success"
              />
            )}
          </GraphNodePort>
        );
      })}

      <GraphNodePort
        side="out"
        data-workflow-port="out"
        data-node-id={nodeId}
        aria-label={`پورت خروجی ${nodeLabel}`}
        onPointerDown={(e) => onStartPortConnect(nodeId, e)}
        onClick={(e) => {
          if (e.detail === 0) onActivateOutput(nodeId);
        }}
        className={`top-1/2 size-5 ${outputClass}`}
      >
        {outputSignal && shouldAnimateMotion && (
          <span
            aria-hidden="true"
            className="animate-port-wakeup pointer-events-none absolute inset-0 rounded-md border border-success"
          />
        )}
      </GraphNodePort>
    </>
  );
}
