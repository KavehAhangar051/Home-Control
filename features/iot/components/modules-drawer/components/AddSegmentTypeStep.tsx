"use client";

import { Check, Cpu, Server } from "@/components/ui/hugeicons-groups/controls";
import { Plus } from "@/components/ui/hugeicons-groups/shell";
import type { AuxNodeConfig } from "@/features/iot/services/config/types";
import { cn } from "@/lib/utils";
import type { SegmentSourceMode } from "../hooks/useAddSegmentForm";
import { SEGMENT_TYPE_OPTIONS } from "./segmentWizardMeta";

interface AddSegmentTypeStepProps {
  selectedType: string;
  setSelectedType: (val: string) => void;
  sourceMode: SegmentSourceMode;
  setSourceMode: (mode: SegmentSourceMode) => void;
  auxNodes: AuxNodeConfig[];
  onOpenAuxNodeModal: () => void;
  animationsEnabled?: boolean;
}

/**
 * Step 0 of AddSegmentForm: selects hardware segment category and source board
 * (central ESP32 hub or wireless auxiliary ESP board).
 */
export default function AddSegmentTypeStep({
  selectedType,
  setSelectedType,
  sourceMode,
  setSourceMode,
  auxNodes,
  onOpenAuxNodeModal,
  animationsEnabled = true,
}: AddSegmentTypeStepProps) {
  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="space-y-2.5 sm:space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-bold leading-snug text-text-primary sm:text-lg">
            نوع قطعه
          </h2>
          <span className="text-xs text-text-secondary">عملکرد سخت‌افزاری روی پایه</span>
        </div>

        <fieldset
          aria-label="نوع قطعه"
          className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2 sm:gap-3"
        >
          {SEGMENT_TYPE_OPTIONS.map((option) => {
            const Icon = option.icon;
            const isSelected = selectedType === option.value;

            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedType(option.value)}
                className={cn(
                  "group relative flex min-h-24 cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset sm:gap-3.5 sm:p-4",
                  animationsEnabled ? "transition-[border-color,background-color]" : "transition-none",
                  "motion-reduce:transition-none",
                  isSelected
                    ? "border-accent3 bg-accent3/10 ring-1 ring-accent3/25"
                    : "border-border-color bg-bg-main hover:border-text-muted/50 hover:bg-card-hover-bg",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl border",
                    animationsEnabled ? "transition-colors" : "transition-none",
                    "motion-reduce:transition-none",
                    isSelected
                      ? "border-accent3/30 bg-accent3 text-accent3-foreground"
                      : "border-border-color bg-card-bg-solid text-text-secondary group-hover:text-text-primary",
                  )}
                >
                  <Icon className="size-5" strokeWidth={1.75} aria-hidden="true" />
                </span>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-sans text-sm font-bold leading-5 text-text-primary sm:text-[15px] sm:leading-6">
                      {option.label}
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex size-5 shrink-0 items-center justify-center rounded-full border",
                        animationsEnabled ? "transition-colors" : "transition-none",
                        "motion-reduce:transition-none",
                        isSelected
                          ? "border-accent3 bg-accent3 text-accent3-foreground"
                          : "border-border-color bg-transparent text-transparent",
                      )}
                    >
                      <Check className="size-3" strokeWidth={2.5} />
                    </span>
                  </div>

                  <p className="text-xs leading-5 text-text-secondary sm:text-[13px]">
                    {option.summary}
                  </p>
                  <p
                    className="text-right font-mono text-[11px] font-medium text-text-muted"
                    dir="ltr"
                  >
                    {option.hardwareSpec}
                  </p>
                </div>
              </button>
            );
          })}
        </fieldset>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-bold text-text-primary sm:text-base">برد متصل</legend>
        <div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2 sm:gap-3">
          <button
            type="button"
            aria-pressed={sourceMode === "local"}
            onClick={() => setSourceMode("local")}
            className={cn(
              "flex min-h-20 cursor-pointer items-center gap-3 rounded-xl border p-3.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset sm:gap-3.5 sm:p-4",
              animationsEnabled ? "transition-[border-color,background-color]" : "transition-none",
              "motion-reduce:transition-none",
              sourceMode === "local"
                ? "border-accent3 bg-accent3/10 ring-1 ring-accent3/25"
                : "border-border-color bg-bg-main hover:border-text-muted/50 hover:bg-card-hover-bg",
            )}
          >
            <span className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-xl border",
              animationsEnabled ? "transition-colors" : "transition-none",
              "motion-reduce:transition-none",
              sourceMode === "local"
                ? "border-accent3/30 bg-accent3 text-accent3-foreground"
                : "border-border-color bg-card-bg-solid text-text-secondary",
            )}>
              <Server className="size-5" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1 space-y-0.5">
              <span className="block truncate text-sm font-bold text-text-primary sm:text-[15px]">
                برد مرکزی (ESP32)
              </span>
              <span className="block text-xs leading-5 text-text-secondary sm:text-[13px]">
                پایه‌های مستقیم هاب اصلی
              </span>
            </span>
            <span aria-hidden="true" className={cn(
              "flex size-5 shrink-0 items-center justify-center rounded-full border",
              animationsEnabled ? "transition-colors" : "transition-none",
              "motion-reduce:transition-none",
              sourceMode === "local"
                ? "border-accent3 bg-accent3 text-accent3-foreground"
                : "border-border-color bg-transparent text-transparent",
            )}>
              <Check className="size-3" strokeWidth={2.5} />
            </span>
          </button>

          <button
            type="button"
            aria-pressed={sourceMode === "virtual"}
            onClick={() => setSourceMode("virtual")}
            className={cn(
              "flex min-h-20 cursor-pointer items-center gap-3 rounded-xl border p-3.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset sm:gap-3.5 sm:p-4",
              animationsEnabled ? "transition-[border-color,background-color]" : "transition-none",
              "motion-reduce:transition-none",
              sourceMode === "virtual"
                ? "border-accent3 bg-accent3/10 ring-1 ring-accent3/25"
                : "border-border-color bg-bg-main hover:border-text-muted/50 hover:bg-card-hover-bg",
            )}
          >
            <span className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-xl border",
              animationsEnabled ? "transition-colors" : "transition-none",
              "motion-reduce:transition-none",
              sourceMode === "virtual"
                ? "border-accent3/30 bg-accent3 text-accent3-foreground"
                : "border-border-color bg-card-bg-solid text-text-secondary",
            )}>
              <Cpu className="size-5" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1 space-y-0.5">
              <span className="block truncate text-sm font-bold text-text-primary sm:text-[15px]">
                برد کمکی بی‌سیم
              </span>
              <span className="block text-xs leading-5 text-text-secondary sm:text-[13px]">
                {auxNodes.length > 0
                  ? `${auxNodes.length} برد ثبت‌شده · متصل به هاب`
                  : "ماژول جانبی ESP-NOW"}
              </span>
            </span>
            <span aria-hidden="true" className={cn(
              "flex size-5 shrink-0 items-center justify-center rounded-full border",
              animationsEnabled ? "transition-colors" : "transition-none",
              "motion-reduce:transition-none",
              sourceMode === "virtual"
                ? "border-accent3 bg-accent3 text-accent3-foreground"
                : "border-border-color bg-transparent text-transparent",
            )}>
              <Check className="size-3" strokeWidth={2.5} />
            </span>
          </button>
        </div>

        {sourceMode === "virtual" && auxNodes.length === 0 && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border-color bg-bg-main px-4 py-3 text-xs text-text-secondary">
            <span>هنوز برد کمکی ثبت نشده است؛ برای انتخاب پایه ابتدا برد را تعریف کنید.</span>
            <button
              type="button"
              onClick={onOpenAuxNodeModal}
              className={cn(
                "inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-accent3/40 bg-accent3/10 px-3 text-xs font-semibold text-accent3 hover:bg-accent3 hover:text-accent3-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                animationsEnabled ? "transition-colors" : "transition-none",
                "motion-reduce:transition-none",
              )}
            >
              <Plus className="size-3.5" strokeWidth={2.25} aria-hidden="true" />
              <span>ثبت برد کمکی</span>
            </button>
          </div>
        )}
      </fieldset>
    </div>
  );
}
