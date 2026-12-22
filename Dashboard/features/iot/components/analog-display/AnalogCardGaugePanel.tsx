"use client";

import { type ReactNode, memo } from "react";
import { RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { AnalogDial } from "./AnalogDial";
import type { AnalogDisplay } from "./resolveAnalogDisplay";

interface AnalogCardGaugePanelProps {
  display: AnalogDisplay;
  value: number | null;
  title: string;
  icon: ReactNode;
  isAlertHigh: boolean;
  isRefreshing: boolean;
  isCompact: boolean;
  isUltraCompact: boolean;
  animationsEnabled: boolean;
  onRefresh: () => void;
}

/**
 * Gauge-mode layout for the dashboard segment card: title row with the instant
 * read action, then the shared dial. The dial owns every visual decision, so the
 * card cannot drift from the analytics gauge.
 */
export const AnalogCardGaugePanel = memo(function AnalogCardGaugePanel({
  display,
  value,
  title,
  icon,
  isAlertHigh,
  isRefreshing,
  isCompact,
  isUltraCompact,
  animationsEnabled,
  onRefresh,
}: AnalogCardGaugePanelProps) {
  const dialMaxWidth = isUltraCompact ? "max-w-28" : isCompact ? "max-w-34" : "max-w-40";

  return (
    <section
      aria-label={`${title}: ${display.format(value)} ${display.unit}`.trim()}
      className="flex size-full min-h-0 flex-col gap-0.5 px-1.5 py-1 text-text-primary"
    >
      <div className="flex min-h-8 min-w-0 shrink-0 items-center justify-between gap-2 pe-12">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="flex size-7 shrink-0 items-center justify-center text-text-secondary"
          >
            {icon}
          </span>
          <span className="truncate text-sm font-semibold" title={title}>
            {title}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {isAlertHigh ? (
            <span className="rounded-md border border-border-color px-1.5 py-0.5 text-[10px] font-medium text-text-secondary">
              هشدار
            </span>
          ) : null}
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={onRefresh}
                  aria-label={`خواندن آنی ${title}`}
                  className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-secondary text-text-secondary transition-colors hover:text-text-primary [-webkit-tap-highlight-color:transparent] active:scale-[0.96]"
                >
                  <RefreshCw
                    className={`size-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                    strokeWidth={2}
                  />
                </button>
              }
            />
            <TooltipContent dir="rtl" className="z-[150]">
              خواندن آنی مقدار سنسور
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-0.5" dir="ltr">
        <div className={`flex min-h-0 w-full flex-1 items-center justify-center ${dialMaxWidth}`}>
          <AnalogDial
            display={display}
            value={value}
            size={isCompact || isUltraCompact ? "sm" : "md"}
            showUnit={!isCompact && !isUltraCompact}
            animationsEnabled={animationsEnabled}
            className="max-h-full w-full"
          />
        </div>
        {!isUltraCompact && (
          <span className="shrink-0 font-sans text-[10px] tabular-nums text-text-muted" dir="rtl">
            {isCompact ? display.spanText : display.unit}
          </span>
        )}
      </div>
    </section>
  );
});
