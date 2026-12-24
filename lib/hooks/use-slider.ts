"use client";

import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { capturePointer, releasePointer, resolveSliderGestureDirection } from "@/lib/touch";

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const round6 = (v: number) => Math.round(v * 1_000_000) / 1_000_000;

/** Nearest legal value on [min, max] for the given step. max counts as a
 * candidate when the step does not divide the range, so a pointer near the end
 * does not snap back onto the last whole step. */
export function snapSliderValue(next: number, min: number, max: number, step: number): number {
  if (!(max > min)) return min;

  if (!(step > 0)) return clamp(next, min, max);

  const whole = Math.floor(round6((max - min) / step));
  const lastWhole = round6(min + whole * step);
  const toGrid = clamp(Math.round((next - min) / step) * step + min, min, lastWhole);
  const snapped = lastWhole < max && Math.abs(next - max) <= Math.abs(next - toGrid) ? max : toGrid;

  return round6(snapped);
}

export interface SliderOptions {
  value?: number;
  defaultValue?: number;
  onValueChange?: (value: number) => void;
  /** Fired once when a drag finishes or a keyboard step commits a final value. */
  onValueCommit?: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  "aria-label"?: string;
  /** Announced instead of the raw number — pass one when the value carries a
   * unit or a suffix ("72.5 kg", "35%"); a bare number needs no valueText. */
  formatValueText?: (value: number) => string;
}

/**
 * Shared value + input plumbing for slider designs: controlled/uncontrolled
 * value, step snapping, pointer-capture drag along a track and arrow-key
 * control. Visuals and motion live in the component; this only owns the number.
 *
 * Pointer discipline:
 * - `pointerdown` only records a gesture — it never touches the value.
 * - A touch stays undecided until one axis clearly wins (see
 *   `resolveSliderGestureDirection` in `@/lib/touch`): a vertical pull —
 *   ties included — abandons the gesture so the page can scroll, and a
 *   horizontal pull engages the drag (capture + live commits). Mouse and
 *   pen drags engage on sideways intent alone; they cannot scroll the page.
 * - A genuine tap commits once, on release, at the tapped position. A
 *   scroll-abandoned gesture is cleared, so its release never tap-commits.
 * - `pointercancel` / lost-capture abort silently — no commit, no value change.
 */
export function useSlider({
  value,
  defaultValue = 0,
  onValueChange,
  onValueCommit,
  min = 0,
  max = 100,
  step = 1,
  disabled = false,
  "aria-label": ariaLabel,
  formatValueText,
}: SliderOptions) {
  const trackRef = useRef<HTMLDivElement>(null);
  const sliderEl = useRef<HTMLElement | null>(null);
  const draggingRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const dragRectRef = useRef<{ left: number; width: number } | null>(null);

  const gestureRef = useRef<{
    id: number;
    pointerType: string;
    startX: number;
    startY: number;
    engaged: boolean;
  } | null>(null);

  const pendingClientXRef = useRef<number | null>(null);

  const moveFrameRef = useRef<number | null>(null);
  const [internal, setInternal] = useState(defaultValue);
  const [dragging, setDragging] = useState(false);
  const [dragValue, setDragValue] = useState<number | null>(null);
  const controlled = value !== undefined;

  const lo = min;
  const hi = max > min ? max : min;
  const stride = step > 0 ? step : 1;

  const current = clamp(
    dragging && dragValue !== null ? dragValue : controlled ? value : internal,
    lo,
    hi,
  );

  const latestValueRef = useRef(current);

  // A controlled value may be a delayed device update. Do not let it replace the
  // user's latest pointer position while a drag is active.
  if (!draggingRef.current) latestValueRef.current = current;
  const percent = hi > lo ? ((current - lo) / (hi - lo)) * 100 : 0;

  const commit = useCallback(
    (next: number) => {
      const clean = snapSliderValue(next, lo, hi, stride);

      if (clean === latestValueRef.current) return clean;

      latestValueRef.current = clean;

      if (draggingRef.current) setDragValue(clean);

      if (!controlled) setInternal(clean);
      onValueChange?.(clean);

      return clean;
    },
    [controlled, onValueChange, lo, hi, stride],
  );

  const commitFromX = useCallback(
    (clientX: number) => {
      const rect = dragRectRef.current ?? trackRef.current?.getBoundingClientRect();

      if (!rect || rect.width === 0) return;

      const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);

      commit(lo + ratio * (hi - lo));
    },
    [commit, lo, hi],
  );

  const queuePointerMove = useCallback(
    (clientX: number) => {
      pendingClientXRef.current = clientX;

      if (moveFrameRef.current !== null) return;

      moveFrameRef.current = requestAnimationFrame(() => {
        moveFrameRef.current = null;
        const pendingClientX = pendingClientXRef.current;
        pendingClientXRef.current = null;

        if (pendingClientX !== null && draggingRef.current && !disabled) {
          commitFromX(pendingClientX);
        }
      });
    },
    [disabled, commitFromX],
  );

  const cancelPendingPointerMove = useCallback(() => {
    if (moveFrameRef.current !== null) cancelAnimationFrame(moveFrameRef.current);

    moveFrameRef.current = null;
    pendingClientXRef.current = null;
  }, []);

  const flushPointerMove = useCallback(
    (clientX: number) => {
      cancelPendingPointerMove();
      commitFromX(clientX);
    },
    [cancelPendingPointerMove, commitFromX],
  );

  /** Tear the gesture down without touching the value or announcing a commit. */

  const resetGesture = useCallback(
    (event: PointerEvent<HTMLDivElement>, pointerId: number | null) => {
      if (gestureRef.current?.engaged && pointerId !== null) {
        releasePointer(event.currentTarget, pointerId);
      }

      cancelPendingPointerMove();
      gestureRef.current = null;
      activePointerIdRef.current = null;
      draggingRef.current = false;
      dragRectRef.current = null;
      setDragging(false);
      setDragValue(null);
    },
    [cancelPendingPointerMove],
  );

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (disabled || event.button !== 0 || gestureRef.current !== null) return;

      gestureRef.current = {
        id: event.pointerId,
        pointerType: event.pointerType,
        startX: event.clientX,
        startY: event.clientY,
        engaged: false,
      };
      activePointerIdRef.current = event.pointerId;
      const measured = trackRef.current?.getBoundingClientRect();
      dragRectRef.current =
        measured && measured.width > 0 ? { left: measured.left, width: measured.width } : null;
      sliderEl.current?.focus({ preventScroll: true });
    },
    [disabled],
  );

  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const gesture = gestureRef.current;

      if (!gesture || activePointerIdRef.current !== event.pointerId || disabled) return;

      const dx = event.clientX - gesture.startX;
      const dy = event.clientY - gesture.startY;

      if (!gesture.engaged) {
        // Direction lock: until the gesture proves itself horizontal, the
        // value is untouched and no pointer is captured, so a scroll that
        // starts on the track (touch-action: pan-y) belongs to the page.
        const direction = resolveSliderGestureDirection(gesture.pointerType, dx, dy);

        if (direction === "scroll") {
          resetGesture(event, event.pointerId);

          return;
        }

        if (direction === "undecided") return;

        gesture.engaged = true;
        draggingRef.current = true;
        setDragging(true);
        setDragValue(latestValueRef.current);
        capturePointer(event.currentTarget, event.pointerId);
      }

      queuePointerMove(event.clientX);
    },
    [disabled, queuePointerMove, resetGesture],
  );

  const onPointerUp = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const gesture = gestureRef.current;

      if (!gesture || activePointerIdRef.current !== event.pointerId) return;

      const engaged = gesture.engaged;
      const pointerId = event.pointerId;
      gestureRef.current = null;
      activePointerIdRef.current = null;
      draggingRef.current = false;
      dragRectRef.current = null;

      if (engaged) {
        flushPointerMove(event.clientX);
      } else {
        // A genuine tap: commit at the pressed position, only on release.
        commitFromX(event.clientX);
      }

      releasePointer(event.currentTarget, pointerId);
      setDragging(false);
      setDragValue(null);
      onValueCommit?.(latestValueRef.current);
    },
    [commitFromX, flushPointerMove, onValueCommit],
  );

  const onPointerCancel = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (!gestureRef.current || activePointerIdRef.current !== event.pointerId) return;

      resetGesture(event, event.pointerId);
    },
    [resetGesture],
  );

  const onLostPointerCapture = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (!gestureRef.current || activePointerIdRef.current !== event.pointerId) return;

      resetGesture(event, event.pointerId);
    },
    [resetGesture],
  );

  useEffect(() => {
    if (!dragging) return;

    const handleWindowBlur = () => {
      if (!gestureRef.current) return;

      cancelPendingPointerMove();
      const pointerId = activePointerIdRef.current;
      gestureRef.current = null;
      activePointerIdRef.current = null;
      draggingRef.current = false;
      dragRectRef.current = null;

      if (trackRef.current && pointerId !== null) {
        releasePointer(trackRef.current, pointerId);
      }

      setDragging(false);
      setDragValue(null);
      onValueCommit?.(latestValueRef.current);
    };

    window.addEventListener("blur", handleWindowBlur);

    return () => window.removeEventListener("blur", handleWindowBlur);
  }, [dragging, onValueCommit, cancelPendingPointerMove]);

  useEffect(
    () => () => {
      cancelPendingPointerMove();
    },
    [cancelPendingPointerMove],
  );

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (disabled) return;

      // Use the most recent input, not the last render, so rapid keys in the
      // same render interval retain every step even for a controlled slider.
      const previous = latestValueRef.current;
      let next: number | undefined;

      switch (event.key) {
        case "ArrowRight":
        case "ArrowUp":
          next = previous + stride;
          break;
        case "ArrowLeft":
        case "ArrowDown":
          next = previous - stride;
          break;
        case "PageUp":
          next = previous + stride * 10;
          break;
        case "PageDown":
          next = previous - stride * 10;
          break;
        case "Home":
          next = lo;
          break;
        case "End":
          next = hi;
          break;
      }

      if (next !== undefined) {
        event.preventDefault();
        const committed = commit(next);

        if (committed !== previous) onValueCommit?.(committed);
      }
    },
    [disabled, stride, lo, hi, commit, onValueCommit],
  );

  const setSliderEl = useCallback((node: HTMLElement | null) => {
    sliderEl.current = node;
  }, []);

  const trackProps = useMemo(
    () => ({
      ref: trackRef,
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onLostPointerCapture: onLostPointerCapture,
    }),
    [onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onLostPointerCapture],
  );

  const valueText = formatValueText?.(current);

  const sliderProps = useMemo(
    () => ({
      ref: setSliderEl,
      role: "slider" as const,
      tabIndex: disabled ? -1 : 0,
      "aria-label": ariaLabel,
      "aria-valuemin": lo,
      "aria-valuemax": hi,
      "aria-valuenow": current,
      "aria-valuetext": valueText,
      "aria-disabled": disabled || undefined,
      onKeyDown,
    }),
    [setSliderEl, disabled, ariaLabel, lo, hi, current, valueText, onKeyDown],
  );

  return {
    current,
    percent,
    dragging,
    min: lo,
    max: hi,
    step: stride,
    commit,
    trackProps,
    sliderProps,
  };
}
