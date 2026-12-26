"use client";

import { useEffect, useRef } from "react";
import type { CommandOrigin } from "@/lib/iot/safety-boundary/types";
import { recordDashboardInputEvent } from "@/features/iot/utils/dashboardInputEvents";
import type { SetPinAnalogOptions } from "./achaemenidState/usePinOperations";
import { useIoTStore } from "./useIoTStore";

export interface UseDashboardRuleRuntimeOptions {
  handleSetPinState: (
    pin: string,
    state: boolean,
    origin: CommandOrigin,
    preventMqtt?: boolean,
  ) => Promise<boolean> | boolean;
  handleSetPinAnalogValue: (
    pin: string,
    value: number,
    origin: CommandOrigin,
    options?: SetPinAnalogOptions,
  ) => Promise<boolean> | boolean;
}

/**
 * Observes live digital input state transitions so `input_event` macro conditions
 * have an accurate recent-edge buffer while the dashboard is open.
 */
export function useDashboardRuleRuntime(_options: UseDashboardRuleRuntimeOptions): void {
  const previousStatesRef = useRef<Map<string, boolean>>(new Map());

  useEffect(() => {
    const syncInitial = () => {
      const state = useIoTStore.getState();
      const map = previousStatesRef.current;
      map.clear();

      for (const segment of state.segments) {
        if (segment.type !== "input" || !segment.pin) continue;
        map.set(segment.pin, Boolean(state.pinsState[segment.pin]));
      }
    };

    syncInitial();

    return useIoTStore.subscribe(
      (state) => state.pinsState,
      (pinsState) => {
        const { segments } = useIoTStore.getState();
        const previous = previousStatesRef.current;
        const now = Date.now();

        for (const segment of segments) {
          if (segment.type !== "input" || !segment.pin) continue;

          const nextState = Boolean(pinsState[segment.pin]);
          const hadPrev = previous.has(segment.pin);
          const prevState = previous.get(segment.pin);
          previous.set(segment.pin, nextState);

          if (hadPrev && prevState !== nextState) {
            recordDashboardInputEvent({
              sourcePin: segment.pin,
              expectedState: nextState,
              eventHoldTime: 0,
              timestamp: now,
            });
          }
        }
      },
    );
  }, []);
}
