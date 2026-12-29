"use client";

import React from "react";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { FolderPlus, Minus, Plus, RefreshCw, X } from "@/components/ui/dashboard-direct-icons";
import { Select } from "@/components/ui/select";
import { TimeInput } from "@/components/ui/time-input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Segment } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { resolveSegmentGroup } from "@/features/iot/services/cloudflare/mappers";
import {
  adcValueToPercent,
  adcValueToVoltage,
  clampAdcResolution,
  clampAdcValue,
  getAdcMaxValue,
  isAnalogInputSegment,
  isReadOnlyInputSegment,
} from "@/features/iot/utils/analogInput";
import { getSegmentIcon } from "@/features/iot/utils/icons";
import { isMacroNumericOperator } from "@/features/iot/utils/macroEngine.conditions";
import { WorkflowCanvasGateDiagram } from "./WorkflowCanvasGateDiagram";
import type {
  WorkflowActionMode,
  WorkflowGroupEvalMode,
  WorkflowNode,
  WorkflowTimerMode,
} from "./workflowTypes";

const WEEKDAYS_PERSIAN = [
  { day: 6, label: "ش" },
  { day: 0, label: "ی" },
  { day: 1, label: "د" },
  { day: 2, label: "س" },
  { day: 3, label: "چ" },
  { day: 4, label: "پ" },
  { day: 5, label: "ج" },
] as const;

function ConditionOutputSelect({
  node,
  onUpdateNode,
}: Pick<SegmentNodeBodyProps, "node" | "onUpdateNode">) {
  return (
    <Select
      size="xs"
      aria-label="زمان ارسال سیگنال شرط"
      value={node.conditionOutput ?? "level"}
      onPointerDown={(event) => event.stopPropagation()}
      onChange={(event) => {
        const value = event.target.value;
        if (value === "level" || value === "enter" || value === "exit" || value === "change") {
          onUpdateNode(node.id, { conditionOutput: value });
        }
      }}
    >
      <option value="level">تا وقتی شرط برقرار است</option>
      <option value="enter">هنگام برقرار شدن شرط</option>
      <option value="exit">هنگام از بین رفتن شرط</option>
      <option value="change">در هر دو تغییر</option>
    </Select>
  );
}

export interface SegmentNodeBodyProps {
  node: WorkflowNode;
  linkedSegment: Segment | undefined;
  isPinOn: boolean;
  onTogglePin: (pin: string) => void;
  onUpdateNode: (nodeId: string, patch: Partial<WorkflowNode>) => void;
}

export function SegmentNodeBody({
  node,
  linkedSegment,
  isPinOn,
  onTogglePin,
  onUpdateNode,
}: SegmentNodeBodyProps) {
  const pin = linkedSegment?.pin ?? "";
  const isAnalogIn = isAnalogInputSegment(linkedSegment);
  const isReadOnlyIn = isReadOnlyInputSegment(linkedSegment);
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);

  const storeAnalogVal = useIoTStore((s) =>
    isAnalogIn && pin ? s.pinsAnalogValue[pin] : undefined,
  );

  const storeResolution = useIoTStore((s) =>
    isAnalogIn && pin ? s.pinsPwmResolution[pin] : undefined,
  );

  if (!linkedSegment) {
    return (
      <div className="flex flex-1 items-center justify-center text-center text-xs text-text-muted">
        این قطعه از فهرست پالایه حذف شده است.
      </div>
    );
  }

  const actionMode = node.actionMode ?? "turn_on";

  const adcResolution = isAnalogIn
    ? clampAdcResolution(storeResolution ?? linkedSegment.adcResolution)
    : 12;

  const adcRaw = isAnalogIn
    ? clampAdcValue(storeAnalogVal ?? linkedSegment.analogValue ?? 0, adcResolution)
    : 0;

  const adcPercent = isAnalogIn ? adcValueToPercent(adcRaw, adcResolution) : 0;
  const analogCondition = node.analogInputCondition;
  const adcVoltage = isAnalogIn ? adcValueToVoltage(adcRaw, adcResolution) : "0.00";

  return (
    <div className="flex flex-1 flex-col justify-between gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`flex size-8 shrink-0 items-center justify-center rounded-lg border ${
              isPinOn
                ? "border-accent3 bg-accent3 text-accent3-foreground"
                : "border-border-color bg-secondary text-text-secondary"
            }`}
          >
            {React.createElement(getSegmentIcon(linkedSegment.icon), {
              className: "size-4",
              "aria-hidden": true,
            })}
          </span>

          <div className="min-w-0">
            <div className="truncate text-xs font-bold text-text-primary">
              {linkedSegment.title}
            </div>
            <div className="truncate font-mono text-xs tabular-nums text-text-muted">
              {resolveSegmentGroup(linkedSegment.group)} · GPIO{" "}
              <bdi dir="ltr">{linkedSegment.pin}</bdi>
            </div>
          </div>
        </div>

        {!isReadOnlyIn && (
          <button
            type="button"
            role="switch"
            aria-checked={isPinOn}
            onClick={() => onTogglePin(linkedSegment.pin)}
            aria-label={`تغییر وضعیت ${linkedSegment.title}`}
            className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-[7px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-1 focus-visible:ring-offset-card-bg-solid"
          >
            <GrainToggleEffect
              value={isPinOn}
              size="xs"
              onColor="var(--accent3)"
              offColor="var(--input)"
              reducedMotion={!animationsEnabled}
            />
          </button>
        )}
      </div>

      {isAnalogIn ? (
        <div className="min-h-0 overflow-y-auto rounded-lg border border-border-color bg-bg-main px-2 py-1 text-xs text-text-secondary">
          سنسور آنالوگ ADC ·{" "}
          <span dir="ltr" className="font-mono font-bold tabular-nums text-text-primary">
            {adcPercent}% (~{adcVoltage}V)
          </span>{" "}
          · {isPinOn ? "HIGH" : "LOW"}
          <div className="mt-1 flex items-center gap-1">
            <Select
              size="xs"
              aria-label="نوع شرط ورودی آنالوگ"
              value={node.adcGuard ? "compare" : (node.analogInputCondition?.operator ?? "signal")}
              onPointerDown={(event) => event.stopPropagation()}
              onChange={(event) => {
                const operator = event.target.value;
                if (operator === "compare") {
                  if (!node.adcGuard)
                    onUpdateNode(node.id, {
                      analogInputCondition: undefined,
                      adcGuard: {
                        operator: "gte",
                        value: 50,
                        unit: "percent",
                        resolution: adcResolution,
                      },
                    });
                  return;
                }
                onUpdateNode(node.id, {
                  adcGuard: undefined,
                  analogInputCondition:
                    operator === "between"
                      ? { operator, minPercent: 25, maxPercent: 75 }
                      : operator === "gte" || operator === "lte"
                        ? {
                            operator,
                            percent:
                              analogCondition && "percent" in analogCondition
                                ? analogCondition.percent
                                : 50,
                          }
                        : undefined,
                });
              }}
            >
              {analogCondition?.operator === "between_raw" && (
                <option value="between_raw">بازهٔ خام ADC</option>
              )}
              <option value="signal">سیگنال مستقیم</option>
              <option value="gte">حداقل</option>
              <option value="lte">حداکثر</option>
              <option value="compare">مقایسهٔ عددی</option>
              <option value="between">داخل بازه</option>
            </Select>
            {analogCondition && "percent" in analogCondition && (
              <input
                type="number"
                dir="ltr"
                min={0}
                max={100}
                step={1}
                aria-label="آستانه ورودی آنالوگ به درصد"
                value={analogCondition.percent}
                onPointerDown={(event) => event.stopPropagation()}
                onChange={(event) => {
                  const percent = event.currentTarget.valueAsNumber;
                  const condition = node.analogInputCondition;
                  if (
                    condition &&
                    "percent" in condition &&
                    Number.isInteger(percent) &&
                    percent >= 0 &&
                    percent <= 100
                  ) {
                    onUpdateNode(node.id, { analogInputCondition: { ...condition, percent } });
                  }
                }}
                className="h-7 w-14 rounded border border-border-color bg-card-bg px-1 text-text-primary"
              />
            )}
            {analogCondition && "percent" in analogCondition && <span aria-hidden="true">٪</span>}
            {analogCondition?.operator === "between" && (
              <div className="flex items-center gap-1" dir="ltr">
                {(["minPercent", "maxPercent"] as const).map((field) => (
                  <input
                    key={field}
                    type="number"
                    min={field === "minPercent" ? 0 : analogCondition.minPercent}
                    max={field === "maxPercent" ? 100 : analogCondition.maxPercent}
                    step={1}
                    aria-label={
                      field === "minPercent" ? "حد پایین بازه به درصد" : "حد بالای بازه به درصد"
                    }
                    value={analogCondition[field]}
                    onPointerDown={(event) => event.stopPropagation()}
                    onChange={(event) => {
                      const input = event.currentTarget;
                      const value = input.valueAsNumber;
                      if (Number.isInteger(value) && input.validity.valid) {
                        onUpdateNode(node.id, {
                          analogInputCondition: { ...analogCondition, [field]: value },
                        });
                      }
                    }}
                    className="h-7 w-12 rounded border border-border-color bg-card-bg px-1 text-text-primary"
                  />
                ))}
                <span aria-hidden="true">٪</span>
              </div>
            )}
          </div>
          {analogCondition?.operator === "between_raw" && (
            <p dir="ltr" className="font-mono text-text-primary">
              {analogCondition.minValue}–{analogCondition.maxValue} ADC ·{" "}
              {analogCondition.resolution} bit
            </p>
          )}
          {analogCondition && (
            <label className="mt-1 flex items-center justify-between gap-1">
              <span>
                {analogCondition.operator === "between_raw"
                  ? "هیسترزیس (ADC)"
                  : "هیسترزیس (واحد درصد)"}
              </span>
              <input
                type="number"
                dir="ltr"
                min={0}
                max={
                  analogCondition.operator === "between_raw"
                    ? Math.floor((2 ** analogCondition.resolution - 1) / 2)
                    : 100
                }
                step={1}
                value={analogCondition.hysteresis ?? 0}
                onPointerDown={(event) => event.stopPropagation()}
                onChange={(event) => {
                  const input = event.currentTarget;
                  if (Number.isInteger(input.valueAsNumber) && input.validity.valid) {
                    onUpdateNode(node.id, {
                      analogInputCondition: { ...analogCondition, hysteresis: input.valueAsNumber },
                    });
                  }
                }}
                className="h-7 w-12 rounded border border-border-color bg-card-bg px-1 text-text-primary"
              />
            </label>
          )}
          {node.adcGuard && (
            <AdcGuardEditor node={node} resolution={adcResolution} onUpdateNode={onUpdateNode} />
          )}
          {(analogCondition || node.adcGuard) && (
            <ConditionOutputSelect node={node} onUpdateNode={onUpdateNode} />
          )}
        </div>
      ) : isReadOnlyIn ? (
        <div className="min-h-0 overflow-y-auto rounded-lg border border-border-color bg-bg-main px-2 py-1 text-xs text-text-secondary">
          <span>سطح سیگنال: {isPinOn ? "فعال (1)" : "غیرفعال (0)"}</span>
          {linkedSegment.type === "input" && (
            <Select
              size="xs"
              aria-label="شرط وضعیت ورودی دیجیتال"
              value={
                node.digitalInputExpectedState === undefined
                  ? "signal"
                  : node.digitalInputExpectedState
                    ? "active"
                    : "inactive"
              }
              onPointerDown={(event) => event.stopPropagation()}
              onChange={(event) => {
                const value = event.target.value;
                onUpdateNode(node.id, {
                  digitalInputExpectedState: value === "signal" ? undefined : value === "active",
                });
              }}
              className="text-xs font-semibold"
            >
              <option value="signal">سیگنال مستقیم</option>
              <option value="active">شرط: ورودی فعال (1)</option>
              <option value="inactive">شرط: ورودی غیرفعال (0)</option>
            </Select>
          )}
          {linkedSegment.type === "input" && node.digitalInputExpectedState !== undefined && (
            <ConditionOutputSelect node={node} onUpdateNode={onUpdateNode} />
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="shrink-0 text-xs text-text-muted">فرمان ورودی:</span>
          <Select
            size="xs"
            aria-label="عملکرد قطعه هنگام دریافت سیگنال"
            value={actionMode}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => {
              // SAFETY: select options correspond strictly to WorkflowActionMode
              const val = e.target.value as WorkflowActionMode;
              onUpdateNode(node.id, { actionMode: val });
            }}
            wrapperClassName="min-w-0 flex-1"
            className="text-xs font-semibold"
          >
            <option value="turn_on">روشن شدن (ON)</option>
            <option value="turn_off">خاموش شدن (OFF)</option>
            <option value="toggle">تغییر وضعیت</option>
            <option value="condition_only">فقط خواندن وضعیت (شرط)</option>
          </Select>
          {linkedSegment.type === "gpio_toggle" && actionMode === "condition_only" && (
            <Select
              size="xs"
              aria-label="شرط وضعیت خروجی دیجیتال"
              value={
                node.digitalOutputExpectedState === undefined
                  ? "signal"
                  : node.digitalOutputExpectedState
                    ? "on"
                    : "off"
              }
              onPointerDown={(event) => event.stopPropagation()}
              onChange={(event) => {
                const value = event.target.value;
                if (value === "signal" || value === "on" || value === "off") {
                  onUpdateNode(node.id, {
                    digitalOutputExpectedState: value === "signal" ? undefined : value === "on",
                  });
                }
              }}
            >
              <option value="signal">سیگنال مستقیم</option>
              <option value="on">شرط: خروجی روشن</option>
              <option value="off">شرط: خروجی خاموش</option>
            </Select>
          )}
        </div>
      )}
    </div>
  );
}

const ADC_OPERATORS = {
  gt: "بیشتر از",
  gte: "حداقل",
  lt: "کمتر از",
  lte: "حداکثر",
  eq: "برابر",
  between: "داخل بازه",
  outside: "خارج بازه",
} as const;

function AdcGuardEditor({
  node,
  resolution,
  onUpdateNode,
}: Pick<SegmentNodeBodyProps, "node" | "onUpdateNode"> & { resolution: number }) {
  const guard = node.adcGuard;
  if (!guard) return null;
  const limit = guard.unit === "raw" ? getAdcMaxValue(guard.resolution) : 100;
  const isRange = guard.operator === "between" || guard.operator === "outside";
  return (
    <div className="mt-1 space-y-1">
      <div className="grid grid-cols-2 gap-1">
        <Select
          size="xs"
          aria-label="عملگر مقایسهٔ ADC"
          value={guard.operator}
          onPointerDown={(event) => event.stopPropagation()}
          onChange={(event) => {
            const operator = event.target.value;
            if (isMacroNumericOperator(operator))
              onUpdateNode(node.id, {
                adcGuard: { ...guard, operator, maxValue: guard.maxValue ?? guard.value },
              });
          }}
        >
          {Object.entries(ADC_OPERATORS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <Select
          size="xs"
          aria-label="واحد مقایسهٔ ADC"
          value={guard.unit}
          onPointerDown={(event) => event.stopPropagation()}
          onChange={(event) => {
            const unit = event.target.value;
            if (unit !== "raw" && unit !== "percent") return;
            const oldMax = guard.unit === "raw" ? getAdcMaxValue(guard.resolution) : 100;
            const newMax = unit === "raw" ? getAdcMaxValue(resolution) : 100;
            const convert = (value: number) => Math.round((value / oldMax) * newMax);
            const { maxValue: _prevMax, ...guardWithoutMax } = guard;
            onUpdateNode(node.id, {
              adcGuard: {
                ...guardWithoutMax,
                unit,
                resolution,
                value: convert(guard.value),
                ...(guard.maxValue !== undefined ? { maxValue: convert(guard.maxValue) } : {}),
              },
            });
          }}
        >
          <option value="percent">درصد</option>
          <option value="raw">ADC خام</option>
        </Select>
      </div>
      <div className="flex gap-1" dir="ltr">
        {(isRange ? (["value", "maxValue"] as const) : (["value"] as const)).map((field) => (
          <input
            key={field}
            type="number"
            min={0}
            max={limit}
            step="any"
            aria-label={field === "value" ? "آستانهٔ مقایسهٔ ADC" : "آستانهٔ دوم مقایسهٔ ADC"}
            value={guard[field] ?? guard.value}
            onPointerDown={(event) => event.stopPropagation()}
            onChange={(event) => {
              const value = event.currentTarget.valueAsNumber;
              if (Number.isFinite(value) && event.currentTarget.validity.valid) {
                onUpdateNode(node.id, { adcGuard: { ...guard, [field]: value } });
              }
            }}
            className="h-7 w-16 rounded border border-border-color bg-card-bg px-1 text-text-primary"
          />
        ))}
      </div>
    </div>
  );
}

export interface GroupNodeBodyProps {
  node: WorkflowNode;
  memberSegments: Segment[];
  availableSegments: Segment[];
  pinsState: Record<string, boolean>;
  onUpdateNode: (nodeId: string, patch: Partial<WorkflowNode>) => void;
  onAddSegment: (segmentId: string) => void;
  onRemoveSegment: (segmentId: string) => void;
  onSyncFromModules: () => void;
  onTogglePin: (pin: string) => void;
}

export function GroupNodeBody({
  node,
  memberSegments,
  availableSegments,
  pinsState,
  onUpdateNode,
  onAddSegment,
  onRemoveSegment,
  onSyncFromModules,
  onTogglePin,
}: GroupNodeBodyProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {/* Custom Group Name or Module Group Sync */}
      <div className="flex items-center justify-between gap-1.5">
        {node.isCustomGroup ? (
          <input
            type="text"
            value={node.label}
            onChange={(e) => onUpdateNode(node.id, { label: e.target.value })}
            aria-label="نام زیرمدار گروه سفارشی"
            placeholder="نام زیرمدار گروه…"
            className="h-7 min-w-0 flex-1 rounded-lg border border-border-color bg-bg-main px-2 text-xs font-bold text-text-primary outline-none focus:border-accent3"
          />
        ) : (
          <div className="flex min-w-0 flex-1 items-center justify-between gap-1 rounded-lg border border-border-color/70 bg-bg-main/70 px-2 py-1">
            <span className="truncate text-xs font-semibold tabular-nums text-text-secondary">
              زیرمدار گروه {node.groupName} ({memberSegments.length} قطعه)
            </span>
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={onSyncFromModules}
                    aria-label="همگام‌سازی قطعات از پالایه"
                    className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-text-muted hover:bg-secondary hover:text-accent3"
                  >
                    <RefreshCw className="size-3" />
                  </button>
                }
              />
              <TooltipContent>همگام‌سازی قطعات با گروه</TooltipContent>
            </Tooltip>
          </div>
        )}
      </div>

      {/* Member Segments List inside Group */}
      <div
        data-canvas-scroll-area="true"
        className="custom-scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain rounded-lg border border-border-color/70 bg-bg-main/45 p-1.5"
      >
        {memberSegments.length === 0 ? (
          <div className="flex h-full min-h-[64px] flex-col items-center justify-center gap-1 p-2 text-center text-xs text-text-muted">
            <FolderPlus className="size-4 opacity-60" aria-hidden="true" />
            <span>بدون قطعه · از فهرست پایین یا کتابخانه اضافه کن</span>
          </div>
        ) : (
          memberSegments.map((seg) => {
            const isOn = Boolean(seg.pin && pinsState[seg.pin]);

            return (
              <div
                key={seg.id}
                className="flex items-center justify-between gap-1.5 rounded-md border border-border-color/60 bg-card-bg-solid px-2 py-1"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  {React.createElement(getSegmentIcon(seg.icon), {
                    className: `size-3.5 shrink-0 ${isOn ? "text-accent3" : "text-text-muted"}`,
                    "aria-hidden": true,
                  })}
                  <span className="truncate text-xs font-semibold text-text-primary">
                    {seg.title}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {!isReadOnlyInputSegment(seg) && (
                    <button
                      type="button"
                      onClick={() => onTogglePin(seg.pin)}
                      aria-label={isOn ? `خاموش کردن ${seg.title}` : `روشن کردن ${seg.title}`}
                      className={`cursor-pointer rounded px-1.5 py-0.5 text-xs font-bold transition-colors ${
                        isOn ? "bg-accent3 text-accent3-foreground" : "bg-secondary text-text-muted"
                      }`}
                    >
                      {isOn ? "روشن" : "خاموش"}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onRemoveSegment(seg.id)}
                    aria-label={`حذف ${seg.title} از گروه`}
                    className="relative inline-flex size-4 cursor-pointer items-center justify-center rounded text-text-muted after:absolute after:-inset-2.5 after:content-[''] hover:bg-destructive-soft hover:text-destructive"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add Segment Picker + Evaluation / Action Selectors */}
      <div className="shrink-0 space-y-1.5">
        {availableSegments.length > 0 && (
          <Select
            size="xs"
            aria-label="افزودن قطعه به زیرمدار گروه"
            value=""
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => {
              if (e.target.value) onAddSegment(e.target.value);
            }}
            className="border-dashed border-accent3/50 text-xs font-semibold text-accent3"
          >
            <option value="">+ افزودن قطعه به این زیرمدار…</option>
            {availableSegments.map((seg) => (
              <option key={seg.id} value={seg.id}>
                {seg.title} (GPIO {seg.pin})
              </option>
            ))}
          </Select>
        )}

        <div className="grid grid-cols-1 gap-1.5 min-[340px]:grid-cols-2">
          <Select
            size="xs"
            aria-label="شرط خروجی گروه"
            value={node.groupEvalMode ?? "any_on"}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => {
              // SAFETY: options are strictly WorkflowGroupEvalMode
              const val = e.target.value as WorkflowGroupEvalMode;
              onUpdateNode(node.id, { groupEvalMode: val });
            }}
            className="h-6 rounded-md px-1.5 text-xs font-medium text-text-secondary"
          >
            <option value="any_on">شرط: حداقل یکی روشن (OR)</option>
            <option value="all_on">شرط: همه روشن (AND)</option>
          </Select>

          <Select
            size="xs"
            aria-label="فرمان ورودی گروه"
            value={node.actionMode ?? "turn_on"}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => {
              // SAFETY: options are strictly WorkflowActionMode
              const val = e.target.value as WorkflowActionMode;
              onUpdateNode(node.id, { actionMode: val });
            }}
            className="h-6 rounded-md px-1.5 text-xs font-medium text-text-secondary"
          >
            <option value="turn_on">فرمان: روشن کردن همه</option>
            <option value="turn_off">فرمان: خاموش کردن همه</option>
            <option value="condition_only">بدون فرمان (فقط شرط)</option>
          </Select>
        </div>
      </div>
    </div>
  );
}

export interface LogicNodeBodyProps {
  kind: "logic_and" | "logic_or" | "logic_not";
  incomingCount: number;
  inputCount: number;
  minInputCount: number;
  outputSignal: boolean;
  onChangeInputCount: (delta: number) => void;
}

export function TimeWindowNodeBody({
  node,
  onUpdateNode,
}: Pick<SegmentNodeBodyProps, "node" | "onUpdateNode">) {
  const window = node.timeWindow;
  if (!window) return null;
  const days = Array.isArray(window.days) ? window.days : [];
  return (
    <div dir="rtl" className="min-h-0 space-y-1.5 overflow-y-auto text-xs text-text-secondary">
      <div className="grid grid-cols-2 gap-1">
        {(["startTime", "endTime"] as const).map((field) => (
          <TimeInput
            key={field}
            size="xs"
            aria-label={field === "startTime" ? "شروع بازه" : "پایان بازه"}
            value={window[field]}
            onPointerDown={(event) => event.stopPropagation()}
            onChange={(value) =>
              onUpdateNode(node.id, { timeWindow: { ...window, [field]: value } })
            }
          />
        ))}
      </div>
      <Select
        size="xs"
        aria-label="نوع بازهٔ زمانی"
        value={window.mode}
        onPointerDown={(event) => event.stopPropagation()}
        onChange={(event) => {
          const mode = event.target.value;
          if (mode === "inside" || mode === "outside")
            onUpdateNode(node.id, { timeWindow: { ...window, mode } });
        }}
      >
        <option value="inside">داخل بازه</option>
        <option value="outside">خارج از بازه</option>
      </Select>
      <input
        dir="ltr"
        aria-label="منطقهٔ زمانی"
        value={window.timeZone}
        onPointerDown={(event) => event.stopPropagation()}
        onChange={(event) =>
          onUpdateNode(node.id, { timeWindow: { ...window, timeZone: event.target.value } })
        }
        className="w-full rounded-md border border-border-color bg-bg-main px-2 py-1"
      />
      <div className="grid grid-cols-7 gap-0.5">
        {WEEKDAYS_PERSIAN.map(({ day, label }) => (
          <button
            key={day}
            type="button"
            aria-label={["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنج‌شنبه", "جمعه", "شنبه"][day]}
            aria-pressed={days.length === 0 || days.includes(day)}
            onClick={() => {
              const current = days.length ? days : [0, 1, 2, 3, 4, 5, 6];
              const next = current.includes(day)
                ? current.filter((value) => value !== day)
                : [...current, day];
              if (next.length) onUpdateNode(node.id, { timeWindow: { ...window, days: next } });
            }}
            className="min-h-7 rounded border border-border-color aria-pressed:bg-accent3 aria-pressed:text-accent3-foreground"
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function LogicNodeBody({
  kind,
  incomingCount,
  inputCount,
  minInputCount,
  outputSignal,
  onChangeInputCount,
}: LogicNodeBodyProps) {
  return (
    <div className="flex flex-1 flex-col justify-between gap-1.5">
      <WorkflowCanvasGateDiagram
        kind={kind}
        incomingCount={incomingCount}
        inputCount={inputCount}
        outputSignal={outputSignal}
      />

      <div className="flex items-center justify-between gap-2 text-xs text-text-muted">
        <span className="font-semibold text-text-secondary">تعداد ورودی</span>

        <div
          dir="ltr"
          className="flex items-center gap-1 rounded-lg border border-border-color bg-bg-main px-1.5 py-0.5"
        >
          <button
            type="button"
            disabled={inputCount <= minInputCount}
            onClick={() => onChangeInputCount(-1)}
            aria-label="کاهش تعداد ورودی گیت"
            className="inline-flex size-4.5 cursor-pointer items-center justify-center rounded text-text-muted transition-colors hover:bg-secondary hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-35"
          >
            <Minus className="size-3" />
          </button>

          <span className="min-w-[18px] text-center font-mono text-xs font-bold tabular-nums text-text-primary">
            {inputCount}
          </span>

          <button
            type="button"
            disabled={inputCount >= 8}
            onClick={() => onChangeInputCount(1)}
            aria-label="افزایش تعداد ورودی گیت"
            className="inline-flex size-4.5 cursor-pointer items-center justify-center rounded text-text-muted transition-colors hover:bg-secondary hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-35"
          >
            <Plus className="size-3" />
          </button>
        </div>
      </div>
    </div>
  );
}

export interface TimerNodeBodyProps {
  node: WorkflowNode;
  timerCountdown: number | null;
  onUpdateNode: (nodeId: string, patch: Partial<WorkflowNode>) => void;
}

export function TimerNodeBody({ node, timerCountdown, onUpdateNode }: TimerNodeBodyProps) {
  const seconds = node.timerSeconds ?? 5;
  const mode = node.timerMode ?? "delay";

  return (
    <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-xs text-text-muted">زمان تأخیر (ثانیه):</span>
        <input
          type="number"
          min={1}
          max={3600}
          value={seconds}
          onChange={(e) => {
            const val = Math.max(1, Math.min(3600, Number(e.target.value) || 1));
            onUpdateNode(node.id, { timerSeconds: val });
          }}
          dir="ltr"
          aria-label="مدت زمان تایمر به ثانیه"
          className="h-7 w-20 max-w-full rounded-lg border border-border-color bg-bg-main px-2 text-center font-mono text-xs font-bold tabular-nums text-text-primary outline-none focus:border-accent3"
        />
      </div>

      <div className="grid grid-cols-2 gap-1 min-[320px]:grid-cols-4" dir="ltr">
        {[5, 10, 30, 60].map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => onUpdateNode(node.id, { timerSeconds: preset })}
            className={`h-6 min-w-0 cursor-pointer rounded-md border text-xs font-bold tabular-nums transition-colors ${
              seconds === preset
                ? "border-accent3 bg-accent3-transparent text-accent3"
                : "border-border-color bg-bg-main text-text-muted hover:text-text-primary"
            }`}
          >
            {preset}s
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between gap-1.5">
        <Select
          size="xs"
          aria-label="حالت عملکرد تایمر"
          value={mode}
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => {
            // SAFETY: options are strictly WorkflowTimerMode
            const val = e.target.value as WorkflowTimerMode;
            onUpdateNode(node.id, { timerMode: val });
          }}
          wrapperClassName="min-w-0 flex-1"
          className="text-xs font-semibold"
        >
          <option value="delay">تأخیر در وصل</option>
          <option value="hold">نگه‌دارنده پالس</option>
        </Select>

        {timerCountdown !== null && (
          <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-success">
            {timerCountdown}s
          </span>
        )}
      </div>
    </div>
  );
}

export interface ScheduleNodeBodyProps {
  node: WorkflowNode;
  onUpdateNode: (nodeId: string, patch: Partial<WorkflowNode>) => void;
}

export function ScheduleNodeBody({ node, onUpdateNode }: ScheduleNodeBodyProps) {
  const days = node.scheduleDays ?? [];

  const toggleDay = (dayVal: number) => {
    const exists = days.includes(dayVal);
    const next: number[] = [];

    if (exists) {
      for (const d of days) {
        if (d !== dayVal) next.push(d);
      }
    } else {
      next.push(...days, dayVal);
    }

    onUpdateNode(node.id, { scheduleDays: next });
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-xs text-text-muted">ساعت ارسال پالس:</span>
        <TimeInput
          size="xs"
          value={node.scheduleTime ?? "08:00"}
          onChange={(nextTime) => onUpdateNode(node.id, { scheduleTime: nextTime })}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label="ساعت اجرای زمان‌بندی"
          wrapperClassName="w-full max-w-full min-[340px]:w-28"
        />
      </div>

      <div className="grid min-w-0 grid-cols-7 gap-0.5 min-[340px]:gap-1">
        {WEEKDAYS_PERSIAN.map((item) => {
          const isOn = days.includes(item.day);

          return (
            <button
              key={item.day}
              type="button"
              aria-pressed={isOn}
              onClick={() => toggleDay(item.day)}
              className={`h-6 min-w-0 cursor-pointer rounded-md border px-0 text-xs font-bold transition-colors ${
                isOn
                  ? "border-accent3 bg-accent3 text-accent3-foreground"
                  : "border-border-color bg-bg-main text-text-muted"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
