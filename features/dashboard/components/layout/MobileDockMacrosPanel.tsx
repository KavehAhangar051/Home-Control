"use client";

import { Check } from "@/components/ui/hugeicons-groups/controls";
import { Settings2 } from "@/components/ui/hugeicons-groups/shell";
import {
  isMultiCharTextIcon,
  MacroGlyph,
} from "@/features/dashboard/components/widgets/MacroSidebar/macro-utils";
import type { Macro } from "@/features/iot";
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
    <div className="@container/mobile-macros flex w-full min-w-0 flex-col gap-1.5 p-0.5" dir="rtl">
      <div className="flex items-center justify-between gap-2 px-1 pb-0.5">
        <span className="text-xs font-semibold leading-5 text-text-secondary">دکمه‌های سفارشی</span>
        <span className="text-xs text-text-muted">
          <bdi dir="ltr" className="font-mono tabular-nums">
            {macros.length}
          </bdi>{" "}
          مورد
        </span>
      </div>
      <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {recentMacroId
          ? `ماکرو ${macros.find((macro) => macro.id === recentMacroId)?.title ?? ""} اجرا شد`
          : ""}
      </span>

      <div className="custom-scrollbar flex max-h-60 flex-col gap-1 overflow-y-auto overscroll-contain pe-0.5">
        {macros.map((macro) => {
          const isRecent = recentMacroId === macro.id;

          return (
            <button
              key={macro.id}
              type="button"
              onClick={() => onExecuteMacro(macro)}
              aria-label={`اجرای دکمه سفارشی ${macro.title}`}
              data-icon-active={isRecent ? "" : undefined}
              className={cn(
                "group flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xl border px-2 py-1 text-start @max-xs/mobile-macros:gap-1.5 @max-xs/mobile-macros:px-1.5 [-webkit-tap-highlight-color:transparent] transition-[background-color,border-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 active:scale-[0.98]",
                isRecent
                  ? "border-accent3/45 bg-accent3/12 text-text-primary"
                  : "border-transparent bg-bg-main/60 text-text-primary hover:border-border-color hover:bg-sidebar-hover",
              )}
            >
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150",
                  isRecent
                    ? "border-accent3 bg-accent3 text-accent3-foreground"
                    : "border-border-color bg-card-bg-solid text-accent3 group-hover:border-accent3/40 group-hover:bg-accent3 group-hover:text-accent3-foreground",
                  isMultiCharTextIcon(macro.icon) && "min-w-8 px-1.5",
                )}
              >
                <MacroGlyph
                  {...(macro.icon !== undefined ? { icon: macro.icon } : {})}
                  className="size-4"
                />
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className="block truncate text-xs font-semibold leading-4 text-text-primary"
                  title={macro.title}
                >
                  {macro.title}
                </span>
                <span className="block truncate text-xs leading-5 text-text-secondary">
                  <bdi dir="ltr" className="tabular-nums">
                    {macro.actions.length}
                  </bdi>{" "}
                  فرمان هم‌زمان
                </span>
              </span>
              {isRecent && (
                <Check
                  aria-hidden="true"
                  strokeWidth={2.4}
                  className="size-4 shrink-0 text-accent3"
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="pt-0.5">
        <button
          type="button"
          onClick={onManageMacros}
          className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-text-secondary transition-colors hover:bg-sidebar-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
        >
          <Settings2 aria-hidden="true" className="size-3.5 shrink-0" />
          <span>مدیریت دکمه‌های سفارشی</span>
        </button>
      </div>
    </div>
  );
}
