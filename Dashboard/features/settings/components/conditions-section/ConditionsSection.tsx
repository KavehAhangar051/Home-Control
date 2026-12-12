"use client";

import { useMemo, useState } from "react";
import { Effect } from "@/components/animate-ui/primitives/effects";
import { Button } from "@/components/ui/button";
import { Settings2 } from "@/components/ui/hugeicons-groups/shell";
import type { AnalogRangeRule, SegmentRule } from "@/features/iot";
import {
  ExecutionBoundaryNotice,
  isAnalogInputSegment,
  isDigitalSensorInput,
  isReadOnlyInputSegment,
  isSegmentRuleActive,
  isValidManagedPin,
  persistStoreConfigToCloudflare,
  publishUpdateAnalogRangeRulesCommand,
  publishUpdateRuleCommand,
  useIoTStore,
  validateAnalogRangeRuleList,
  validateRuleActionList,
} from "@/features/iot";
import type { ConditionAction } from "./ConditionActionItem";
import { ConditionSegment } from "./ConditionSegment";
import { ConditionSegmentFilters } from "./ConditionSegmentFilters";
import {
  type ConditionComponentFilter,
  type ConditionSegmentKindFilter,
  matchesConditionSegment,
  normalizeConditionSearchQuery,
} from "./conditionSegmentFilters";

export default function ConditionsSection() {
  const segments = useIoTStore((state) => state.segments);
  const pinsPwmResolution = useIoTStore((state) => state.pinsPwmResolution);
  const updateSegmentRule = useIoTStore((state) => state.updateSegmentRule);
  const showToast = useIoTStore((state) => state.showToast);
  const manualSaveMode = useIoTStore((state) => state.manualSaveMode);

  const [localRules, setLocalRules] = useState<Record<string, SegmentRule>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<ConditionSegmentKindFilter>("all");
  const [componentFilter, setComponentFilter] = useState<ConditionComponentFilter>("all");

  const inputSegments = useMemo(
    () => segments.filter((segment) => isReadOnlyInputSegment(segment)),
    [segments],
  );
  const normalizedSearchQuery = useMemo(
    () => normalizeConditionSearchQuery(searchQuery),
    [searchQuery],
  );

  const filteredSegments = useMemo(
    () =>
      inputSegments.filter((segment) =>
        matchesConditionSegment(segment, kindFilter, componentFilter, normalizedSearchQuery),
      ),
    [componentFilter, inputSegments, kindFilter, normalizedSearchQuery],
  );

  const clearFilters = () => {
    setSearchQuery("");
    setKindFilter("all");
    setComponentFilter("all");
  };

  return (
    <section aria-labelledby="conditions-heading" className="space-y-fluid-md">
      <div className="flex flex-row flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-lg border border-border-color/60 bg-bg-primary/35 p-2 @xl/settings-card:flex-row @xl/settings-card:items-center @xl/settings-card:justify-between sm:rounded-xl sm:p-fluid-sm">
        <div className="min-w-0 space-y-fluid-unit">
          <h2 id="conditions-heading" className="heading-panel">
            شرط‌ها و ورودی‌ها
          </h2>
          <p className="text-xs leading-relaxed text-text-secondary">
            برای هر ورودی، هنگام فعال یا غیرفعال شدن چه عملیاتی انجام شود.
          </p>
        </div>
        <span className="inline-flex w-fit shrink-0 items-center rounded-md border border-border-color bg-bg-primary px-2 py-1 text-xs font-medium tabular-nums text-text-secondary">
          {inputSegments.length} ورودی
        </span>
      </div>

      <ExecutionBoundaryNotice kind="esp32" />

      {inputSegments.length === 0 ? (
        <Effect
          fade
          blur={{ initialBlur: 5, blur: 0 }}
          slide={{ direction: "up", offset: 6 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-1.5 rounded-xl border border-dashed border-border-color bg-card-bg-solid px-fluid-md py-fluid-lg text-center sm:rounded-2xl"
        >
          <Settings2 className="mx-auto size-5 text-text-muted opacity-50 sm:size-6" />
          <p className="text-xs font-medium text-text-primary sm:text-sm">
            قطعه ورودی ثبت نشده است
          </p>
          <p className="mx-auto max-w-sm text-xs leading-relaxed text-text-muted sm:text-xs">
            ابتدا در بخش «قطعات» یک ورودی دیجیتال یا سنسور آنالوگ بسازید
          </p>
        </Effect>
      ) : (
        <div className="space-y-fluid-sm">
          <ConditionSegmentFilters
            segments={inputSegments}
            searchQuery={searchQuery}
            kindFilter={kindFilter}
            componentFilter={componentFilter}
            filteredCount={filteredSegments.length}
            onSearchQueryChange={setSearchQuery}
            onKindFilterChange={setKindFilter}
            onComponentFilterChange={setComponentFilter}
            onClearFilters={clearFilters}
          />

          {filteredSegments.length === 0 ? (
            <div
              role="status"
              className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-border-color bg-bg-primary/60 px-fluid-md py-fluid-lg text-center"
            >
              <p className="text-xs font-semibold text-text-primary sm:text-sm">
                ورودی‌ای با این جست‌وجو یا فیلتر پیدا نشد
              </p>
              <p className="text-xs text-text-secondary sm:text-xs">
                عبارت جست‌وجو یا نوع قطعه را تغییر بده.
              </p>
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={clearFilters}
                className="mt-1.5 min-h-11 px-3 text-xs font-semibold sm:text-xs"
              >
                پاک‌کردن فیلترها
              </Button>
            </div>
          ) : (
            <div className="grid gap-fluid-md">
              {filteredSegments.map((segment) => {
                const originalRule = segment.rule || {
                  highActions: [],
                  lowActions: [],
                  analogRanges: [],
                };

                const rule: SegmentRule = localRules[segment.id] || {
                  highActions: originalRule.highActions || [],
                  lowActions: originalRule.lowActions || [],
                  analogRanges: originalRule.analogRanges || [],
                };

                const isAnalogInput = isAnalogInputSegment(segment);
                const isDigitalSensor = isDigitalSensorInput(
                  segment.type,
                  segment.digitalInputSource,
                );

                const handleSave = async () => {
                  const inputPin = Number(segment.pin);

                  if (!isValidManagedPin(inputPin)) {
                    showToast("شماره پایه قطعه ورودی معتبر نیست.", "error");

                    return;
                  }

                  if (isAnalogInput) {
                    const nextRanges = rule.analogRanges || [];

                    const effectiveAdcResolution =
                      pinsPwmResolution[segment.pin] ?? segment.adcResolution;

                    const rangeError = validateAnalogRangeRuleList(
                      nextRanges,
                      segment.pin,
                      effectiveAdcResolution,
                      segments,
                    );

                    if (rangeError !== null) {
                      showToast(rangeError, "error");

                      return;
                    }

                    const nextRule: SegmentRule = {
                      ...rule,
                      highActions: rule.highActions || [],
                      lowActions: rule.lowActions || [],
                      analogRanges: nextRanges,
                      active: isSegmentRuleActive({ ...rule, analogRanges: nextRanges }),
                    };

                    updateSegmentRule(segment.id, nextRule);
                    setLocalRules((prev) => {
                      const next = { ...prev };
                      delete next[segment.id];

                      return next;
                    });

                    const workerRequired = nextRanges.some((range) => {
                      if (range.enabled === false) return false;

                      const hasTimeGuard =
                        range.conditions?.some(
                          (condition) =>
                            condition.enabled !== false && condition.parameter === "time_range",
                        ) ?? false;

                      const hasHttpAction = [
                        ...(range.onEnterActions ?? []),
                        ...(range.onExitActions ?? []),
                      ].some((action) => action.actionKind === "http");

                      return hasTimeGuard || hasHttpAction;
                    });

                    if (workerRequired) {
                      if (manualSaveMode) {
                        showToast(
                          "قوانین ابری در تغییرات ذخیره‌نشده قرار گرفتند؛ برای ارسال آن‌ها تنظیمات را ثبت نهایی کنید.",
                          "success",
                        );
                      } else {
                        const { result } = await persistStoreConfigToCloudflare({
                          successToast: "قوانین ورودی آنالوگ ذخیره و برای ESP ارسال شدند.",
                          errorToast:
                            "ذخیره قوانین ابری ناموفق بود؛ اتصال Cloudflare را بررسی کنید.",
                        });

                        if (!result.success) return;
                      }
                    } else {
                      const delivered = publishUpdateAnalogRangeRulesCommand(
                        inputPin,
                        nextRanges,
                        segments,
                      );

                      showToast(
                        delivered
                          ? "قوانین چندبازه‌ای آنالوگ ثبت و به دستگاه ارسال شدند."
                          : "قوانین چندبازه‌ای ذخیره شدند؛ اتصال MQTT برای ارسال آنی برقرار نیست.",
                        "success",
                      );
                    }

                    return;
                  }

                  const highActions = isDigitalSensor
                    ? (rule.highActions || []).map((action) => ({ ...action, reqHold: 0 }))
                    : rule.highActions || [];

                  const lowActions = isDigitalSensor
                    ? (rule.lowActions || []).map((action) => ({ ...action, reqHold: 0 }))
                    : rule.lowActions || [];

                  const digitalError =
                    validateRuleActionList(highActions, segments, segment.pin) ??
                    validateRuleActionList(lowActions, segments, segment.pin);

                  if (digitalError !== null) {
                    showToast(`خطا در پایه: ${digitalError}`, "error");

                    return;
                  }

                  const nextRule: SegmentRule = {
                    ...rule,
                    highActions,
                    lowActions,
                    active: isSegmentRuleActive({ ...rule, highActions, lowActions }),
                  };

                  updateSegmentRule(segment.id, nextRule);
                  setLocalRules((prev) => {
                    const next = { ...prev };
                    delete next[segment.id];

                    return next;
                  });

                  const workerRequired = [...highActions, ...lowActions].some(
                    (action) =>
                      action.actionKind === "http" ||
                      action.conditions?.some(
                        (condition) =>
                          condition.enabled !== false && condition.parameter === "time_range",
                      ),
                  );

                  if (workerRequired) {
                    if (manualSaveMode) {
                      showToast(
                        "قوانین ابری در تغییرات ذخیره‌نشده قرار گرفتند؛ برای ارسال آن‌ها تنظیمات را ثبت نهایی کنید.",
                        "success",
                      );
                    } else {
                      const { result } = await persistStoreConfigToCloudflare({
                        successToast: "قوانین ورودی دیجیتال ذخیره و برای ESP ارسال شدند.",
                        errorToast: "ذخیره قوانین ابری ناموفق بود؛ اتصال Cloudflare را بررسی کنید.",
                      });

                      if (!result.success) return;
                    }
                  } else {
                    const delivered = publishUpdateRuleCommand(
                      inputPin,
                      highActions,
                      lowActions,
                      segments,
                    );

                    showToast(
                      delivered
                        ? "شرط‌ها با موفقیت ثبت و به دستگاه ارسال شدند."
                        : "شرط‌ها ذخیره شدند؛ اتصال MQTT برای ارسال آنی برقرار نیست.",
                      "success",
                    );
                  }
                };

                const updateLocalRule = (type: "high" | "low", newActions: ConditionAction[]) => {
                  setLocalRules((prev) => ({
                    ...prev,
                    [segment.id]: {
                      ...rule,
                      [type === "high" ? "highActions" : "lowActions"]: newActions,
                    },
                  }));
                };

                const updateAnalogRanges = (newRanges: AnalogRangeRule[]) => {
                  setLocalRules((prev) => ({
                    ...prev,
                    [segment.id]: {
                      ...rule,
                      analogRanges: newRanges,
                    },
                  }));
                };

                return (
                  <ConditionSegment
                    key={segment.id}
                    segment={segment}
                    rule={rule}
                    updateLocalRule={updateLocalRule}
                    updateAnalogRanges={updateAnalogRanges}
                    onSave={handleSave}
                  />
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
