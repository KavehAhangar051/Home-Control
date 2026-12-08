"use client";

import { Activity, Clock3, Download, RefreshCw, Thermometer, Wifi, WifiOff } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import type { Segment } from "@/features/iot/hooks/store/types";
import {
  analogInputRawToDisplayValue,
  normalizeAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import { createSensorCsv, createSensorCsvRows, downloadCsv } from "./sensorCsv";
import { SensorSummaryCard } from "./SensorSummaryCard";
import {
  getSensorFreshness,
  getSensorStatistics,
  getSensorTrend,
  parseStoredSensorHistory,
  SENSOR_HISTORY_STORAGE_KEY,
  SENSOR_HISTORY_UPDATED_EVENT,
  type SensorHistory,
} from "./sensorAnalytics";
import { SensorThresholdEditor } from "./SensorThresholdEditor";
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
const EMPTY_THRESHOLD: SensorThreshold = { min: null, max: null };

const RANGE_OPTIONS = [
  { id: "1h", label: "۱ ساعت", duration: 60 * 60 * 1000 },
  { id: "6h", label: "۶ ساعت", duration: 6 * 60 * 60 * 1000 },
  { id: "24h", label: "۲۴ ساعت", duration: DAY_MS },
] as const;

type RangeId = (typeof RANGE_OPTIONS)[number]["id"];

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
  if (!(event instanceof CustomEvent)) return fallback();

  if (!event.detail) return fallback();

  try {
    const serialized = JSON.stringify(event.detail);

    if (typeof serialized !== "string") return fallback();

    return parse(serialized);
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
    // Keep the in-memory view usable even if storage is blocked.
  }

  window.dispatchEvent(new CustomEvent(eventName, { detail: value }));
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

function getSensorUnit(segment: Segment): string {
  const interpretation = normalizeAnalogInputInterpretation(
    segment.analogInterpretation,
    segment.analogInputSource ?? "sensor",
    segment.adcResolution,
  );

  if (interpretation.model === "lm35") return interpretation.gaugeUnit || "°C";

  if (interpretation.model === "ldr" && interpretation.ldrCalibration?.applied) {
    return interpretation.gaugeUnit && interpretation.gaugeUnit !== "°C" ? interpretation.gaugeUnit : "lx";
  }

  return "ADC";
}

function formatValue(value: number, precision = 2): string {
  return new Intl.NumberFormat("fa-IR", {
    maximumFractionDigits: Math.min(3, Math.max(0, precision)),
  }).format(value);
}

function formatSampleTime(timestamp: number): string {
  return new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit" }).format(timestamp);
}

function sensorLabel(sensor: Segment): string {
  return sensor.title || `سنسور ${sensor.pin}`;
}

function StatCard({ label, value, unit, icon: Icon }: { label: string; value: string; unit: string; icon: typeof Activity }) {
  return (
    <Card className="min-w-0 border-border-color bg-card-bg">
      <CardContent className="flex min-h-20 items-center justify-between gap-3 p-3">
        <div className="min-w-0 space-y-1 text-right">
          <p className="text-xs font-medium text-text-secondary">{label}</p>
          <p className="truncate text-lg font-bold tabular-nums text-text-primary sm:text-xl" dir="auto">
            {value}
            <span className="ms-1 text-xs font-semibold text-text-secondary">{unit}</span>
          </p>
        </div>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-accent3/10 text-accent3">
          <Icon className="size-4" aria-hidden="true" />
        </span>
      </CardContent>
    </Card>
  );
}

interface SensorAnalyticsWorkspaceProps {
  readonly children?: never;
}

export default function SensorAnalyticsWorkspace(_props: SensorAnalyticsWorkspaceProps = {}) {
  const segments = useIoTStore((state) => state.segments);
  const pinValues = useIoTStore((state) => state.pinsAnalogValue);
  const isLocalConnected = useIoTStore((state) => state.isLocalWebSocketConnected);
  const isMqttOnline = useIoTStore((state) => state.isMqttDeviceOnline);
  const [history, setHistory] = useState<SensorHistory>({});
  const historyRef = useRef<SensorHistory>({});
  const [thresholds, setThresholds] = useState<SensorThresholdMap>({});
  const [selectedSensorId, setSelectedSensorId] = useState("");
  const [rangeId, setRangeId] = useState<RangeId>("1h");

  const sensors = useMemo(
    () => segments.filter((segment) => segment.type === "analog_input" && !segment.isVirtual),
    [segments],
  );

  const selectedSensor = sensors.find((sensor) => sensor.id === selectedSensorId) ?? sensors[0];
  const currentValue = selectedSensor ? readSensorValue(selectedSensor, pinValues) : null;
  const unit = selectedSensor ? getSensorUnit(selectedSensor) : "";

  useEffect(() => {
    const syncHistory = (event?: Event) => {
      const next = readEventPayload(event, parseStoredSensorHistory, () =>
        readStoredJson(SENSOR_HISTORY_STORAGE_KEY, parseStoredSensorHistory, {}),
      );

      historyRef.current = next;

      setHistory(next);
    };

    const handleHistoryUpdate = (event: Event) => syncHistory(event);

    syncHistory();
    window.addEventListener(SENSOR_HISTORY_UPDATED_EVENT, handleHistoryUpdate);

    return () => window.removeEventListener(SENSOR_HISTORY_UPDATED_EVENT, handleHistoryUpdate);
  }, []);

  useEffect(() => {
    const syncThresholds = (event?: Event) => {
      const next = readEventPayload(event, parseStoredSensorThresholds, () =>
        readStoredJson(SENSOR_THRESHOLDS_STORAGE_KEY, parseStoredSensorThresholds, {}),
      );

      setThresholds(next);
    };

    const handleThresholdUpdate = (event: Event) => syncThresholds(event);

    syncThresholds();
    window.addEventListener(SENSOR_THRESHOLDS_UPDATED_EVENT, handleThresholdUpdate);

    return () => window.removeEventListener(SENSOR_THRESHOLDS_UPDATED_EVENT, handleThresholdUpdate);
  }, []);

  const selectedRange = RANGE_OPTIONS.find((option) => option.id === rangeId) ?? RANGE_OPTIONS[0];
  const allPoints = selectedSensor ? history[selectedSensor.id] ?? [] : [];
  const now = Date.now();
  const chartPoints = allPoints.filter((point) => point.at >= now - selectedRange.duration);
  const statistics = getSensorStatistics(chartPoints);
  const statistics24h = getSensorStatistics(allPoints.filter((point) => point.at >= now - DAY_MS));
  const freshness = getSensorFreshness(allPoints, now);
  const trend = getSensorTrend(chartPoints);
  const connectionOnline = isLocalConnected || isMqttOnline;
  const latestValue = connectionOnline ? currentValue ?? statistics24h?.latest ?? null : statistics24h?.latest ?? null;
  const selectedThreshold = selectedSensor ? thresholds[selectedSensor.id] : undefined;
  const thresholdState = getThresholdState(latestValue, selectedThreshold);

  const chartGeometry = useMemo(() => {
    if (chartPoints.length < 2) return null;
    const values = chartPoints.map((point) => point.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min;
    const padding = range > 0 ? range * 0.08 : Math.max(Math.abs(max) * 0.02, 1);
    const domainMin = min - padding;
    const domainMax = max + padding;

    return chartPoints
      .map((point, index) => {
        const x = 24 + (index / (chartPoints.length - 1)) * 712;
        const y = 196 - ((point.value - domainMin) / (domainMax - domainMin)) * 164;

        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }, [chartPoints]);

  const saveThreshold = (nextThreshold: SensorThreshold) => {
    if (!selectedSensor) return;
    const next = upsertSensorThreshold(thresholds, selectedSensor.id, nextThreshold);
    setThresholds(next);
    persistAndBroadcast(SENSOR_THRESHOLDS_STORAGE_KEY, SENSOR_THRESHOLDS_UPDATED_EVENT, next);
  };

  const exportCsv = () => {
    if (!selectedSensor || chartPoints.length === 0) return;

    const rows = createSensorCsvRows({
      points: chartPoints,
      unit,
      sensorId: selectedSensor.id,
      sensorName: sensorLabel(selectedSensor),
      gpio: selectedSensor.pin,
    });

    downloadCsv(`sensor-gpio${selectedSensor.pin}-${rangeId}-${new Date(now).toISOString().slice(0, 10)}.csv`, createSensorCsv(rows));
  };

  const clearSelectedHistory = () => {
    if (!selectedSensor) return;
    const next = { ...historyRef.current };
    delete next[selectedSensor.id];
    historyRef.current = next;
    setHistory(next);
    persistAndBroadcast(SENSOR_HISTORY_STORAGE_KEY, SENSOR_HISTORY_UPDATED_EVENT, next);
  };

  if (sensors.length === 0) {
    return (
      <section dir="rtl" className="mx-auto w-full max-w-6xl space-y-5 py-4">
        <header className="space-y-2">
          <div className="flex items-center gap-2 text-accent3">
            <Activity className="size-5" aria-hidden="true" />
            <span className="text-xs font-semibold">ANALYTICS</span>
          </div>
          <h1 className="text-2xl font-bold text-text-primary">تحلیل سنسورها</h1>
          <p className="text-sm text-text-secondary">تاریخچه و روند داده‌های ورودی آنالوگ را بررسی کنید.</p>
        </header>
        <Card className="border-dashed border-border-color bg-card-bg">
          <CardContent className="flex min-h-56 flex-col items-center justify-center gap-3 p-6 text-center">
            <Thermometer className="size-8 text-text-muted" aria-hidden="true" />
            <h2 className="text-base font-semibold text-text-primary">هنوز سنسور آنالوگی ثبت نشده است</h2>
            <p className="max-w-md text-sm leading-6 text-text-secondary">
              ابتدا از بخش «ماژول‌ها» یک قطعه ورودی آنالوگ مانند LM35 یا LDR اضافه کنید؛ سپس داده‌های آن در این بخش قابل تحلیل خواهد بود.
            </p>
          </CardContent>
        </Card>
      </section>
    );
  }

  return (
    <section dir="rtl" className="mx-auto w-full max-w-6xl space-y-5 py-3 sm:space-y-6 sm:py-5">
      <header className="flex flex-col justify-between gap-3 border-b border-border-color pb-4 sm:flex-row sm:items-end">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-accent3">
            <Activity className="size-5" aria-hidden="true" />
            <span className="text-xs font-semibold tracking-wide">SENSOR ANALYTICS</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">تحلیل سنسورها</h1>
          <p className="text-sm text-text-secondary">روند اندازه‌گیری‌ها، تازگی داده و آستانه هشدار هر سنسور</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-xs font-semibold ${connectionOnline ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600" : "border-amber-500/30 bg-amber-500/10 text-amber-600"}`}>
            {connectionOnline ? <Wifi className="size-3.5" aria-hidden="true" /> : <WifiOff className="size-3.5" aria-hidden="true" />}
            {connectionOnline ? "ارتباط سخت‌افزار برقرار است" : allPoints.length > 0 ? "نمایش تاریخچه ذخیره‌شده" : "ارتباط زنده تأیید نشده"}
          </span>
          <span className="inline-flex min-h-9 items-center gap-2 rounded-full border border-border-color px-3 text-xs text-text-secondary">
            <Clock3 className="size-3.5" aria-hidden="true" />
            ذخیره محلی · ۲۴ ساعت
          </span>
        </div>
      </header>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-text-primary">انتخاب سنسور</h2>
          <span className="text-xs text-text-secondary">{formatValue(sensors.length, 0)} سنسور</span>
        </div>
        <fieldset className="flex gap-2 overflow-x-auto pb-2">
          <legend className="sr-only">انتخاب سنسور برای تحلیل</legend>
          {sensors.map((sensor) => {
            const active = selectedSensor?.id === sensor.id;

            return (
              <button
                key={sensor.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedSensorId(sensor.id)}
                className={`flex min-h-12 min-w-[9.5rem] shrink-0 flex-col justify-center rounded-xl border px-3 text-right transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${active ? "border-accent3 bg-accent3/10 text-text-primary" : "border-border-color bg-card-bg text-text-secondary hover:bg-sidebar-hover"}`}
              >
                <span className="truncate text-xs font-semibold">{sensorLabel(sensor)}</span>
                <span className="mt-0.5 text-[10px] opacity-70" dir="ltr">{sensor.group} · GPIO {sensor.pin}</span>
              </button>
            );
          })}
        </fieldset>
      </div>

      {selectedSensor && (
        <>
          <SensorSummaryCard
            currentValue={latestValue}
            freshness={freshness}
            statistics24h={statistics24h}
            thresholdState={thresholdState}
            trend={trend}
            unit={unit}
          />

          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <Card className="min-w-0 border-border-color bg-card-bg">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 p-4 pb-2">
                <div className="space-y-1">
                  <CardTitle className="text-sm font-bold text-text-primary">نمودار تغییرات</CardTitle>
                  <p className="text-xs text-text-secondary">
                    {sensorLabel(selectedSensor)} · {statistics ? `${formatValue(statistics.count, 0)} نمونه` : "هنوز نمونه‌ای ثبت نشده"}
                  </p>
                </div>
                <fieldset className="flex flex-wrap items-center gap-1.5">
                  <legend className="sr-only">بازه زمانی نمودار</legend>
                  {RANGE_OPTIONS.map((option) => (
                    <Button
                      key={option.id}
                      size="sm"
                      variant={rangeId === option.id ? "default" : "outline"}
                      aria-pressed={rangeId === option.id}
                      onClick={() => setRangeId(option.id)}
                      className="min-h-9 px-3 text-xs"
                    >
                      {option.label}
                    </Button>
                  ))}
                </fieldset>
              </CardHeader>
              <CardContent className="space-y-3 p-3 pt-1 sm:p-4">
                <div className="grid grid-cols-3 gap-2">
                  <StatCard label="میانگین بازه" value={statistics ? formatValue(statistics.average) : "—"} unit={unit} icon={Activity} />
                  <StatCard label="کمترین بازه" value={statistics ? formatValue(statistics.min) : "—"} unit={unit} icon={Thermometer} />
                  <StatCard label="بیشترین بازه" value={statistics ? formatValue(statistics.max) : "—"} unit={unit} icon={Thermometer} />
                </div>

                {chartGeometry ? (
                  <div className="w-full">
                    <svg
                      viewBox="0 0 760 220"
                      role="img"
                      aria-label={`نمودار ${sensorLabel(selectedSensor)} در بازه ${selectedRange.label}`}
                      className="h-52 w-full overflow-visible text-accent3 sm:h-64"
                      preserveAspectRatio="none"
                    >
                      {[32, 86, 140, 196].map((y) => (
                        <line key={y} x1="24" x2="736" y1={y} y2={y} stroke="currentColor" strokeOpacity="0.12" strokeDasharray="4 5" />
                      ))}
                      <polyline
                        points={chartGeometry}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    </svg>
                    <div className="flex items-center justify-between px-1 text-[10px] tabular-nums text-text-muted" dir="ltr">
                      <span>{formatSampleTime(chartPoints[0].at)}</span>
                      <span>{formatSampleTime(chartPoints[chartPoints.length - 1].at)}</span>
                    </div>
                  </div>
                ) : (
                  <div className="flex min-h-52 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border-color bg-bg-main/50 px-4 text-center">
                    <Activity className="size-7 text-text-muted" aria-hidden="true" />
                    <p className="text-sm font-semibold text-text-primary">داده کافی برای رسم نمودار وجود ندارد</p>
                    <p className="max-w-sm text-xs leading-5 text-text-secondary">
                      نمونه‌برداری هر ۳۰ ثانیه هنگام باز بودن داشبورد، فعال بودن صفحه و برقرار بودن ارتباط سخت‌افزار انجام می‌شود.
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-color pt-3 text-xs text-text-secondary">
                  <span>آخرین نمونه: {chartPoints.length ? formatSampleTime(chartPoints[chartPoints.length - 1].at) : "—"}</span>
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" variant="outline" onClick={exportCsv} disabled={chartPoints.length === 0} className="min-h-9 gap-1.5 text-xs">
                      <Download className="size-3.5" aria-hidden="true" />
                      خروجی CSV
                    </Button>
                    <Button size="sm" variant="ghost" onClick={clearSelectedHistory} disabled={allPoints.length === 0} className="min-h-9 gap-1.5 text-xs">
                      <RefreshCw className="size-3.5" aria-hidden="true" />
                      پاک کردن تاریخچه این سنسور
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            <SensorThresholdEditor threshold={selectedThreshold ?? EMPTY_THRESHOLD} unit={unit} onChange={saveThreshold} />
          </div>
        </>
      )}
    </section>
  );
}
