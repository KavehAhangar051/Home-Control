"use client";

import { useEffect, useState } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import type { Segment } from "@/features/iot/hooks/store/types";
import { scheduleIdleTask } from "@/lib/asyncScheduler";
import {
  getSensorTelemetrySnapshot,
  SENSOR_TELEMETRY_UPDATED_EVENT,
} from "@/features/iot/utils/sensorTelemetry";
import {
  analogInputRawToDisplayValue,
  normalizeAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import {
  appendSensorHistory,
  normalizeSensorHistory,
  SENSOR_HISTORY_UPDATED_EVENT,
  type SensorHistory,
} from "./sensorAnalytics";
import {
  loadSensorHistory,
  saveSensorHistoryEntries,
} from "@/features/iot/services/analytics/sensorHistoryDb";

const SAMPLE_INTERVAL_MS = 30_000;

function readSensorValue(segment: Segment, rawValue: number | undefined): number | null {
  if (rawValue === undefined || !Number.isFinite(rawValue)) return null;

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
 * Sampling is paused while hidden or disconnected, persists asynchronously to IndexedDB,
 * and never uploads telemetry.
 */
export default function SensorAnalyticsRecorder() {
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    let disposed = false;
    let isHydrated = false;
    let history: SensorHistory = {};
    let pendingDelta: SensorHistory = {};
    let cancelPendingWrite: (() => void) | null = null;
    const clearedBeforeHydration = new Set<string>();
    const lastSampledTelemetryAtBySensor = new Map<string, number>();

    const flushPendingDelta = () => {
      if (cancelPendingWrite) {
        cancelPendingWrite();
        cancelPendingWrite = null;
      }

      const keys = Object.keys(pendingDelta);

      if (keys.length === 0) return;

      const batch = pendingDelta;
      pendingDelta = {};
      void saveSensorHistoryEntries(batch, history);
    };

    const scheduleDeltaWrite = () => {
      if (cancelPendingWrite) {
        cancelPendingWrite();
      }

      cancelPendingWrite = scheduleIdleTask(() => {
        cancelPendingWrite = null;
        flushPendingDelta();
      }, 1500);
    };

    const syncExternalHistory = (event: Event) => {
      const detail = event instanceof CustomEvent ? event.detail : undefined;

      if (!detail) return;

      // SAFETY: SENSOR_HISTORY_UPDATED_EVENT always dispatches a SensorHistory record.
      const normalized = normalizeSensorHistory(detail as SensorHistory);

      for (const prevId of Object.keys(history)) {
        if (!Object.hasOwn(normalized, prevId)) {
          delete pendingDelta[prevId];
          clearedBeforeHydration.add(prevId);
        }
      }

      history = normalized;
    };

    window.addEventListener(SENSOR_HISTORY_UPDATED_EVENT, syncExternalHistory);

    const sample = () => {
      if (!isHydrated || disposed) return;

      const state = useIoTStore.getState();

      if (!state.isPageVisible || document.visibilityState === "hidden") {
        setAnnouncement("ثبت تاریخچه هنگام پنهان بودن صفحه مکث شده است.");

        return;
      }

      if (!state.isLocalWebSocketConnected && !state.isMqttDeviceOnline) {
        setAnnouncement("برای ثبت خوانش تازه، اتصال سخت‌افزار لازم است.");

        return;
      }

      const now = Date.now();
      const liveReadings = getSensorTelemetrySnapshot(now);
      let next = history;
      let hasChanges = false;

      for (const segment of state.segments) {
        if (segment.type !== "analog_input" || segment.isVirtual) continue;
        const reading = liveReadings[segment.pin];

        if (!reading || reading.at <= (lastSampledTelemetryAtBySensor.get(segment.id) ?? 0)) {
          continue;
        }

        const value = readSensorValue(segment, reading.value);

        if (value === null) continue;

        const previous = next[segment.id]?.at(-1);

        if (previous && reading.at - previous.at < SAMPLE_INTERVAL_MS - 1000) continue;

        const updated = appendSensorHistory(next, segment.id, value, reading.at);

        if (updated !== next) {
          next = updated;
          pendingDelta[segment.id] = updated[segment.id];
          lastSampledTelemetryAtBySensor.set(segment.id, reading.at);
          hasChanges = true;
        }
      }

      if (!hasChanges) return;

      history = next;
      setAnnouncement("خوانش تازه سنسور به‌صورت محلی ثبت شد.");
      scheduleDeltaWrite();

      window.dispatchEvent(
        new CustomEvent<SensorHistory>(SENSOR_HISTORY_UPDATED_EVENT, { detail: next }),
      );
    };

    window.addEventListener(SENSOR_TELEMETRY_UPDATED_EVENT, sample);

    void loadSensorHistory().then((loaded) => {
      if (disposed) return;

      const merged: SensorHistory = { ...loaded };

      for (const clearedId of clearedBeforeHydration) {
        delete merged[clearedId];
      }

      history = merged;
      isHydrated = true;
      setAnnouncement("ثبت محلی تاریخچه سنسورها آماده است.");
      sample();
    });

    let intervalId: number | null = null;

    const startSamplingInterval = () => {
      if (intervalId !== null || document.visibilityState === "hidden") return;
      intervalId = window.setInterval(sample, SAMPLE_INTERVAL_MS);
    };

    const stopSamplingInterval = () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };

    startSamplingInterval();

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        sample();
        startSamplingInterval();
      } else {
        stopSamplingInterval();
        flushPendingDelta();
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", flushPendingDelta, { passive: true });

    return () => {
      disposed = true;
      stopSamplingInterval();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", flushPendingDelta);
      window.removeEventListener(SENSOR_HISTORY_UPDATED_EVENT, syncExternalHistory);
      window.removeEventListener(SENSOR_TELEMETRY_UPDATED_EVENT, sample);
      flushPendingDelta();
    };
  }, []);

  return (
    <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
      {announcement}
    </p>
  );
}
