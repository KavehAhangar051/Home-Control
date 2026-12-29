"use client";

import { useEffect, useState } from "react";
import type { Segment } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { clampAdcSampleInterval } from "@/features/iot/utils/analogInput";
import {
  loadSensorHistory,
  saveSensorHistoryEntries,
} from "@/features/iot/services/analytics/sensorHistoryDb";
import {
  getDigitalSensorTelemetrySnapshot,
  getSensorTelemetrySnapshot,
  SENSOR_TELEMETRY_UPDATED_EVENT,
} from "@/features/iot/utils/sensorTelemetry";
import { scheduleIdleTask } from "@/lib/asyncScheduler";
import {
  appendSensorHistory,
  normalizeSensorHistory,
  SENSOR_HISTORY_UPDATED_EVENT,
  type SensorHistory,
} from "./sensorAnalytics";
import { convertRawToProfileValue, isAnalyzableSensor } from "./sensorKind";

/**
 * History is capped at 2880 points over 24 h, so 30 s is the fastest cadence the
 * recorder may keep. A segment that asks for a slower ADC sample interval
 * (`adcSampleIntervalMs`) is honoured instead of being overwritten by a fixed rate.
 */
const MIN_SAMPLE_INTERVAL_MS = 30_000;

function readAnalogReading(
  segment: Segment,
  liveValue: number | undefined,
  liveResolution: number | undefined,
  storeValue: number | undefined,
): { value: number; fromStoreFallback: boolean } | null {
  if (liveValue !== undefined && Number.isFinite(liveValue)) {
    const converted = convertRawToProfileValue(segment, liveValue, liveResolution);
    if (converted !== null) return { value: converted, fromStoreFallback: false };
  }

  if (storeValue !== undefined && Number.isFinite(storeValue)) {
    const converted = convertRawToProfileValue(segment, storeValue, liveResolution);
    if (converted !== null) return { value: converted, fromStoreFallback: true };
  }

  return null;
}

function readDigitalReading(
  pin: string,
  liveDigital: number | undefined,
  pinsState: Record<string, boolean>,
): { value: 0 | 1; fromStoreFallback: boolean } | null {
  if (liveDigital !== undefined && Number.isFinite(liveDigital)) {
    return { value: liveDigital >= 0.5 ? 1 : 0, fromStoreFallback: false };
  }

  if (Object.hasOwn(pinsState, pin)) {
    return { value: pinsState[pin] ? 1 : 0, fromStoreFallback: true };
  }

  return null;
}

/**
 * Collects local sensor history for both analog and digital input segments independently
 * of the active workspace view. Works for both Local WebSocket and Online MQTT transports,
 * pauses while hidden or disconnected, persists asynchronously to IndexedDB, and never
 * uploads telemetry.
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
    const lastSampledAtBySensor = new Map<string, number>();

    const flushPendingDelta = () => {
      if (cancelPendingWrite) {
        cancelPendingWrite();
        cancelPendingWrite = null;
      }

      if (Object.keys(pendingDelta).length === 0) return;

      const batch = pendingDelta;
      pendingDelta = {};
      void saveSensorHistoryEntries(batch, history);
    };

    const scheduleDeltaWrite = () => {
      if (cancelPendingWrite) cancelPendingWrite();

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
          lastSampledAtBySensor.delete(prevId);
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
      const liveAnalog = getSensorTelemetrySnapshot(now);
      const liveDigital = getDigitalSensorTelemetrySnapshot(now);
      let next = history;
      let hasChanges = false;

      for (const segment of state.segments) {
        if (!isAnalyzableSensor(segment)) continue;

        const pin = segment.pin.trim();
        if (!pin) continue;

        const previous = next[segment.id]?.at(-1);

        if (segment.type === "input") {
          const digital = readDigitalReading(pin, liveDigital[pin]?.value, state.pinsState);
          if (!digital) continue;

          // Record initial digital state once and every subsequent edge immediately,
          // avoiding duplicate flat samples that would distort event counts.
          if (previous && previous.value === digital.value) continue;

          const sampleAt = Math.max(
            digital.fromStoreFallback ? now : (liveDigital[pin]?.at ?? now),
            previous ? previous.at + 1 : 0,
          );
          const updated = appendSensorHistory(next, segment.id, digital.value, sampleAt);
          if (updated !== next) {
            next = updated;
            const nextPoints = updated[segment.id];
            if (nextPoints) pendingDelta[segment.id] = nextPoints;
            lastSampledAtBySensor.set(segment.id, sampleAt);
            hasChanges = true;
          }
          continue;
        }

        const liveEntry = liveAnalog[pin];
        const analog = readAnalogReading(
          segment,
          liveEntry?.value,
          state.pinsPwmResolution[pin],
          state.pinsAnalogValue[pin],
        );
        if (!analog) continue;

        const candidateAt =
          !analog.fromStoreFallback && liveEntry && liveEntry.at > (previous?.at ?? 0)
            ? liveEntry.at
            : now;

        const sampleIntervalMs = Math.max(
          MIN_SAMPLE_INTERVAL_MS,
          clampAdcSampleInterval(segment.adcSampleIntervalMs),
        );
        const lastAt = Math.max(previous?.at ?? 0, lastSampledAtBySensor.get(segment.id) ?? 0);
        if (lastAt > 0 && candidateAt - lastAt < sampleIntervalMs - 1000) continue;

        const updated = appendSensorHistory(next, segment.id, analog.value, candidateAt);
        if (updated !== next) {
          next = updated;
          const nextPoints = updated[segment.id];
          if (nextPoints) pendingDelta[segment.id] = nextPoints;
          lastSampledAtBySensor.set(segment.id, candidateAt);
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

    // Subscribe directly to store changes so digital transitions, initial state_sync
    // before telemetry events, and Local/MQTT connection transitions sample immediately.
    let prevPinsState = useIoTStore.getState().pinsState;
    let prevPinsAnalog = useIoTStore.getState().pinsAnalogValue;
    let prevSegments = useIoTStore.getState().segments;
    let prevLocal = useIoTStore.getState().isLocalWebSocketConnected;
    let prevMqtt = useIoTStore.getState().isMqttDeviceOnline;

    const unsubscribeStore = useIoTStore.subscribe((state) => {
      if (
        state.pinsState === prevPinsState &&
        state.pinsAnalogValue === prevPinsAnalog &&
        state.segments === prevSegments &&
        state.isLocalWebSocketConnected === prevLocal &&
        state.isMqttDeviceOnline === prevMqtt
      ) {
        return;
      }

      prevPinsState = state.pinsState;
      prevPinsAnalog = state.pinsAnalogValue;
      prevSegments = state.segments;
      prevLocal = state.isLocalWebSocketConnected;
      prevMqtt = state.isMqttDeviceOnline;
      sample();
    });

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
      intervalId = window.setInterval(sample, MIN_SAMPLE_INTERVAL_MS);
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
      unsubscribeStore();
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
