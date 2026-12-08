"use client";

import { useEffect } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import type { Segment } from "@/features/iot/hooks/store/types";
import {
  analogInputRawToDisplayValue,
  normalizeAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import {
  appendSensorHistory,
  normalizeSensorHistory,
  parseStoredSensorHistory,
  SENSOR_HISTORY_STORAGE_KEY,
  SENSOR_HISTORY_UPDATED_EVENT,
  type SensorHistory,
} from "./sensorAnalytics";

const SAMPLE_INTERVAL_MS = 30_000;

function readStoredHistory(): SensorHistory {
  try {
    const stored = window.localStorage.getItem(SENSOR_HISTORY_STORAGE_KEY);

    return stored ? parseStoredSensorHistory(stored) : {};
  } catch {
    return {};
  }
}

function readSensorValue(segment: Segment, pinValues: Record<string, number>): number | null {
  const rawValue = pinValues[segment.pin] ?? segment.analogValue;

  if (!Number.isFinite(rawValue)) return null;

  const interpretation = normalizeAnalogInputInterpretation(
    segment.analogInterpretation,
    segment.analogInputSource ?? "sensor",
    segment.adcResolution,
  );

  const value = analogInputRawToDisplayValue(rawValue, interpretation, segment.adcResolution);

  return Number.isFinite(value) ? value : null;
}

/**
 * Collects local sensor history independently of the selected workspace.
 * Sampling is paused while hidden or disconnected and never uploads telemetry.
 */
export default function SensorAnalyticsRecorder() {
  useEffect(() => {
    let history = readStoredHistory();

    const syncExternalHistory = (event: Event) => {
      const detail = event instanceof CustomEvent ? event.detail : undefined;

      if (detail) history = normalizeSensorHistory(detail);
    };

    window.addEventListener(SENSOR_HISTORY_UPDATED_EVENT, syncExternalHistory);

    const sample = () => {
      const state = useIoTStore.getState();

      if (!state.isPageVisible || document.visibilityState === "hidden") return;

      if (!state.isLocalWebSocketConnected && !state.isMqttDeviceOnline) return;

      const now = Date.now();
      let next = history;

      for (const segment of state.segments) {
        if (segment.type !== "analog_input" || segment.isVirtual) continue;
        const value = readSensorValue(segment, state.pinsAnalogValue);

        if (value === null) continue;

        const previous = next[segment.id]?.at(-1);

        if (previous && now - previous.at < SAMPLE_INTERVAL_MS - 1000) continue;
        next = appendSensorHistory(next, segment.id, value, now);
      }

      if (next === history) return;
      history = next;

      try {
        window.localStorage.setItem(SENSOR_HISTORY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // The current session can still display in-memory samples if storage is unavailable.
      }

      window.dispatchEvent(new CustomEvent<SensorHistory>(SENSOR_HISTORY_UPDATED_EVENT, { detail: next }));
    };

    sample();
    const intervalId = window.setInterval(sample, SAMPLE_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") sample();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener(SENSOR_HISTORY_UPDATED_EVENT, syncExternalHistory);
    };
  }, []);

  return null;
}
