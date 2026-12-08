import { Activity, AlertTriangle, Clock3, Thermometer, TrendingDown, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SensorFreshness, SensorStatistics, SensorTrend } from "./sensorAnalytics";
import type { SensorThresholdState } from "./sensorThresholds";

function formatAge(ageMs: number | null): string {
  if (ageMs === null) return "بدون نمونه";

  const minutes = Math.max(0, Math.round(ageMs / 60_000));

  if (minutes < 1) return "همین الان";

  if (minutes < 60) return `${minutes.toLocaleString("fa-IR")} دقیقه قبل`;

  const hours = Math.round(minutes / 60);

  return `${hours.toLocaleString("fa-IR")} ساعت قبل`;
}

function formatValue(value: number, precision = 2): string {
  return new Intl.NumberFormat("fa-IR", {
    maximumFractionDigits: Math.min(3, Math.max(0, precision)),
  }).format(value);
}

function freshnessLabel(freshness: SensorFreshness): string {
  if (freshness.state === "live") return "زنده";

  if (freshness.state === "stale") return "کند";

  if (freshness.state === "frozen") return "یخ‌زده";

  return "بدون داده";
}

function trendLabel(trend: SensorTrend | null, unit: string): string {
  if (trend === null) return "برای تشخیص روند حداقل ۳ نمونه لازم است.";

  if (trend.direction === "flat") return "در این بازه تغییر معناداری دیده نشده است.";

  const direction = trend.direction === "rising" ? "افزایش" : "کاهش";
  const delta = formatValue(Math.abs(trend.delta));
  const rate = formatValue(Math.abs(trend.perHour));

  return `${direction} ${delta} ${unit} در بازه، حدود ${rate} ${unit}/ساعت`;
}

function thresholdLabel(state: SensorThresholdState): string {
  if (state === "below") return "کمتر از حد مجاز";

  if (state === "above") return "بیشتر از حد مجاز";

  if (state === "normal") return "در محدوده مجاز";

  return "آستانه تنظیم نشده";
}

function Metric({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="rounded-xl border border-border-color bg-bg-main/45 p-3">
      <p className="text-[11px] font-medium text-text-secondary">{label}</p>
      <p className="mt-1 truncate text-lg font-bold tabular-nums text-text-primary" dir="auto">
        {value}
        {unit ? <span className="ms-1 text-[11px] font-semibold text-text-secondary">{unit}</span> : null}
      </p>
    </div>
  );
}

export function SensorSummaryCard({
  currentValue,
  statistics24h,
  freshness,
  trend,
  thresholdState,
  unit,
}: {
  currentValue: number | null;
  statistics24h: SensorStatistics | null;
  freshness: SensorFreshness;
  trend: SensorTrend | null;
  thresholdState: SensorThresholdState;
  unit: string;
}) {
  const alert = thresholdState === "below" || thresholdState === "above";
  const trendIcon = trend?.direction === "falling" ? TrendingDown : TrendingUp;
  const TrendIcon = trend?.direction === "flat" || trend === null ? Activity : trendIcon;

  return (
    <Card className={`border-border-color bg-card-bg ${alert ? "ring-1 ring-amber-500/35" : ""}`}>
      <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
        <div>
          <CardTitle className="text-base text-text-primary">خلاصه ۲۴ ساعته سنسور</CardTitle>
          <p className="mt-1 text-xs leading-5 text-text-secondary">آخرین وضعیت، تازگی داده و روند قابل اقدام.</p>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${alert ? "border-amber-500/35 bg-amber-500/10 text-amber-600" : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600"}`}>
          {alert ? <AlertTriangle className="size-3.5" aria-hidden="true" /> : <Thermometer className="size-3.5" aria-hidden="true" />}
          {thresholdLabel(thresholdState)}
        </span>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Metric label="مقدار فعلی" value={currentValue === null ? "—" : formatValue(currentValue)} unit={unit} />
          <Metric label="کمینه ۲۴ ساعت" value={statistics24h ? formatValue(statistics24h.min) : "—"} unit={unit} />
          <Metric label="بیشینه ۲۴ ساعت" value={statistics24h ? formatValue(statistics24h.max) : "—"} unit={unit} />
          <Metric label="میانگین ۲۴ ساعت" value={statistics24h ? formatValue(statistics24h.average) : "—"} unit={unit} />
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-border-color bg-bg-main/45 p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-text-primary">
              <Clock3 className="size-4 text-accent3" aria-hidden="true" />
              تازگی داده: {freshnessLabel(freshness)}
            </div>
            <p className="mt-2 text-xs leading-5 text-text-secondary">آخرین نمونه: {formatAge(freshness.ageMs)}</p>
          </div>
          <div className="rounded-xl border border-border-color bg-bg-main/45 p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-text-primary">
              <TrendIcon className="size-4 text-accent3" aria-hidden="true" />
              روند بازه انتخاب‌شده
            </div>
            <p className="mt-2 text-xs leading-5 text-text-secondary">{trendLabel(trend, unit)}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
