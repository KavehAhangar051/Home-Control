"use client";

import { Activity, ChevronDown, Thermometer } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { Zone } from "@/components/gauge";
import { Card, CardContent } from "@/components/ui/card";
import type { Segment } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  analogInputRawToDisplayValue,
  normalizeAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import { cn } from "@/lib/utils";
import { SensorHeroGauge } from "./SensorHeroGauge";
import { SensorSwitcher } from "./SensorSwitcher";
import { SensorThresholdEditor } from "./SensorThresholdEditor";
import SharedPersonalizationsPanel from "./SharedPersonalizationsPanel";
import { SensorTrendCard } from "./SensorTrendCard";
import {
  getSensorFreshness,
  getSensorStatistics,
  getSensorTrend,
  parseStoredSensorHistory,
  SENSOR_HISTORY_STORAGE_KEY,
  SENSOR_HISTORY_UPDATED_EVENT,
  type SensorHistory,
  type SensorHistoryPoint,
} from "./sensorAnalytics";
import { createSensorCsv, createSensorCsvRows, downloadCsv } from "./sensorCsv";
import {
  getThresholdState,
  parseStoredSensorThresholds,
  SENSOR_THRESHOLDS_STORAGE_KEY,
  SENSOR_THRESHOLDS_UPDATED_EVENT,
  type SensorThreshold,
  type SensorThresholdMap,
  upsertSensorThreshold,
} from "./sensorThresholds";

const DAY_MS = 24 * 60 * 60 * 1000;
const EMPTY_THRESHOLD: SensorThreshold = Object.freeze({ min: null, max: null });
const EMPTY_POINTS: readonly SensorHistoryPoint[] = Object.freeze([]);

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

function readStoredJson<T>(key: string, parse: (serialized: string) => T, fallback: T): T {
  try {
    const stored = window.localStorage.getItem(key);

    return stored ? parse(stored) : fallback;
  } catch {
    return fallback;
  }
}

function readEventPayload<T>(
  event: Event | undefined,
  parse: (serialized: string) => T,
  fallback: () => T,
): T {
  if (!(event instanceof CustomEvent) || !event.detail) return fallback();

  try {
    const serialized = JSON.stringify(event.detail);

    return serialized === undefined ? fallback() : parse(serialized);
  } catch {
    return fallback();
  }
}

function persistAndBroadcast(
  storageKey: string,
  eventName: string,
  value: SensorHistory | SensorThresholdMap,
) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(value));
  } catch {
    // Keep the in-memory view usable when storage is blocked.
  }

  window.dispatchEvent(new CustomEvent(eventName, { detail: value }));
}

function readSensorValue(segment: Segment, liveRawValue: number | undefined): number | null {
  const rawValue = liveRawValue ?? segment.analogValue;

  if (rawValue === undefined || !Number.isFinite(rawValue)) return null;

  const interpretation = normalizeAnalogInputInterpretation(
    segment.analogInterpretation,
    segment.analogInputSource ?? "sensor",
    segment.adcResolution,
  );
  const value = analogInputRawToDisplayValue(rawValue, interpretation, segment.adcResolution);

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

/** The configured display domain, so the gauge matches the sensor card. */
function getSensorDomain(segment: Segment): { min: number; max: number; decimals: number } {
  const interpretation = normalizeAnalogInputInterpretation(
    segment.analogInterpretation,
    segment.analogInputSource ?? "sensor",
    segment.adcResolution,
  );
  const range = interpretation.gaugeRange;
  const min = Number.isFinite(range?.min) ? (range?.min as number) : 0;
  const max =
    Number.isFinite(range?.max) && (range?.max as number) > min ? (range?.max as number) : 1;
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

  const sensors = useMemo(
    () => segments.filter((segment) => segment.type === "analog_input" && !segment.isVirtual),
    [segments],
  );

  const selectedSensor = useMemo(
    () => sensors.find((sensor) => sensor.id === selectedSensorId) ?? sensors[0],
    [selectedSensorId, sensors],
  );

  const selectedPin = selectedSensor?.pin ?? "";

  const selectedLiveRawValue = useIoTStore((state) =>
    selectedPin ? state.pinsAnalogValue[selectedPin] : undefined,
  );

  const currentValue = useMemo(
    () => (selectedSensor ? readSensorValue(selectedSensor, selectedLiveRawValue) : null),
    [selectedLiveRawValue, selectedSensor],
  );

  const unit = useMemo(
    () => (selectedSensor ? getSensorUnit(selectedSensor) : ""),
    [selectedSensor],
  );

  const domain = useMemo(
    () => (selectedSensor ? getSensorDomain(selectedSensor) : { min: 0, max: 1, decimals: 1 }),
    [selectedSensor],
  );

  useEffect(() => {
    const syncHistory = (event?: Event) => {
      const next = readEventPayload(event, parseStoredSensorHistory, () =>
        readStoredJson(SENSOR_HISTORY_STORAGE_KEY, parseStoredSensorHistory, {}),
      );

      historyRef.current = next;
      setHistory(next);
      setReferenceNow(Date.now());
    };

    const handleHistoryUpdate = (event: Event) => syncHistory(event);

    syncHistory();
    window.addEventListener(SENSOR_HISTORY_UPDATED_EVENT, handleHistoryUpdate);

    return () => window.removeEventListener(SENSOR_HISTORY_UPDATED_EVENT, handleHistoryUpdate);
  }, []);

  useEffect(() => {
    const syncThresholds = (event?: Event) => {
      setThresholds(
        readEventPayload(event, parseStoredSensorThresholds, () =>
          readStoredJson(SENSOR_THRESHOLDS_STORAGE_KEY, parseStoredSensorThresholds, {}),
        ),
      );
    };

    const handleThresholdUpdate = (event: Event) => syncThresholds(event);

    syncThresholds();
    window.addEventListener(SENSOR_THRESHOLDS_UPDATED_EVENT, handleThresholdUpdate);

    return () => window.removeEventListener(SENSOR_THRESHOLDS_UPDATED_EVENT, handleThresholdUpdate);
  }, []);

  const selectedRange = RANGE_OPTIONS.find((option) => option.id === rangeId) ?? RANGE_OPTIONS[0];

  const allPoints = selectedSensor ? (history[selectedSensor.id] ?? EMPTY_POINTS) : EMPTY_POINTS;

  const { chartPoints, points24h, windowStart } = useMemo(() => {
    const rangeCutoff = referenceNow - selectedRange.seconds * 1000;
    const dayCutoff = referenceNow - DAY_MS;
    const rangeFiltered: SensorHistoryPoint[] = [];
    const dayFiltered: SensorHistoryPoint[] = [];

    for (let i = 0; i < allPoints.length; i += 1) {
      const point = allPoints[i];

      if (point.at >= rangeCutoff) rangeFiltered.push(point);

      if (point.at >= dayCutoff) dayFiltered.push(point);
    }

    return {
      chartPoints: rangeFiltered,
      points24h: dayFiltered,
      windowStart: referenceNow - selectedRange.seconds * 1000,
    };
  }, [allPoints, referenceNow, selectedRange.seconds]);

  const statistics = useMemo(() => getSensorStatistics(chartPoints), [chartPoints]);
  const statistics24h = useMemo(() => getSensorStatistics(points24h), [points24h]);

  const freshness = useMemo(
    () => getSensorFreshness(allPoints, referenceNow),
    [allPoints, referenceNow],
  );

  const trend = useMemo(() => getSensorTrend(chartPoints), [chartPoints]);

  const connectionOnline = isLocalConnected || isMqttOnline;

  const latestValue = connectionOnline
    ? (currentValue ?? statistics24h?.latest ?? null)
    : (statistics24h?.latest ?? null);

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
      const latest = isSelected
        ? latestValue
        : (getSensorStatistics(history[sensor.id] ?? EMPTY_POINTS)?.latest ?? null);

      if (latest !== null) {
        readings[sensor.id] =
          `${formatValue(latest, getSensorDomain(sensor).decimals)} ${getSensorUnit(sensor)}`;
      }
    }

    return readings;
  }, [history, latestValue, selectedSensor?.id, sensors]);

  const handleSelectRange = useCallback((nextRange: RangeId) => {
    setRangeId(nextRange);
    setReferenceNow(Date.now());
  }, []);

  const saveThreshold = useCallback(
    (nextThreshold: SensorThreshold) => {
      if (!selectedSensor) return;

      setThresholds((current) => {
        const next = upsertSensorThreshold(current, selectedSensor.id, nextThreshold);

        persistAndBroadcast(SENSOR_THRESHOLDS_STORAGE_KEY, SENSOR_THRESHOLDS_UPDATED_EVENT, next);

        return next;
      });
    },
    [selectedSensor],
  );

  const exportCsv = useCallback(() => {
    if (!selectedSensor || chartPoints.length === 0) return;

    const rows = createSensorCsvRows({
      points: chartPoints,
      unit,
      sensorId: selectedSensor.id,
      sensorName: selectedSensor.title || `سنسور ${selectedSensor.pin}`,
      gpio: selectedSensor.pin,
    });

    downloadCsv(
      `sensor-gpio${selectedSensor.pin}-${rangeId}-${new Date().toISOString().slice(0, 10)}.csv`,
      createSensorCsv(rows),
    );
  }, [chartPoints, rangeId, selectedSensor, unit]);

  const clearSelectedHistory = useCallback(() => {
    if (!selectedSensor) return;

    const next = { ...historyRef.current };

    delete next[selectedSensor.id];
    historyRef.current = next;
    setHistory(next);
    setReferenceNow(Date.now());
    persistAndBroadcast(SENSOR_HISTORY_STORAGE_KEY, SENSOR_HISTORY_UPDATED_EVENT, next);
  }, [selectedSensor]);

  if (sensors.length === 0) {
    return (
      <section dir="rtl" className="mx-auto w-full max-w-3xl space-y-4 py-2">
        <SharedPersonalizationsPanel />
        <Card className="border-dashed border-border-color bg-card-bg">
          <CardContent className="flex flex-col items-center gap-2 px-4 py-10 text-center">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-bg-main text-text-muted">
              <Thermometer className="size-5" aria-hidden="true" />
            </span>
            <h1 className="heading-hero">سنسور آنالوگی ثبت نشده</h1>
            <p className="max-w-sm text-sm leading-6 text-text-secondary">
              از «پالایه و ماژول‌ها» یک ورودی آنالوگ مثل LM35 یا LDR اضافه کنید تا داده‌اش اینجا نمایش
              داده شود.
            </p>
          </CardContent>
        </Card>
      </section>
    );
  }

  return (
    <section dir="rtl" className="mx-auto w-full max-w-3xl space-y-3 pb-4 sm:space-y-4">
      <header className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Activity className="size-4 shrink-0 text-accent3" aria-hidden="true" />
          <h1 className="heading-hero truncate">تحلیل سنسورها</h1>
        </div>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
            connectionOnline
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600"
              : "border-amber-500/30 bg-amber-500/10 text-amber-600",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "size-1.5 rounded-full",
              connectionOnline ? "bg-emerald-500" : "bg-amber-500",
            )}
          />
          {connectionOnline ? "زنده" : allPoints.length > 0 ? "تاریخچه" : "بدون اتصال"}
        </span>
      </header>

      <SharedPersonalizationsPanel />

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

          <div className="flex min-h-11 items-center gap-1 rounded-xl border border-border-color bg-card-bg p-1">
            {RANGE_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={rangeId === option.id}
                onClick={() => handleSelectRange(option.id)}
                className={cn(
                  "min-h-9 flex-1 cursor-pointer rounded-lg px-2 text-xs font-semibold active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                  "transition-colors duration-150 motion-reduce:transition-none",
                  rangeId === option.id
                    ? "bg-accent3 text-accent3-foreground"
                    : "text-text-secondary hover:text-text-primary",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>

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

          <div className="overflow-hidden rounded-2xl border border-border-color bg-card-bg-solid">
            <button
              type="button"
              aria-expanded={thresholdsOpen}
              aria-controls={panelId}
              onClick={() => setThresholdsOpen((open) => !open)}
              className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-3 text-sm font-semibold text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate">آستانه هشدار</span>
                <span className="truncate text-[11px] font-normal text-text-muted">
                  {selectedThreshold?.min !== null && selectedThreshold?.min !== undefined
                    ? `${formatValue(selectedThreshold.min, domain.decimals)}`
                    : "—"}
                  {" تا "}
                  {selectedThreshold?.max !== null && selectedThreshold?.max !== undefined
                    ? `${formatValue(selectedThreshold.max, domain.decimals)}`
                    : "—"}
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
            {thresholdsOpen && (
              <div id={panelId} className="border-t border-border-color p-3">
                <SensorThresholdEditor
                  threshold={selectedThreshold ?? EMPTY_THRESHOLD}
                  unit={unit}
                  onChange={saveThreshold}
                />
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
