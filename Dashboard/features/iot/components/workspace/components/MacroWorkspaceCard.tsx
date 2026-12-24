"use client";

import React from "react";
import { Card } from "@/components/ui/card";
import type { Macro } from "@/features/iot/services/config/types";
import { getSegmentIcon, hasIcon } from "@/features/iot/utils/icons";
import { triggerHaptic } from "@/lib/haptics";

interface MacroWorkspaceCardProps {
  macro: Macro;
  onExecute?: (macro: Macro) => void;
  isCompact?: boolean;
  isUltraCompact?: boolean;
  isSelected?: boolean;
  isDragging?: boolean;
}

function MacroWorkspaceCard({
  macro,
  onExecute,
  isCompact = false,
  isUltraCompact = false,
  isSelected = false,
  isDragging = false,
}: MacroWorkspaceCardProps) {
  const Icon = macro.icon && hasIcon(macro.icon) ? getSegmentIcon(macro.icon) : null;

  const borderClass = isDragging
    ? "!border-accent3 ring-2 ring-accent3/40 shadow-2xl"
    : isSelected
      ? "!border-accent3 ring-2 ring-accent3/35 shadow-lg"
      : "!border-border-color";

  return (
    <Card
      className={`relative flex h-full min-w-0 flex-col !gap-0 !overflow-hidden !rounded-xl !bg-card-bg !p-0 !shadow-none ${
        borderClass
      }`}
    >
      <button
        type="button"
        disabled={!onExecute}
        onClick={() => {
          triggerHaptic("macro");
          onExecute?.(macro);
        }}
        aria-label={"اجرای دکمه سفارشی " + macro.title}
        className={`group flex h-full w-full min-w-0 cursor-pointer flex-col justify-between text-start transition-[background-color,border-color] duration-150 hover:bg-card-hover-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent3 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none ${
          isUltraCompact
            ? "min-h-0 gap-1.5 p-1.5"
            : isCompact
              ? "min-h-0 gap-2 p-2"
              : "min-h-[108px] gap-3 p-3"
        }`}
      >
        <span className={`flex min-w-0 items-center ${isUltraCompact ? "gap-1.5" : "gap-2.5"}`}>
          <span
            className={`flex shrink-0 items-center justify-center rounded-lg border border-border-color bg-bg-main text-accent3 transition-colors group-hover:border-accent3/40 group-hover:bg-accent3 group-hover:text-accent3-foreground ${
              isUltraCompact ? "size-7" : isCompact ? "size-8" : "size-9"
            }`}
          >
            {Icon ? (
              <Icon
                className={isUltraCompact ? "size-3.5" : "size-4"}
                strokeWidth={1.8}
                aria-hidden="true"
              />
            ) : (
              <span className="text-base leading-none" aria-hidden="true">
                {macro.icon || "⚡"}
              </span>
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span
              className="block truncate text-sm font-semibold text-text-primary"
              title={macro.title}
            >
              {macro.title}
            </span>
            {!isUltraCompact && (
              <span className="mt-0.5 block text-micro text-text-muted">دکمه سفارشی</span>
            )}
          </span>
        </span>
        <span className="flex items-center justify-between gap-2">
          {!isUltraCompact && (
            <span className="text-xs text-text-secondary">
              <bdi dir="ltr" className="font-mono tabular-nums">
                {macro.actions.length}
              </bdi>{" "}
              عملیات
            </span>
          )}
          <span
            className={`rounded-lg border border-accent3/30 bg-accent3/10 font-semibold text-accent3 ${
              isUltraCompact ? "px-1.5 py-0.5 text-nano" : "px-2.5 py-1 text-xs"
            }`}
          >
            اجرا
          </span>
        </span>
      </button>
    </Card>
  );
}

export default React.memo(MacroWorkspaceCard);
