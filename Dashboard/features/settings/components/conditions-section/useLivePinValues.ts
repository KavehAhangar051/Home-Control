"use client";

import { useMemo } from "react";
import { useLivePinSnapshot, useTrackedPins } from "@/features/iot";

export { useTrackedPins };

/**
 * Live digital/analog readout for only the pins a view actually draws.
 *
 * Delegates subscription and memoization to the shared `useLivePinSnapshot` hook and
 * fills missing pins with the condition studio's legacy defaults (`false` / `0`).
 */
export function useLivePinValues(pins: readonly string[]): {
  pinsState: Record<string, boolean>;
  pinsAnalogValue: Record<string, number>;
} {
  const { pinsState: liveState, pinsAnalogValue: liveAnalog } = useLivePinSnapshot(pins, {
    resolution: false,
  });

  return useMemo(() => {
    const pinsState: Record<string, boolean> = {};
    const pinsAnalogValue: Record<string, number> = {};

    for (let index = 0; index < pins.length; index++) {
      const pin = pins[index];
      if (pin === undefined) continue;

      pinsState[pin] = Boolean(liveState[pin]);
      pinsAnalogValue[pin] = liveAnalog[pin] ?? 0;
    }

    return { pinsState, pinsAnalogValue };
  }, [liveAnalog, liveState, pins]);
}
