"use client";

import {
  Box,
  Check,
  Frame,
  LayoutGrid,
  PanelsTopLeft,
} from "@/components/ui/dashboard-direct-icons";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { useIoTStore, type WorkspaceDisplayMode } from "@/features/iot";
import { triggerHaptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

interface AdvancedDisplayModeOption {
  id: Exclude<WorkspaceDisplayMode, "grid">;
  label: string;
  description: string;
  icon: typeof LayoutGrid;
}

const ADVANCED_DISPLAY_MODE_OPTIONS: readonly AdvancedDisplayModeOption[] = [
  {
    id: "trellis",
    label: "ترلیس",
    description: "چند پنجره و تب را هم‌زمان برای پایش بخش‌ها بچین.",
    icon: PanelsTopLeft,
  },
  {
    id: "canvas",
    label: "بوم آزاد",
    description: "قطعات را آزادانه جابه‌جا و اندازه‌گذاری کن؛ با بزرگ‌نمایی لمسی.",
    icon: Frame,
  },
  {
    id: "spatial",
    label: "سه‌بعدی",
    description: "قطعات را در نمای سه‌بعدی محیط ببینید و جابه‌جا کن.",
    icon: Box,
  },
];

export default function WorkspaceViewModeSelector() {
  const displayMode = useIoTStore((state) => state.workspaceDisplayMode);
  const setDisplayMode = useIoTStore((state) => state.setWorkspaceDisplayMode);
  const reduceMotion = useDashboardReducedMotion();
  const isGridSelected = displayMode === "grid";

  const transitionClasses = reduceMotion
    ? "transition-none"
    : "transition-[background-color,border-color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none";

  const handleSelectMode = (mode: WorkspaceDisplayMode) => {
    if (displayMode === mode) return;

    triggerHaptic("tap");
    setDisplayMode(mode);
  };

  return (
    <div className="space-y-fluid-md" dir="rtl">
      <fieldset className="space-y-fluid-xs">
        <legend className="text-xs font-semibold text-text-secondary sm:text-[13px]">
          نمای پیش‌فرض و پیشنهادی روزمره
        </legend>
        <button
          type="button"
          aria-pressed={isGridSelected}
          onClick={() => handleSelectMode("grid")}
          className={cn(
            "flex min-h-[6.25rem] w-full min-w-0 cursor-pointer flex-col items-stretch gap-2 rounded-xl border p-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
            transitionClasses,
            isGridSelected
              ? "border-accent3 bg-accent3/10"
              : "border-border-color bg-bg-main/70 hover:border-accent3/50 hover:bg-card-hover-bg",
          )}
        >
          <span className="flex min-w-0 w-full flex-wrap items-center justify-between gap-2">
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <span
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-lg border",
                  isGridSelected
                    ? "border-accent3/40 bg-accent3 text-accent3-foreground"
                    : "border-border-color bg-card-bg text-text-primary",
                )}
              >
                <LayoutGrid className="size-4" aria-hidden="true" />
              </span>
              <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span className="heading-item min-w-0 break-words">نمای شبکه‌ای</span>
                <span className="shrink-0 rounded-md bg-accent3/10 px-1.5 py-0.5 text-[10px] font-semibold text-accent3">
                  پیش‌فرض
                </span>
              </span>
            </span>
            <span
              className={cn(
                "inline-flex shrink-0 items-center gap-1 text-xs font-semibold",
                isGridSelected ? "text-accent3" : "text-text-secondary",
              )}
            >
              {isGridSelected && <Check className="size-4 shrink-0" aria-hidden="true" />}
              <span>{isGridSelected ? "فعال" : "انتخاب"}</span>
            </span>
          </span>
          <span className="block w-full line-clamp-2 text-xs leading-5 text-text-primary/85">
            چیدمان ستونی و منظم برای کنترل سریع گروه‌ها و قطعات.
          </span>
        </button>
      </fieldset>

      <fieldset className="space-y-fluid-xs">
        <legend className="text-xs font-semibold text-text-secondary sm:text-[13px]">
          نماهای پیشرفته
        </legend>
        <div className="grid grid-cols-1 gap-fluid-xs @lg/settings-card:grid-cols-2">
          {ADVANCED_DISPLAY_MODE_OPTIONS.map((option) => {
            const Icon = option.icon;
            const isSelected = displayMode === option.id;

            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleSelectMode(option.id)}
                className={cn(
                  "flex min-h-[6.25rem] w-full min-w-0 cursor-pointer flex-col items-stretch gap-2 rounded-xl border p-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                  transitionClasses,
                  isSelected
                    ? "border-accent3 bg-accent3/10"
                    : "border-border-color bg-bg-main/70 hover:border-accent3/50 hover:bg-card-hover-bg",
                )}
              >
                <span className="flex min-w-0 w-full flex-wrap items-center justify-between gap-2">
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <span
                      className={cn(
                        "grid size-8 shrink-0 place-items-center rounded-lg border",
                        isSelected
                          ? "border-accent3/40 bg-accent3 text-accent3-foreground"
                          : "border-border-color bg-card-bg text-text-primary",
                      )}
                    >
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <span className="heading-item min-w-0 break-words">{option.label}</span>
                  </span>
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1 text-xs font-semibold",
                      isSelected ? "text-accent3" : "text-text-secondary",
                    )}
                  >
                    {isSelected && <Check className="size-4 shrink-0" aria-hidden="true" />}
                    <span>{isSelected ? "فعال" : "انتخاب"}</span>
                  </span>
                </span>
                <span className="block w-full line-clamp-2 text-xs leading-5 text-text-primary/85">
                  {option.description}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}
