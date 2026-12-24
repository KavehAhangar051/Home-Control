"use client";

import { Maximize, Minus, Plus } from "./dashboard-direct-icons";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

export function CanvasViewportControls({
  zoom,
  onZoomBy,
  onFitView,
  trackZoom = false,
}: {
  zoom: number;
  onZoomBy: (delta: number) => void;
  onFitView: () => void;
  trackZoom?: boolean;
}) {
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              onClick={() => onZoomBy(-0.15)}
              aria-label="کوچک‌نمایی"
              className="inline-flex size-11 md:size-7 cursor-pointer items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              <Minus className="size-4 md:size-3.5" aria-hidden="true" />
            </button>
          }
        />
        <TooltipContent>کوچک‌نمایی</TooltipContent>
      </Tooltip>

      <button
        type="button"
        data-sheet-zoom-readout={trackZoom ? "true" : undefined}
        onClick={onFitView}
        aria-label="بازنشانی بزرگ‌نمایی"
        className="inline-flex h-11 md:h-7 min-w-[44px] cursor-pointer items-center justify-center rounded-lg px-1.5 text-xs md:text-[11px] font-bold tabular-nums text-text-primary transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
      >
        {Math.round(zoom * 100)}%
      </button>

      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              onClick={() => onZoomBy(0.15)}
              aria-label="بزرگ‌نمایی"
              className="inline-flex size-11 md:size-7 cursor-pointer items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              <Plus className="size-4 md:size-3.5" aria-hidden="true" />
            </button>
          }
        />
        <TooltipContent>بزرگ‌نمایی</TooltipContent>
      </Tooltip>

      <button
        type="button"
        onClick={onFitView}
        aria-label="نمای کلی گره‌ها"
        className="inline-flex h-11 min-w-11 md:h-7 md:min-w-0 cursor-pointer items-center justify-center gap-1 rounded-lg border border-border-color bg-secondary px-2 text-xs md:text-[11px] font-semibold text-text-primary transition-colors hover:border-accent3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
      >
        <Maximize className="size-4 shrink-0 md:size-3.5" aria-hidden="true" />
        <span className="hidden md:inline">نمای کلی</span>
      </button>
    </>
  );
}
