"use client";

import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";

export interface LivePinSnapshot {
  pinsState: Record<string, boolean>;
  pinsAnalogValue: Record<string, number>;
  pinsPwmResolution: Record<string, number>;
}

/** Selects which live pin maps a view needs. Omitted fields default to `true`. */
export interface LivePinSnapshotFields {
  state?: boolean;
  analog?: boolean;
  resolution?: boolean;
}

const DEFAULT_FIELDS: LivePinSnapshotFields = {
  state: true,
  analog: true,
  resolution: true,
};

/**
 * Live digital, analog, and PWM resolution readout for only the pins a view draws.
 *
 * A single shallow-compared selector replaces whole-map subscriptions, so a card or
 * page re-renders only when one of *its* selected pins changes. Fields a view does not
 * use can be disabled to avoid extra map lookups and unused updates. Missing pins stay
 * absent from the returned records so existing `?? segment.fallback` lookups keep their
 * exact behavior.
 */
export function useLivePinSnapshot(
  pins: readonly string[],
  fields: LivePinSnapshotFields = DEFAULT_FIELDS,
): LivePinSnapshot {
  const includeState = fields.state !== false;
  const includeAnalog = fields.analog !== false;
  const includeResolution = fields.resolution !== false;

  const values = useIoTStore(
    useShallow((state) => {
      const count = pins.length;
      const selected = new Array<boolean | number | undefined>(count * 3);

      for (let index = 0; index < count; index++) {
        const pin = pins[index];
        if (!pin) continue;

        selected[index] = includeState ? state.pinsState[pin] : undefined;
        selected[count + index] = includeAnalog ? state.pinsAnalogValue[pin] : undefined;
        selected[count * 2 + index] = includeResolution ? state.pinsPwmResolution[pin] : undefined;
      }

      return selected;
    }),
  );

  return useMemo(() => {
    const pinsState: Record<string, boolean> = {};
    const pinsAnalogValue: Record<string, number> = {};
    const pinsPwmResolution: Record<string, number> = {};
    const count = pins.length;

    for (let index = 0; index < count; index++) {
      const pin = pins[index];

      if (!pin) continue;

      const digitalValue = values[index] as boolean | undefined;

      if (digitalValue !== undefined) pinsState[pin] = digitalValue;

      const analogValue = values[count + index] as number | undefined;

      if (analogValue !== undefined) pinsAnalogValue[pin] = analogValue;

      const resolutionValue = values[count * 2 + index] as number | undefined;

      if (resolutionValue !== undefined) pinsPwmResolution[pin] = resolutionValue;
    }

    return { pinsState, pinsAnalogValue, pinsPwmResolution };
  }, [pins, values]);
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
