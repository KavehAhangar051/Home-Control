"use client";

import { Activity, ChevronDown, Thermometer } from "@/components/ui/dashboard-direct-icons";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { SensorChartThresholdLine } from "@/components/charts/use-sensor-line-chart";
import type { Zone } from "@/components/gauge";
import { Card, CardContent } from "@/components/ui/card";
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
import { type SensorFilterId, SensorSwitcher } from "./SensorSwitcher";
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
  { id: "1h", label: "۱ ساعت", seconds: 60 * 60 },
  { id: "6h", label: "۶ ساعت", seconds: 6 * 60 * 60 },
  { id: "24h", label: "۲۴ ساعت", seconds: 24 * 60 * 60 },
] as const;

type RangeId = (typeof RANGE_OPTIONS)[number]["id"];

function broadcastUpdate(eventName: string, value: SensorHistory | SensorThresholdMap) {
  window.dispatchEvent(new CustomEvent(eventName, { detail: value }));
}

interface SensorAnalyticsWorkspaceProps {
  readonly children?: never;
}

interface LiveSensorReadingPair {
  display: number | null;
  rawAdc: number | null;
}

const EMPTY_LIVE_READING: LiveSensorReadingPair = Object.freeze({ display: null, rawAdc: null });

export default function SensorAnalyticsWorkspace(_props: SensorAnalyticsWorkspaceProps = {}) {
  const panelId = useId();
  const segments = useIoTStore((state) => state.segments);
  const pinsState = useIoTStore((state) => state.pinsState);
  const pinsAnalogValue = useIoTStore((state) => state.pinsAnalogValue);
  const pinsPwmResolution = useIoTStore((state) => state.pinsPwmResolution);
  const animationsEnabled = useIoTStore((state) => state.animationsEnabled);
  const isLocalConnected = useIoTStore((state) => state.isLocalWebSocketConnected);
  const isMqttOnline = useIoTStore((state) => state.isMqttDeviceOnline);
  const isDark = useIoTStore((state) => state.isDark);
  const accent3 = useIoTStore((state) => state.accent3);
  const accent4 = useIoTStore((state) => state.accent4);

  const [history, setHistory] = useState<SensorHistory>({});
  const historyRef = useRef<SensorHistory>({});
  const [thresholds, setThresholds] = useState<SensorThresholdMap>({});
  const [selectedSensorId, setSelectedSensorId] = useState("");
  const [filter, setFilter] = useState<SensorFilterId>("all");
  const [rangeId, setRangeId] = useState<RangeId>("6h");
  const [referenceNow, setReferenceNow] = useState(() => Date.now());
  const [thresholdsOpen, setThresholdsOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const connectionOnline = isLocalConnected || isMqttOnline;
  const themeKey = `${isDark}:${accent3}:${accent4}`;

  const allSensors = useMemo(() => segments.filter(isAnalyzableSensor), [segments]);

  const profilesById = useMemo(() => {
    const map: Record<string, SensorProfile> = {};
    for (let i = 0; i < allSensors.length; i += 1) {
      const sensor = allSensors[i];
      map[sensor.id] = resolveSensorProfile(sensor, pinsPwmResolution[sensor.pin.trim()]);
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
    () => visibleSensors.find((s) => s.id === selectedSensorId) ?? visibleSensors[0],
    [selectedSensorId, visibleSensors],
  );

  const selectedProfile = selectedSensor ? profilesById[selectedSensor.id] : undefined;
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
    () => (selectedSensor ? getLiveSensorValues(selectedSensor) : { display: null, rawAdc: null }),
    [getLiveSensorValues, selectedSensor],
  );

  const historyVersionRef = useRef(0);
  const thresholdsVersionRef = useRef(0);

  useEffect(() => {
    const refreshLiveReadings = () => {
      setReferenceNow(Date.now());
    };

    window.addEventListener(SENSOR_TELEMETRY_UPDATED_EVENT, refreshLiveReadings);
    const refreshInterval = window.setInterval(refreshLiveReadings, 30_000);
    refreshLiveReadings();

    return () => {
      window.removeEventListener(SENSOR_TELEMETRY_UPDATED_EVENT, refreshLiveReadings);
      window.clearInterval(refreshInterval);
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
      if (id === selectedSensorIdResolved) continue;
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
  const windowStart = analyticsSummary.windowStart || referenceNow - selectedRange.seconds * 1000;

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

  const thresholdZones = useMemo<Zone[]>(() => {
    if (selectedProfile?.category !== "analog") return [];
    const min = selectedThreshold?.min;
    const max = selectedThreshold?.max;
    if (min == null && max == null) return [];

    const zones: Zone[] = [];
    if (min != null && min > selectedProfile.min && min < selectedProfile.max) {
      zones.push({ to: min, color: "var(--warning)" });
    }
    if (max != null && max > selectedProfile.min && max < selectedProfile.max) {
      zones.push({ to: max, color: "var(--success)" });
      zones.push({ to: selectedProfile.max, color: "var(--destructive)" });
    } else {
      zones.push({ to: selectedProfile.max, color: "var(--success)" });
    }
    return zones;
  }, [selectedProfile, selectedThreshold?.max, selectedThreshold?.min]);

  const thresholdLines = useMemo<SensorChartThresholdLine[]>(() => {
    if (selectedProfile?.category !== "analog") return [];
    const lines: SensorChartThresholdLine[] = [];
    if (selectedThreshold?.max != null) {
      lines.push({
        value: selectedThreshold.max,
        label: `حداکثر ${formatSensorNumber(selectedThreshold.max, selectedProfile.decimals)}`,
        kind: "max",
      });
    }
    if (selectedThreshold?.min != null) {
      lines.push({
        value: selectedThreshold.min,
        label: `حداقل ${formatSensorNumber(selectedThreshold.min, selectedProfile.decimals)}`,
        kind: "min",
      });
    }
    return lines;
  }, [selectedProfile, selectedThreshold?.max, selectedThreshold?.min]);

  const chipReadings = useMemo(() => {
    const readings: Record<string, string> = {};
    for (let i = 0; i < visibleSensors.length; i += 1) {
      const sensor = visibleSensors[i];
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
    }).then((csv) => {
      const downloaded = downloadCsv(filename, csv);
      setAnnouncement(
        downloaded
          ? `فایل داده‌های ${sensorName} آماده و دریافت شد.`
          : "امکان دریافت فایل وجود ندارد.",
      );
    });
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
    setAnnouncement(`تاریخچه ${selectedSensor.title || `سنسور ${selectedPin}`} پاک شد.`);
  }, [selectedPin, selectedSensor]);

  if (allSensors.length === 0) {
    return (
      <section dir="rtl" className="mx-auto w-full max-w-3xl">
        <Card className="border-dashed border-border-color bg-card-bg !py-fluid-xl">
          <CardContent className="flex flex-col items-center gap-fluid-xs text-center">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-bg-main text-text-muted">
              <Thermometer className="size-5" aria-hidden="true" />
            </span>
            <h1 className="heading-hero">سنسور یا ورودی‌ای ثبت نشده</h1>
            <p className="max-w-sm text-sm leading-6 text-text-secondary">
              از بخش ماژول‌ها یک ورودی آنالوگ (LM35، LDR، مقاومت) یا دیجیتال (PIR، سنسور دیجیتال،
              کلید) اضافه کن تا تحلیل و تاریخچه‌اش اینجا نمایش داده شود.
            </p>
          </CardContent>
        </Card>
      </section>
    );
  }

  const connectionLabel = isLocalConnected
    ? "زنده · محلی"
    : isMqttOnline
      ? "زنده · آنلاین"
      : allPoints.length > 0
        ? "تاریخچه"
        : "بدون اتصال";

  return (
    <section
      dir="rtl"
      className="@container/sensor-analytics mx-auto min-w-0 w-full max-w-3xl space-y-fluid-sm"
    >
      <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </p>
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-fluid-xs @md/sensor-analytics:flex-nowrap">
        <div className="flex min-w-0 items-center gap-fluid-xs">
          <Activity className="size-5 shrink-0 text-accent3" aria-hidden="true" />
          <h1 className="heading-page">تحلیل سنسورها</h1>
        </div>
        <span
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
            connectionOnline
              ? "border-success/30 bg-success/10 text-success"
              : "border-warning/30 bg-warning/10 text-warning",
          )}
        >
          <span
            aria-hidden="true"
            className={cn("size-1.5 rounded-full", connectionOnline ? "bg-success" : "bg-warning")}
          />
          {connectionLabel}
        </span>
      </header>

      <SensorSwitcher
        sensors={visibleSensors}
        profilesById={profilesById}
        selectedId={selectedSensor?.id}
        onSelect={setSelectedSensorId}
        readings={chipReadings}
        filter={filter}
        onFilterChange={setFilter}
        hasAnalog={hasAnalog}
        hasDigital={hasDigital}
      />

      {selectedSensor && selectedProfile && (
        <>
          <SensorHeroGauge
            sensorId={selectedSensor.id}
            iconKey={selectedSensor.icon}
            label={selectedSensor.title || `سنسور ${selectedPin}`}
            group={selectedSensor.group}
            pin={selectedPin}
            profile={selectedProfile}
            value={latestValue}
            rawAdcValue={currentReading.rawAdc}
            zones={thresholdZones}
            freshness={
              connectionOnline && currentReading.display !== null && freshness.state === "empty"
                ? { state: "live", ageMs: 0, lastAt: referenceNow }
                : freshness
            }
            thresholdState={thresholdState}
            digitalSummary={digitalSummary}
            animationsEnabled={animationsEnabled}
          />

          <fieldset className="flex min-h-11 min-w-0 items-center gap-1 rounded-xl border border-border-color bg-card-bg p-1">
            <legend className="sr-only">بازه زمانی داده‌های سنسور</legend>
            {RANGE_OPTIONS.map((option, index) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={rangeId === option.id}
                onKeyDown={(event) => {
                  const rtl = event.currentTarget.closest("[dir=rtl]") !== null;
                  let nextIndex = index;
                  if (event.key === "ArrowRight") nextIndex = index + (rtl ? -1 : 1);
                  else if (event.key === "ArrowLeft") nextIndex = index + (rtl ? 1 : -1);
                  else if (event.key === "Home") nextIndex = 0;
                  else if (event.key === "End") nextIndex = RANGE_OPTIONS.length - 1;
                  else return;

                  event.preventDefault();
                  nextIndex = (nextIndex + RANGE_OPTIONS.length) % RANGE_OPTIONS.length;
                  handleSelectRange(RANGE_OPTIONS[nextIndex].id);
                  event.currentTarget.parentElement
                    ?.querySelectorAll<HTMLButtonElement>("button")
                    [nextIndex]?.focus();
                }}
                onClick={() => handleSelectRange(option.id)}
                className={cn(
                  "min-h-11 min-w-11 flex-1 cursor-pointer rounded-lg px-2 text-xs font-semibold tabular-nums [-webkit-tap-highlight-color:transparent] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                  "transition-colors duration-150 motion-reduce:transition-none",
                  rangeId === option.id
                    ? "bg-accent3 text-accent3-foreground"
                    : "text-text-secondary hover:text-text-primary",
                )}
              >
                {option.label}
              </button>
            ))}
          </fieldset>

          <SensorTrendCard
            profile={selectedProfile}
            points={chartPoints}
            bars={digitalBars}
            statistics={statistics}
            digitalSummary={digitalSummary}
            trend={trend}
            rangeLabel={selectedRange.label}
            rangeSeconds={selectedRange.seconds}
            windowStart={windowStart}
            sensorLabel={selectedSensor.title || `سنسور ${selectedPin}`}
            thresholdLines={thresholdLines}
            animationsEnabled={animationsEnabled}
            themeKey={themeKey}
            canExport={chartPoints.length > 0}
            canClear={allPoints.length > 0}
            onExport={exportCsv}
            onClear={clearSelectedHistory}
          />

          {selectedProfile.category === "analog" && (
            <div className="@container/threshold-disclosure min-w-0 overflow-hidden rounded-2xl border border-border-color bg-card-bg-solid">
              <button
                type="button"
                aria-expanded={thresholdsOpen}
                aria-controls={panelId}
                onClick={() => setThresholdsOpen((open) => !open)}
                className="flex min-h-11 w-full min-w-0 cursor-pointer flex-wrap items-center justify-between gap-2 px-3 text-sm font-semibold text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate">آستانه هشدار</span>
                  <span className="truncate text-[11px] font-normal tabular-nums text-text-muted">
                    <bdi dir="ltr">
                      {selectedThreshold?.min != null
                        ? formatSensorNumber(selectedThreshold.min, selectedProfile.decimals)
                        : "—"}
                    </bdi>
                    {" تا "}
                    <bdi dir="ltr">
                      {selectedThreshold?.max != null
                        ? `${formatSensorNumber(selectedThreshold.max, selectedProfile.decimals)} ${selectedProfile.unit}`
                        : "—"}
                    </bdi>
                  </span>
                </span>
                <ChevronDown
                  className={cn(
                    "size-4 shrink-0 text-text-muted transition-transform duration-200 motion-reduce:transition-none",
                    thresholdsOpen && "rotate-180",
                  )}
                  aria-hidden="true"
                />
              </button>
              <div
                id={panelId}
                hidden={!thresholdsOpen}
                className="border-t border-border-color p-3"
              >
                <SensorThresholdEditor
                  threshold={selectedThreshold ?? EMPTY_THRESHOLD}
                  unit={selectedProfile.unit}
                  onChange={saveThreshold}
                  onSaved={() => setAnnouncement("تنظیم آستانه سنسور به‌روز شد.")}
                />
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
