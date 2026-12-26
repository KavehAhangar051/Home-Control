import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  isPinPending,
  subscribePinFeedback,
} from "@/features/iot/hooks/achaemenidState/pinFeedback";
import { triggerHaptic } from "@/lib/haptics";

interface UseSegmentButtonPropsParams {
  mode: "switch" | "push";
  pin: string;
  isPinOn?: boolean;
  onTogglePin: (pin: string) => void;
  onSetPinState?: (pin: string, state: boolean) => void;
}

interface ActivePushTarget {
  pin: string;
  setPinState: (pin: string, state: boolean) => void;
}

interface TouchGestureTracker {
  pointerId: number;
  startX: number;
  startY: number;
  cancelled: boolean;
  holdActivated: boolean;
  cleanupListeners: () => void;
}

const TOUCH_MOVE_CANCEL_THRESHOLD_PX = 10;

const TOUCH_MOVE_CANCEL_THRESHOLD_SQ =
  TOUCH_MOVE_CANCEL_THRESHOLD_PX * TOUCH_MOVE_CANCEL_THRESHOLD_PX;

const TOUCH_PUSH_HOLD_DELAY_MS = 115;
const TOUCH_PUSH_PULSE_MS = 140;
const PASSIVE_LISTENER_OPTIONS: AddEventListenerOptions = { passive: true };
const PASSIVE_CAPTURE_OPTIONS: AddEventListenerOptions = { capture: true, passive: true };

/**
 * Provides referentially stable pointer/click handlers for switch and momentary
 * push segment buttons, with scroll-safe passive touch gesture cancellation.
 */
export default function useSegmentButtonProps({
  mode,
  pin,
  isPinOn = false,
  onTogglePin,
  onSetPinState,
}: UseSegmentButtonPropsParams) {
  const isPressedRef = useRef(false);
  const heldPointerIdRef = useRef<number | null>(null);
  const heldTargetRef = useRef<ActivePushTarget | null>(null);
  const pulseTargetRef = useRef<ActivePushTarget | null>(null);
  const touchStateRef = useRef<TouchGestureTracker | null>(null);
  const pushHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pushPulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const latestRef = useRef({ pin, isPinOn, onTogglePin, onSetPinState });
  latestRef.current.pin = pin;
  latestRef.current.isPinOn = isPinOn;
  latestRef.current.onTogglePin = onTogglePin;
  latestRef.current.onSetPinState = onSetPinState;

  // Retargeting the card must run the same release cleanup as unmounting.
  // biome-ignore lint/correctness/useExhaustiveDependencies: mode and pin define the lifetime of an active push.
  useEffect(() => {
    return () => {
      touchStateRef.current?.cleanupListeners();
      touchStateRef.current = null;

      if (pushHoldTimerRef.current !== null) {
        clearTimeout(pushHoldTimerRef.current);
        pushHoldTimerRef.current = null;
      }

      if (pushPulseTimerRef.current !== null) {
        clearTimeout(pushPulseTimerRef.current);
        pushPulseTimerRef.current = null;
      }

      if (touchClearTimerRef.current !== null) {
        clearTimeout(touchClearTimerRef.current);
        touchClearTimerRef.current = null;
      }

      // A removed or retargeted card must not discard an outstanding release.
      const held = heldTargetRef.current;
      const pulse = pulseTargetRef.current;
      heldTargetRef.current = null;
      pulseTargetRef.current = null;
      isPressedRef.current = false;
      heldPointerIdRef.current = null;
      held?.setPinState(held.pin, false);
      if (pulse && pulse.pin !== held?.pin) pulse.setPinState(pulse.pin, false);
    };
  }, [mode, pin]);

  const subscribe = useCallback((notify: () => void) => subscribePinFeedback(pin, notify), [pin]);
  const pending = useSyncExternalStore(
    subscribe,
    () => isPinPending(pin),
    () => false,
  );

  const handlers = useMemo(() => {
    const clearTouchHoldTimer = () => {
      if (pushHoldTimerRef.current !== null) {
        clearTimeout(pushHoldTimerRef.current);
        pushHoldTimerRef.current = null;
      }
    };

    const clearTouchClearTimer = () => {
      if (touchClearTimerRef.current !== null) {
        clearTimeout(touchClearTimerRef.current);
        touchClearTimerRef.current = null;
      }
    };

    const beginTouchGestureTracking = (
      pointerId: number,
      startX: number,
      startY: number,
      onCancelCallback?: () => void,
    ): TouchGestureTracker => {
      touchStateRef.current?.cleanupListeners();
      clearTouchClearTimer();

      const tracker: TouchGestureTracker = {
        pointerId,
        startX,
        startY,
        cancelled: false,
        holdActivated: false,
        cleanupListeners: () => {},
      };

      const handleWindowMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== tracker.pointerId || tracker.cancelled) return;

        const dx = moveEvent.clientX - tracker.startX;
        const dy = moveEvent.clientY - tracker.startY;

        if (dx * dx + dy * dy >= TOUCH_MOVE_CANCEL_THRESHOLD_SQ) {
          tracker.cancelled = true;
          tracker.cleanupListeners();
          onCancelCallback?.();
        }
      };

      const handleMultiTouchDown = (downEvent: PointerEvent) => {
        if (downEvent.pointerType === "touch" && downEvent.pointerId !== tracker.pointerId) {
          tracker.cancelled = true;
          tracker.cleanupListeners();
          onCancelCallback?.();
        }
      };

      const handleWindowCancel = (cancelEvent: PointerEvent) => {
        if (cancelEvent.pointerId !== tracker.pointerId) return;
        tracker.cancelled = true;
        tracker.cleanupListeners();
        onCancelCallback?.();
      };

      const handleWindowUp = (upEvent: PointerEvent) => {
        if (upEvent.pointerId !== tracker.pointerId) return;
        tracker.cleanupListeners();
        clearTouchClearTimer();
        // Preserve cancelled flag long enough for synchronous click handler, then reset
        touchClearTimerRef.current = setTimeout(() => {
          if (touchStateRef.current === tracker) {
            touchStateRef.current = null;
          }
        }, 60);
      };

      const handleBlurAbort = () => {
        tracker.cancelled = true;
        tracker.cleanupListeners();
        onCancelCallback?.();
      };

      tracker.cleanupListeners = () => {
        window.removeEventListener("pointermove", handleWindowMove);
        window.removeEventListener("pointerdown", handleMultiTouchDown, true);
        window.removeEventListener("pointercancel", handleWindowCancel);
        window.removeEventListener("pointerup", handleWindowUp);
        window.removeEventListener("blur", handleBlurAbort);
      };

      window.addEventListener("pointermove", handleWindowMove, PASSIVE_LISTENER_OPTIONS);
      window.addEventListener("pointerdown", handleMultiTouchDown, PASSIVE_CAPTURE_OPTIONS);
      window.addEventListener("pointercancel", handleWindowCancel, PASSIVE_LISTENER_OPTIONS);
      window.addEventListener("pointerup", handleWindowUp, PASSIVE_LISTENER_OPTIONS);
      window.addEventListener("blur", handleBlurAbort);

      touchStateRef.current = tracker;

      return tracker;
    };

    if (mode === "push") {
      const activatePushPin = (pointerId: number) => {
        const { pin: targetPin, onSetPinState } = latestRef.current;
        isPressedRef.current = true;
        heldPointerIdRef.current = pointerId;
        heldTargetRef.current = onSetPinState
          ? { pin: targetPin, setPinState: onSetPinState }
          : null;
        triggerHaptic("push");
        onSetPinState?.(targetPin, true);
      };

      const releaseHeldPushPin = (withHaptic: boolean) => {
        if (!isPressedRef.current) return;
        isPressedRef.current = false;
        heldPointerIdRef.current = null;
        const target = heldTargetRef.current;
        heldTargetRef.current = null;
        if (withHaptic) triggerHaptic("tap");
        if (target && pulseTargetRef.current?.pin !== target.pin) {
          target.setPinState(target.pin, false);
        }
      };

      const releasePushPin = (e: React.PointerEvent<HTMLButtonElement>, withHaptic = true) => {
        if (e.button === 2) return;

        if (e.pointerType !== "touch") {
          e.stopPropagation();
        }

        clearTouchHoldTimer();

        releaseHeldPushPin(withHaptic);
      };

      return {
        onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
          if (e.button === 2) return;

          if (e.pointerType === "touch") {
            clearTouchHoldTimer();

            const tracker = beginTouchGestureTracking(e.pointerId, e.clientX, e.clientY, () => {
              clearTouchHoldTimer();

              releaseHeldPushPin(false);
            });

            pushHoldTimerRef.current = setTimeout(() => {
              pushHoldTimerRef.current = null;

              if (touchStateRef.current !== tracker || tracker.cancelled) return;
              tracker.holdActivated = true;
              activatePushPin(tracker.pointerId);
            }, TOUCH_PUSH_HOLD_DELAY_MS);

            return;
          }

          e.stopPropagation();
          activatePushPin(e.pointerId);
        },
        onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => releasePushPin(e, true),
        onPointerLeave: (e: React.PointerEvent<HTMLButtonElement>) => {
          if (e.pointerType === "touch") return;
          releasePushPin(e, true);
        },
        onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
          if (touchStateRef.current?.pointerId === e.pointerId) {
            touchStateRef.current.cancelled = true;
            touchStateRef.current.cleanupListeners();
          }

          releasePushPin(e, false);
        },
        onLostPointerCapture: (e: React.PointerEvent<HTMLButtonElement>) => {
          // Normal pointerup already released the hold before capture is lost.
          if (!isPressedRef.current || heldPointerIdRef.current !== e.pointerId) return;
          if (touchStateRef.current?.pointerId === e.pointerId) {
            touchStateRef.current.cancelled = true;
            touchStateRef.current.cleanupListeners();
          }
          releasePushPin(e, false);
        },
        onClick: (e?: React.MouseEvent<HTMLButtonElement>) => {
          const tracker = touchStateRef.current;
          clearTouchClearTimer();
          touchStateRef.current = null;

          // Pointer holds already sent their press/release; keyboard and assistive
          // technology clicks have detail 0 and still need a momentary pulse.
          if (
            e?.defaultPrevented ||
            tracker?.cancelled ||
            tracker?.holdActivated ||
            (!tracker && e?.detail !== 0)
          ) {
            e?.stopPropagation();

            return;
          }

          // Clean momentary pulse for a short touch tap or keyboard activation.
          e?.stopPropagation();

          if (pushPulseTimerRef.current !== null) {
            clearTimeout(pushPulseTimerRef.current);
            pushPulseTimerRef.current = null;
          }

          const { pin: targetPin, onSetPinState } = latestRef.current;
          const previousPulse = pulseTargetRef.current;
          if (previousPulse && previousPulse.pin !== targetPin) {
            previousPulse.setPinState(previousPulse.pin, false);
          }
          const target = onSetPinState ? { pin: targetPin, setPinState: onSetPinState } : null;
          pulseTargetRef.current = target;
          triggerHaptic("push");
          onSetPinState?.(targetPin, true);
          pushPulseTimerRef.current = setTimeout(() => {
            pushPulseTimerRef.current = null;
            pulseTargetRef.current = null;
            triggerHaptic("tap");
            if (target && heldTargetRef.current?.pin !== target.pin) {
              target.setPinState(target.pin, false);
            }
          }, TOUCH_PUSH_PULSE_MS);
        },
      };
    }

    return {
      onClick: (e?: React.MouseEvent<HTMLButtonElement>) => {
        const cancelled = touchStateRef.current?.cancelled === true;
        clearTouchClearTimer();
        touchStateRef.current = null;

        if (e?.defaultPrevented || cancelled) return;

        e?.stopPropagation();
        triggerHaptic(latestRef.current.isPinOn ? "toggleOff" : "toggleOn");
        latestRef.current.onTogglePin(latestRef.current.pin);
      },
      onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
        if (e.button === 2) return;

        if (e.pointerType === "touch") {
          beginTouchGestureTracking(e.pointerId, e.clientX, e.clientY);

          return;
        }

        e.stopPropagation();
      },
    };
  }, [mode]);

  return useMemo(
    () => ({
      ...handlers,
      "aria-busy": pending || undefined,
      "data-pin-pending": pending ? ("true" as const) : undefined,
    }),
    [handlers, pending],
  );
}
