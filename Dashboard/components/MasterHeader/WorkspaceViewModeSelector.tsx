"use client";

import {
  Box,
  Check,
  ChevronLeft,
  Frame,
  LayoutGrid,
  PanelsTopLeft,
  Sparkles,
  Workflow,
} from "lucide-react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { useBridgeAuthUser, useIoTStore, type WorkspaceDisplayMode } from "@/features/iot";
import { canBridgeUserView } from "@/lib/authSessionBridge";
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
    description: "پنجره‌های هم‌زمان و تب‌دار برای رصد چند بخش در یک صفحه.",
    icon: PanelsTopLeft,
  },
  {
    id: "canvas",
    label: "بوم آزاد",
    description: "صفحه گسترده با چیدمان دلخواه، تغییر اندازه و بزرگ‌نمایی لمسی.",
    icon: Frame,
  },
  {
    id: "spatial",
    label: "سه‌بعدی",
    description: "چیدمان حجمی قطعات روی نقشه سه‌بعدی محیط با زاویه دید پرسپکتیو.",
    icon: Box,
  },
];

export default function WorkspaceViewModeSelector() {
  const displayMode = useIoTStore((s) => s.workspaceDisplayMode);
  const setDisplayMode = useIoTStore((s) => s.setWorkspaceDisplayMode);
  const setActiveAutomationsTab = useIoTStore((s) => s.setActiveAutomationsTab);
  const setActiveWorkspaceView = useIoTStore((s) => s.setActiveWorkspaceView);
  const bridgeUser = useBridgeAuthUser();
  const reduceMotion = useDashboardReducedMotion();

  const canAccessAutomations = canBridgeUserView(bridgeUser, "automations");
  const isGridSelected = displayMode === "grid";

  const transitionClasses = reduceMotion
    ? "transition-none"
    : "transition-[background-color,border-color] duration-150 ease-out motion-reduce:transition-none";

  const handleSelectMode = (mode: WorkspaceDisplayMode) => {
    if (displayMode !== mode) {
      triggerHaptic("tap");
      setDisplayMode(mode);
    }
  };

  const handleOpenWorkflows = () => {
    if (!canAccessAutomations) return;

    triggerHaptic("tap");
    setActiveAutomationsTab("workflows");
    setActiveWorkspaceView("automations");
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
            "flex min-h-16 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border p-3.5 text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
            transitionClasses,
            isGridSelected
              ? "border-accent3 bg-accent3/10"
              : "border-border-color bg-bg-main/70 hover:border-accent3/50 hover:bg-card-hover-bg",
          )}
        >
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-xl border",
                isGridSelected
                  ? "border-accent3/40 bg-accent3 text-accent3-foreground"
                  : "border-border-color bg-card-bg text-text-primary",
              )}
            >
              <LayoutGrid className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-sm font-semibold text-text-primary">نمای شبکه‌ای</span>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-accent3">
                  <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>پیش‌فرض و پیشنهادی</span>
                </span>
              </div>
              <p className="text-xs leading-5 text-text-primary/85">
                چیدمان منظم و ستونی گروه‌ها و قطعات؛ سریع‌ترین و ساده‌ترین نما برای کنترل روزمره.
              </p>
            </div>
          </div>

          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1 text-xs font-semibold",
              isGridSelected ? "text-accent3" : "text-text-secondary",
            )}
          >
            {isGridSelected && <Check className="size-4 shrink-0" aria-hidden="true" />}
            <span>{isGridSelected ? "فعال" : "انتخاب"}</span>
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
                  "flex min-h-16 w-full cursor-pointer items-start justify-between gap-2.5 rounded-xl border p-3 text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                  transitionClasses,
                  isSelected
                    ? "border-accent3 bg-accent3/10"
                    : "border-border-color bg-bg-main/70 hover:border-accent3/50 hover:bg-card-hover-bg",
                )}
              >
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-lg border",
                      isSelected
                        ? "border-accent3/40 bg-accent3 text-accent3-foreground"
                        : "border-border-color bg-card-bg text-text-primary",
                    )}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <span className="block text-sm font-semibold text-text-primary">
                      {option.label}
                    </span>
                    <p className="text-xs leading-5 text-text-primary/85">{option.description}</p>
                  </div>
                </div>

                <span
                  className={cn(
                    "mt-0.5 inline-flex shrink-0 items-center gap-1 text-xs font-semibold",
                    isSelected ? "text-accent3" : "text-text-secondary",
                  )}
                >
                  {isSelected && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                  <span>{isSelected ? "فعال" : "انتخاب"}</span>
                </span>
              </button>
            );
          })}

          <button
            type="button"
            disabled={!canAccessAutomations}
            onClick={handleOpenWorkflows}
            className={cn(
              "flex min-h-16 w-full cursor-pointer items-start justify-between gap-2.5 rounded-xl border border-border-color bg-bg-main/70 p-3 text-right hover:border-accent3/50 hover:bg-card-hover-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:cursor-not-allowed disabled:opacity-60",
              transitionClasses,
            )}
          >
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border-color bg-card-bg text-text-primary">
                <Workflow className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <span className="block text-sm font-semibold text-text-primary">
                  جریان‌های خودکار
                </span>
                <p className="text-xs leading-5 text-text-primary/85">
                  طراحی گراف بصری برای اتصال خودکار محرک‌ها و شرط‌ها به خروجی‌ها.
                </p>
              </div>
            </div>

            <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-xs font-medium text-text-primary/85">
              {canAccessAutomations ? (
                <>
                  <span>باز کردن</span>
                  <ChevronLeft className="size-3.5 shrink-0" aria-hidden="true" />
                </>
              ) : (
                <span>محدود</span>
              )}
            </span>
          </button>
        </div>
      </fieldset>
    </div>
  );
}
