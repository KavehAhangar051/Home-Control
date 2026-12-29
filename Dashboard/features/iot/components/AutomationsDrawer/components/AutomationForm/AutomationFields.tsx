import { isJsonNumber } from "@/lib/json";
import { useId } from "react";
import { RulerPicker } from "@/components/dissolve/ruler-picker";
import { Button } from "@/components/ui/button";
import { MapPin } from "@/components/ui/hugeicons-groups/controls";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { TimeInput } from "@/components/ui/time-input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import type { AutomationFormHookValue } from "../../context/AutomationContext";
import { DAYS_MAP } from "./constants";

const WEATHER_TEMP_MIN = -20;
const WEATHER_TEMP_MAX = 60;
const WEATHER_TEMP_DEFAULT = 25;

export function ScheduleFields({
  time,
  setTime,
  repeatCount,
  setRepeatCount,
  days,
  setDays,
  daysInvalid = false,
  timeInvalid = false,
  errorMessageId,
}: Pick<
  AutomationFormHookValue,
  "time" | "setTime" | "repeatCount" | "setRepeatCount" | "days" | "setDays"
> & { daysInvalid?: boolean; timeInvalid?: boolean; errorMessageId?: string }) {
  const baseId = useId();
  const timeId = `${baseId}-time`;
  const repeatId = `${baseId}-repeat`;

  return (
    <>
      <div className="col-span-2 min-w-0 @xl/card:col-span-1">
        <Label htmlFor={timeId} className="block mb-fluid-xs">
          ساعت اجرا
        </Label>
        <TimeInput
          id={timeId}
          value={time}
          onChange={setTime}
          showSeconds
          className="min-h-11 bg-card-bg [&_button]:min-w-11"
          aria-label="ساعت اجرا"
          {...(timeInvalid ? { "aria-invalid": true as const } : {})}
          {...(timeInvalid && errorMessageId !== undefined ? { "aria-describedby": errorMessageId } : {})}
        />
      </div>
      <div className="col-span-2 min-w-0 @xl/card:col-span-1">
        <Label htmlFor={repeatId} className="block mb-fluid-xs">
          حداکثر دفعات اجرا
        </Label>
        <Input
          id={repeatId}
          type="number"
          min="0"
          value={repeatCount}
          onChange={(e) => setRepeatCount(e.target.value === "" ? "" : Number(e.target.value))}
          placeholder="0 (بی‌نهایت)"
          dir="ltr"
          className="min-h-11 bg-card-bg"
        />
        <p className="mt-1 text-xs leading-5 text-text-secondary">
          0 یعنی بدون محدودیت؛ مقدارهای دیگر حداکثر دفعات اجرای اتوماسیون را مشخص می‌کنند.
        </p>
      </div>
      <fieldset className="col-span-2 min-w-0">
        <legend className="mb-2 block text-xs font-medium text-text-secondary">روزهای هفته</legend>
        <ToggleGroup
          aria-label="روزهای هفته"
          multiple
          aria-invalid={daysInvalid || undefined}
          aria-describedby={daysInvalid ? errorMessageId : undefined}
          variant="outline"
          size="sm"
          spacing={2}
          value={days.map(String)}
          onValueChange={(vals) => setDays(vals.map(Number).sort())}
          className="flex w-full flex-wrap justify-center"
        >
          {DAYS_MAP.map((d) => (
            <ToggleGroupItem
              key={d.value}
              value={String(d.value)}
              className="min-h-11 min-w-11 px-3 rounded-lg text-xs font-medium aria-pressed:bg-accent3 aria-pressed:text-accent3-foreground aria-pressed:border-accent3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
            >
              {d.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </fieldset>
    </>
  );
}

export function TimerFields({
  delayHours,
  setDelayHours,
  delayMinutes,
  setDelayMinutes,
  delaySeconds,
  setDelaySeconds,
  invalid = false,
  errorMessageId,
}: Pick<
  AutomationFormHookValue,
  | "delayHours"
  | "setDelayHours"
  | "delayMinutes"
  | "setDelayMinutes"
  | "delaySeconds"
  | "setDelaySeconds"
> & { invalid?: boolean; errorMessageId?: string }) {
  const baseId = useId();
  const hoursId = `${baseId}-hours`;
  const minutesId = `${baseId}-minutes`;
  const secondsId = `${baseId}-seconds`;

  return (
    <div className="col-span-2 grid grid-cols-1 gap-fluid-sm @lg/card:grid-cols-3">
      <div>
        <Label htmlFor={hoursId} className="block mb-fluid-xs">
          تاخیر (ساعت)
        </Label>
        <Input
          id={hoursId}
          type="number"
          min="0"
          value={delayHours}
          onChange={(e) => setDelayHours(e.target.value === "" ? "" : Number(e.target.value))}
          placeholder="مثال: 10"
          dir="ltr"
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorMessageId : undefined}
          className="min-h-11 bg-card-bg"
        />
      </div>
      <div>
        <Label htmlFor={minutesId} className="block mb-fluid-xs">
          تاخیر (دقیقه)
        </Label>
        <Input
          id={minutesId}
          type="number"
          min="0"
          max="59"
          value={delayMinutes}
          onChange={(e) => setDelayMinutes(e.target.value === "" ? "" : Number(e.target.value))}
          placeholder="مثال: 30"
          dir="ltr"
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorMessageId : undefined}
          className="min-h-11 bg-card-bg"
        />
      </div>
      <div>
        <Label htmlFor={secondsId} className="block mb-fluid-xs">
          تاخیر (ثانیه)
        </Label>
        <Input
          id={secondsId}
          type="number"
          min="0"
          max="59"
          value={delaySeconds}
          onChange={(e) => setDelaySeconds(e.target.value === "" ? "" : Number(e.target.value))}
          placeholder="مثال: 15"
          dir="ltr"
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorMessageId : undefined}
          className="min-h-11 bg-card-bg"
        />
      </div>
    </div>
  );
}

export function WeatherIntervalFields({
  intervalMinutes,
  setIntervalMinutes,
  invalid = false,
}: Pick<AutomationFormHookValue, "intervalMinutes" | "setIntervalMinutes"> & {
  invalid?: boolean;
}) {
  const intervalId = useId();

  return (
    <div className="col-span-2">
      <p className="mb-2 text-xs leading-5 text-text-secondary">
        وضعیت آب‌وهوا با این فاصله دوباره بررسی می‌شود.
      </p>
      <Label htmlFor={intervalId} className="block mb-fluid-xs">
        فاصله بررسی وضعیت هوا
      </Label>
      <Select
        id={intervalId}
        value={intervalMinutes ? intervalMinutes / 60 : ""}
        onChange={(e) =>
          setIntervalMinutes(e.target.value === "" ? "" : Number(e.target.value) * 60)
        }
        className="min-h-11 bg-card-bg"
        {...(invalid ? { error: "بازه بررسی آب‌وهوا را مشخص کن" } : {})}
      >
        <option value="" disabled>
          انتخاب کن…
        </option>
        {Array.from({ length: 24 }, (_, i) => i + 1).map((h) => (
          <option key={h} value={h}>
            هر {h} ساعت
          </option>
        ))}
      </Select>
    </div>
  );
}

export function WeatherConditionFields({
  city,
  setCity,
  handleGetLocation,
  isGettingLocation,
  temperatureCondition,
  setTemperatureCondition,
  temperatureThreshold,
  setTemperatureThreshold,
  cityInvalid = false,
  temperatureInvalid = false,
  errorMessageId,
}: Pick<
  AutomationFormHookValue,
  | "city"
  | "setCity"
  | "handleGetLocation"
  | "isGettingLocation"
  | "temperatureCondition"
  | "setTemperatureCondition"
  | "temperatureThreshold"
  | "setTemperatureThreshold"
> & { cityInvalid?: boolean; temperatureInvalid?: boolean; errorMessageId?: string }) {
  const baseId = useId();
  const cityId = `${baseId}-city`;
  const conditionId = `${baseId}-condition`;
  const thresholdId = `${baseId}-threshold`;
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const hapticsEnabled = usePreferencesStore((s) => s.hapticsEnabled);

  const rulerTempValue = isJsonNumber(temperatureThreshold)
    ? Math.min(WEATHER_TEMP_MAX, Math.max(WEATHER_TEMP_MIN, temperatureThreshold))
    : WEATHER_TEMP_DEFAULT;

  return (
    <>
      <div className="col-span-2">
        <Label htmlFor={cityId} className="block mb-fluid-xs">
          نام شهر یا مختصات جغرافیایی
        </Label>
        <p className="mb-2 text-xs leading-5 text-text-secondary">
          نام شهر را وارد کن یا مختصات را به‌شکل عرض و طول جغرافیایی بنویس.
        </p>
        <div className="flex min-w-0 gap-2">
          <Input
            id={cityId}
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="مثال: Tehran یا 36.26,59.61"
            wrapperClassName="min-w-0 flex-1"
            className="min-h-11 bg-card-bg"
            dir="ltr"
            aria-invalid={cityInvalid || undefined}
            aria-describedby={cityInvalid ? errorMessageId : undefined}
          />
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  type="button"
                  onClick={handleGetLocation}
                  disabled={isGettingLocation}
                  className={`p-2.5 rounded-lg text-xs font-medium transition-[color,background-color,border-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none border flex items-center justify-center min-h-11 min-w-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
                    isGettingLocation
                      ? "bg-card-bg border-border-color text-text-muted cursor-not-allowed"
                      : "bg-card-hover-bg border-border-color text-text-secondary md:hover:border-accent3 md:hover:text-accent3"
                  }`}
                  aria-label="دریافت مکان فعلی"
                >
                  {isGettingLocation ? (
                    <div className="size-5 border-2 border-accent3 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <MapPin strokeWidth={1.5} className="size-5" aria-hidden="true" />
                  )}
                </Button>
              }
            />
            <TooltipContent>دریافت مکان فعلی</TooltipContent>
          </Tooltip>
        </div>
      </div>
      <div className="col-span-2 grid grid-cols-1 gap-fluid-sm @lg/card:grid-cols-2">
        <div className="flex-1">
          <Label htmlFor={conditionId} className="block mb-fluid-xs">
            شرط مقایسه دما
          </Label>
          <Select
            id={conditionId}
            value={temperatureCondition}
            onChange={(e) => {
              const val = e.target.value;

              if (val === "greater" || val === "less") {
                setTemperatureCondition(val);
              }
            }}
            className="min-h-11 bg-card-bg"
          >
            <option value="greater">بیشتر از</option>
            <option value="less">کمتر از</option>
          </Select>
        </div>
        <div className="flex-1">
          <Label htmlFor={thresholdId} className="block mb-fluid-xs">
            دما (°C)
          </Label>
          <Input
            id={thresholdId}
            type="number"
            step="0.5"
            min={WEATHER_TEMP_MIN}
            max={WEATHER_TEMP_MAX}
            value={temperatureThreshold}
            onChange={(e) =>
              setTemperatureThreshold(e.target.value === "" ? "" : Number(e.target.value))
            }
            placeholder="مثال: 30"
            className="min-h-11 bg-card-bg"
            dir="ltr"
            aria-invalid={temperatureInvalid || undefined}
            aria-describedby={temperatureInvalid ? errorMessageId : undefined}
          />
        </div>
      </div>
      <div className="col-span-2 rounded-xl border border-border-color bg-card-bg px-3 pt-3 pb-2.5">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="text-xs font-medium text-text-secondary">تنظیم دقیق آستانه دما</span>
          <span className="text-micro text-text-muted">خط‌کش را بکشید یا اسکرول کن</span>
        </div>
        <RulerPicker
          value={rulerTempValue}
          onChanging={setTemperatureThreshold}
          onChange={setTemperatureThreshold}
          min={WEATHER_TEMP_MIN}
          max={WEATHER_TEMP_MAX}
          step={0.5}
          majorEvery={10}
          unit="°C"
          fontSize={34}
          height={66}
          tickSpacing={10}
          haptics={hapticsEnabled}
          reducedMotion={!animationsEnabled}
          ariaLabel="آستانه دمای آب‌وهوا بر حسب درجه سانتی‌گراد"
          formatValueText={(v) => `${v} درجه سانتی‌گراد`}
        />
      </div>
    </>
  );
}
