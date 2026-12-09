import type { StateCreator } from "zustand";
import type { IoTStoreState, SegmentsSlice } from "../types";

function mergeChangedValues<T>(
  current: Record<string, T>,
  updates: Record<string, T>,
): Record<string, T> | null {
  let next: Record<string, T> | null = null;

  for (const key in updates) {
    if (!Object.hasOwn(updates, key)) continue;

    const source = next ?? current;
    const value = updates[key];

    if (source[key] === value) continue;

    next ??= { ...current };
    next[key] = value;
  }

  return next;
}

export const createSegmentsSlice: StateCreator<IoTStoreState, [], [], SegmentsSlice> = (set) => ({
  segments: [],
  pinsState: {},
  pinsAnalogValue: {},
  pinsLastNonZeroValue: {},
  pinsPwmResolution: {},
  autoOffRemaining: {},

  setAutoOffRemaining: (timers) =>
    set((state) => (state.autoOffRemaining === timers ? state : { autoOffRemaining: timers })),

  setSegments: (segments) => {
    set((state) => {
      const next = segments instanceof Function ? segments(state.segments) : segments;

      return next === state.segments ? state : { segments: next };
    });
  },

  setPinsState: (pins) => {
    set((state) => {
      const nextPins = pins instanceof Function ? pins(state.pinsState) : pins;

      return nextPins === state.pinsState ? state : { pinsState: nextPins };
    });
  },

  setPinsAnalogValue: (values) => {
    set((state) => {
      const nextValues = values instanceof Function ? values(state.pinsAnalogValue) : values;

      return nextValues === state.pinsAnalogValue ? state : { pinsAnalogValue: nextValues };
    });
  },

  setPinsStateAndAnalogValues: (pins, analogValues) => {
    set((state) => {
      const nextPinsState = mergeChangedValues(state.pinsState, pins);
      const nextAnalogValues = mergeChangedValues(state.pinsAnalogValue, analogValues);

      if (!nextPinsState && !nextAnalogValues) return state;

      const updates: Partial<Pick<IoTStoreState, "pinsState" | "pinsAnalogValue">> = {};

      if (nextPinsState) updates.pinsState = nextPinsState;

      if (nextAnalogValues) updates.pinsAnalogValue = nextAnalogValues;

      return updates;
    });
  },

  setPinsLastNonZeroValue: (values) => {
    set((state) => {
      const nextValues = values instanceof Function ? values(state.pinsLastNonZeroValue) : values;

      return nextValues === state.pinsLastNonZeroValue
        ? state
        : { pinsLastNonZeroValue: nextValues };
    });
  },

  setPinsPwmResolution: (resolutions) => {
    set((state) => {
      const nextResolutions =
        resolutions instanceof Function ? resolutions(state.pinsPwmResolution) : resolutions;

      return nextResolutions === state.pinsPwmResolution
        ? state
        : { pinsPwmResolution: nextResolutions };
    });
  },

  updateSegmentMode: (id, mode) => {
    set((state) => {
      const segments = state.segments;
      let targetIdx = -1;

      for (let i = 0; i < segments.length; i++) {
        if (segments[i].id === id) {
          targetIdx = i;
          break;
        }
      }

      if (targetIdx === -1 || segments[targetIdx].mode === mode) return state;

      const updated = segments.slice();
      updated[targetIdx] = { ...segments[targetIdx], mode };

      return { segments: updated };
    });
  },

  updateSegmentRule: (id, rule) => {
    set((state) => {
      const segments = state.segments;
      let targetIdx = -1;

      for (let i = 0; i < segments.length; i++) {
        if (segments[i].id === id) {
          targetIdx = i;
          break;
        }
      }

      if (targetIdx === -1 || segments[targetIdx].rule === rule) return state;

      const updated = segments.slice();
      updated[targetIdx] = { ...segments[targetIdx], rule };

      return { segments: updated };
    });
  },
});
