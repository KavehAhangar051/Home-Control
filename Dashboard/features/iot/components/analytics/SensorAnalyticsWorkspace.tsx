"use client";

import { Activity, Clock3, RefreshCw, Thermometer, Wifi, WifiOff } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import type { Segment } from "@/features/iot/hooks/store/types";
import {
  analogInputRawToDisplayValue,
  normalizeAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import {
  appendSensorHistory,
  getSensorStatistics,
  normalizeSensorHistory,
  SENSOR_HISTORY_STORAGE_KEY,
  type SensorHistory,
} from "./sensorAnalytics";

const SAMPLE_INTERVAL_MS = 30_000;
const RANGE_OPTIONS = [
  { id: "1h", label: "۱ ساعت", duration: 60 * 60 * 1000 },
  { id: "6h", label: "۶ ساعت", duration: 6 * 60 * 60 * 1000 },
  { id: "24h", label: "۲۴ ساعت", duration: 24 * 60 * 60 * 1000 },
] as const;

type RangeId = (typeof RANGE_OPTIONS)[number]["id"];

function readStoredHistory(): SensorHistory {
  try {
    const stored = window.localStorage.getItem(SENSOR_HISTORY_STORAGE_KEY);
    return stored ? normalizeSensorHistory(JSON.parse(stored)) : {};
  } catch {
    return {};
  }
}

function readSensorValue(segment: Segment, pinValues: Record<string, number>): number | null {
  const rawValue = pinValues[segment.pin] ?? segment.analogValue;
  if (typeof rawValue !== "number" || !Number.isFinite(rawValue)) return null;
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
  return new Intl.DateTimeFormat("fa-IR", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(timestamp);
}

function StatCard({
  label,
  value,
  unit,
  icon: Icon,
}: {
  label: string;
  value: string;
  unit: string;
  icon: typeof Activity;
}) {
  return (
    <Card className="min-w-0 border-border-color bg-card-bg">
      <CardContent className="flex min-h-24 items-center justify-between gap-3 p-3 sm:p-4">
        <div className="min-w-0 space-y-1 text-right">
          <p className="text-xs font-medium text-text-secondary">{label}</p>
          <p className="truncate text-xl font-bold tabular-nums text-text-primary sm:text-2xl" dir="auto">
            {value}
            <span className="ms-1 text-xs font-semibold text-text-secondary">{unit}</span>
          </p>
        </div>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent3/10 text-accent3">
          <Icon className="size-4" aria-hidden="true" />
        </span>
      </CardContent>
    </Card>
  );
}

export default function SensorAnalyticsWorkspace() {
  const segments = useIoTStore((state) => state.segments);
  const pinValues = useIoTStore((state) => state.pinsAnalogValue);
  const isLocalConnected = useIoTStore((state) => state.isLocalWebSocketConnected);
  const isMqttOnline = useIoTStore((state) => state.isMqttDeviceOnline);
  const [history, setHistory] = useState<SensorHistory>({});
  const historyRef = useRef<SensorHistory>({});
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
    const stored = readStoredHistory();
    historyRef.current = stored;
    setHistory(stored);

    const sample = () => {
      const state = useIoTStore.getState();
      if (!state.isPageVisible || document.visibilityState === "hidden") return;
      const now = Date.now();
      let next = historyRef.current;

      for (const segment of state.segments) {
        if (segment.type !== "analog_input" || segment.isVirtual) continue;
        const value = readSensorValue(segment, state.pinsAnalogValue);
        if (value === null) continue;
        const previous = next[segment.id]?.at(-1);
        if (previous && now - previous.at < SAMPLE_INTERVAL_MS - 1000) continue;
        next = appendSensorHistory(next, segment.id, value, now);
      }

      if (next === historyRef.current) return;
      historyRef.current = next;
      setHistory(next);
      try {
        window.localStorage.setItem(SENSOR_HISTORY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Analytics history is best-effort when browser storage is unavailable or full.
      }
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
    };
  }, []);

  const selectedRange = RANGE_OPTIONS.find((option) => option.id === rangeId) ?? RANGE_OPTIONS[0];
  const allPoints = selectedSensor ? history[selectedSensor.id] ?? [] : [];
  const cutoff = Date.now() - selectedRange.duration;
  const chartPoints = allPoints.filter((point) => point.at >= cutoff);
  const statistics = getSensorStatistics(chartPoints);
  const latestValue = currentValue ?? statistics?.latest ?? null;

  const chartGeometry = useMemo(() => {
    if (chartPoints.length < 2) return null;
    const values = chartPoints.map((point) => point.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min;
    const padding = range > 0 ? range * 0.08 : Math.max(Math.abs(max) * 0.02, 1);
    const domainMin = min - padding;
    const domainMax = max + padding;
    const points = chartPoints.map((point, index) => {
      const x = 24 + (index / (chartPoints.length - 1)) * 712;
      const y = 196 - ((point.value - domainMin) / (domainMax - domainMin)) * 164;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return points.join(" ");
  }, [chartPoints]);

  const connectionOnline = isLocalConnected || isMqttOnline;

  const clearSelectedHistory = () => {
    if (!selectedSensor) return;
    const next = { ...historyRef.current };
    delete next[selectedSensor.id];
    historyRef.current = next;
    setHistory(next);
    try {
      window.localStorage.setItem(SENSOR_HISTORY_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Keep the in-memory view usable even if storage is blocked.
    }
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
          <p className="text-sm text-text-secondary">روند اندازه‌گیری‌ها، وضعیت ارتباط و آمار هر سنسور</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-xs font-semibold ${connectionOnline ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600" : "border-amber-500/30 bg-amber-500/10 text-amber-600"}`}>
            {connectionOnline ? <Wifi className="size-3.5" aria-hidden="true" /> : <WifiOff className="size-3.5" aria-hidden="true" />}
            {connectionOnline ? "ارتباط سخت‌افزار برقرار است" : chartPoints.length > 0 ? "نمایش تاریخچه ذخیره‌شده" : "ارتباط زنده تأیید نشده"}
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
        <div className="flex gap-2 overflow-x-auto pb-2" role="group" aria-label="انتخاب سنسور برای تحلیل">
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
                <span className="truncate text-xs font-semibold">{sensor.title || `سنسور ${sensor.pin}`}</span>
                <span className="mt-0.5 text-[10px] opacity-70" dir="ltr">{sensor.group} · GPIO {sensor.pin}</span>
              </button>
            );
          })}
        </div>
      </div>

      {selectedSensor && (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
            <StatCard label={connectionOnline ? "مقدار فعلی" : "آخرین مقدار ثبت‌شده"} value={latestValue === null ? "—" : formatValue(latestValue)} unit={unit} icon={Activity} />
            <StatCard label="میانگین بازه" value={statistics ? formatValue(statistics.average) : "—"} unit={unit} icon={Activity} />
            <StatCard label="کمترین مقدار" value={statistics ? formatValue(statistics.min) : "—"} unit={unit} icon={Thermometer} />
            <StatCard label="بیشترین مقدار" value={statistics ? formatValue(statistics.max) : "—"} unit={unit} icon={Thermometer} />
          </div>

          <Card className="min-w-0 border-border-color bg-card-bg">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 p-4 pb-2">
              <div className="space-y-1">
                <CardTitle className="text-sm font-bold text-text-primary">نمودار تغییرات</CardTitle>
                <p className="text-xs text-text-secondary">
                  {selectedSensor.title || `GPIO ${selectedSensor.pin}`} · {statistics ? `${formatValue(statistics.count, 0)} نمونه` : "هنوز نمونه‌ای ثبت نشده"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="بازه زمانی نمودار">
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
              </div>
            </CardHeader>
            <CardContent className="space-y-3 p-3 pt-1 sm:p-4">
              {chartGeometry ? (
                <div className="w-full">
                  <svg
                    viewBox="0 0 760 220"
                    role="img"
                    aria-label={`نمودار ${selectedSensor.title} در بازه ${selectedRange.label}`}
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
                    تا ثبت حداقل دو نمونه صبر کنید. نمونه‌برداری هر ۳۰ ثانیه و فقط هنگام باز بودن این بخش و فعال بودن صفحه انجام می‌شود.
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-color pt-3 text-xs text-text-secondary">
                <span>آخرین نمونه: {chartPoints.length ? formatSampleTime(chartPoints[chartPoints.length - 1].at) : "—"}</span>
                <Button size="sm" variant="ghost" onClick={clearSelectedHistory} className="min-h-9 gap-1.5 text-xs">
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  پاک کردن تاریخچه این سنسور
                </Button>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </section>
  );
}
