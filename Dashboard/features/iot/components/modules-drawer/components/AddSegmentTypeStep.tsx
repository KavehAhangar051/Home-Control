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

export default function AddSegmentTypeStep({
  selectedType,
  setSelectedType,
  sourceMode,
  setSourceMode,
  auxNodes,
  onOpenAuxNodeModal,
  animationsEnabled = true,
}: AddSegmentTypeStepProps) {
  const selectionTransition = animationsEnabled ? "transition-colors" : "transition-none";

  return (
    <div className="space-y-4 @container sm:space-y-5">
      <fieldset aria-describedby="segment-type-hint" className="space-y-2">
        <legend className="text-base font-semibold leading-snug text-text-primary sm:text-lg">
          نوع قطعه
        </legend>
        <p id="segment-type-hint" className="text-xs leading-5 text-text-secondary">
          عملکرد موردنیاز را انتخاب کنید.
        </p>

        <div className="grid grid-cols-1 gap-2 @min-[420px]:grid-cols-2 sm:gap-2.5">
          {SEGMENT_TYPE_OPTIONS.map((option) => {
            const Icon = option.icon;
            const isSelected = selectedType === option.value;
            const hintId = `segment-type-${option.value}-hint`;

            return (
              <label
                key={option.value}
                className={cn(
                  "group flex min-h-[76px] cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-start focus-within:outline-none focus-within:ring-2 focus-within:ring-accent3 focus-within:ring-offset-2 focus-within:ring-offset-ring-offset",
                  selectionTransition,
                  "motion-reduce:transition-none",
                  isSelected
                    ? "border-accent3/45 bg-accent3/10"
                    : "border-border-color/70 bg-bg-main hover:border-border-color hover:bg-card-hover-bg",
                )}
              >
                <input
                  type="radio"
                  name="segment-type"
                  value={option.value}
                  checked={isSelected}
                  onChange={() => setSelectedType(option.value)}
                  aria-describedby={hintId}
                  className="sr-only"
                />
                <span
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-lg",
                    selectionTransition,
                    "motion-reduce:transition-none",
                    isSelected
                      ? "bg-accent3/15 text-accent3"
                      : "bg-card-bg-solid text-text-secondary group-hover:text-text-primary",
                  )}
                >
                  <Icon className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
                </span>

                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="block whitespace-normal break-words text-sm font-semibold leading-5 text-text-primary">
                    {option.label}
                  </span>
                  <span
                    id={hintId}
                    className="block text-xs leading-[1.35rem] text-text-secondary"
                  >
                    {option.summary}
                  </span>
                </span>

                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-[18px] shrink-0 items-center justify-center rounded-full",
                    selectionTransition,
                    "motion-reduce:transition-none",
                    isSelected
                      ? "bg-accent3 text-accent3-foreground"
                      : "border border-border-color/80 text-transparent",
                  )}
                >
                  <Check className="size-3" strokeWidth={2.6} />
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-text-primary">برد متصل</legend>
        <div className="grid grid-cols-2 gap-2">
          <label
            className={cn(
              "flex min-h-[62px] cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-start focus-within:outline-none focus-within:ring-2 focus-within:ring-accent3 focus-within:ring-offset-2 focus-within:ring-offset-ring-offset",
              selectionTransition,
              "motion-reduce:transition-none",
              sourceMode === "local"
                ? "border-accent3/45 bg-accent3/10"
                : "border-border-color/70 bg-bg-main hover:bg-card-hover-bg",
            )}
          >
            <input
              type="radio"
              name="segment-source"
              value="local"
              checked={sourceMode === "local"}
              onChange={() => setSourceMode("local")}
              className="sr-only"
            />
            <Server
              className={cn(
                "size-[18px] shrink-0",
                sourceMode === "local" ? "text-accent3" : "text-text-secondary",
              )}
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-semibold leading-5 text-text-primary sm:text-sm">
                برد مرکزی
              </span>
              <span className="block text-[11px] leading-4 text-text-secondary">
                ESP32
              </span>
            </span>
            {sourceMode === "local" && (
              <Check className="size-4 shrink-0 text-accent3" strokeWidth={2.5} aria-hidden="true" />
            )}
          </label>

          <label
            className={cn(
              "flex min-h-[62px] cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-start focus-within:outline-none focus-within:ring-2 focus-within:ring-accent3 focus-within:ring-offset-2 focus-within:ring-offset-ring-offset",
              selectionTransition,
              "motion-reduce:transition-none",
              sourceMode === "virtual"
                ? "border-accent3/45 bg-accent3/10"
                : "border-border-color/70 bg-bg-main hover:bg-card-hover-bg",
            )}
          >
            <input
              type="radio"
              name="segment-source"
              value="virtual"
              checked={sourceMode === "virtual"}
              onChange={() => setSourceMode("virtual")}
              className="sr-only"
            />
            <Cpu
              className={cn(
                "size-[18px] shrink-0",
                sourceMode === "virtual" ? "text-accent3" : "text-text-secondary",
              )}
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-semibold leading-5 text-text-primary sm:text-sm">
                برد کمکی
              </span>
              <span className="block text-[11px] leading-4 text-text-secondary">
                {auxNodes.length > 0
                  ? `${auxNodes.length} برد ثبت‌شده`
                  : "بی‌سیم · ESP-NOW"}
              </span>
            </span>
            {sourceMode === "virtual" && (
              <Check className="size-4 shrink-0 text-accent3" strokeWidth={2.5} aria-hidden="true" />
            )}
          </label>
        </div>

        {sourceMode === "virtual" && auxNodes.length === 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border-color/80 px-3 py-2.5 text-xs text-text-secondary">
            <p role="status">
              هنوز برد کمکی ثبت نشده است؛ ابتدا آن را تعریف کنید.
            </p>
            <button
              type="button"
              onClick={onOpenAuxNodeModal}
              className={cn(
                "inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold text-accent3 hover:bg-accent3/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                selectionTransition,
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
