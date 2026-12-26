"use client";

import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";

export interface LivePinSnapshot {
  pinsState: Record<string, boolean>;
  pinsAnalogValue: Record<string, number>;
  pinsPwmResolution: Record<string, number>;
}

/**
 * Live digital, analog, and PWM resolution readout for only the pins a view draws.
 *
 * Subscribing to the whole `pinsState` / `pinsAnalogValue` maps makes every card or
 * page re-render on each telemetry frame, even when the updated pin is unrelated.
 * The selectors compare element-wise via `useShallow`, so a subscriber re-renders
 * only when one of *its* pins changes. Missing pins stay absent from the returned
 * records so existing `?? segment.fallback` lookups keep their exact behavior.
 */
export function useLivePinSnapshot(pins: readonly string[]): LivePinSnapshot {
  const digital = useIoTStore(useShallow((state) => pins.map((pin) => state.pinsState[pin])));
  const analog = useIoTStore(useShallow((state) => pins.map((pin) => state.pinsAnalogValue[pin])));
  const resolution = useIoTStore(
    useShallow((state) => pins.map((pin) => state.pinsPwmResolution[pin])),
  );

  return useMemo(() => {
    const pinsState: Record<string, boolean> = {};
    const pinsAnalogValue: Record<string, number> = {};
    const pinsPwmResolution: Record<string, number> = {};

    for (let index = 0; index < pins.length; index++) {
      const pin = pins[index];

      if (!pin) continue;

      const digitalValue = digital[index];

      if (digitalValue !== undefined) pinsState[pin] = digitalValue;

      const analogValue = analog[index];

      if (analogValue !== undefined) pinsAnalogValue[pin] = analogValue;

      const resolutionValue = resolution[index];

      if (resolutionValue !== undefined) pinsPwmResolution[pin] = resolutionValue;
    }

    return { pinsState, pinsAnalogValue, pinsPwmResolution };
  }, [analog, digital, pins, resolution]);
}

/** Stable, de-duplicated pin list for `useLivePinSnapshot`. */
export function useTrackedPins(pinList: ReadonlyArray<string | undefined>): string[] {
  // Join with a separator that cannot appear in a GPIO number so the memo key stays
  // stable across unrelated re-renders.
  const key = pinList.map((pin) => pin?.trim() ?? "").join("|");

  return useMemo(() => {
    const seen = new Set<string>();

    for (const rawPin of key.split("|")) {
      const pin = rawPin.trim();

      if (pin) {
        seen.add(pin);
      }
    }

    return [...seen];
  }, [key]);
}
