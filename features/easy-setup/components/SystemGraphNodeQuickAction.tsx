"use client";

import type React from "react";
import {
  Activity,
  Boxes,
  ClockIcon,
  Cpu,
  Globe,
  Lightbulb,
  Play,
  Power,
  SlidersHorizontal,
  Sparkles,
  Square,
} from "@/components/ui/dashboard-direct-icons";
import { Settings2 } from "@/components/ui/hugeicons-groups/navigation";
import { Mic, Zap } from "@/components/ui/hugeicons-groups/shell";
import type { EasySetupNode } from "../model/easySetupTypes";

export function resolveSystemNodeIcon(node: EasySetupNode) {
  switch (node.kind) {
    case "macro":
      return Zap;
    case "voice":
      return Mic;
    case "lighting":
      return Sparkles;
    case "automation":
      return ClockIcon;
    case "segment_input":
      return node.isAnalog ? Activity : SlidersHorizontal;
    case "segment_output":
      return node.isLighting ? Lightbulb : Power;
    case "custom_group":
      return Boxes;
    case "aux_node":
    case "hw_module":
      return Cpu;
    case "composite_device":
      return Globe;
    case "system_settings":
      return Settings2;
  }
}

interface SystemGraphNodeQuickActionProps {
  node: EasySetupNode;
  onExecuteMacro: (macroId: string) => void;
  onToggleFlasher: () => void;
  onTogglePin: (pin: string) => void;
  onSetCustomGroupAllState: (groupId: string, state: boolean) => void;
  onOpenBoardRules: (segmentId: string) => void;
  onToggleAutomation: (automationId: string) => void;
  stopPointerDown: (e: React.PointerEvent) => void;
}

export function SystemGraphNodeQuickAction({
  node,
  onExecuteMacro,
  onToggleFlasher,
  onTogglePin,
  onSetCustomGroupAllState,
  onOpenBoardRules,
  onToggleAutomation,
  stopPointerDown,
}: SystemGraphNodeQuickActionProps) {
  switch (node.kind) {
    case "macro":
      return (
        <button
          type="button"
          onPointerDown={stopPointerDown}
          onClick={(e) => {
            e.stopPropagation();
            onExecuteMacro(node.entityId);
          }}
          aria-label={`اجرای دکمه ${node.title}`}
          title={`اجرای دکمه ${node.title}`}
          className="pointer-events-auto inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md border border-accent3/50 bg-accent3/10 px-2 text-xs font-bold text-accent3 transition-colors hover:bg-accent3 hover:text-accent3-foreground pointer-coarse:min-h-9"
        >
          <Play className="size-3.5" aria-hidden="true" />
          <span>اجرا</span>
        </button>
      );

    case "lighting":
      return (
        <button
          type="button"
          onPointerDown={stopPointerDown}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFlasher();
          }}
          aria-label={node.active ? "توقف رقص نور" : "شروع رقص نور"}
          title={node.active ? "توقف رقص نور" : "شروع رقص نور"}
          className={`pointer-events-auto inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border px-2 text-xs font-bold transition-colors ${
            node.active
              ? "border-destructive/50 bg-destructive-soft text-destructive hover:bg-destructive hover:text-destructive-foreground"
              : "border-success/50 bg-success/15 text-success hover:bg-success hover:text-white"
          }`}
        >
          {node.active ? (
            <>
              <Square className="size-3" aria-hidden="true" />
              <span>توقف رقص نور</span>
            </>
          ) : (
            <>
              <Play className="size-3" aria-hidden="true" />
              <span>شروع رقص نور</span>
            </>
          )}
        </button>
      );

    case "segment_output": {
      if (!node.pin) return null;

      const pin = node.pin;

      return (
        <button
          type="button"
          onPointerDown={stopPointerDown}
          onClick={(e) => {
            e.stopPropagation();
            onTogglePin(pin);
          }}
          aria-pressed={node.active}
          aria-label={node.active ? `خاموش کردن ${node.title}` : `روشن کردن ${node.title}`}
          title={node.active ? `خاموش کردن ${node.title}` : `روشن کردن ${node.title}`}
          className={`pointer-events-auto inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border px-2 text-xs font-bold transition-colors ${
            node.active
              ? "border-success/50 bg-success/15 text-success hover:bg-success hover:text-white"
              : "border-border-color bg-bg-main text-text-secondary hover:border-accent3 hover:text-accent3"
          }`}
        >
          <Power className="size-3" aria-hidden="true" />
          <span>{node.active ? "روشن" : "خاموش"}</span>
        </button>
      );
    }

    case "custom_group": {
      const allOn = Boolean(node.memberCount && node.memberActiveCount === node.memberCount);

      return (
        <button
          type="button"
          disabled={!node.memberCount}
          onPointerDown={stopPointerDown}
          onClick={(e) => {
            e.stopPropagation();
            onSetCustomGroupAllState(node.entityId, !allOn);
          }}
          aria-pressed={allOn}
          aria-label={
            allOn ? `خاموش کردن همه خروجی‌های ${node.title}` : `روشن کردن همه خروجی‌های ${node.title}`
          }
          title={
            allOn ? `خاموش کردن همه خروجی‌های ${node.title}` : `روشن کردن همه خروجی‌های ${node.title}`
          }
          className={`pointer-events-auto inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md border px-2 text-xs font-bold transition-colors disabled:opacity-40 pointer-coarse:min-h-9 ${
            allOn
              ? "border-success/50 bg-success/15 text-success hover:bg-success hover:text-white"
              : "border-border-color bg-bg-main text-text-secondary hover:border-accent3 hover:text-accent3"
          }`}
        >
          <Power className="size-3" aria-hidden="true" />
          <span>{allOn ? "خاموش همه" : "روشن همه"}</span>
        </button>
      );
    }

    case "segment_input":
      return (
        <button
          type="button"
          onPointerDown={stopPointerDown}
          onClick={(e) => {
            e.stopPropagation();
            onOpenBoardRules(node.entityId);
          }}
          aria-label={`ویرایش شرط‌های برد ${node.title}`}
          title={`ویرایش شرط‌های برد ${node.title}`}
          className="pointer-events-auto inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-accent3/50 bg-accent3/10 px-2 text-xs font-bold text-accent3 transition-colors hover:bg-accent3 hover:text-accent3-foreground"
        >
          <SlidersHorizontal className="size-3" aria-hidden="true" />
          <span>شرط برد</span>
        </button>
      );

    case "automation":
      return (
        <button
          type="button"
          onPointerDown={stopPointerDown}
          onClick={(e) => {
            e.stopPropagation();
            onToggleAutomation(node.entityId);
          }}
          aria-label={node.active ? `غیرفعال کردن ${node.title}` : `فعال کردن ${node.title}`}
          title={node.active ? `غیرفعال کردن ${node.title}` : `فعال کردن ${node.title}`}
          className={`pointer-events-auto inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border px-2 text-xs font-bold transition-colors ${
            node.active
              ? "border-success/50 bg-success/15 text-success"
              : "border-border-color bg-bg-main text-text-muted"
          }`}
        >
          <span>{node.active ? "فعال" : "غیرفعال"}</span>
        </button>
      );

    default:
      return null;
  }
}
