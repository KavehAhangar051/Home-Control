"use client";

import { useEffect, useId, useState } from "react";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import {
  ArrowRight,
  ClockIcon,
  Plus,
  RefreshCw,
  ShieldCheck,
} from "@/components/ui/dashboard-direct-icons";
import { DeleteButton } from "@/components/ui/delete-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { Segment, SegmentRule } from "@/features/iot";
import {
  analogInputDisplayToRawValue,
  analogInputRawToDisplayValue,
  clampAdcResolution,
  clampAdcValue,
  DEFAULT_HOLD_REPEAT_INTERVAL_MS,
  defaultDeviceSyncGateway,
  getAdcMaxValue,
  getAnalogInputDisplayRange,
  getMaxAnalogHysteresis,
  isAnalogInputSegment,
  isHoldRepeatTrigger,
  MAX_HOLD_REPEAT_INTERVAL_MS,
  MIN_HOLD_REPEAT_INTERVAL_MS,
  normalizeAnalogInputInterpretation,
  RULE_TRIGGER_DOUBLE_CLICK,
} from "@/features/iot";
import { AnalogRangeBarSlider } from "./AnalogRangeBarSlider";
import { summarizeSegmentRule } from "./conditionCircuitModel";
import type {
  ConditionFlowGraph,
  ConditionPaletteDragPayload,
  FlowAnalogRangeData,
  FlowDigitalStateData,
  FlowNode,
} from "./conditionFlowGraph";
import { getConditionComponentLabel } from "./conditionSegmentFilters";

const GAUGE_TONES = ["accent", "success", "warning", "danger", "neutral"] as const;

export function BackToInputHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-border-color/60 pb-2">
      <span className="truncate text-xs font-bold text-text-primary">{title}</span>
      <button
        type="button"
        onClick={onBack}
        className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-xs font-semibold text-accent3 hover:underline"
      >
        <ArrowRight className="size-3" aria-hidden="true" />
        <span>نمای ورودی</span>
      </button>
    </div>
  );
}

interface DigitalStateInspectorPanelProps {
  node: FlowNode;
  flowGraph: ConditionFlowGraph;
  isSensor: boolean;
  onBack: () => void;
  onUpdateNodeData: (nodeId: string, updater: (node: FlowNode) => FlowNode["data"]) => void;
  onDeleteNode: (nodeId: string) => void;
}

export function DigitalStateInspectorPanel({
  node,
  flowGraph,
  isSensor,
  onBack,
  onUpdateNodeData,
  onDeleteNode,
}: DigitalStateInspectorPanelProps) {
  const baseId = useId();
  // SAFETY: Caller only mounts this panel when `node.kind === "digital_state"`.
  const ds = node.data as FlowDigitalStateData;
  const isRepeatHold = !isSensor && isHoldRepeatTrigger(ds.reqHold);
  const outgoingEdges = flowGraph.edges.filter((e) => e.sourceNodeId === node.id);

  const digitalRepeatMs = Math.max(
    MIN_HOLD_REPEAT_INTERVAL_MS,
    Math.abs(ds.reqHold) || DEFAULT_HOLD_REPEAT_INTERVAL_MS,
  );

  const [repeatDraft, setRepeatDraft] = useState(String(digitalRepeatMs));

  useEffect(() => {
    setRepeatDraft(String(digitalRepeatMs));
  }, [digitalRepeatMs]);

  let selectValue: number | string = ds.reqHold;

  if (isSensor) selectValue = 0;
  else if (isRepeatHold) selectValue = "repeat";

  return (
    <div className="space-y-3">
      <BackToInputHeader title="تنظیمات گره حالت محرک" onBack={onBack} />

      <div className="space-y-1.5">
        <Label
          htmlFor={`${baseId}-ds-pattern`}
          className="text-xs font-semibold text-text-secondary"
        >
          الگوی فشردن یا تحریک
        </Label>
        <Select
          id={`${baseId}-ds-pattern`}
          disabled={isSensor}
          value={selectValue}
          onChange={(e) => {
            if (e.target.value === "repeat") {
              onUpdateNodeData(node.id, () => ({
                reqHold: isRepeatHold ? ds.reqHold : -DEFAULT_HOLD_REPEAT_INTERVAL_MS,
              }));

              return;
            }

            const parsed = Number.parseInt(e.target.value, 10);

            onUpdateNodeData(node.id, () => ({
              reqHold: Number.isFinite(parsed) ? parsed : 0,
            }));
          }}
          className="min-h-10 bg-bg-primary text-xs font-semibold"
        >
          {isSensor ? (
            <option value={0}>تغییر وضعیت فوری سنسور</option>
          ) : (
            <>
              <option value={0}>یک‌بار فشردن (لحظه‌ای)</option>
              <option value={RULE_TRIGGER_DOUBLE_CLICK}>دو کلیک سریع</option>
              <option value={3}>نگه‌داشتن به‌مدت 3 ثانیه</option>
              <option value={5}>نگه‌داشتن به‌مدت 5 ثانیه</option>
              <option value={10}>نگه‌داشتن به‌مدت 10 ثانیه</option>
              <option value="repeat">تکرار پیوسته حین نگه‌داشتن (ms)</option>
            </>
          )}
        </Select>
      </div>

      {isRepeatHold && (
        <div className="space-y-1">
          <Label htmlFor={`${baseId}-ds-rpt`} className="text-xs font-semibold text-text-secondary">
            بازه تکرار (میلی‌ثانیه)
          </Label>
          <Input
            id={`${baseId}-ds-rpt`}
            type="number"
            dir="ltr"
            min={MIN_HOLD_REPEAT_INTERVAL_MS}
            max={MAX_HOLD_REPEAT_INTERVAL_MS}
            step={50}
            value={repeatDraft}
            onChange={(e) => {
              const raw = e.target.value;
              setRepeatDraft(raw);

              const parsed = Number.parseInt(raw, 10);

              if (
                Number.isFinite(parsed) &&
                parsed >= MIN_HOLD_REPEAT_INTERVAL_MS &&
                parsed <= MAX_HOLD_REPEAT_INTERVAL_MS
              ) {
                onUpdateNodeData(node.id, () => ({ reqHold: -parsed }));
              }
            }}
            onBlur={() => {
              const parsed = Number.parseInt(repeatDraft, 10);

              const clamped = Number.isFinite(parsed)
                ? Math.min(
                    MAX_HOLD_REPEAT_INTERVAL_MS,
                    Math.max(MIN_HOLD_REPEAT_INTERVAL_MS, parsed),
                  )
                : DEFAULT_HOLD_REPEAT_INTERVAL_MS;

              setRepeatDraft(String(clamped));
              onUpdateNodeData(node.id, () => ({ reqHold: -clamped }));
            }}
            className="min-h-10 bg-bg-primary font-mono text-xs tabular-nums"
          />
        </div>
      )}

      <div className="rounded-lg border border-border-color/70 bg-bg-primary/50 p-2.5 text-xs text-text-secondary">
        خروجی متصل‌شده: <strong className="text-text-primary">{outgoingEdges.length}</strong> گره
      </div>

      <DeleteButton
        size="sm"
        resetAfter={0}
        onConfirm={() => onDeleteNode(node.id)}
        label="حذف این گره حالت"
      />
    </div>
  );
}

interface AnalogRangeInspectorPanelProps {
  node: FlowNode;
  segment: Segment;
  pinsPwmResolution: Record<string, number>;
  liveAnalogValue: number | undefined;
  reduceMotion: boolean;
  onBack: () => void;
  onUpdateNodeData: (nodeId: string, updater: (node: FlowNode) => FlowNode["data"]) => void;
  onDeleteNode: (nodeId: string) => void;
}

export function AnalogRangeInspectorPanel({
  node,
  segment,
  pinsPwmResolution,
  liveAnalogValue,
  reduceMotion,
  onBack,
  onUpdateNodeData,
  onDeleteNode,
}: AnalogRangeInspectorPanelProps) {
  const baseId = useId();
  // SAFETY: Caller only mounts this panel when `node.kind === "analog_range"`.
  const range = node.data as FlowAnalogRangeData;
  const resolution = clampAdcResolution(pinsPwmResolution[segment.pin] ?? segment.adcResolution);
  const maxAdcValue = getAdcMaxValue(resolution);
  const liveRaw = clampAdcValue(liveAnalogValue ?? segment.analogValue ?? 0, resolution);

  const interpretation = normalizeAnalogInputInterpretation(
    segment.analogInterpretation,
    segment.analogInputSource ?? "sensor",
    resolution,
  );

  const displayRange = getAnalogInputDisplayRange(interpretation, resolution);
  const toDisplay = (raw: number) => analogInputRawToDisplayValue(raw, interpretation, resolution);
  const toRaw = (disp: number) => analogInputDisplayToRawValue(disp, interpretation, resolution);
  const displayLiveValue = toDisplay(liveRaw);
  const displayDirection = toDisplay(maxAdcValue) >= toDisplay(0) ? 1 : -1;
  const maxRawHysteresis = getMaxAnalogHysteresis(resolution);

  const maxHysteresisDisplay = Math.abs(
    toDisplay(clampAdcValue(displayDirection * maxRawHysteresis, resolution)) - toDisplay(0),
  );

  const d1 = toDisplay(range.minValue);
  const d2 = toDisplay(range.maxValue);
  const dispMin = Math.min(d1, d2);
  const dispMax = Math.max(d1, d2);

  const dispHyst = Math.abs(
    toDisplay(clampAdcValue(range.minValue + displayDirection * range.hysteresis, resolution)) - d1,
  );

  const updateRange = (updates: Partial<FlowAnalogRangeData>) => {
    onUpdateNodeData(node.id, (prev) => {
      // SAFETY: `node.kind === "analog_range"` keeps `prev.data` as `FlowAnalogRangeData`.
      const cur = prev.data as FlowAnalogRangeData;

      const touchesThreshold =
        updates.minValue !== undefined ||
        updates.maxValue !== undefined ||
        updates.hysteresis !== undefined;

      if (!touchesThreshold) {
        return { ...cur, ...updates };
      }

      const cd1 = toDisplay(cur.minValue);
      const cd2 = toDisplay(cur.maxValue);
      const curDispMin = Math.min(cd1, cd2);
      const curDispMax = Math.max(cd1, cd2);

      const curDispHyst = Math.abs(
        toDisplay(clampAdcValue(cur.minValue + displayDirection * cur.hysteresis, resolution)) -
          cd1,
      );

      const nextDispMin = updates.minValue ?? curDispMin;
      const nextDispMax = updates.maxValue ?? curDispMax;
      const nextDispHyst = updates.hysteresis ?? curDispHyst;
      const rawA = toRaw(nextDispMin);
      const rawB = toRaw(nextDispMax);

      return {
        ...cur,
        ...updates,
        minValue: Math.min(rawA, rawB),
        maxValue: Math.max(rawA, rawB),
        hysteresis: Math.abs(toRaw(nextDispMin + nextDispHyst) - rawA),
      };
    });
  };

  return (
    <div className="space-y-3">
      <BackToInputHeader title="تنظیمات بازه آستانه" onBack={onBack} />

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={range.enabled}
          onClick={() => updateRange({ enabled: !range.enabled })}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border-color bg-bg-primary px-2 py-1 text-xs font-semibold"
        >
          <span>{range.enabled ? "بازه فعال" : "بازه غیرفعال"}</span>
          <GrainToggleEffect
            value={range.enabled}
            size="xs"
            onColor="var(--accent3)"
            offColor="var(--bg-main)"
            reducedMotion={reduceMotion}
          />
        </button>
        <DeleteButton
          size="sm"
          resetAfter={0}
          onConfirm={() => onDeleteNode(node.id)}
          label="حذف این بازه"
        />
      </div>

      <AnalogRangeBarSlider
        compact
        domainMin={displayRange.min}
        domainMax={displayRange.max}
        minValue={dispMin}
        maxValue={dispMax}
        hysteresis={dispHyst}
        maxHysteresis={maxHysteresisDisplay}
        liveValue={displayLiveValue}
        unit={displayRange.unit}
        precision={displayRange.precision}
        tone={range.gaugeTone}
        ariaLabelPrefix="بازه آستانه"
        onRangeChange={(nextMin, nextMax) => updateRange({ minValue: nextMin, maxValue: nextMax })}
        onHysteresisChange={(hysteresis) => updateRange({ hysteresis })}
      />

      <div className="flex items-start justify-between gap-2 rounded-lg border border-border-color/70 bg-bg-primary/60 p-2">
        <div className="min-w-0 space-y-0.5">
          <span className="block text-xs font-semibold text-text-primary">
            شرط درون بازه در شروع / ریست
          </span>
          <p className="text-xs leading-relaxed text-text-muted">
            وقتی میکرو روشن یا ریست می‌شود و مقدار از قبل درون بازه است، عملیات ورود اجرا شود.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={range.triggerOnBoot === true}
          aria-label="شرط درون بازه در شروع و ریست"
          onClick={() => updateRange({ triggerOnBoot: !(range.triggerOnBoot === true) })}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-semibold transition-colors ${
            range.triggerOnBoot === true
              ? "border-success/50 bg-success/15 text-success"
              : "border-border-color bg-bg-main text-text-muted"
          }`}
        >
          <span>{range.triggerOnBoot === true ? "فعال" : "خاموش"}</span>
          <GrainToggleEffect
            value={range.triggerOnBoot === true}
            size="xs"
            onColor="var(--success)"
            offColor="var(--bg-main)"
            reducedMotion={reduceMotion}
          />
        </button>
      </div>

      <div className="space-y-1">
        <Label htmlFor={`${baseId}-tone`} className="text-xs text-text-secondary">
          رنگ گیج هنگام ورود به بازه
        </Label>
        <Select
          id={`${baseId}-tone`}
          value={range.gaugeTone}
          onChange={(e) => {
            const gaugeTone = GAUGE_TONES.find((t) => t === e.target.value);

            if (gaugeTone) updateRange({ gaugeTone });
          }}
          className="h-9 bg-bg-primary text-xs"
        >
          <option value="accent">رنگ اصلی</option>
          <option value="success">سبز — عادی</option>
          <option value="warning">زرد — هشدار</option>
          <option value="danger">قرمز — خطر</option>
          <option value="neutral">خنثی</option>
        </Select>
      </div>
    </div>
  );
}

interface OverviewInspectorPanelProps {
  segment: Segment;
  rule: SegmentRule;
  flowGraph: ConditionFlowGraph;
  outputSegments: Segment[];
  pinsPwmResolution: Record<string, number>;
  liveAnalogValue: number | undefined;
  onAddFlowNode: (payload: ConditionPaletteDragPayload) => void;
}

export function OverviewInspectorPanel({
  segment,
  rule,
  flowGraph,
  outputSegments,
  pinsPwmResolution,
  liveAnalogValue,
  onAddFlowNode,
}: OverviewInspectorPanelProps) {
  const isAnalog = isAnalogInputSegment(segment);
  const summary = summarizeSegmentRule(segment, rule);
  const resolution = clampAdcResolution(pinsPwmResolution[segment.pin] ?? segment.adcResolution);
  const liveRaw = clampAdcValue(liveAnalogValue ?? segment.analogValue ?? 0, resolution);

  const interpretation = normalizeAnalogInputInterpretation(
    segment.analogInterpretation,
    segment.analogInputSource ?? "sensor",
    resolution,
  );

  const displayRange = getAnalogInputDisplayRange(interpretation, resolution);
  const displayLiveValue = analogInputRawToDisplayValue(liveRaw, interpretation, resolution);

  let rulesStatusLabel = "شرطی ثبت نشده";

  if (summary.hasRules) {
    rulesStatusLabel = isAnalog
      ? `${summary.rangeCount} بازه · ${summary.totalOutputs} خروجی`
      : `${summary.highCount} فعال · ${summary.lowCount} غیرفعال`;
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1 border-b border-border-color/60 pb-2.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="heading-subgroup text-text-primary">{segment.title}</h4>
          <span dir="ltr" className="font-mono text-xs tabular-nums text-text-muted">
            GPIO {segment.pin}
          </span>
        </div>
        <p className="text-xs text-text-secondary">
          {getConditionComponentLabel(segment)} ·{" "}
          {isAnalog ? `دقت ${resolution}-bit (${displayRange.unit})` : "ورودی دیجیتال (HIGH / LOW)"}
        </p>
      </div>

      {isAnalog && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-border-color bg-bg-primary/60 px-3 py-2">
          <div>
            <div className="text-xs text-text-muted">مقدار زنده سنسور</div>
            <div dir="ltr" className="font-mono text-sm font-bold tabular-nums text-text-primary">
              {displayRange.precision > 0
                ? displayLiveValue.toFixed(displayRange.precision)
                : Math.round(displayLiveValue)}{" "}
              {displayRange.unit}
            </div>
          </div>
          <button
            type="button"
            onClick={() => defaultDeviceSyncGateway.readAnalogInput(segment.pin)}
            className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md border border-border-color bg-card-bg-solid px-2.5 py-1 text-xs font-semibold text-text-secondary hover:border-accent3 hover:text-text-primary"
          >
            <RefreshCw className="size-3" aria-hidden="true" />
            <span>خواندن آنی</span>
          </button>
        </div>
      )}

      <div className="space-y-1.5 rounded-lg border border-border-color/70 bg-bg-primary/40 p-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-text-secondary">وضعیت قوانین:</span>
          <span className="font-bold text-text-primary">{rulesStatusLabel}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-text-secondary">تعداد گره‌های بوم:</span>
          <span className="font-mono font-bold tabular-nums text-text-primary">
            {flowGraph.nodes.length} گره · {flowGraph.edges.length} سیم
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-text-secondary">محل اجرا:</span>
          <span className="font-medium text-text-primary">
            {summary.requiresWorker ? "ESP32 + سرویس ابری Worker" : "کاملاً محلی روی ESP32"}
          </span>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="text-xs font-bold text-text-secondary">افزودن سریع گره روی بوم:</div>
        <div className="grid grid-cols-2 gap-1.5">
          {isAnalog ? (
            <button
              type="button"
              onClick={() => onAddFlowNode({ kind: "analog_range" })}
              className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-lg border border-success/50 bg-success/10 px-2 text-xs font-bold text-success hover:bg-success hover:text-white md:min-h-9"
            >
              <Plus className="size-3" aria-hidden="true" />
              <span>بازه آستانه</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onAddFlowNode({ kind: "digital_state", reqHold: 0 })}
              className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-lg border border-success/50 bg-success/10 px-2 text-xs font-bold text-success hover:bg-success hover:text-white md:min-h-9"
            >
              <Plus className="size-3" aria-hidden="true" />
              <span>حالت محرک</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onAddFlowNode({ kind: "timer", actionType: 1, delay: 3 })}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-lg border border-warning/50 bg-warning/10 px-2 text-xs font-bold text-warning hover:bg-warning hover:text-black md:min-h-9"
          >
            <ClockIcon className="size-3" aria-hidden="true" />
            <span>تایمر</span>
          </button>

          <button
            type="button"
            onClick={() => onAddFlowNode({ kind: "guard", conditionLogic: "and" })}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-lg border border-border-color bg-bg-primary px-2 text-xs font-semibold text-text-primary hover:border-accent3 md:min-h-9"
          >
            <ShieldCheck className="size-3" aria-hidden="true" />
            <span>شرط کمکی</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onAddFlowNode({
                kind: "output",
                actionKind: outputSegments.length > 0 ? "segment" : "http",
                targetPin: outputSegments[0]?.pin ?? "",
              })
            }
            className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-lg border border-accent3/50 bg-accent3/10 px-2 text-xs font-bold text-accent3 hover:bg-accent3 hover:text-accent3-foreground md:min-h-9"
          >
            <Plus className="size-3" aria-hidden="true" />
            <span>قطعه خروجی</span>
          </button>
        </div>

        <p className="text-xs leading-relaxed text-pretty text-text-muted">
          گره‌ها را روی بوم بکش و پورت خروجی هر گره را به ورودی گره بعد وصل کن. تغییر اشتباه را با
          Ctrl+Z برگردان.
        </p>
      </div>
    </div>
  );
}
