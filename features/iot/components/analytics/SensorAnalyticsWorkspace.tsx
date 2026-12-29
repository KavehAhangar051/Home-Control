"use client";

import {
  Activity,
  ChevronDown,
  ChevronRight,
  Thermometer,
} from "@/components/ui/dashboard-direct-icons";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { resolveAnalogDisplay, type AnalogDisplay } from "@/features/iot/components/analog-display";
import { Card, CardContent } from "@/components/ui/card";
import { useLivePinSnapshot, useTrackedPins } from "@/features/iot/hooks/useLivePinSnapshot";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  clearSensorHistoryEntry,
  loadSensorHistory,
  loadSensorThresholds,
  saveSensorThresholds,
} from "@/features/iot/services/analytics/sensorHistoryDb";
import {
  getDigitalSensorTelemetrySnapshot,
  getSensorTelemetrySnapshot,
  SENSOR_TELEMETRY_UPDATED_EVENT,
} from "@/features/iot/utils/sensorTelemetry";
import {
  buildSensorCsvInWorker,
  computeSensorAnalyticsInWorker,
} from "@/features/iot/workers/iotWorkerClient";
import { cn } from "@/lib/utils";
import { SensorHeroGauge } from "./SensorHeroGauge";
import { SensorOverviewCard } from "./SensorOverviewCard";
import { SensorFilterBar, type SensorFilterId, SensorSwitcher } from "./SensorSwitcher";
import { SensorThresholdEditor } from "./SensorThresholdEditor";
import { SensorTrendCard } from "./SensorTrendCard";
import {
  normalizeSensorHistory,
  SENSOR_HISTORY_UPDATED_EVENT,
  type SensorHistory,
  type SensorHistoryPoint,
} from "./sensorAnalytics";
import type { SensorAnalyticsComputeResult } from "./sensorAnalyticsCompute";
import { downloadCsv } from "./sensorCsv";
import {
  buildDigitalEventBuckets,
  computeDigitalAnalytics,
  convertRawToProfileValue,
  formatProfileReading,
  formatSensorNumber,
  isAnalyzableSensor,
  resolveSensorProfile,
  type SensorProfile,
} from "./sensorKind";
import {
  getThresholdState,
  normalizeSensorThresholdMap,
  SENSOR_THRESHOLDS_UPDATED_EVENT,
  type SensorThreshold,
  type SensorThresholdMap,
  upsertSensorThreshold,
} from "./sensorThresholds";
import { useDashboardChartColors } from "./useDashboardChartColors";

const EMPTY_THRESHOLD: SensorThreshold = Object.freeze({ min: null, max: null });
const EMPTY_POINTS: readonly SensorHistoryPoint[] = Object.freeze([]);

const EMPTY_ANALYTICS_SUMMARY: SensorAnalyticsComputeResult =
  Object.freeze<SensorAnalyticsComputeResult>({
    chartPoints: [],
    windowStart: 0,
    statistics: null,
    statistics24h: null,
    freshness: { state: "empty", ageMs: null, lastAt: null },
    trend: null,
    latestBySensorId: {},
  });

const RANGE_OPTIONS = [
  { id: "1h", label: "1 ساعت", seconds: 60 * 60 },
  { id: "6h", label: "6 ساعت", seconds: 6 * 60 * 60 },
  { id: "24h", label: "24 ساعت", seconds: 24 * 60 * 60 },
] as const;

type RangeId = (typeof RANGE_OPTIONS)[number]["id"];

interface SensorAnalyticsWorkspaceProps {
  readonly children?: never;
}

interface LiveSensorReadingPair {
  display: number | null;
  rawAdc: number | null;
}

const EMPTY_LIVE_READING: LiveSensorReadingPair = Object.freeze({ display: null, rawAdc: null });

function broadcastUpdate(eventName: string, value: SensorHistory | SensorThresholdMap) {
  window.dispatchEvent(new CustomEvent(eventName, { detail: value }));
}

export default function SensorAnalyticsWorkspace(_props: SensorAnalyticsWorkspaceProps = {}) {
  const panelId = useId();
  const segments = useIoTStore((state) => state.segments);
  const allSensors = useMemo(() => segments.filter(isAnalyzableSensor), [segments]);
  const trackedPins = useTrackedPins(allSensors.map((sensor) => sensor.pin));
  const { pinsState, pinsAnalogValue, pinsPwmResolution } = useLivePinSnapshot(trackedPins);
  const animationsEnabled = useIoTStore((state) => state.animationsEnabled);
  const isLocalConnected = useIoTStore((state) => state.isLocalWebSocketConnected);
  const isMqttOnline = useIoTStore((state) => state.isMqttDeviceOnline);

  const colors = useDashboardChartColors();

  const [history, setHistory] = useState<SensorHistory>({});
  const historyRef = useRef<SensorHistory>({});
  const [thresholds, setThresholds] = useState<SensorThresholdMap>({});
  const [focusedSensorId, setFocusedSensorId] = useState<string | null>(null);
  const [filter, setFilter] = useState<SensorFilterId>("all");
  const [rangeId, setRangeId] = useState<RangeId>("6h");
  const [referenceNow, setReferenceNow] = useState(() => Date.now());
  const [thresholdsOpen, setThresholdsOpen] = useState(false);

  const connectionOnline = isLocalConnected || isMqttOnline;

  const profilesById = useMemo(() => {
    const map: Record<string, SensorProfile> = {};
    for (let i = 0; i < allSensors.length; i += 1) {
      const sensor = allSensors[i];
      if (!sensor) continue;
      map[sensor.id] = resolveSensorProfile(sensor, pinsPwmResolution[sensor.pin.trim()]);
    }
    return map;
  }, [allSensors, pinsPwmResolution]);

  // One shared display model per sensor: the same object the segment card builds,
  // so the overview tile, the detail gauge, and the card cannot disagree.
  const displaysById = useMemo(() => {
    const map: Record<string, AnalogDisplay> = {};
    for (let i = 0; i < allSensors.length; i += 1) {
      const sensor = allSensors[i];
      if (!sensor) continue;
      map[sensor.id] = resolveAnalogDisplay(sensor, pinsPwmResolution[sensor.pin.trim()]);
    }
    return map;
  }, [allSensors, pinsPwmResolution]);

  const hasAnalog = useMemo(
    () => allSensors.some((s) => profilesById[s.id]?.category === "analog"),
    [allSensors, profilesById],
  );
  const hasDigital = useMemo(
    () => allSensors.some((s) => profilesById[s.id]?.category === "digital"),
    [allSensors, profilesById],
  );

  const visibleSensors = useMemo(() => {
    if (filter === "all") return allSensors;
    return allSensors.filter((s) => profilesById[s.id]?.category === filter);
  }, [allSensors, filter, profilesById]);

  const selectedSensor = useMemo(
    () => (focusedSensorId ? (visibleSensors.find((s) => s.id === focusedSensorId) ?? null) : null),
    [focusedSensorId, visibleSensors],
  );

  const selectedProfile = selectedSensor ? profilesById[selectedSensor.id] : undefined;
  const selectedDisplay = selectedSensor ? displaysById[selectedSensor.id] : undefined;
  const selectedPin = selectedSensor?.pin.trim() ?? "";

  const liveAnalogReadings = useMemo(
    () => getSensorTelemetrySnapshot(referenceNow),
    [referenceNow],
  );
  const liveDigitalReadings = useMemo(
    () => getDigitalSensorTelemetrySnapshot(referenceNow),
    [referenceNow],
  );

  const getLiveSensorValues = useCallback(
    (sensor: (typeof allSensors)[number]): LiveSensorReadingPair => {
      const pin = sensor.pin.trim();
      const profile = profilesById[sensor.id];
      if (!profile) return EMPTY_LIVE_READING;

      if (profile.category === "digital") {
        const fresh = liveDigitalReadings[pin]?.value;
        if (fresh !== undefined && Number.isFinite(fresh)) {
          return { display: fresh >= 0.5 ? 1 : 0, rawAdc: null };
        }
        if (connectionOnline && Object.hasOwn(pinsState, pin)) {
          return { display: pinsState[pin] ? 1 : 0, rawAdc: null };
        }
        return EMPTY_LIVE_READING;
      }

      const freshRaw = liveAnalogReadings[pin]?.value;
      const storeRaw =
        connectionOnline && Object.hasOwn(pinsAnalogValue, pin) ? pinsAnalogValue[pin] : undefined;
      const rawAdc =
        freshRaw !== undefined && Number.isFinite(freshRaw)
          ? freshRaw
          : storeRaw !== undefined && Number.isFinite(storeRaw)
            ? storeRaw
            : null;

      if (rawAdc === null) return EMPTY_LIVE_READING;

      return {
        display: convertRawToProfileValue(sensor, rawAdc, pinsPwmResolution[pin]),
        rawAdc,
      };
    },
    [
      connectionOnline,
      liveAnalogReadings,
      liveDigitalReadings,
      pinsAnalogValue,
      pinsPwmResolution,
      pinsState,
      profilesById,
    ],
  );

  const currentReading = useMemo(
    () => (selectedSensor ? getLiveSensorValues(selectedSensor) : EMPTY_LIVE_READING),
    [getLiveSensorValues, selectedSensor],
  );

  const historyVersionRef = useRef(0);
  const thresholdsVersionRef = useRef(0);

  useEffect(() => {
    let throttleTimer: number | null = null;
    const scheduleRefresh = () => {
      if (throttleTimer !== null) return;
      throttleTimer = window.setTimeout(() => {
        throttleTimer = null;
        setReferenceNow(Date.now());
      }, 1000);
    };

    window.addEventListener(SENSOR_TELEMETRY_UPDATED_EVENT, scheduleRefresh);
    const refreshInterval = window.setInterval(() => setReferenceNow(Date.now()), 30_000);

    return () => {
      window.removeEventListener(SENSOR_TELEMETRY_UPDATED_EVENT, scheduleRefresh);
      window.clearInterval(refreshInterval);
      if (throttleTimer !== null) window.clearTimeout(throttleTimer);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const initialVersion = historyVersionRef.current;

    void loadSensorHistory().then((loaded) => {
      if (!active || historyVersionRef.current !== initialVersion) return;
      historyRef.current = loaded;
      setHistory(loaded);
      setReferenceNow(Date.now());
    });

    const handleHistoryUpdate = (event: Event) => {
      if (!(event instanceof CustomEvent) || !event.detail) return;
      historyVersionRef.current += 1;
      // SAFETY: SENSOR_HISTORY_UPDATED_EVENT dispatches a SensorHistory record.
      const next = normalizeSensorHistory(event.detail as SensorHistory);
      historyRef.current = next;
      setHistory(next);
      setReferenceNow(Date.now());
    };

    window.addEventListener(SENSOR_HISTORY_UPDATED_EVENT, handleHistoryUpdate);
    return () => {
      active = false;
      window.removeEventListener(SENSOR_HISTORY_UPDATED_EVENT, handleHistoryUpdate);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const initialVersion = thresholdsVersionRef.current;

    void loadSensorThresholds().then((loaded) => {
      if (!active || thresholdsVersionRef.current !== initialVersion) return;
      setThresholds(loaded);
    });

    const handleThresholdUpdate = (event: Event) => {
      if (!(event instanceof CustomEvent) || !event.detail) return;
      thresholdsVersionRef.current += 1;
      // SAFETY: SENSOR_THRESHOLDS_UPDATED_EVENT dispatches a SensorThresholdMap record.
      setThresholds(normalizeSensorThresholdMap(event.detail as SensorThresholdMap));
    };

    window.addEventListener(SENSOR_THRESHOLDS_UPDATED_EVENT, handleThresholdUpdate);
    return () => {
      active = false;
      window.removeEventListener(SENSOR_THRESHOLDS_UPDATED_EVENT, handleThresholdUpdate);
    };
  }, []);

  const selectedRange = useMemo(
    () => RANGE_OPTIONS.find((option) => option.id === rangeId) ?? RANGE_OPTIONS[0],
    [rangeId],
  );

  const windowStartFallback = referenceNow - selectedRange.seconds * 1000;

  const windowedHistoryBySensor = useMemo(() => {
    const map: Record<string, readonly SensorHistoryPoint[]> = {};
    for (let i = 0; i < allSensors.length; i += 1) {
      const sensor = allSensors[i];
      if (!sensor) continue;
      const id = sensor.id;
      const list = history[id];
      map[id] =
        list && list.length > 0 ? list.filter((p) => p.at >= windowStartFallback) : EMPTY_POINTS;
    }
    return map;
  }, [allSensors, history, windowStartFallback]);
  const selectedSensorIdResolved = selectedSensor?.id ?? "";
  const allPoints = useMemo(
    () =>
      selectedSensorIdResolved ? (history[selectedSensorIdResolved] ?? EMPTY_POINTS) : EMPTY_POINTS,
    [history, selectedSensorIdResolved],
  );

  const sensorIds = useMemo(() => allSensors.map((sensor) => sensor.id), [allSensors]);

  const activeHistoryRevision = useMemo(() => {
    const selectedTail = allPoints.length > 0 ? allPoints[allPoints.length - 1] : null;
    let sig = `${selectedSensorIdResolved}:${allPoints.length}:${selectedTail?.at ?? 0}:${selectedTail?.value ?? 0}`;
    for (let i = 0; i < sensorIds.length; i += 1) {
      const id = sensorIds[i];
      if (!id || id === selectedSensorIdResolved) continue;
      const list = history[id];
      const tail = list && list.length > 0 ? list[list.length - 1] : null;
      sig += `|${id}:${tail?.at ?? 0}:${tail?.value ?? 0}`;
    }
    return sig;
  }, [allPoints, history, selectedSensorIdResolved, sensorIds]);

  const [analyticsSummary, setAnalyticsSummary] =
    useState<SensorAnalyticsComputeResult>(EMPTY_ANALYTICS_SUMMARY);
  const analyticsJobIdRef = useRef(0);

  useEffect(() => {
    void activeHistoryRevision;
    let active = true;
    analyticsJobIdRef.current += 1;
    const jobId = analyticsJobIdRef.current;

    void computeSensorAnalyticsInWorker({
      history: historyRef.current,
      sensorIds,
      selectedSensorId: selectedSensorIdResolved,
      rangeSeconds: selectedRange.seconds,
      nowMs: referenceNow,
    }).then((result) => {
      if (!active || analyticsJobIdRef.current !== jobId) return;
      setAnalyticsSummary(result);
    });

    return () => {
      active = false;
    };
  }, [
    activeHistoryRevision,
    referenceNow,
    selectedRange.seconds,
    selectedSensorIdResolved,
    sensorIds,
  ]);

  const { chartPoints, statistics, statistics24h, freshness, trend } = analyticsSummary;
  const windowStart = analyticsSummary.windowStart || windowStartFallback;

  const digitalSummary = useMemo(() => {
    if (selectedProfile?.category !== "digital") return null;
    return computeDigitalAnalytics(allPoints, windowStart, referenceNow);
  }, [allPoints, referenceNow, selectedProfile?.category, windowStart]);

  const digitalBars = useMemo(() => {
    if (selectedProfile?.category !== "digital") return [];
    return buildDigitalEventBuckets(allPoints, windowStart, selectedRange.seconds, 12);
  }, [allPoints, selectedProfile?.category, selectedRange.seconds, windowStart]);

  const latestValue = connectionOnline
    ? (currentReading.display ?? statistics24h?.latest ?? null)
    : (statistics24h?.latest ?? null);

  const selectedThreshold = selectedSensor ? thresholds[selectedSensor.id] : undefined;
  const thresholdState =
    selectedProfile?.category === "analog"
      ? getThresholdState(latestValue, selectedThreshold)
      : "unset";

  const thresholdMarks = useMemo(
    () =>
      selectedProfile?.category === "analog"
        ? [selectedThreshold?.min, selectedThreshold?.max].filter(
            (mark): mark is number =>
              mark !== null &&
              mark !== undefined &&
              Number.isFinite(mark) &&
              mark > selectedProfile.min &&
              mark < selectedProfile.max,
          )
        : [],
    [selectedProfile, selectedThreshold?.max, selectedThreshold?.min],
  );

  const chipReadings = useMemo(() => {
    const readings: Record<string, string> = {};
    for (let i = 0; i < visibleSensors.length; i += 1) {
      const sensor = visibleSensors[i];
      if (!sensor) continue;
      const profile = profilesById[sensor.id];
      if (!profile) continue;
      const isSelected = sensor.id === selectedSensor?.id;
      const live = getLiveSensorValues(sensor).display;
      const latest = isSelected
        ? latestValue
        : connectionOnline
          ? (live ?? analyticsSummary.latestBySensorId[sensor.id] ?? null)
          : (analyticsSummary.latestBySensorId[sensor.id] ?? null);

      if (latest !== null) {
        readings[sensor.id] = formatProfileReading(profile, latest);
      }
    }
    return readings;
  }, [
    analyticsSummary.latestBySensorId,
    connectionOnline,
    getLiveSensorValues,
    latestValue,
    profilesById,
    selectedSensor?.id,
    visibleSensors,
  ]);

  const handleSelectRange = useCallback((nextRange: RangeId) => {
    setRangeId(nextRange);
    setReferenceNow(Date.now());
  }, []);

  const saveThreshold = useCallback(
    (nextThreshold: SensorThreshold) => {
      if (!selectedSensor) return;
      setThresholds((current) => {
        const next = upsertSensorThreshold(current, selectedSensor.id, nextThreshold);
        thresholdsVersionRef.current += 1;
        void saveSensorThresholds(next);
        broadcastUpdate(SENSOR_THRESHOLDS_UPDATED_EVENT, next);
        return next;
      });
    },
    [selectedSensor],
  );

  const exportCsv = useCallback(() => {
    if (!selectedSensor || !selectedProfile || chartPoints.length === 0) return;
    const sensorName = selectedSensor.title || `سنسور ${selectedPin}`;
    const filename = `sensor-gpio${selectedPin}-${rangeId}-${new Date().toISOString().slice(0, 10)}.csv`;

    void buildSensorCsvInWorker({
      points: chartPoints,
      unit: selectedProfile.category === "digital" ? "state" : selectedProfile.unit,
      sensorId: selectedSensor.id,
      sensorName,
      gpio: selectedPin,
    }).then((csv) => downloadCsv(filename, csv));
  }, [chartPoints, rangeId, selectedPin, selectedProfile, selectedSensor]);

  const clearSelectedHistory = useCallback(() => {
    if (!selectedSensor) return;
    const next = { ...historyRef.current };
    delete next[selectedSensor.id];
    historyVersionRef.current += 1;
    historyRef.current = next;
    setHistory(next);
    setReferenceNow(Date.now());
    void clearSensorHistoryEntry(selectedSensor.id, next);
    broadcastUpdate(SENSOR_HISTORY_UPDATED_EVENT, next);
  }, [selectedSensor]);

  if (allSensors.length === 0) {
    return (
      <section dir="rtl" className="w-full">
        <Card className="border-dashed border-border-color bg-card-bg !py-fluid-xl">
          <CardContent className="flex flex-col items-center gap-fluid-xs text-center">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-bg-main text-text-muted">
              <Thermometer className="size-5" aria-hidden="true" />
            </span>
            <h1 className="heading-hero">سنسوری ثبت نشده است</h1>
          </CardContent>
        </Card>
      </section>
    );
  }

  const rangeTabs = (
    <fieldset className="inline-flex shrink-0 items-center gap-0.5 rounded-xl border border-border-color bg-card-bg p-0.5 text-xs">
      <legend className="sr-only">بازه زمانی</legend>
      {RANGE_OPTIONS.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={rangeId === option.id}
          onClick={() => handleSelectRange(option.id)}
          className={cn(
            "cursor-pointer rounded-lg px-2.5 py-1.5 font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
            rangeId === option.id
              ? "bg-accent3 text-accent3-foreground"
              : "text-text-secondary hover:text-text-primary",
          )}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  );

  return (
    <section dir="rtl" className="@container/sensor-analytics min-w-0 w-full space-y-4">
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {selectedSensor ? (
            <button
              type="button"
              onClick={() => setFocusedSensorId(null)}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-xl border border-border-color bg-card-bg px-2.5 text-xs font-semibold text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              <ChevronRight className="size-4" aria-hidden="true" />
              همه
            </button>
          ) : (
            <Activity className="size-5 shrink-0 text-accent3" aria-hidden="true" />
          )}
          <h1 className="heading-page truncate">
            {selectedSensor ? selectedSensor.title || `سنسور ${selectedPin}` : "تحلیل سنسورها"}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!selectedSensor && (
            <SensorFilterBar
              filter={filter}
              onFilterChange={(next) => {
                setFilter(next);
                setFocusedSensorId(null);
              }}
              hasAnalog={hasAnalog}
              hasDigital={hasDigital}
            />
          )}
          {rangeTabs}
        </div>
      </header>

      {selectedSensor && selectedProfile ? (
        <div className="space-y-4">
          {visibleSensors.length > 1 && (
            <SensorSwitcher
              sensors={visibleSensors}
              profilesById={profilesById}
              selectedId={selectedSensor.id}
              onSelect={setFocusedSensorId}
              readings={chipReadings}
            />
          )}

          <SensorHeroGauge
            sensorId={selectedSensor.id}
            {...(selectedSensor.icon !== undefined ? { iconKey: selectedSensor.icon } : {})}
            label={selectedSensor.title || `سنسور ${selectedPin}`}
            group={selectedSensor.group}
            pin={selectedPin}
            display={selectedDisplay ?? resolveAnalogDisplay(selectedSensor, pinsPwmResolution[selectedPin])}
            value={latestValue}
            rawAdcValue={currentReading.rawAdc}
            thresholdMarks={thresholdMarks}
            freshness={
              connectionOnline && currentReading.display !== null && freshness.state === "empty"
                ? { state: "live", ageMs: 0, lastAt: referenceNow }
                : freshness
            }
            thresholdState={thresholdState}
            digitalSummary={digitalSummary}
            animationsEnabled={animationsEnabled}
          />

          <SensorTrendCard
            display={selectedDisplay ?? resolveAnalogDisplay(selectedSensor, pinsPwmResolution[selectedPin])}
            points={chartPoints}
            bars={digitalBars}
            statistics={statistics}
            digitalSummary={digitalSummary}
            trend={trend}
            rangeLabel={selectedRange.label}
            rangeSeconds={selectedRange.seconds}
            windowStart={windowStart}
            sensorLabel={selectedSensor.title || `سنسور ${selectedPin}`}
            {...(selectedThreshold !== undefined ? { threshold: selectedThreshold } : {})}
            colors={colors}
            animationsEnabled={animationsEnabled}
            canExport={chartPoints.length > 0}
            canClear={allPoints.length > 0}
            onExport={exportCsv}
            onClear={clearSelectedHistory}
          />

          {selectedProfile.category === "analog" && (
            <div className="min-w-0 overflow-hidden rounded-2xl border border-border-color bg-card-bg-solid">
              <button
                type="button"
                aria-expanded={thresholdsOpen}
                aria-controls={panelId}
                onClick={() => setThresholdsOpen((open) => !open)}
                className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-4 text-sm font-semibold text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span>آستانه هشدار</span>
                  <span className="truncate text-micro font-normal tabular-nums text-text-muted">
                    <bdi dir="ltr">
                      {selectedThreshold?.min != null
                        ? formatSensorNumber(selectedThreshold.min, selectedProfile.decimals)
                        : "—"}
                    </bdi>
                    {" – "}
                    <bdi dir="ltr">
                      {selectedThreshold?.max != null
                        ? `${formatSensorNumber(selectedThreshold.max, selectedProfile.decimals)} ${selectedProfile.unit}`
                        : "—"}
                    </bdi>
                  </span>
                </span>
                <ChevronDown
                  className={cn(
                    "size-4 shrink-0 text-text-muted transition-transform duration-150",
                    thresholdsOpen && "rotate-180",
                  )}
                  aria-hidden="true"
                />
              </button>
              <div
                id={panelId}
                hidden={!thresholdsOpen}
                className="border-t border-border-color p-4"
              >
                <SensorThresholdEditor
                  threshold={selectedThreshold ?? EMPTY_THRESHOLD}
                  unit={selectedProfile.unit}
                  onChange={saveThreshold}
                />
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 @2xl/sensor-analytics:grid-cols-2">
          {visibleSensors.map((sensor) => {
            const profile = profilesById[sensor.id];
            const display = displaysById[sensor.id];
            if (!profile || !display) return null;

            const windowedPoints = windowedHistoryBySensor[sensor.id] ?? EMPTY_POINTS;
            const liveVal = getLiveSensorValues(sensor).display;
            const fallbackVal = analyticsSummary.latestBySensorId[sensor.id] ?? null;

            return (
              <SensorOverviewCard
                key={sensor.id}
                sensorId={sensor.id}
                title={sensor.title || `سنسور ${sensor.pin}`}
                {...(sensor.icon !== undefined ? { iconKey: sensor.icon } : {})}
                pin={sensor.pin.trim()}
                display={display}
                value={connectionOnline ? (liveVal ?? fallbackVal) : fallbackVal}
                points={windowedPoints}
                {...(thresholds[sensor.id] !== undefined ? { threshold: thresholds[sensor.id] } : {})}
                isOnline={connectionOnline}
                colors={colors}
                animationsEnabled={animationsEnabled}
                onOpen={setFocusedSensorId}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
