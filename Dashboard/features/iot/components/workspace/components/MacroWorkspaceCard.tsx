"use client";

import React from "react";
import { Card } from "@/components/ui/card";
import type { Macro } from "@/features/iot/services/config/types";
import { getSegmentIcon, hasIcon } from "@/features/iot/utils/icons";
import { triggerHaptic } from "@/lib/haptics";

interface MacroWorkspaceCardProps {
  macro: Macro;
  onExecute?: (macro: Macro) => void;
}

function MacroWorkspaceCard({ macro, onExecute }: MacroWorkspaceCardProps) {
  const Icon = macro.icon && hasIcon(macro.icon) ? getSegmentIcon(macro.icon) : null;

  return (
    <Card className="relative flex h-full min-w-0 flex-col !gap-0 !overflow-hidden !rounded-xl !border-border-color !bg-card-bg !p-0 !shadow-none">
      <button
        type="button"
        disabled={!onExecute}
        onClick={() => {
          triggerHaptic("macro");
          onExecute?.(macro);
        }}
        aria-label={"اجرای دکمه سفارشی " + macro.title}
        className="group flex min-h-[108px] h-full w-full min-w-0 cursor-pointer flex-col justify-between gap-3 p-3 text-start transition-[background-color,border-color] duration-150 hover:bg-card-hover-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent3 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border-color bg-bg-main text-accent3 transition-colors group-hover:border-accent3/40 group-hover:bg-accent3 group-hover:text-accent3-foreground">
            {Icon ? (
              <Icon className="size-4" strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <span className="text-base leading-none" aria-hidden="true">{macro.icon || "⚡"}</span>
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-text-primary" title={macro.title}>
              {macro.title}
            </span>
            <span className="mt-0.5 block text-[11px] text-text-muted">دکمه سفارشی</span>
          </span>
        </span>
        <span className="flex items-center justify-between gap-2">
          <span className="text-xs text-text-secondary">
            <bdi dir="ltr" className="font-mono tabular-nums">{macro.actions.length}</bdi> عملیات
          </span>
          <span className="rounded-lg border border-accent3/30 bg-accent3/10 px-2.5 py-1 text-xs font-semibold text-accent3">
            اجرا
          </span>
        </span>
      </button>
    </Card>
  );
}

export default React.memo(MacroWorkspaceCard);
