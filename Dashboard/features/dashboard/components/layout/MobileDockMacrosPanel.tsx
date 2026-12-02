"use client";

import { Check } from "@/components/ui/hugeicons-groups/controls";
import { Play, Settings2 } from "@/components/ui/hugeicons-groups/shell";
import {
  isMultiCharTextIcon,
  MacroGlyph,
} from "@/features/dashboard/components/widgets/MacroSidebar/macro-utils";
import type { Macro } from "@/features/iot/hooks/store/types";
import { cn } from "@/lib/utils";

interface MobileDockMacrosPanelProps {
  macros: readonly Macro[];
  recentMacroId: string | null;
  onExecuteMacro: (macro: Macro) => void;
  onManageMacros: () => void;
}

export default function MobileDockMacrosPanel({
  macros,
  recentMacroId,
  onExecuteMacro,
  onManageMacros,
}: MobileDockMacrosPanelProps) {
  return (
    <div className="flex w-[min(19rem,calc(100vw-3rem))] flex-col gap-1.5 p-0.5" dir="rtl">
      <div className="flex items-center justify-between border-b border-border-color/70 px-2 pb-1.5">
        <span className="text-[11px] font-medium text-text-muted">دکمه‌های سفارشی</span>
        <span className="font-mono text-[10px] tabular-nums text-text-muted">
          {macros.length} مورد
        </span>
      </div>

      <div className="custom-scrollbar flex max-h-56 flex-col gap-1 overflow-y-auto pe-0.5">
        {macros.map((macro) => {
          const isRecent = recentMacroId === macro.id;

          return (
            <button
              key={macro.id}
              type="button"
              onClick={() => onExecuteMacro(macro)}
              aria-label={`اجرای دکمه سفارشی ${macro.title}`}
              className={cn(
                "group flex min-h-11 w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl px-2 py-2 text-right transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 active:scale-[0.99]",
                isRecent
                  ? "bg-accent3/12 text-text-primary"
                  : "bg-bg-main/60 text-text-primary hover:bg-sidebar-hover",
              )}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span
                  className={cn(
                    "flex h-9 shrink-0 items-center justify-center rounded-xl border transition-colors duration-150",
                    isRecent
                      ? "border-accent3 bg-accent3 text-accent3-foreground"
                      : "border-border-color bg-card-bg-solid text-accent3 group-hover:border-accent3/40 group-hover:bg-accent3 group-hover:text-accent3-foreground",
                    isMultiCharTextIcon(macro.icon) ? "min-w-9 px-1.5" : "w-9",
                  )}
                >
                  <MacroGlyph icon={macro.icon} className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-text-primary">
                    {macro.title}
                  </span>
                  <span className="block text-[11px] tabular-nums text-text-muted">
                    {macro.actions.length} فرمان هم‌زمان
                  </span>
                </span>
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150",
                  isRecent
                    ? "border-accent3/40 bg-accent3/15 text-accent3"
                    : "border-transparent bg-secondary/70 text-text-muted group-hover:border-accent3/30 group-hover:bg-accent3/12 group-hover:text-accent3",
                )}
              >
                {isRecent ? (
                  <Check strokeWidth={2.2} className="size-3.5" />
                ) : (
                  <Play strokeWidth={2} className="size-3" />
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="border-t border-border-color/70 pt-1">
        <button
          type="button"
          onClick={onManageMacros}
          className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-text-secondary transition-colors hover:bg-sidebar-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
        >
          <Settings2 aria-hidden="true" className="size-3.5 shrink-0" />
          <span>مدیریت دکمه‌های سفارشی</span>
        </button>
      </div>
    </div>
  );
}
