"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const DIGIT_STRIP = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

/**
 * Rolling numeric counter modeled after Stageshow `Count`:
 * each digit column rolls vertically on its own tabular track, last digit first
 * (`stagger` ms per column from right), while unchanged digits and unit stay calm.
 */
export function StageCount({
  value,
  unit,
  unitGap = false,
  durationMs = 560,
  staggerMs = 45,
  padDigits,
  reducedMotion = false,
  className,
}: {
  readonly value: number;
  readonly unit?: string;
  readonly unitGap?: boolean;
  readonly durationMs?: number;
  readonly staggerMs?: number;
  readonly padDigits?: number;
  readonly reducedMotion?: boolean;
  readonly className?: string;
}) {
  const formatted = padDigits
    ? String(Math.round(value)).padStart(padDigits, "0")
    : String(Math.round(value));

  const chars = formatted.split("");

  const totalCols = chars.length;

  return (
    <span
      aria-hidden="true"
      dir="ltr"
      className={cn("inline-flex items-baseline font-mono tabular-nums leading-none", className)}
    >
      <span className="inline-flex items-baseline">
        {chars.map((char, index) => {
          const digit = Number(char);
          const colFromRight = totalCols - 1 - index;

          if (Number.isNaN(digit)) {
            return (
              <span key={`sep-${colFromRight}`} className="inline-block">
                {char}
              </span>
            );
          }

          return (
            <span
              key={`col-${colFromRight}`}
              className="relative inline-block h-[1.15em] overflow-hidden align-top [mask-image:linear-gradient(to_bottom,transparent_0%,#000_12%,#000_88%,transparent_100%)]"
            >
              <span
                className="flex flex-col"
                style={{
                  transform: `translate3d(0, -${digit * 10}%, 0)`,
                  transition: reducedMotion
                    ? "none"
                    : `transform ${durationMs}ms var(--ease-stage-travel) ${colFromRight * staggerMs}ms`,
                }}
              >
                {DIGIT_STRIP.map((d) => (
                  <span key={d} className="block h-[1.15em] leading-[1.15em]">
                    {d}
                  </span>
                ))}
              </span>
            </span>
          );
        })}
      </span>
      {unit ? (
        <span className={cn("text-[0.88em] opacity-80", unitGap ? "ms-1" : "ms-0.5")}>{unit}</span>
      ) : null}
    </span>
  );
}

/**
 * Multi-state vertical rolling text label modeled after Stageshow `Roll`:
 * keeps a steady line box, soft vertical edge mask, and slides the departing
 * copy out while the arriving copy enters cleanly without crossfade smudging.
 */
export function StageRollText({
  text,
  reducedMotion = false,
  className,
}: {
  readonly text: string;
  readonly reducedMotion?: boolean;
  readonly className?: string;
}) {
  const prevTextRef = useRef(text);

  const [slot, setSlot] = useState<{ current: string; prev: string | null; tick: number }>({
    current: text,
    prev: null,
    tick: 0,
  });

  const timerRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (text === prevTextRef.current) return;

    const departing = prevTextRef.current;
    prevTextRef.current = text;

    if (reducedMotion) {
      setSlot((state) => ({ current: text, prev: null, tick: state.tick + 1 }));

      return;
    }

    setSlot((state) => ({
      current: text,
      prev: departing,
      tick: state.tick + 1,
    }));
  }, [text, reducedMotion]);

  useEffect(() => {
    if (!slot.prev) return;

    timerRef.current = window.setTimeout(() => {
      setSlot((state) => (state.prev ? { ...state, prev: null } : state));
    }, 300);

    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [slot.prev]);

  const isRolling = Boolean(slot.prev) && !reducedMotion;

  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-grid overflow-hidden align-middle leading-[1.35]",
        isRolling &&
          "[mask-image:linear-gradient(to_bottom,transparent_0%,#000_16%,#000_84%,transparent_100%)]",
        className,
      )}
    >
      {slot.prev && !reducedMotion ? (
        <span
          key={`out-${slot.tick}`}
          className="col-start-1 row-start-1 whitespace-nowrap [animation:stage-roll-out_240ms_var(--ease-out)_forwards]"
        >
          {slot.prev}
        </span>
      ) : null}
      <span
        key={`in-${slot.tick}`}
        className={cn(
          "col-start-1 row-start-1 whitespace-nowrap",
          isRolling && "[animation:stage-roll-in_280ms_var(--ease-out)_forwards]",
        )}
      >
        {slot.current}
      </span>
    </span>
  );
}

/**
 * Morphing status circle modeled after Stageshow `Check`:
 * `pending` turns an arc inside the ring; `on` fills the circle from its center
 * and draws the tick in one continuous identity—never swapping two separate icons.
 */
export function StageCheck({
  on,
  pending = false,
  size = 18,
  tone = "success",
  reducedMotion = false,
  className,
}: {
  readonly on: boolean;
  readonly pending?: boolean;
  readonly size?: number;
  readonly tone?: "success" | "accent";
  readonly reducedMotion?: boolean;
  readonly className?: string;
}) {
  const isPending = pending && !on;
  const fillClass = tone === "accent" ? "fill-accent3" : "fill-emerald-500";
  const tickClass = tone === "accent" ? "stroke-accent3-foreground" : "stroke-white";
  const arcClass = tone === "accent" ? "stroke-accent3" : "stroke-emerald-500";

  return (
    <span
      aria-hidden="true"
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 16 16"
        width={size}
        height={size}
        aria-hidden="true"
        className="overflow-visible"
      >
        <circle
          cx="8"
          cy="8"
          r="6.75"
          fill="none"
          strokeWidth="1.5"
          className={cn(
            "stroke-border-color",
            reducedMotion ? "" : "transition-opacity duration-200",
            on ? "opacity-0" : "opacity-100",
          )}
        />
        <circle
          cx="8"
          cy="8"
          r="6.75"
          fill="none"
          strokeWidth="1.75"
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray="0.32 0.68"
          className={cn(
            arcClass,
            "origin-center",
            isPending
              ? reducedMotion
                ? "opacity-100"
                : "opacity-100 animate-stage-check-spin"
              : "opacity-0",
          )}
        />
        <circle
          cx="8"
          cy="8"
          r="7.5"
          className={cn(
            fillClass,
            "origin-center",
            reducedMotion
              ? ""
              : "transition-[transform,opacity] duration-260 [transition-timing-function:var(--ease-out)]",
            on ? "scale-100 opacity-100" : "scale-[0.35] opacity-0",
          )}
        />
        <path
          d="M4.6 8.2 7 10.6l4.4-4.8"
          fill="none"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          className={tickClass}
          style={{
            strokeDasharray: 1,
            strokeDashoffset: on ? 0 : 1,
            opacity: on ? 1 : 0,
            transition: reducedMotion
              ? "none"
              : on
                ? "stroke-dashoffset 240ms var(--ease-out) 110ms, opacity 120ms ease-out 90ms"
                : "opacity 140ms var(--ease-out)",
          }}
        />
      </svg>
    </span>
  );
}

/**
 * Progressive SVG connector modeled after Stageshow `Connector`:
 * draws its route cleanly via `pathLength`, reveals its endpoint node ONLY after
 * arrival, and supports horizontal or vertical orientation with optional inline badge.
 */
export function StageConnector({
  active,
  orientation = "horizontal",
  dashed = false,
  badge,
  tone = "accent",
  reducedMotion = false,
  className,
}: {
  readonly active: boolean;
  readonly orientation?: "horizontal" | "vertical";
  readonly dashed?: boolean;
  readonly badge?: string;
  readonly tone?: "accent" | "success";
  readonly reducedMotion?: boolean;
  readonly className?: string;
}) {
  const strokeClass = tone === "success" ? "stroke-success" : "stroke-accent3";
  const dotClass = tone === "success" ? "bg-success" : "bg-accent3";

  if (orientation === "vertical") {
    return (
      <div
        aria-hidden="true"
        className={cn("relative flex h-7 w-full items-center justify-center", className)}
      >
        <svg
          viewBox="0 0 12 28"
          width="12"
          height="28"
          aria-hidden="true"
          className="overflow-visible"
        >
          <line x1="6" y1="2" x2="6" y2="24" strokeWidth="1.25" className="stroke-border-color" />
          <line
            x1="6"
            y1="2"
            x2="6"
            y2="24"
            strokeWidth="1.5"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray={dashed ? "0.14 0.1" : "1"}
            className={strokeClass}
            style={{
              strokeDashoffset: active ? 0 : 1,
              opacity: active ? 1 : 0,
              transition: reducedMotion
                ? "none"
                : active
                  ? "stroke-dashoffset 420ms var(--ease-stage-travel), opacity 140ms var(--ease-out)"
                  : "opacity 180ms var(--ease-out)",
            }}
          />
        </svg>
        <span
          className={cn(
            "absolute bottom-0 left-1/2 size-2 -translate-x-1/2 rounded-full ring-2 ring-card-bg-solid",
            dotClass,
            reducedMotion
              ? ""
              : active
                ? "transition-[transform,opacity] duration-200 delay-340 [transition-timing-function:var(--ease-out)]"
                : "transition-[transform,opacity] duration-150 [transition-timing-function:var(--ease-out)]",
            active ? "scale-100 opacity-100" : "scale-90 opacity-0",
          )}
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      dir="ltr"
      className={cn("relative flex h-6 w-12 items-center justify-center sm:w-16", className)}
    >
      <svg viewBox="0 0 64 12" aria-hidden="true" className="h-3 w-full overflow-visible">
        <line x1="2" y1="6" x2="58" y2="6" strokeWidth="1.25" className="stroke-border-color" />
        <line
          x1="2"
          y1="6"
          x2="58"
          y2="6"
          strokeWidth="1.5"
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray={dashed ? "0.12 0.08" : "1"}
          className={strokeClass}
          style={{
            strokeDashoffset: active ? 0 : 1,
            opacity: active ? 1 : 0,
            transition: reducedMotion
              ? "none"
              : active
                ? "stroke-dashoffset 440ms var(--ease-stage-travel), opacity 140ms var(--ease-out)"
                : "opacity 180ms var(--ease-out)",
          }}
        />
      </svg>
      <span
        className={cn(
          "absolute top-1/2 right-0.5 size-2 -translate-y-1/2 rounded-full ring-2 ring-card-bg-solid",
          dotClass,
          reducedMotion
            ? ""
            : active
              ? "transition-[transform,opacity] duration-200 delay-360 [transition-timing-function:var(--ease-out)]"
              : "transition-[transform,opacity] duration-150 [transition-timing-function:var(--ease-out)]",
          active ? "scale-100 opacity-100" : "scale-90 opacity-0",
        )}
      />
      {badge ? (
        <span
          className={cn(
            "absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-[5px] border border-border-color bg-card-bg-solid px-1.5 py-0.5 font-mono text-[9px] font-semibold leading-none tracking-wide text-text-secondary shadow-xs",
            reducedMotion
              ? ""
              : active
                ? "transition-[transform,opacity] duration-220 delay-260 [transition-timing-function:var(--ease-out)]"
                : "transition-[transform,opacity] duration-150 [transition-timing-function:var(--ease-out)]",
            active ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0",
          )}
        >
          {badge}
        </span>
      ) : null}
    </div>
  );
}
