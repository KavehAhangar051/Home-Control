"use client";

import { Activity, ChevronDown, Thermometer } from "@/components/ui/dashboard-direct-icons";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { Zone } from "@/components/gauge";
import { Card, CardContent } from "@/components/ui/card";
import type { Segment } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  analogInputRawToDisplayValue,
  normalizeAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import {
  buildSensorCsvInWorker,
  computeSensorAnalyticsInWorker,
} from "@/features/iot/workers/iotWorkerClient";
import { isJsonNumber } from "@/lib/json";
import {
  getSensorTelemetrySnapshot,
  SENSOR_TELEMETRY_UPDATED_EVENT,
} from "@/features/iot/utils/sensorTelemetry";
import { cn } from "@/lib/utils";
import { SensorHeroGauge } from "./SensorHeroGauge";
import { SensorSwitcher } from "./SensorSwitcher";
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
  clearSensorHistoryEntry,
  loadSensorHistory,
  loadSensorThresholds,
  saveSensorThresholds,
} from "@/features/iot/services/analytics/sensorHistoryDb";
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

const VALUE_FORMATTERS: readonly Intl.NumberFormat[] = [
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 }),
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 }),
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 }),
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 3 }),
];

function formatValue(value: number, precision = 2): string {
  return VALUE_FORMATTERS[Math.min(3, Math.max(0, Math.round(precision)))].format(value);
}

function broadcastUpdate(eventName: string, value: SensorHistory | SensorThresholdMap) {
  window.dispatchEvent(new CustomEvent(eventName, { detail: value }));
}

function readSensorValue(segment: Segment, liveRawValue: number | undefined): number | null {
  if (liveRawValue === undefined || !Number.isFinite(liveRawValue)) return null;

  const interpretation = normalizeAnalogInputInterpretation(
    segment.analogInterpretation,
    segment.analogInputSource ?? "sensor",
    segment.adcResolution,
  );

  const value = analogInputRawToDisplayValue(liveRawValue, interpretation, segment.adcResolution);

  return Number.isFinite(value) ? value : null;
}

function getSensorUnit(segment: Segment): string {
  const interpretation = normalizeAnalogInputInterpretation(
    segment.analogInterpretation,
    segment.analogInputSource ?? "sensor",
    segment.adcResolution,
  );

  if (interpretation.model === "lm35") return interpretation.gaugeUnit || "°C";

  if (interpretation.model === "ldr" && interpretation.ldrCalibration?.applied) {
    return interpretation.gaugeUnit && interpretation.gaugeUnit !== "°C"
      ? interpretation.gaugeUnit
      : "lx";
  }

  return "ADC";
}

interface SensorDomainBounds {
  min: number;
  max: number;
  decimals: number;
}

/** The configured display domain, so the gauge matches the sensor card. */
function getSensorDomain(segment: Segment): SensorDomainBounds {
  const interpretation = normalizeAnalogInputInterpretation(
    segment.analogInterpretation,
    segment.analogInputSource ?? "sensor",
    segment.adcResolution,
  );

  const range = interpretation.gaugeRange;
  const min = isJsonNumber(range?.min) ? range.min : 0;

  const max = isJsonNumber(range?.max) && range.max > min ? range.max : 1;

  const decimals = Number.isFinite(interpretation.gaugeDecimals)
    ? Math.min(3, Math.max(0, Math.round(interpretation.gaugeDecimals)))
    : 1;

  return { min, max, decimals };
}

interface SensorAnalyticsWorkspaceProps {
  readonly children?: never;
}

export default function SensorAnalyticsWorkspace(_props: SensorAnalyticsWorkspaceProps = {}) {
  const panelId = useId();
  const segments = useIoTStore((state) => state.segments);
  const animationsEnabled = useIoTStore((state) => state.animationsEnabled);
  const isLocalConnected = useIoTStore((state) => state.isLocalWebSocketConnected);
  const isMqttOnline = useIoTStore((state) => state.isMqttDeviceOnline);

  const [history, setHistory] = useState<SensorHistory>({});
  const historyRef = useRef<SensorHistory>({});
  const [thresholds, setThresholds] = useState<SensorThresholdMap>({});
  const [selectedSensorId, setSelectedSensorId] = useState("");
  const [rangeId, setRangeId] = useState<RangeId>("6h");
  const [referenceNow, setReferenceNow] = useState(() => Date.now());
  const [thresholdsOpen, setThresholdsOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [liveTelemetryRevision, setLiveTelemetryRevision] = useState(0);

  const sensors = useMemo(
    () => segments.filter((segment) => segment.type === "analog_input" && !segment.isVirtual),
    [segments],
  );

  const selectedSensor = useMemo(
    () => sensors.find((sensor) => sensor.id === selectedSensorId) ?? sensors[0],
    [selectedSensorId, sensors],
  );

  const selectedPin = selectedSensor?.pin ?? "";

  const liveSensorReadings = useMemo(
    () => getSensorTelemetrySnapshot(),
    [liveTelemetryRevision],
  );

  const currentValue = useMemo(
    () =>
      selectedSensor
        ? readSensorValue(selectedSensor, liveSensorReadings[selectedPin]?.value)
        : null,
    [liveSensorReadings, selectedPin, selectedSensor],
  );

  const unit = useMemo(
    () => (selectedSensor ? getSensorUnit(selectedSensor) : ""),
    [selectedSensor],
  );

  const domain = useMemo(
    () => (selectedSensor ? getSensorDomain(selectedSensor) : { min: 0, max: 1, decimals: 1 }),
    [selectedSensor],
  );

  const historyVersionRef = useRef(0);
  const thresholdsVersionRef = useRef(0);

  useEffect(() => {
    const refreshLiveReadings = () => {
      setLiveTelemetryRevision((revision) => revision + 1);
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

  const sensorIds = useMemo(() => sensors.map((sensor) => sensor.id), [sensors]);

  // Memoize a stable revision signature so worker stats/chart recomputation only runs when
  // the active sensor's series, range, or any tracked sensor's latest reading actually changes.
  const activeHistoryRevision = useMemo(() => {
    const selectedTail = allPoints.length > 0 ? allPoints[allPoints.length - 1] : null;
    let latestSignature = `${selectedSensorIdResolved}:${allPoints.length}:${selectedTail?.at ?? 0}:${selectedTail?.value ?? 0}`;

    for (let i = 0; i < sensorIds.length; i += 1) {
      const id = sensorIds[i];

      if (id === selectedSensorIdResolved) continue;
      const list = history[id];
      const tail = list && list.length > 0 ? list[list.length - 1] : null;
      latestSignature += `|${id}:${tail?.at ?? 0}:${tail?.value ?? 0}`;
    }

    return latestSignature;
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

  const connectionOnline = isLocalConnected || isMqttOnline;

  const latestValue = connectionOnline ? currentValue : (statistics24h?.latest ?? null);

  const selectedThreshold = selectedSensor ? thresholds[selectedSensor.id] : undefined;
  const thresholdState = getThresholdState(latestValue, selectedThreshold);

  const thresholdZones = useMemo<Zone[]>(() => {
    const min = selectedThreshold?.min;
    const max = selectedThreshold?.max;

    if (min === null && max === null) return [];

    return [
      { to: min ?? domain.min, color: "var(--destructive)" },
      { to: max ?? domain.max, color: "var(--success)" },
      { to: domain.max, color: "var(--destructive)" },
    ];
  }, [domain.max, domain.min, selectedThreshold?.max, selectedThreshold?.min]);

  const thresholdLines = useMemo(
    () =>
      [
        selectedThreshold?.max !== null && selectedThreshold?.max !== undefined
          ? {
              value: selectedThreshold.max,
              label: `حداکثر ${formatValue(selectedThreshold.max, 0)}`,
            }
          : null,
        selectedThreshold?.min !== null && selectedThreshold?.min !== undefined
          ? {
              value: selectedThreshold.min,
              label: `حداقل ${formatValue(selectedThreshold.min, 0)}`,
            }
          : null,
      ].filter((line): line is { value: number; label: string } => line !== null),
    [selectedThreshold?.max, selectedThreshold?.min],
  );

  /* The switcher shows every sensor's current reading, so switching is informed. */
  const chipReadings = useMemo(() => {
    const readings: Record<string, string> = {};

    for (let i = 0; i < sensors.length; i += 1) {
      const sensor = sensors[i];
      const isSelected = sensor.id === selectedSensor?.id;
      const liveValue = readSensorValue(sensor, liveSensorReadings[sensor.pin]?.value);
      const latest = isSelected
        ? latestValue
        : connectionOnline
          ? liveValue
          : (analyticsSummary.latestBySensorId[sensor.id] ?? null);

      if (latest !== null) {
        readings[sensor.id] =
          `${formatValue(latest, getSensorDomain(sensor).decimals)} ${getSensorUnit(sensor)}`;
      }
    }

    return readings;
  }, [
    analyticsSummary.latestBySensorId,
    connectionOnline,
    latestValue,
    liveSensorReadings,
    selectedSensor?.id,
    sensors,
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
    if (!selectedSensor || chartPoints.length === 0) return;

    const sensorId = selectedSensor.id;
    const sensorName = selectedSensor.title || `سنسور ${selectedSensor.pin}`;
    const gpio = selectedSensor.pin;
    const filename = `sensor-gpio${gpio}-${rangeId}-${new Date().toISOString().slice(0, 10)}.csv`;

    void buildSensorCsvInWorker({
      points: chartPoints,
      unit,
      sensorId,
      sensorName,
      gpio,
    }).then((csv) => {
      const downloaded = downloadCsv(filename, csv);
      setAnnouncement(
        downloaded
          ? `فایل داده‌های ${sensorName} آماده و دریافت شد.`
          : "امکان دریافت فایل وجود ندارد.",
      );
    });
  }, [chartPoints, rangeId, selectedSensor, unit]);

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
    setAnnouncement(`تاریخچه ${selectedSensor.title || `سنسور ${selectedSensor.pin}`} پاک شد.`);
  }, [selectedSensor]);

  if (sensors.length === 0) {
    return (
      <section dir="rtl" className="mx-auto w-full max-w-3xl">
        <Card className="border-dashed border-border-color bg-card-bg !py-fluid-xl">
          <CardContent className="flex flex-col items-center gap-fluid-xs text-center">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-bg-main text-text-muted">
              <Thermometer className="size-5" aria-hidden="true" />
            </span>
            <h1 className="heading-hero">سنسور آنالوگی ثبت نشده</h1>
            <p className="max-w-sm text-sm leading-6 text-text-secondary">
              از «پالایه و ماژول‌ها» یک ورودی آنالوگ مثل LM35 یا LDR اضافه کن تا داده‌اش اینجا نمایش
              داده شود.
            </p>
          </CardContent>
        </Card>
      </section>
    );
  }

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
            "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
            connectionOnline
              ? "border-success/30 bg-success/10 text-success"
              : "border-warning/30 bg-warning/10 text-warning",
          )}
        >
          <span
            aria-hidden="true"
            className={cn("size-1.5 rounded-full", connectionOnline ? "bg-success" : "bg-warning")}
          />
          {connectionOnline ? "زنده" : allPoints.length > 0 ? "تاریخچه" : "بدون اتصال"}
        </span>
      </header>

      <SensorSwitcher
        sensors={sensors}
        selectedId={selectedSensor?.id}
        onSelect={setSelectedSensorId}
        readings={chipReadings}
      />

      {selectedSensor && (
        <>
          <SensorHeroGauge
            sensorId={selectedSensor.id}
            iconKey={selectedSensor.icon}
            label={selectedSensor.title || `سنسور ${selectedSensor.pin}`}
            group={selectedSensor.group}
            pin={selectedSensor.pin}
            value={latestValue}
            unit={unit}
            min={domain.min}
            max={domain.max}
            decimals={domain.decimals}
            zones={thresholdZones}
            freshness={freshness}
            thresholdState={thresholdState}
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
            points={chartPoints}
            statistics={statistics}
            trend={trend}
            unit={unit}
            decimals={domain.decimals}
            rangeLabel={selectedRange.label}
            rangeSeconds={selectedRange.seconds}
            windowStart={windowStart}
            sensorLabel={selectedSensor.title || `سنسور ${selectedSensor.pin}`}
            thresholdLines={thresholdLines}
            animationsEnabled={animationsEnabled}
            canExport={chartPoints.length > 0}
            canClear={allPoints.length > 0}
            onExport={exportCsv}
            onClear={clearSelectedHistory}
          />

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
                    {selectedThreshold?.min !== null && selectedThreshold?.min !== undefined
                      ? formatValue(selectedThreshold.min, domain.decimals)
                      : "—"}
                  </bdi>
                  {" تا "}
                  <bdi dir="ltr">
                    {selectedThreshold?.max !== null && selectedThreshold?.max !== undefined
                      ? `${formatValue(selectedThreshold.max, domain.decimals)} ${unit}`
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
            <div id={panelId} hidden={!thresholdsOpen} className="border-t border-border-color p-3">
              <SensorThresholdEditor
                threshold={selectedThreshold ?? EMPTY_THRESHOLD}
                unit={unit}
                onChange={saveThreshold}
                onSaved={() => setAnnouncement("تنظیم آستانه سنسور به‌روز شد.")}
              />
            </div>
          </div>
        </>
      )}
    </section>
  );
}
