"use client";

import { Flame, Plus, Snowflake } from "@/components/ui/dashboard-direct-icons";
import React, { useCallback, useId } from "react";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { DashboardSlider } from "@/components/motion/dashboard-slider";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select } from "@/components/ui/select";
import type {
  CompositeDeviceKind,
  Segment,
  SmartDoorActionMode,
  ThermostatMode,
  ThermostatOutputBinding,
  ThermostatOutputRole,
} from "@/features/iot/hooks/store/types";
import { resolveSegmentGroup } from "@/features/iot/services/cloudflare/mappers";
import { isAnalogInputSegment, isDigitalInputSegment } from "@/features/iot/utils/analogInput";
import { isAnalogOutputSegment } from "@/features/iot/utils/analogOutput";
import { formatSegmentPinLabel } from "@/features/iot/utils/auxNodeUtils";
import {
  clampThermostatTargetC,
  MAX_THERMOSTAT_TARGET_C,
  MIN_THERMOSTAT_TARGET_C,
} from "@/features/iot/utils/compositeDevices";

const HYSTERESIS_OPTIONS = [0.5, 1, 1.5, 2, 3] as const;

const THERMOSTAT_MODE_OPTIONS: ReadonlyArray<{ value: ThermostatMode; label: string }> = [
  { value: "auto", label: "خودکار (گرمایش و سرمایش)" },
  { value: "heat", label: "فقط گرمایش" },
  { value: "cool", label: "فقط سرمایش" },
  { value: "off", label: "خاموش" },
];

export interface CompositeKindDraftState {
  // Thermostat
  sensorSegmentId: string;
  thermostatOutputs: ThermostatOutputBinding[];
  targetTempC: number;
  hysteresisC: number;
  thermostatMode: ThermostatMode;
  syncHardwareRules: boolean;
  // Smart Door
  doorSensorId: string;
  doorActuatorId: string;
  doorLockId: string;
  doorActiveMeansOpen: boolean;
  doorActionMode: SmartDoorActionMode;
  // RGB Controller
  rgbRedId: string;
  rgbGreenId: string;
  rgbBlueId: string;
  rgbWhiteId: string;
  // Custom Bundle
  bundleMemberIds: string[];
}

interface CompositeDeviceKindFieldsProps {
  kind: CompositeDeviceKind;
  draft: CompositeKindDraftState;
  onPatchDraft: (patch: Partial<CompositeKindDraftState>) => void;
  analogInputs: Segment[];
  digitalInputs: Segment[];
  digitalOutputs: Segment[];
  analogOutputs: Segment[];
  allOutputs: Segment[];
  allActiveSegments: Segment[];
  animationsEnabled: boolean;
  onJumpToAddSegment: () => void;
}

function formatSegmentOption(seg: Segment): string {
  const group = resolveSegmentGroup(seg.group);
  const pinLabel = formatSegmentPinLabel(seg);

  return `${seg.title} (${pinLabel} · ${group})`;
}

function getSegmentTypeShortLabel(seg: Segment): string {
  if (isAnalogInputSegment(seg)) return "ورودی آنالوگ";

  if (isAnalogOutputSegment(seg)) return "خروجی آنالوگ";

  if (isDigitalInputSegment(seg)) return "ورودی دیجیتال";

  return "خروجی دیجیتال";
}

function MissingPrerequisiteNotice({
  message,
  buttonLabel,
  onAction,
}: {
  message: string;
  buttonLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-dashed border-warning/50 bg-warning/8 px-3.5 py-3 text-start">
      <p className="min-w-0 flex-1 text-xs leading-5 text-text-secondary">{message}</p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onAction}
        className="min-h-9 shrink-0 gap-1.5 text-xs font-semibold"
      >
        <Plus className="size-3.5" aria-hidden="true" />
        {buttonLabel}
      </Button>
    </div>
  );
}

function CompositeDeviceKindFields({
  kind,
  draft,
  onPatchDraft,
  analogInputs,
  digitalInputs,
  digitalOutputs,
  analogOutputs,
  allOutputs,
  allActiveSegments,
  animationsEnabled,
  onJumpToAddSegment,
}: CompositeDeviceKindFieldsProps) {
  const baseId = useId();

  const toggleThermostatOutput = useCallback(
    (segmentId: string, checked: boolean) => {
      if (checked) {
        const alreadyIncluded = draft.thermostatOutputs.some(
          (item) => item.segmentId === segmentId,
        );

        if (alreadyIncluded) return;

        onPatchDraft({
          thermostatOutputs: [...draft.thermostatOutputs, { segmentId, role: "heating" }],
        });

        return;
      }

      const next: ThermostatOutputBinding[] = [];

      for (let i = 0; i < draft.thermostatOutputs.length; i++) {
        const item = draft.thermostatOutputs[i];
        if (item && item.segmentId !== segmentId) {
          next.push(item);
        }
      }

      onPatchDraft({ thermostatOutputs: next });
    },
    [draft.thermostatOutputs, onPatchDraft],
  );

  const setThermostatOutputRole = useCallback(
    (segmentId: string, role: ThermostatOutputRole) => {
      const next: ThermostatOutputBinding[] = [];

      for (let i = 0; i < draft.thermostatOutputs.length; i++) {
        const item = draft.thermostatOutputs[i];
        if (!item) continue;
        next.push(item.segmentId === segmentId ? { ...item, role } : item);
      }

      onPatchDraft({ thermostatOutputs: next });
    },
    [draft.thermostatOutputs, onPatchDraft],
  );

  const toggleBundleMember = useCallback(
    (segmentId: string, checked: boolean) => {
      if (checked) {
        if (draft.bundleMemberIds.includes(segmentId)) return;

        onPatchDraft({ bundleMemberIds: [...draft.bundleMemberIds, segmentId] });

        return;
      }

      const next: string[] = [];

      for (let i = 0; i < draft.bundleMemberIds.length; i++) {
        const memberId = draft.bundleMemberIds[i];
        if (memberId !== undefined && memberId !== segmentId) {
          next.push(memberId);
        }
      }

      onPatchDraft({ bundleMemberIds: next });
    },
    [draft.bundleMemberIds, onPatchDraft],
  );

  const formatTempValue = useCallback((val: number) => `${val.toFixed(1)}°C`, []);

  if (kind === "thermostat") {
    return (
      <div className="space-y-4">
        {/* Analog Temperature Sensor */}
        <div className="space-y-1.5">
          <span
            id={`${baseId}-sensor-label`}
            className="block text-xs font-semibold text-text-primary"
          >
            سنسور دما (ورودی آنالوگ / LM35)
          </span>
          {analogInputs.length === 0 ? (
            <MissingPrerequisiteNotice
              message="هنوز قطعه ورودی آنالوگ برای سنسور دما (مانند LM35) ثبت نشده است."
              buttonLabel="افزودن ورودی آنالوگ"
              onAction={onJumpToAddSegment}
            />
          ) : (
            <Select
              id={`${baseId}-sensor`}
              aria-labelledby={`${baseId}-sensor-label`}
              dir="rtl"
              value={draft.sensorSegmentId}
              onChange={(event) => onPatchDraft({ sensorSegmentId: event.target.value })}
              className="h-11 w-full rounded-xl"
            >
              <option value="">انتخاب سنسور دما…</option>
              {analogInputs.map((seg) => (
                <option key={seg.id} value={seg.id}>
                  {formatSegmentOption(seg)}
                </option>
              ))}
            </Select>
          )}
        </div>

        {/* Bound Heating / Cooling Outputs */}
        <div className="space-y-2">
          <span className="block text-xs font-semibold text-text-primary">
            خروجی‌های تحت کنترل (گرمایش یا سرمایش)
          </span>
          {allOutputs.length === 0 ? (
            <MissingPrerequisiteNotice
              message="برای کنترل گرمایش یا سرمایش، حداقل یک قطعه خروجی (دیجیتال یا آنالوگ) لازم است."
              buttonLabel="افزودن خروجی"
              onAction={onJumpToAddSegment}
            />
          ) : (
            <div className="grid grid-cols-1 gap-2 @md/composite-builder:grid-cols-2">
              {allOutputs.map((seg) => {
                const binding = draft.thermostatOutputs.find((item) => item.segmentId === seg.id);
                const isSelected = Boolean(binding);

                const checkboxId = `${baseId}-thermo-out-${seg.id}`;

                return (
                  <div
                    key={seg.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition-colors ${
                      isSelected
                        ? "border-accent3/60 bg-accent3/8"
                        : "border-border-color bg-bg-main/60"
                    }`}
                  >
                    <label
                      htmlFor={checkboxId}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5"
                    >
                      <Checkbox
                        id={checkboxId}
                        checked={isSelected}
                        onCheckedChange={(checked) => toggleThermostatOutput(seg.id, checked)}
                        aria-label={`انتخاب خروجی ${seg.title}`}
                      />
                      <div className="min-w-0">
                        <span
                          className="block truncate text-xs font-semibold text-text-primary"
                          title={seg.title}
                        >
                          {seg.title}
                        </span>
                        <span className="block truncate font-mono text-micro text-text-muted">
                          {formatSegmentPinLabel(seg)} · {resolveSegmentGroup(seg.group)}
                        </span>
                      </div>
                    </label>

                    {isSelected && binding && (
                      <fieldset
                        aria-label={`نقش ${seg.title}`}
                        className="m-0 flex shrink-0 items-center gap-1 rounded-lg border border-border-color bg-card-bg-solid p-0.5"
                      >
                        <button
                          type="button"
                          onClick={() => setThermostatOutputRole(seg.id, "heating")}
                          aria-pressed={binding.role === "heating"}
                          className={`inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-micro font-semibold transition-colors ${
                            binding.role === "heating"
                              ? "bg-warning/20 text-warning"
                              : "text-text-secondary hover:text-text-primary"
                          }`}
                        >
                          <Flame className="size-3" aria-hidden="true" />
                          گرمایش
                        </button>
                        <button
                          type="button"
                          onClick={() => setThermostatOutputRole(seg.id, "cooling")}
                          aria-pressed={binding.role === "cooling"}
                          className={`inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-micro font-semibold transition-colors ${
                            binding.role === "cooling"
                              ? "bg-accent3/20 text-accent3"
                              : "text-text-secondary hover:text-text-primary"
                          }`}
                        >
                          <Snowflake className="size-3" aria-hidden="true" />
                          سرمایش
                        </button>
                      </fieldset>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Target Temp Slider + Hysteresis + Initial Mode */}
        <div className="grid grid-cols-1 gap-3 @md/composite-builder:grid-cols-3">
          <div className="rounded-xl border border-border-color bg-bg-main/60 px-3 py-2.5">
            <DashboardSlider
              defaultVariant="fluid"
              size="compact"
              min={MIN_THERMOSTAT_TARGET_C}
              max={MAX_THERMOSTAT_TARGET_C}
              step={0.5}
              value={draft.targetTempC}
              onValueChange={(val) => onPatchDraft({ targetTempC: clampThermostatTargetC(val) })}
              label="دمای هدف پیش‌فرض"
              format={formatTempValue}
              unit="°C"
              aria-label="دمای هدف پیش‌فرض ترموستات"
            />
          </div>

          <div className="space-y-1.5">
            <span
              id={`${baseId}-hyst-label`}
              className="block text-xs font-semibold text-text-primary"
            >
              بازه تحمل (هیسترزیس)
            </span>
            <Select
              id={`${baseId}-hyst`}
              aria-labelledby={`${baseId}-hyst-label`}
              dir="rtl"
              value={String(draft.hysteresisC)}
              onChange={(event) => onPatchDraft({ hysteresisC: Number(event.target.value) })}
              className="h-11 w-full rounded-xl"
            >
              {HYSTERESIS_OPTIONS.map((val) => (
                <option key={val} value={String(val)}>
                  ±{val} درجه سانتی‌گراد
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <span
              id={`${baseId}-mode-label`}
              className="block text-xs font-semibold text-text-primary"
            >
              حالت عملکرد
            </span>
            <Select
              id={`${baseId}-mode`}
              aria-labelledby={`${baseId}-mode-label`}
              dir="rtl"
              value={draft.thermostatMode}
              onChange={(event) => {
                const matched = THERMOSTAT_MODE_OPTIONS.find(
                  (opt) => opt.value === event.target.value,
                );

                if (matched) onPatchDraft({ thermostatMode: matched.value });
              }}
              className="h-11 w-full rounded-xl"
            >
              {THERMOSTAT_MODE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {/* Autonomous ESP32 Rule Sync */}
        <button
          type="button"
          role="switch"
          aria-checked={draft.syncHardwareRules}
          onClick={() => onPatchDraft({ syncHardwareRules: !draft.syncHardwareRules })}
          className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-border-color bg-bg-main/60 px-3.5 py-3 text-start transition-colors hover:border-accent3/50"
        >
          <div className="min-w-0">
            <span className="block text-xs font-semibold text-text-primary">
              همگام‌سازی خودکار روی برد ESP32
            </span>
            <span className="mt-0.5 block text-micro leading-5 text-text-secondary">
              آستانه‌های دما به‌عنوان قانون بازه‌ای روی سنسور ذخیره می‌شوند تا حتی بدون باز بودن داشبورد
              نیز اجرا شوند.
            </span>
          </div>
          <GrainToggleEffect
            value={draft.syncHardwareRules}
            size="sm"
            reducedMotion={!animationsEnabled}
          />
        </button>
      </div>
    );
  }

  if (kind === "smart_door") {
    const lockCandidates: Segment[] = [];

    for (let i = 0; i < digitalOutputs.length; i++) {
      const candidate = digitalOutputs[i];
      if (candidate && candidate.id !== draft.doorActuatorId) {
        lockCandidates.push(candidate);
      }
    }

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 @md/composite-builder:grid-cols-2">
          {/* Door Sensor */}
          <div className="space-y-1.5">
            <span
              id={`${baseId}-door-sensor-label`}
              className="block text-xs font-semibold text-text-primary"
            >
              سنسور تشخیص باز/بسته بودن (ورودی دیجیتال)
            </span>
            {digitalInputs.length === 0 ? (
              <MissingPrerequisiteNotice
                message="هنوز ورودی دیجیتال برای تشخیص وضعیت در ثبت نشده است."
                buttonLabel="افزودن ورودی دیجیتال"
                onAction={onJumpToAddSegment}
              />
            ) : (
              <Select
                id={`${baseId}-door-sensor`}
                aria-labelledby={`${baseId}-door-sensor-label`}
                dir="rtl"
                value={draft.doorSensorId}
                onChange={(event) => onPatchDraft({ doorSensorId: event.target.value })}
                className="h-11 w-full rounded-xl"
              >
                <option value="">انتخاب ورودی وضعیت در…</option>
                {digitalInputs.map((seg) => (
                  <option key={seg.id} value={seg.id}>
                    {formatSegmentOption(seg)}
                  </option>
                ))}
              </Select>
            )}
          </div>

          {/* Door Actuator */}
          <div className="space-y-1.5">
            <span
              id={`${baseId}-door-actuator-label`}
              className="block text-xs font-semibold text-text-primary"
            >
              خروجی فرمان باز/بسته کردن (خروجی دیجیتال)
            </span>
            {digitalOutputs.length === 0 ? (
              <MissingPrerequisiteNotice
                message="هنوز خروجی دیجیتال برای باز و بسته کردن در ثبت نشده است."
                buttonLabel="افزودن خروجی دیجیتال"
                onAction={onJumpToAddSegment}
              />
            ) : (
              <Select
                id={`${baseId}-door-actuator`}
                aria-labelledby={`${baseId}-door-actuator-label`}
                dir="rtl"
                value={draft.doorActuatorId}
                onChange={(event) => {
                  const nextActuator = event.target.value;

                  onPatchDraft({
                    doorActuatorId: nextActuator,
                    doorLockId: draft.doorLockId === nextActuator ? "" : draft.doorLockId,
                  });
                }}
                className="h-11 w-full rounded-xl"
              >
                <option value="">انتخاب خروجی فرمان در…</option>
                {digitalOutputs.map((seg) => (
                  <option key={seg.id} value={seg.id}>
                    {formatSegmentOption(seg)}
                  </option>
                ))}
              </Select>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 @md/composite-builder:grid-cols-3">
          {/* Polarity */}
          <div className="space-y-1.5">
            <span
              id={`${baseId}-door-polarity-label`}
              className="block text-xs font-semibold text-text-primary"
            >
              منطق سنسور در
            </span>
            <Select
              id={`${baseId}-door-polarity`}
              aria-labelledby={`${baseId}-door-polarity-label`}
              dir="rtl"
              value={draft.doorActiveMeansOpen ? "open" : "closed"}
              onChange={(event) =>
                onPatchDraft({ doorActiveMeansOpen: event.target.value === "open" })
              }
              className="h-11 w-full rounded-xl"
            >
              <option value="open">فعال بودن ورودی = در باز است</option>
              <option value="closed">فعال بودن ورودی = در بسته است</option>
            </Select>
          </div>

          {/* Action Mode */}
          <div className="space-y-1.5">
            <span
              id={`${baseId}-door-action-label`}
              className="block text-xs font-semibold text-text-primary"
            >
              نوع فرمان خروجی
            </span>
            <Select
              id={`${baseId}-door-action`}
              aria-labelledby={`${baseId}-door-action-label`}
              dir="rtl"
              value={draft.doorActionMode}
              onChange={(event) =>
                onPatchDraft({
                  doorActionMode: event.target.value === "toggle" ? "toggle" : "pulse",
                })
              }
              className="h-11 w-full rounded-xl"
            >
              <option value="pulse">تحریک لحظه‌ای (رله دربازکن)</option>
              <option value="toggle">کلید دوحالته (باز / بسته)</option>
            </Select>
          </div>

          {/* Optional Lock Output */}
          <div className="space-y-1.5">
            <span
              id={`${baseId}-door-lock-label`}
              className="block text-xs font-semibold text-text-primary"
            >
              قفل برقی جداگانه (اختیاری)
            </span>
            <Select
              id={`${baseId}-door-lock`}
              aria-labelledby={`${baseId}-door-lock-label`}
              dir="rtl"
              value={draft.doorLockId}
              onChange={(event) => onPatchDraft({ doorLockId: event.target.value })}
              className="h-11 w-full rounded-xl"
            >
              <option value="">بدون قفل مجزا</option>
              {lockCandidates.map((seg) => (
                <option key={seg.id} value={seg.id}>
                  {formatSegmentOption(seg)}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </div>
    );
  }

  if (kind === "rgb_controller") {
    return (
      <div className="space-y-4">
        {analogOutputs.length < 3 && (
          <MissingPrerequisiteNotice
            message={`برای کنترلر RGB حداقل 3 خروجی آنالوگ (قرمز، سبز و آبی) نیاز است. اکنون ${analogOutputs.length} خروجی آنالوگ ثبت شده است.`}
            buttonLabel="افزودن خروجی آنالوگ"
            onAction={onJumpToAddSegment}
          />
        )}

        <div className="grid grid-cols-1 gap-3 @md/composite-builder:grid-cols-2">
          <div className="space-y-1.5">
            <span
              id={`${baseId}-rgb-r-label`}
              className="flex items-center gap-1.5 text-xs font-semibold text-text-primary"
            >
              <span aria-hidden="true" className="size-2.5 rounded-full bg-[#EF4444]" />
              کانال قرمز (R)
            </span>
            <Select
              id={`${baseId}-rgb-r`}
              aria-labelledby={`${baseId}-rgb-r-label`}
              dir="rtl"
              value={draft.rgbRedId}
              onChange={(event) => onPatchDraft({ rgbRedId: event.target.value })}
              className="h-11 w-full rounded-xl"
            >
              <option value="">انتخاب خروجی آنالوگ قرمز…</option>
              {analogOutputs.map((seg) => (
                <option
                  key={seg.id}
                  value={seg.id}
                  disabled={
                    seg.id === draft.rgbGreenId ||
                    seg.id === draft.rgbBlueId ||
                    seg.id === draft.rgbWhiteId
                  }
                >
                  {formatSegmentOption(seg)}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <span
              id={`${baseId}-rgb-g-label`}
              className="flex items-center gap-1.5 text-xs font-semibold text-text-primary"
            >
              <span aria-hidden="true" className="size-2.5 rounded-full bg-[#22C55E]" />
              کانال سبز (G)
            </span>
            <Select
              id={`${baseId}-rgb-g`}
              aria-labelledby={`${baseId}-rgb-g-label`}
              dir="rtl"
              value={draft.rgbGreenId}
              onChange={(event) => onPatchDraft({ rgbGreenId: event.target.value })}
              className="h-11 w-full rounded-xl"
            >
              <option value="">انتخاب خروجی آنالوگ سبز…</option>
              {analogOutputs.map((seg) => (
                <option
                  key={seg.id}
                  value={seg.id}
                  disabled={
                    seg.id === draft.rgbRedId ||
                    seg.id === draft.rgbBlueId ||
                    seg.id === draft.rgbWhiteId
                  }
                >
                  {formatSegmentOption(seg)}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <span
              id={`${baseId}-rgb-b-label`}
              className="flex items-center gap-1.5 text-xs font-semibold text-text-primary"
            >
              <span aria-hidden="true" className="size-2.5 rounded-full bg-[#3B82F6]" />
              کانال آبی (B)
            </span>
            <Select
              id={`${baseId}-rgb-b`}
              aria-labelledby={`${baseId}-rgb-b-label`}
              dir="rtl"
              value={draft.rgbBlueId}
              onChange={(event) => onPatchDraft({ rgbBlueId: event.target.value })}
              className="h-11 w-full rounded-xl"
            >
              <option value="">انتخاب خروجی آنالوگ آبی…</option>
              {analogOutputs.map((seg) => (
                <option
                  key={seg.id}
                  value={seg.id}
                  disabled={
                    seg.id === draft.rgbRedId ||
                    seg.id === draft.rgbGreenId ||
                    seg.id === draft.rgbWhiteId
                  }
                >
                  {formatSegmentOption(seg)}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <span
              id={`${baseId}-rgb-w-label`}
              className="flex items-center gap-1.5 text-xs font-semibold text-text-primary"
            >
              <span
                aria-hidden="true"
                className="size-2.5 rounded-full border border-border-color bg-white"
              />
              کانال سفید (W — اختیاری)
            </span>
            <Select
              id={`${baseId}-rgb-w`}
              aria-labelledby={`${baseId}-rgb-w-label`}
              dir="rtl"
              value={draft.rgbWhiteId}
              onChange={(event) => onPatchDraft({ rgbWhiteId: event.target.value })}
              className="h-11 w-full rounded-xl"
            >
              <option value="">بدون کانال سفید</option>
              {analogOutputs.map((seg) => (
                <option
                  key={seg.id}
                  value={seg.id}
                  disabled={
                    seg.id === draft.rgbRedId ||
                    seg.id === draft.rgbGreenId ||
                    seg.id === draft.rgbBlueId
                  }
                >
                  {formatSegmentOption(seg)}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </div>
    );
  }

  // Custom Bundle
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-text-primary">
          قطعات عضو این تجهیز (حداقل 2 قطعه)
        </span>
        <span className="font-mono text-xs tabular-nums text-text-muted">
          {draft.bundleMemberIds.length} انتخاب‌شده
        </span>
      </div>

      {allActiveSegments.length < 2 ? (
        <MissingPrerequisiteNotice
          message="برای ساخت تجهیز ترکیبی سفارشی حداقل 2 قطعه فعال نیاز است."
          buttonLabel="افزودن قطعه"
          onAction={onJumpToAddSegment}
        />
      ) : (
        <div className="grid grid-cols-1 gap-2 @md/composite-builder:grid-cols-2">
          {allActiveSegments.map((seg) => {
            const checked = draft.bundleMemberIds.includes(seg.id);
            const checkboxId = `${baseId}-bundle-${seg.id}`;

            return (
              <label
                key={seg.id}
                htmlFor={checkboxId}
                className={`flex cursor-pointer items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 transition-colors ${
                  checked
                    ? "border-accent3/60 bg-accent3/8"
                    : "border-border-color bg-bg-main/60 hover:border-accent3/40"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Checkbox
                    id={checkboxId}
                    checked={checked}
                    onCheckedChange={(next) => toggleBundleMember(seg.id, next)}
                    aria-label={`افزودن ${seg.title} به تجهیز`}
                  />
                  <div className="min-w-0">
                    <span
                      className="block truncate text-xs font-semibold text-text-primary"
                      title={seg.title}
                    >
                      {seg.title}
                    </span>
                    <span className="block truncate text-micro text-text-muted">
                      {getSegmentTypeShortLabel(seg)} · {resolveSegmentGroup(seg.group)}
                    </span>
                  </div>
                </div>
                <span
                  dir="ltr"
                  className="shrink-0 font-mono text-micro font-medium tabular-nums text-text-secondary"
                >
                  {formatSegmentPinLabel(seg)}
                </span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default React.memo(CompositeDeviceKindFields);
