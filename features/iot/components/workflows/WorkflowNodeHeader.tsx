"use client";

import type React from "react";
import { Boxes, Minus, Plus, Trash2, Unlink } from "@/components/ui/dashboard-direct-icons";
import { GraphNodeDragHandle, GraphNodeHeader } from "@/components/ui/graph-node";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { WorkflowSchematicSymbol } from "./WorkflowSchematicSymbols";
import type { WorkflowNode } from "./workflowTypes";

interface WorkflowNodeHeaderProps {
  node: WorkflowNode;
  isLocked: boolean;
  isLogicGate: boolean;
  hasInputPort: boolean;
  isInputSegment: boolean;
  outputSignal: boolean;
  inputCount: number;
  minInputCount: number;
  subflowChildCount?: number;
  onSelect: (nodeId: string) => void;
  onStartDrag: (nodeId: string, e: React.PointerEvent<HTMLElement>) => void;
  onChangeInputCount: (delta: number) => void;
  onToggleSubflowGroup?: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
}

/**
 * Draggable top bar of a workflow node showing its schematic icon, title,
 * sub-flow membership/container control, input-count stepper, and delete control.
 */
export default function WorkflowNodeHeader({
  node,
  isLocked,
  isLogicGate,
  hasInputPort,
  isInputSegment,
  outputSignal,
  inputCount,
  minInputCount,
  subflowChildCount = 0,
  onSelect,
  onStartDrag,
  onChangeInputCount,
  onToggleSubflowGroup,
  onDeleteNode,
}: WorkflowNodeHeaderProps) {
  const isInsideSubflow = Boolean(node.parentGroupId);
  const isSubflowContainer = node.kind === "group" && subflowChildCount > 0;

  return (
    <GraphNodeHeader
      locked={isLocked}
      onPointerDown={(e) => {
        if (!isLocked && e.button === 0 && e.pointerType !== "touch") onStartDrag(node.id, e);
      }}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1">
        <GraphNodeDragHandle
          locked={isLocked}
          onPointerDown={(e) => {
            if (isLocked || e.button !== 0) return;
            e.stopPropagation();
            onStartDrag(node.id, e);
          }}
        />
        <button
          type="button"
          onClick={() => onSelect(node.id)}
          aria-label={`انتخاب ${node.label}`}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-start"
        >
          {!isLogicGate && (
            <span
              dir="ltr"
              className={`inline-flex shrink-0 items-center ${
                outputSignal ? "text-success" : "text-text-secondary"
              }`}
            >
              <WorkflowSchematicSymbol
                kind={node.kind}
                {...(node.isCustomGroup !== undefined ? { isCustomGroup: node.isCustomGroup } : {})}
                isInputSegment={isInputSegment}
                className="h-4 w-7"
              />
            </span>
          )}
          <span
            dir={isLogicGate ? "ltr" : undefined}
            className={`truncate text-xs font-bold text-text-primary ${
              isLogicGate ? "font-mono" : ""
            }`}
          >
            {node.label}
          </span>
          {isSubflowContainer && (
            <span className="shrink-0 font-mono text-xs tabular-nums text-accent3">
              · {subflowChildCount} گره
            </span>
          )}
        </button>
      </div>

      <div
        className="flex shrink-0 items-center gap-1"
        onPointerDown={(e) => {
          if (e.button !== 2 && e.pointerType !== "touch") e.stopPropagation();
        }}
      >
        {onToggleSubflowGroup && !isLocked && (
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={() => onToggleSubflowGroup(node.id)}
                  aria-label={
                    isInsideSubflow || isSubflowContainer
                      ? `جداسازی ${node.label} از زیرمدار`
                      : `گروه‌بندی ${node.label} در زیرمدار`
                  }
                  className={`inline-flex size-5 cursor-pointer items-center justify-center rounded-md transition-colors ${
                    isInsideSubflow || isSubflowContainer
                      ? "text-accent3 hover:bg-accent3-transparent"
                      : "text-text-muted hover:bg-secondary hover:text-text-primary"
                  }`}
                >
                  {isInsideSubflow || isSubflowContainer ? (
                    <Unlink className="size-3" />
                  ) : (
                    <Boxes className="size-3" />
                  )}
                </button>
              }
            />
            <TooltipContent>
              {isInsideSubflow || isSubflowContainer
                ? "جداسازی از باکس زیرمدار (Ctrl+G)"
                : "قرار دادن در باکس زیرمدار (Ctrl+G)"}
            </TooltipContent>
          </Tooltip>
        )}

        {hasInputPort && !isLogicGate && (
          <Tooltip>
            <TooltipTrigger
              render={
                <div
                  dir="ltr"
                  className="flex items-center gap-0.5 rounded-md border border-border-color bg-bg-main px-1 py-0.5 text-xs"
                >
                  <button
                    type="button"
                    disabled={inputCount <= minInputCount}
                    onClick={() => onChangeInputCount(-1)}
                    aria-label="کاهش تعداد ورودی"
                    className="inline-flex size-4 cursor-pointer items-center justify-center rounded text-text-muted hover:bg-secondary hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Minus className="size-2.5" />
                  </button>
                  <span className="min-w-[14px] text-center font-mono text-xs font-bold tabular-nums text-text-primary">
                    {inputCount}
                  </span>
                  <button
                    type="button"
                    disabled={inputCount >= 8}
                    onClick={() => onChangeInputCount(1)}
                    aria-label="افزایش تعداد ورودی"
                    className="inline-flex size-4 cursor-pointer items-center justify-center rounded text-text-muted hover:bg-secondary hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Plus className="size-2.5" />
                  </button>
                </div>
              }
            />
            <TooltipContent>تعداد ورودی‌ها</TooltipContent>
          </Tooltip>
        )}

        <button
          type="button"
          onClick={() => onDeleteNode(node.id)}
          aria-label={`حذف گره ${node.label}`}
          className="inline-flex size-5 cursor-pointer items-center justify-center rounded-md text-text-muted transition-colors hover:bg-destructive-soft hover:text-destructive"
        >
          <Trash2 className="size-3" />
        </button>
      </div>
    </GraphNodeHeader>
  );
}
