"use client";

import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useIoTStore } from "@/features/iot";

/**
 * Live digital/analog readout for only the pins a view actually draws.
 *
 * Subscribing to the whole `pinsState` / `pinsAnalogValue` maps makes every board
 * telemetry frame re-render the condition studio, even when the frame belongs to a
 * pin the canvas does not display. The two selectors below compare element-wise via
 * `useShallow`, so a subscriber re-renders only when one of *its* pins changes.
 */
export function useLivePinValues(pins: readonly string[]): {
  pinsState: Record<string, boolean>;
  pinsAnalogValue: Record<string, number>;
} {
  const digital = useIoTStore(
    useShallow((state) => pins.map((pin) => Boolean(state.pinsState[pin]))),
  );
  const analog = useIoTStore(
    useShallow((state) => pins.map((pin) => state.pinsAnalogValue[pin] ?? 0)),
  );

  return useMemo(() => {
    const pinsState: Record<string, boolean> = {};
    const pinsAnalogValue: Record<string, number> = {};

    for (let index = 0; index < pins.length; index++) {
      pinsState[pins[index]] = digital[index] ?? false;
      pinsAnalogValue[pins[index]] = analog[index] ?? 0;
    }

    return { pinsState, pinsAnalogValue };
  }, [analog, digital, pins]);
}

/** Stable, de-duplicated pin list for `useLivePinValues`. */
export function useTrackedPins(pinList: ReadonlyArray<string | undefined>): string[] {
  // Callers pass a shallow list of pins in render order; join with a separator that cannot
  // appear in a GPIO number so the memo key stays stable across unrelated re-renders.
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
