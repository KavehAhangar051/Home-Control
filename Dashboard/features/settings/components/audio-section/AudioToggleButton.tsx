"use client";

import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { TextShimmer } from "@/components/motion/text-shimmer";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Activity, VolumeX } from "@/components/ui/hugeicons-groups/media";
import { Toggle } from "@/components/ui/toggle";
import { triggerHaptic } from "@/lib/haptics";

interface Props {
  isMusicOn: boolean;
  isLoading: boolean;
  onToggle: () => void;
}

export function AudioToggleButton({ isMusicOn, isLoading, onToggle }: Props) {
  const reduceMotion = useDashboardReducedMotion();

  const handleToggle = () => {
    if (isLoading) return;
    triggerHaptic(isMusicOn ? "toggleOff" : "toggleOn");
    onToggle();
  };

  return (
    <div>
      <Toggle
        variant="outline"
        pressed={isMusicOn}
        onPressedChange={handleToggle}
        disabled={isLoading}
        aria-label="موزیک پس‌زمینه"
        className={`switch-toggle flex h-auto min-h-16 w-full min-w-0 items-center justify-between gap-3 whitespace-normal rounded-xl border p-3 text-start transition-[background-color,border-color] duration-150 hover:bg-card-hover-bg hover:text-text-primary focus-visible:ring-accent3 sm:p-4 ${
          isMusicOn
            ? "border-accent3 bg-accent3-transparent shadow-accent3-transparent"
            : "border-border-color bg-card-bg-solid hover:border-text-muted"
        } ${isLoading ? "cursor-not-allowed opacity-70" : ""}`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div
            className={`shrink-0 rounded-xl p-2.5 transition-colors duration-200 ${
              isMusicOn
                ? "border border-accent3/30 bg-accent3-transparent text-accent3"
                : "bg-card-hover-bg text-text-muted"
            }`}
          >
            {isMusicOn ? (
              <Activity
                className={`size-5 ${reduceMotion ? "" : "animate-pulse"}`}
                aria-hidden="true"
              />
            ) : (
              <VolumeX className="size-5" aria-hidden="true" />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-0.5 text-start">
            <span
              className={`block break-words text-sm font-bold transition-colors ${
                isMusicOn ? "text-accent3" : "text-text-secondary"
              }`}
            >
              موزیک پس‌زمینه
            </span>
            <span className="block break-words text-xs leading-relaxed text-text-muted">
              {isLoading ? (
                <TextShimmer duration={1.6}>در حال بارگذاری...</TextShimmer>
              ) : isMusicOn ? (
                "فعال · در حال پخش"
              ) : (
                "غیرفعال · متوقف"
              )}
            </span>
          </div>
        </div>

        <GrainToggleEffect
          value={isMusicOn}
          size="sm"
          onColor="var(--accent3)"
          offColor="var(--card-hover-bg)"
          reducedMotion={reduceMotion}
          className="shrink-0"
        />
      </Toggle>
    </div>
  );
}
