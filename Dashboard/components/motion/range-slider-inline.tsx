"use client";
// beui.dev/components/motion/range-slider

import { animate, m, useMotionValue, useTransform } from "motion/react";
import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { SPRING_GLIDE } from "@/lib/ease";
import { type SliderOptions, snapSliderValue, useSlider } from "@/lib/hooks/use-slider";
import {
  capturePointer,
  releasePointer,
  resolveSliderGestureDirection,
  TOUCH_GESTURE_CLASS,
} from "@/lib/touch";
import { cn } from "@/lib/utils";
import { useDashboardReducedMotion } from "./use-dashboard-reduced-motion";

const STOP_COUNT = 10;
const HANDLE_START = 5;
const HANDLE_END_INSET = 9;
const TEXT_INSET = 20;

// Matches RangeSlider's bouncy grab and release feedback.
const SPRING_BOUNCY = { type: "spring", stiffness: 500, damping: 14, mass: 0.7 } as const;
const SPRING_SETTLE = { type: "spring", ...SPRING_GLIDE } as const;
const HANDLE_DRAG_SCALE = { scaleX: 1.12, scaleY: 1.35 } as const;
const HANDLE_IDLE_SCALE = { scaleX: 1, scaleY: 1 } as const;
const UNIT_INPUT = [0, 1];
const STEM_OPACITY_OUTPUT = [1, 0];
const CAP_TOP_OUTPUT = [0, -1];
const CAP_BOTTOM_OUTPUT = [0, 1];

type Stop = { value: number; x: number };

function mapBetweenStops(stops: Stop[], point: number, from: keyof Stop, to: keyof Stop) {
  const len = stops.length;

  if (len === 0) return 0;

  let upperIndex = len - 1;

  for (let i = 0; i < len; i += 1) {
    if (stops[i]![from] >= point) {
      upperIndex = i;
      break;
    }
  }

  const upper = stops[upperIndex]!;
  const lower = stops[upperIndex > 0 ? upperIndex - 1 : 0]!;
  const span = upper[from] - lower[from];

  if (span === 0) return upper[to];

  return lower[to] + ((point - lower[from]) / span) * (upper[to] - lower[to]);
}

function nearestStop(stops: Stop[], x: number) {
  let nearest = stops[0]!;
  let bestDist = Math.abs(nearest.x - x);

  for (let i = 1; i < stops.length; i += 1) {
    const candidate = stops[i]!;
    const dist = Math.abs(candidate.x - x);

    if (dist < bestDist) {
      bestDist = dist;
      nearest = candidate;
    }
  }

  return nearest;
}

export interface InlineSliderProps extends SliderOptions {
  /** Rounds snap-stop values. While dragging, the readout keeps this step's decimal precision. */
  step?: number;
  /** Compact label inside the left edge of the track. */
  label: string;
  /** Formats the inline value without changing its precision. */
  format?: (value: number) => string;
  /** Show markers for the evenly spaced snap stops, except where they overlap inline text. */
  showTicks?: boolean;
  /** Number of evenly spaced stops across the track (defaults to beUI's 10). */
  stopCount?: number;
  /** When false, release commits the exact stepped value instead of snapping only to stops. */
  snapToStops?: boolean;
  className?: string;
}

/**
 * An always-visible inline slider with an inset fill and a thumb that parts
 * around its labels, keeping their text readable as the handle passes them.
 */
export function InlineSlider({
  label,
  format = String,
  showTicks = true,
  stopCount = STOP_COUNT,
  snapToStops = true,
  className,
  ...options
}: InlineSliderProps) {
  const reduce = useDashboardReducedMotion();
  const step = options.step && options.step > 0 ? options.step : 1;

  const precision = useMemo(() => {
    const trimmed = step.toFixed(6).replace(/0+$/, "");
    const dot = trimmed.indexOf(".");

    return dot === -1 ? 0 : trimmed.length - dot - 1;
  }, [step]);

  const { current, min, max, commit, trackProps, sliderProps } = useSlider({
    ...options,
    step: snapToStops ? 10 ** -precision : step,
    "aria-label": options["aria-label"] ?? label,
    formatValueText: options.formatValueText ?? format,
  });

  const labelRef = useRef<HTMLSpanElement>(null);
  const readoutRef = useRef<HTMLSpanElement>(null);

  const [geometry, setGeometry] = useState({
    width: 292,
    labelWidth: 22,
    readoutWidth: 24,
  });

  const [dragging, setDragging] = useState(false);
  const dragFrame = useRef<number | null>(null);
  const pendingDragValue = useRef<number | null>(null);
  const trackWidthMv = useMotionValue(292);
  const labelWidthMv = useMotionValue(22);
  const readoutWidthMv = useMotionValue(24);

  const gesture = useRef<{
    id: number;
    pointerType: string;
    startX: number;
    startY: number;
    left: number;
    scale: number;
    offset: number;
    x: number;
    engaged: boolean;
  } | null>(null);

  useLayoutEffect(() => {
    const track = trackProps.ref.current;
    const labelElement = labelRef.current;
    const readout = readoutRef.current;

    if (!track || !labelElement || !readout) return;

    const measure = () => {
      // clientWidth/offsetWidth remain in local CSS pixels even inside a CSS-scaled Canvas sheet
      const width = track.clientWidth;

      if (!width) return;

      const labelWidth = labelElement.offsetWidth;
      const readoutWidth = readout.offsetWidth;

      if (trackWidthMv.get() !== width) trackWidthMv.set(width);

      if (labelWidthMv.get() !== labelWidth) labelWidthMv.set(labelWidth);

      if (readoutWidthMv.get() !== readoutWidth) readoutWidthMv.set(readoutWidth);

      setGeometry((previous) =>
        previous.width === width &&
        previous.labelWidth === labelWidth &&
        previous.readoutWidth === readoutWidth
          ? previous
          : { width, labelWidth, readoutWidth },
      );
    };

    measure();
    const observer = new ResizeObserver(measure);

    observer.observe(track);
    observer.observe(labelElement);
    observer.observe(readout);

    return () => observer.disconnect();
  }, [trackProps.ref, trackWidthMv, labelWidthMv, readoutWidthMv]);

  const endX = Math.max(HANDLE_START, geometry.width - HANDLE_END_INSET);
  const safeStopCount = Math.max(2, Math.floor(stopCount));

  const stops = useMemo(() => {
    const uniqueValues: number[] = [];
    const span = max - min;
    const denom = safeStopCount - 1;

    for (let index = 0; index < safeStopCount; index += 1) {
      const snapped = snapSliderValue(min + (index / denom) * span, min, max, step);

      if (uniqueValues.length === 0 || uniqueValues[uniqueValues.length - 1] !== snapped) {
        uniqueValues.push(snapped);
      }
    }

    const result: Stop[] = [];
    const count = uniqueValues.length;
    const xSpan = endX - HANDLE_START;

    for (let index = 0; index < count; index += 1) {
      result.push({
        value: uniqueValues[index]!,
        x: count === 1 ? HANDLE_START : HANDLE_START + (index / (count - 1)) * xSpan,
      });
    }

    return result;
  }, [min, max, step, endX, safeStopCount]);

  const restingX = mapBetweenStops(stops, current, "value", "x");

  // One motion value owns the thumb for the entire gesture. Pointer movement
  // writes pixels directly; only release/click/keyboard changes use a spring.
  const handleX = useMotionValue(restingX);
  const restingTarget = useRef(restingX);

  const settleTo = useCallback(
    (x: number) => {
      restingTarget.current = x;
      handleX.jump(handleX.get());

      if (reduce) handleX.jump(x);
      else animate(handleX, x, SPRING_SETTLE);
    },
    [handleX, reduce],
  );

  useLayoutEffect(() => {
    if (gesture.current || restingTarget.current === restingX) return;

    settleTo(restingX);
  }, [restingX, settleTo]);

  useEffect(
    () => () => {
      handleX.stop();

      if (dragFrame.current !== null) cancelAnimationFrame(dragFrame.current);
    },
    [handleX],
  );

  const fillX = useTransform(() => {
    const x = handleX.get();
    const width = trackWidthMv.get();
    const localEndX = Math.max(HANDLE_START, width - HANDLE_END_INSET);
    const fillRight = x >= localEndX ? width - 2 : x + 8;

    return fillRight - width + 2;
  });

  // Part progressively over six pixels at each text edge instead of
  // toggling the stem on/off in a single pointer frame.
  const split = useTransform(() => {
    const x = handleX.get();
    const width = trackWidthMv.get();
    const labelEnd = TEXT_INSET + labelWidthMv.get();
    const readoutStart = width - TEXT_INSET - readoutWidthMv.get();
    const readoutEnd = width - TEXT_INSET;

    const labelOverlap = Math.max(0, Math.min(1, (x + 4 - TEXT_INSET) / 6, (labelEnd - x) / 6));

    const readoutOverlap = Math.max(
      0,
      Math.min(1, (x + 4 - readoutStart) / 6, (readoutEnd - x) / 6),
    );

    return labelOverlap > readoutOverlap ? labelOverlap : readoutOverlap;
  });

  const stemOpacity = useTransform(split, UNIT_INPUT, STEM_OPACITY_OUTPUT);
  const capTop = useTransform(split, UNIT_INPUT, CAP_TOP_OUTPUT);
  const capBottom = useTransform(split, UNIT_INPUT, CAP_BOTTOM_OUTPUT);

  const ticks = useMemo(() => {
    if (!showTicks) return [];

    const labelStart = TEXT_INSET;
    const labelEnd = TEXT_INSET + geometry.labelWidth;
    const readoutStart = geometry.width - TEXT_INSET - geometry.readoutWidth;
    const readoutEnd = geometry.width - TEXT_INSET;
    const visible: number[] = [];

    for (let i = 0; i < stops.length; i += 1) {
      const x = stops[i]!.x;
      const hitsLabel = x + 2 >= labelStart && x - 2 <= labelEnd;
      const hitsReadout = x + 2 >= readoutStart && x - 2 <= readoutEnd;

      if (!hitsLabel && !hitsReadout) visible.push(x);
    }

    return visible;
  }, [showTicks, stops, geometry.width, geometry.labelWidth, geometry.readoutWidth]);

  const queueDragCommit = useCallback(
    (value: number) => {
      pendingDragValue.current = value;

      if (dragFrame.current !== null) return;

      dragFrame.current = requestAnimationFrame(() => {
        dragFrame.current = null;
        const pending = pendingDragValue.current;
        pendingDragValue.current = null;

        if (pending !== null) commit(pending);
      });
    },
    [commit],
  );

  const cancelDragCommit = useCallback(() => {
    if (dragFrame.current !== null) cancelAnimationFrame(dragFrame.current);

    dragFrame.current = null;
    pendingDragValue.current = null;
  }, []);

  const endGesture = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const active = gesture.current;

      if (!active || active.id !== event.pointerId) return;

      const abandoned = event.type === "pointercancel" || event.type === "lostpointercapture";

      // Clear before releasing capture: its lost-capture event must not commit twice.
      gesture.current = null;
      cancelDragCommit();
      setDragging(false);
      releasePointer(event.currentTarget, event.pointerId);

      // The browser took the gesture (a vertical scroll began): leave the value
      // and the thumb where they were — never commit on an abort.
      if (abandoned) {
        settleTo(restingX);

        return;
      }

      if (!options.disabled && geometry.width > 0) {
        const x =
          event.type === "pointerup"
            ? Math.min(
                endX,
                Math.max(
                  HANDLE_START,
                  (event.clientX - active.left) / active.scale - active.offset,
                ),
              )
            : active.x;

        if (snapToStops) {
          const stop = nearestStop(stops, x);
          if (!stop) return;
          const committed = commit(stop.value);
          options.onValueCommit?.(committed);
          settleTo(options.value === undefined ? stop.x : restingX);
        } else {
          const rawVal = mapBetweenStops(stops, x, "x", "value");
          const committed = commit(rawVal);
          options.onValueCommit?.(committed);
          settleTo(mapBetweenStops(stops, committed, "value", "x"));
        }
      } else {
        settleTo(restingX);
      }
    },
    [
      cancelDragCommit,
      commit,
      endX,
      geometry.width,
      options,
      restingX,
      settleTo,
      snapToStops,
      stops,
    ],
  );

  const blurCleanupRef = useRef<() => void>(() => {});
  blurCleanupRef.current = () => {
    if (!gesture.current) return;
    gesture.current = null;
    cancelDragCommit();
    setDragging(false);
    settleTo(restingX);
  };

  useEffect(() => {
    if (!dragging) return;

    const handleWindowBlur = () => blurCleanupRef.current();

    window.addEventListener("blur", handleWindowBlur);

    return () => window.removeEventListener("blur", handleWindowBlur);
  }, [dragging]);

  const handleSliderKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>) => {
      if (options.disabled) return;

      let nextValue: number | undefined;

      switch (event.key) {
        case "ArrowRight":
        case "ArrowUp":
          if (snapToStops) {
            nextValue = max;

            for (let i = 0; i < stops.length; i += 1) {
              const s = stops[i];
              if (s && s.value > current) {
                nextValue = s.value;
                break;
              }
            }
          } else {
            nextValue = current + step;
          }

          break;
        case "ArrowLeft":
        case "ArrowDown":
          if (snapToStops) {
            nextValue = min;

            for (let i = stops.length - 1; i >= 0; i -= 1) {
              const s = stops[i];
              if (s && s.value < current) {
                nextValue = s.value;
                break;
              }
            }
          } else {
            nextValue = current - step;
          }

          break;
        case "Home":
          nextValue = min;
          break;
        case "End":
          nextValue = max;
          break;
        case "PageUp":
          nextValue = snapToStops ? max : current + step * 10;
          break;
        case "PageDown":
          nextValue = snapToStops ? min : current - step * 10;
          break;
        default:
          return;
      }

      event.preventDefault();
      const committed = commit(nextValue);
      options.onValueCommit?.(committed);
    },
    [options, snapToStops, stops, current, step, min, max, commit],
  );

  return (
    <div
      {...trackProps}
      dir="ltr"
      onPointerDown={(event) => {
        if (options.disabled || event.button !== 0 || gesture.current) return;

        const rect = event.currentTarget.getBoundingClientRect();

        if (!rect.width) return;

        event.preventDefault();
        const localWidth = event.currentTarget.clientWidth || geometry.width;
        const scale = localWidth > 0 ? rect.width / localWidth : 1;
        const pointerX = (event.clientX - rect.left) / scale;
        const thumbX = handleX.get();
        // Grabbing the thumb preserves the exact grab point. A track click
        // waits for release, so it glides to a dot without an intermediate jump.
        const offset = Math.abs(pointerX - thumbX - 2) <= 12 ? pointerX - thumbX : 2;
        gesture.current = {
          id: event.pointerId,
          pointerType: event.pointerType,
          startX: event.clientX,
          startY: event.clientY,
          left: rect.left,
          scale,
          offset,
          x: thumbX,
          engaged: false,
        };
        handleX.stop();
        cancelDragCommit();
        event.currentTarget
          .querySelector<HTMLButtonElement>("[role=slider]")
          ?.focus({ preventScroll: true });
      }}
      onPointerMove={(event) => {
        const active = gesture.current;

        if (!active || active.id !== event.pointerId || options.disabled) return;

        const dx = event.clientX - active.startX;
        const dy = event.clientY - active.startY;

        if (!active.engaged) {
          // Direction lock: until the touch proves itself horizontal, the
          // thumb stays put and no pointer is captured, so a scroll that
          // starts on the track (touch-action: pan-y) belongs to the page.
          const direction = resolveSliderGestureDirection(active.pointerType, dx, dy);

          if (direction === "scroll") {
            cancelDragCommit();
            gesture.current = null;
            releasePointer(event.currentTarget, event.pointerId);

            return;
          }

          if (direction === "undecided") return;

          active.engaged = true;
          setDragging(true);
          capturePointer(event.currentTarget, event.pointerId);
        }

        const x = Math.min(
          endX,
          Math.max(HANDLE_START, (event.clientX - active.left) / active.scale - active.offset),
        );

        active.x = x;
        handleX.set(x);
        queueDragCommit(mapBetweenStops(stops, x, "x", "value"));
      }}
      onPointerUp={endGesture}
      onPointerCancel={endGesture}
      onLostPointerCapture={endGesture}
      className={cn(
        "relative h-10 w-full touch-pan-y select-none overflow-hidden rounded-lg bg-secondary border border-border-color/60 transition-[border-color] duration-150",
        dragging && "border-accent3/60 ring-1 ring-accent3/25",
        TOUCH_GESTURE_CLASS,
        options.disabled ? "pointer-events-none opacity-50" : "cursor-grab active:cursor-grabbing",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-[2px] inset-y-0 overflow-hidden rounded-lg"
      >
        <m.div
          className="absolute inset-0 rounded-lg bg-accent3-medium"
          style={{
            x: fillX,
            willChange: dragging ? "transform" : undefined,
          }}
        />
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 text-text-primary">
        <span
          ref={labelRef}
          dir="auto"
          className="absolute left-5 top-1/2 max-w-[44%] -translate-y-1/2 truncate text-xs sm:text-sm font-medium leading-5"
        >
          {label}
        </span>
        <span
          ref={readoutRef}
          className="absolute right-5 top-1/2 max-w-[40%] -translate-y-1/2 truncate text-ui font-semibold leading-[18px] tracking-tight tabular-nums"
        >
          {format(current)}
        </span>
        {ticks.map((left) => (
          <span
            key={left}
            className="absolute top-1/2 size-1 -translate-y-1/2 rounded-full bg-text-muted/40"
            style={{ left }}
          />
        ))}
      </div>
      <m.div
        aria-hidden="true"
        {...(!reduce ? { animate: dragging ? HANDLE_DRAG_SCALE : HANDLE_IDLE_SCALE } : {})}
        transition={SPRING_BOUNCY}
        className="pointer-events-none absolute left-0 top-1/2 h-6 w-1 text-accent3"
        style={{
          x: handleX,
          y: "-50%",
          willChange: dragging ? "transform" : undefined,
        }}
      >
        <m.span
          className="absolute top-0 size-1 rounded-full bg-current"
          style={{ y: reduce ? 0 : capTop }}
        />
        <m.span
          className="absolute inset-y-0 w-1 rounded-full bg-current"
          style={{ opacity: stemOpacity }}
        />
        <m.span
          className="absolute bottom-0 size-1 rounded-full bg-current"
          style={{ y: reduce ? 0 : capBottom }}
        />
      </m.div>
      <button
        type="button"
        {...sliderProps}
        onKeyDown={handleSliderKeyDown}
        className="absolute inset-0 cursor-[inherit] touch-pan-y rounded-lg border-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent3"
      />
    </div>
  );
}
