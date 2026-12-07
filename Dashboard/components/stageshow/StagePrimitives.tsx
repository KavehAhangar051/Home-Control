"use client";

import { StageCount } from "@/components/stageshow/StageMotionPrimitives";
import { cn } from "@/lib/utils";

export {
  StageCheck,
  StageConnector,
  StageCount,
  StageRollText,
} from "@/components/stageshow/StageMotionPrimitives";

/** Quiet proportional filler bar used strictly outside focal content areas. */
export function StageBar({
  widthClass,
  heightClass = "h-2",
  className,
}: {
  readonly widthClass: string;
  readonly heightClass?: string;
  readonly className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "block rounded-full bg-border-color/65 dark:bg-white/[0.08]",
        widthClass,
        heightClass,
        className,
      )}
    />
  );
}

/**
 * Miniature rounded-square dashboard switch matching the real concentric
 * `Toggle` geometry (`rounded-[6px]` track, `rounded-[3px]` thumb, `--accent3` active fill).
 */
export function StageSwitch({
  checked,
  pressed = false,
  reducedMotion = false,
}: {
  readonly checked: boolean;
  readonly pressed?: boolean;
  readonly reducedMotion?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      dir="ltr"
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-[6px] border p-[2px]",
        reducedMotion
          ? ""
          : "transition-[background-color,border-color,transform] duration-180 [transition-timing-function:var(--ease-out)]",
        checked
          ? "border-accent3 bg-accent3"
          : "border-border-color bg-bg-main/80 dark:bg-white/[0.06]",
        pressed && "scale-[0.93]",
      )}
    >
      <span
        className={cn(
          "block size-[14px] rounded-[3px] shadow-xs",
          reducedMotion
            ? ""
            : "transition-[transform,background-color] duration-220 [transition-timing-function:var(--ease-out)]",
          checked
            ? "translate-x-[16px] bg-accent3-foreground"
            : "translate-x-0 bg-text-secondary/80",
        )}
      />
    </span>
  );
}

/**
 * Miniature PWM dimmer bar with rolling tabular percentage (`StageCount`)
 * and compositor-only `scaleX` glide on Stageshow's travel curve.
 */
export function StageDimmerBar({
  percent,
  label,
  active = false,
  reducedMotion = false,
}: {
  readonly percent: number;
  readonly label: string;
  readonly active?: boolean;
  readonly reducedMotion?: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, percent));

  return (
    <div className="space-y-2" aria-hidden="true">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-text-primary">{label}</span>
        <StageCount
          value={clamped}
          unit="%"
          durationMs={580}
          reducedMotion={reducedMotion}
          className={cn(
            "text-[11px] font-semibold",
            active ? "text-text-primary" : "text-text-secondary",
          )}
        />
      </div>
      <div
        dir="ltr"
        className={cn(
          "relative h-2.5 w-full overflow-hidden rounded-full bg-bg-main/85 ring-1 ring-inset dark:bg-white/[0.06]",
          active ? "ring-accent3/45" : "ring-border-color/70",
        )}
      >
        <div
          className={cn(
            "h-full w-full origin-left rounded-full bg-accent3",
            reducedMotion
              ? ""
              : "transition-transform duration-600 [transition-timing-function:var(--ease-stage-travel)]",
          )}
          style={{ transform: `scaleX(${(clamped / 100).toFixed(4)})` }}
        />
      </div>
    </div>
  );
}

/**
 * Fixed-footprint binary vertical rolling label with local soft vertical mask
 * so status transitions move cleanly in place without pushing neighbors.
 */
export function StageRollLabel({
  active,
  idleText,
  activeText,
  reducedMotion = false,
  className,
}: {
  readonly active: boolean;
  readonly idleText: string;
  readonly activeText: string;
  readonly reducedMotion?: boolean;
  readonly className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-grid overflow-hidden align-middle leading-[1.35] [mask-image:linear-gradient(to_bottom,transparent_0%,#000_14%,#000_86%,transparent_100%)]",
        className,
      )}
    >
      <span
        className={cn(
          "col-start-1 row-start-1 whitespace-nowrap",
          reducedMotion
            ? ""
            : "transition-[transform,opacity] duration-260 [transition-timing-function:var(--ease-out)]",
          active ? "-translate-y-full opacity-0" : "translate-y-0 opacity-100",
        )}
      >
        {idleText}
      </span>
      <span
        className={cn(
          "col-start-1 row-start-1 whitespace-nowrap",
          reducedMotion
            ? ""
            : "transition-[transform,opacity] duration-260 [transition-timing-function:var(--ease-out)]",
          active ? "translate-y-0 opacity-100" : "translate-y-full opacity-0",
        )}
      >
        {activeText}
      </span>
    </span>
  );
}

/**
 * Frosted touch pointer for phone and workspace touch stages.
 * Uses compositor-only transform + opacity on Stageshow's travel curve (`cubic-bezier(0.45, 0, 0.1, 1)`).
 */
export function StageTouchIndicator({
  visible,
  pressed,
  xPercent,
  yPercent,
  reducedMotion = false,
}: {
  readonly visible: boolean;
  readonly pressed: boolean;
  readonly xPercent: number;
  readonly yPercent: number;
  readonly reducedMotion?: boolean;
}) {
  if (reducedMotion) return null;

  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-20">
      <span
        className="block size-full transition-transform duration-520 [transition-timing-function:var(--ease-stage-travel)]"
        style={{ transform: `translate3d(${xPercent}%, ${yPercent}%, 0)` }}
      >
        <span
          className={cn(
            "absolute top-0 left-0 flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/55 bg-white/25 shadow-sm backdrop-blur-[2px] transition-[opacity,transform,visibility] duration-180 [transition-timing-function:var(--ease-out)] dark:border-white/35 dark:bg-white/15",
            visible ? "visible opacity-100" : "invisible opacity-0",
            pressed ? "scale-[0.84] border-accent3/80 bg-accent3/25" : "scale-100",
          )}
        >
          <span
            className={cn(
              "size-2 rounded-full transition-colors duration-160",
              pressed ? "bg-accent3" : "bg-white/85",
            )}
          />
        </span>
      </span>
    </span>
  );
}
