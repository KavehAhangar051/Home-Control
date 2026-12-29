"use client";

import { AnimatePresence, m } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Button } from "@/components/ui/button";
import {
  ArrowRight,
  ClockIcon,
  Plus,
  RefreshCw,
  Scissors,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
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
  clampAnalogValue,
  clampPwmResolution,
  DEFAULT_HOLD_REPEAT_INTERVAL_MS,
  defaultDeviceSyncGateway,
  getAdcMaxValue,
  getAnalogInputDisplayRange,
  getMaxAnalogHysteresis,
  hasExplicitAnalogTargetValue,
  isAnalogInputSegment,
  isAnalogOutputSegment,
  isDigitalSensorInput,
  isHoldRepeatTrigger,
  isLightingOutputSegment,
  isReadOnlyInputSegment,
  MAX_ANALOG_OUTPUT_VALUE,
  MAX_HOLD_REPEAT_INTERVAL_MS,
  MIN_HOLD_REPEAT_INTERVAL_MS,
  normalizeAnalogInputInterpretation,
  normalizeRuleEffectConfig,
  percentToAnalogDuty,
  RULE_TRIGGER_DOUBLE_CLICK,
  RuleEffectActionFields,
  RuleGuardConditionsEditor,
  useIoTStore,
} from "@/features/iot";
import { MacroAnalogActionFields } from "@/features/settings/components/macros-section/MacroAnalogActionFields";
import { MacroHttpActionFields } from "@/features/settings/components/macros-section/MacroHttpActionFields";
import { ANDROID_BACK_PRIORITY } from "@/lib/capacitor/androidBackNavigation";
import { useAndroidBackHandler } from "@/lib/capacitor/useAndroidBackButton";
import { DURATION, EASE_DRAWER, EASE_OUT, EXIT_DURATION } from "@/lib/ease";
import { PresenceGate } from "@/lib/presence-gate";
import { AnalogRangeBarSlider } from "./AnalogRangeBarSlider";
import { ConditionSegment } from "./ConditionSegment";
import { summarizeSegmentRule } from "./conditionCircuitModel";
import {
  type ConditionFlowGraph,
  type ConditionPaletteDragPayload,
  describeFlowNodeCard,
  type FlowAnalogRangeData,
  type FlowDigitalStateData,
  type FlowGuardData,
  type FlowNode,
  type FlowOutputData,
  type FlowSelection,
  type FlowTimerData,
} from "./conditionFlowGraph";
import { getConditionComponentLabel } from "./conditionSegmentFilters";

const GAUGE_TONES = ["accent", "success", "warning", "danger", "neutral"] as const;
const TIMER_PRESETS = [1, 3, 5, 10, 30] as const;

interface ConditionBlockInspectorProps {
  isOpen?: boolean;
  embedded?: boolean;
  /** Narrow panels get a bottom sheet instead of a side drawer. */
  sheetMode?: boolean;
  onClose?: () => void;
  segment: Segment;
  rule: SegmentRule;
  flowGraph: ConditionFlowGraph;
  selection: FlowSelection;
  isDirty: boolean;
  onSelect: (next: FlowSelection) => void;
  onUpdateNodeData: (nodeId: string, updater: (node: FlowNode) => FlowNode["data"]) => void;
  onDeleteNode: (nodeId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
  onAddFlowNode: (payload: ConditionPaletteDragPayload) => void;
  onUpdateRule: (patch: Partial<SegmentRule>) => void;
  saving?: boolean;
  onSaveSegment: () => void;
  onDiscardSegment: () => void;
}

function BackToInputHeader({ title, onBack }: { title: string; onBack: () => void }) {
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

export function ConditionBlockInspector({
  isOpen = true,
  embedded = true,
  sheetMode = false,
  onClose,
  segment,
  rule,
  flowGraph,
  selection,
  isDirty,
  onSelect,
  onUpdateNodeData,
  onDeleteNode,
  onDeleteEdge,
  onAddFlowNode,
  onUpdateRule,
  saving = false,
  onSaveSegment,
  onDiscardSegment,
}: ConditionBlockInspectorProps) {
  const baseId = useId();
  const [showRuleFields, setShowRuleFields] = useState(false);
  const reduceMotion = useDashboardReducedMotion();
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const shouldAnimateMotion = animationsEnabled && !reduceMotion;
  const segments = useIoTStore((s) => s.segments);
  const pinsPwmResolution = useIoTStore((s) => s.pinsPwmResolution);
  const liveAnalogValue = useIoTStore((s) => s.pinsAnalogValue[segment.pin]);

  useAndroidBackHandler(
    ANDROID_BACK_PRIORITY.DRAWER,
    !embedded && isOpen && Boolean(onClose),
    () => {
      onClose?.();
      return true;
    },
  );

  const isAnalog = isAnalogInputSegment(segment);
  const isSensor = !isAnalog && isDigitalSensorInput(segment.type, segment.digitalInputSource);
  const summary = summarizeSegmentRule(segment, rule);

  const outputSegments = segments.filter(
    (s) =>
      s.type !== "placeholder" &&
      !isReadOnlyInputSegment(s) &&
      s.pin.trim().length > 0 &&
      s.pin.trim() !== segment.pin.trim(),
  );

  const selectedNode =
    selection.kind === "node" ? flowGraph.nodes.find((n) => n.id === selection.nodeId) : undefined;
  const selectedEdge =
    selection.kind === "edge" ? flowGraph.edges.find((e) => e.id === selection.edgeId) : undefined;

  const digitalRepeatMs =
    selectedNode?.kind === "digital_state"
      ? Math.max(
          MIN_HOLD_REPEAT_INTERVAL_MS,
          Math.abs((selectedNode.data as FlowDigitalStateData).reqHold) ||
            DEFAULT_HOLD_REPEAT_INTERVAL_MS,
        )
      : DEFAULT_HOLD_REPEAT_INTERVAL_MS;
  const [repeatDraft, setRepeatDraft] = useState(String(digitalRepeatMs));
  useEffect(() => {
    setRepeatDraft(String(digitalRepeatMs));
  }, [digitalRepeatMs]);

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

  const handleBackToInput = () => onSelect({ kind: "node", nodeId: "input-root" });

  const renderInspectorBody = () => {
    if (selectedEdge) {
      const srcNode = flowGraph.nodes.find((n) => n.id === selectedEdge.sourceNodeId);
      const dstNode = flowGraph.nodes.find((n) => n.id === selectedEdge.targetNodeId);
      const srcDesc = srcNode
        ? describeFlowNodeCard(srcNode, segment, segments, pinsPwmResolution)
        : null;
      const dstDesc = dstNode
        ? describeFlowNodeCard(dstNode, segment, segments, pinsPwmResolution)
        : null;

      return (
        <div className="space-y-3">
          <BackToInputHeader title="اتصال سیم (Wire)" onBack={handleBackToInput} />

          <div className="space-y-2 rounded-xl border border-border-color bg-bg-primary/60 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-text-muted">مبدأ:</span>
              <span className="font-bold text-text-primary">
                {srcDesc?.title ?? selectedEdge.sourceNodeId}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-text-muted">پورت خروجی:</span>
              <span dir="ltr" className="font-mono font-bold text-accent3">
                {selectedEdge.sourcePortId}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-text-muted">مقصد:</span>
              <span className="font-bold text-text-primary">
                {dstDesc?.title ?? selectedEdge.targetNodeId}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onDeleteEdge(selectedEdge.id)}
            className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-destructive/50 bg-destructive-soft px-3 py-2 text-xs font-bold text-destructive hover:bg-destructive hover:text-destructive-foreground"
          >
            <Scissors className="size-3.5" aria-hidden="true" />
            <span>قطع این سیم (Delete)</span>
          </button>
        </div>
      );
    }

    if (selectedNode?.kind === "digital_state") {
      const ds = selectedNode.data as FlowDigitalStateData;
      const isRepeatHold = !isSensor && isHoldRepeatTrigger(ds.reqHold);
      const outgoingEdges = flowGraph.edges.filter((e) => e.sourceNodeId === selectedNode.id);

      return (
        <div className="space-y-3">
          <BackToInputHeader title="تنظیمات گره حالت محرک" onBack={handleBackToInput} />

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
              value={isSensor ? 0 : isRepeatHold ? "repeat" : ds.reqHold}
              onChange={(e) => {
                if (e.target.value === "repeat") {
                  onUpdateNodeData(selectedNode.id, () => ({
                    reqHold: isRepeatHold ? ds.reqHold : -DEFAULT_HOLD_REPEAT_INTERVAL_MS,
                  }));
                  return;
                }
                const parsed = Number.parseInt(e.target.value, 10);
                onUpdateNodeData(selectedNode.id, () => ({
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
              <Label
                htmlFor={`${baseId}-ds-rpt`}
                className="text-xs font-semibold text-text-secondary"
              >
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
                    onUpdateNodeData(selectedNode.id, () => ({ reqHold: -parsed }));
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
                  onUpdateNodeData(selectedNode.id, () => ({ reqHold: -clamped }));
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
            onConfirm={() => onDeleteNode(selectedNode.id)}
            label="حذف این گره حالت"
          />
        </div>
      );
    }

    if (selectedNode?.kind === "analog_range") {
      const range = selectedNode.data as FlowAnalogRangeData;
      const d1 = toDisplay(range.minValue);
      const d2 = toDisplay(range.maxValue);
      const dispMin = Math.min(d1, d2);
      const dispMax = Math.max(d1, d2);
      const dispHyst = Math.abs(
        toDisplay(clampAdcValue(range.minValue + displayDirection * range.hysteresis, resolution)) -
          d1,
      );

      const updateRange = (updates: Partial<FlowAnalogRangeData>) => {
        onUpdateNodeData(selectedNode.id, (prev) => {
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
          <BackToInputHeader title="تنظیمات بازه آستانه" onBack={handleBackToInput} />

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
              onConfirm={() => onDeleteNode(selectedNode.id)}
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
            onRangeChange={(nextMin, nextMax) =>
              updateRange({ minValue: nextMin, maxValue: nextMax })
            }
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

    if (selectedNode?.kind === "timer") {
      const tm = selectedNode.data as FlowTimerData;
      return (
        <div className="space-y-3">
          <BackToInputHeader title="تنظیمات گره تایمر" onBack={handleBackToInput} />

          <div className="space-y-1.5">
            <Label
              htmlFor={`${baseId}-tm-mode`}
              className="text-xs font-semibold text-text-secondary"
            >
              حالت زمان‌بندی
            </Label>
            <Select
              id={`${baseId}-tm-mode`}
              value={tm.actionType}
              onChange={(e) => {
                const raw = Number.parseInt(e.target.value, 10);
                const nextType: 1 | 2 | 3 = raw === 2 ? 2 : raw === 3 ? 3 : 1;
                onUpdateNodeData(selectedNode.id, (prev) => {
                  const current = prev.data as FlowTimerData;
                  const { periodicIntervalSec: _prevInterval, ...base } = current;
                  return {
                    ...base,
                    actionType: nextType,
                    ...(nextType === 3
                      ? { periodicIntervalSec: Math.max(1, current.periodicIntervalSec || 1) }
                      : {}),
                    delay:
                      nextType === 3
                        ? Math.max(current.periodicIntervalSec || 1, current.delay || 10)
                        : Math.min(60, Math.max(1, current.delay || 1)),
                  };
                });
              }}
              className="min-h-10 bg-bg-primary text-xs font-semibold"
            >
              <option value={1}>تأخیر پیش از اجرا (T·ON)</option>
              <option value={2}>اجرای زمان‌دار و بازگشت (T·PULSE)</option>
              <option value={3}>تایمر دوره‌ای روی میکرو (T·LOOP)</option>
            </Select>
          </div>

          {tm.actionType === 3 && (
            <div className="space-y-1.5">
              <Label
                htmlFor={`${baseId}-tm-interval`}
                className="text-xs font-semibold text-text-secondary"
              >
                فاصله هر اجرا (ثانیه)
              </Label>
              <Input
                id={`${baseId}-tm-interval`}
                type="number"
                dir="ltr"
                min={1}
                max={3600}
                value={Math.max(1, tm.periodicIntervalSec || 1)}
                onChange={(e) => {
                  const parsed = Number.parseInt(e.target.value, 10);
                  const nextInterval = Number.isFinite(parsed)
                    ? Math.min(3600, Math.max(1, parsed))
                    : 1;
                  onUpdateNodeData(selectedNode.id, (prev) => {
                    const current = prev.data as FlowTimerData;
                    return {
                      ...current,
                      periodicIntervalSec: nextInterval,
                      delay: Math.min(3600, Math.max(nextInterval, current.delay || 10)),
                    };
                  });
                }}
                className="min-h-10 bg-bg-primary font-mono text-xs tabular-nums"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label
              htmlFor={`${baseId}-tm-sec`}
              className="text-xs font-semibold text-text-secondary"
            >
              {tm.actionType === 1
                ? "مدت تأخیر (ثانیه)"
                : tm.actionType === 3
                  ? "مدت کل تکرار (ثانیه)"
                  : "مدت اجرا (ثانیه)"}
            </Label>
            <Input
              id={`${baseId}-tm-sec`}
              type="number"
              dir="ltr"
              min={tm.actionType === 3 ? Math.max(1, tm.periodicIntervalSec || 1) : 1}
              max={tm.actionType === 3 ? 3600 : 60}
              value={tm.delay}
              onChange={(e) => {
                const parsed = Number.parseInt(e.target.value, 10);
                onUpdateNodeData(selectedNode.id, (prev) => {
                  const current = prev.data as FlowTimerData;
                  const minVal =
                    current.actionType === 3 ? Math.max(1, current.periodicIntervalSec || 1) : 1;
                  const maxVal = current.actionType === 3 ? 3600 : 60;
                  return {
                    ...current,
                    delay: Number.isFinite(parsed)
                      ? Math.min(maxVal, Math.max(minVal, parsed))
                      : minVal,
                  };
                });
              }}
              className="min-h-10 bg-bg-primary font-mono text-xs tabular-nums"
            />
            <div className="flex flex-wrap gap-1 pt-0.5">
              {TIMER_PRESETS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() =>
                    onUpdateNodeData(selectedNode.id, (prev) => ({
                      ...(prev.data as FlowTimerData),
                      delay: sec,
                    }))
                  }
                  className={`cursor-pointer rounded-md border px-2 py-1 font-mono text-xs font-bold ${
                    tm.delay === sec
                      ? "border-warning bg-warning text-black"
                      : "border-border-color bg-bg-primary text-text-secondary hover:border-warning"
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <DeleteButton
            size="sm"
            resetAfter={0}
            onConfirm={() => onDeleteNode(selectedNode.id)}
            label="حذف این تایمر"
          />
        </div>
      );
    }

    if (selectedNode?.kind === "guard") {
      const gd = selectedNode.data as FlowGuardData;
      return (
        <div className="space-y-3">
          <BackToInputHeader title="تنظیمات گره پیش‌شرط اجرا" onBack={handleBackToInput} />

          <RuleGuardConditionsEditor
            variant="inline"
            actionLabel="پیش‌شرط کمکی"
            conditions={gd.conditions}
            conditionLogic={gd.conditionLogic}
            segments={segments}
            excludeSourcePin={segment.pin}
            onChange={(conditions, conditionLogic) =>
              onUpdateNodeData(selectedNode.id, () => ({
                conditionLogic: conditionLogic ?? "and",
                conditions: conditions ?? [],
              }))
            }
          />

          <DeleteButton
            size="sm"
            resetAfter={0}
            onConfirm={() => onDeleteNode(selectedNode.id)}
            label="حذف این گره شرط کمکی"
          />
        </div>
      );
    }

    if (selectedNode?.kind === "output") {
      const out = selectedNode.data as FlowOutputData;
      const incomingEdge = flowGraph.edges.find((e) => e.targetNodeId === selectedNode.id);
      const isProportionalMode =
        Boolean(out.isProportional) || incomingEdge?.sourcePortId === "out-prop";

      const updateOut = (patch: { [K in keyof FlowOutputData]?: FlowOutputData[K] | undefined }) => {
        onUpdateNodeData(selectedNode.id, (prev) => ({
          ...(prev.data as FlowOutputData),
          ...patch,
        }) as FlowOutputData);
      };

      const normalizedPin = out.targetPin.trim();
      const matchedSegment = normalizedPin
        ? segments.find((s) => s.type !== "placeholder" && s.pin.trim() === normalizedPin)
        : undefined;
      const isLightingTarget = isLightingOutputSegment(matchedSegment);
      const isAnalogTarget =
        isAnalogOutputSegment(matchedSegment) ||
        hasExplicitAnalogTargetValue(out.targetValue) ||
        (out.analogMode !== undefined && out.analogMode !== "effect") ||
        (out.analogMode === "effect" && out.effectConfig?.effectType === "fade");
      const targetPwmResolution = clampPwmResolution(
        pinsPwmResolution[normalizedPin] ?? matchedSegment?.pwmResolution,
      );
      const pwmTargets = outputSegments.filter((s) => isAnalogOutputSegment(s));

      return (
        <div className="space-y-3">
          <BackToInputHeader title="تنظیمات قطعه مرجع و عملیات" onBack={handleBackToInput} />

          {isProportionalMode ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-accent3/35 bg-accent3/10 p-2.5 text-xs font-semibold text-accent3">
                نگاشت پیوسته تناسبی به خروجی دیمر / PWM
              </div>

              <div className="space-y-1">
                <Label
                  htmlFor={`${baseId}-prop-pin`}
                  className="text-xs font-semibold text-text-secondary"
                >
                  خروجی PWM هدف
                </Label>
                <Select
                  id={`${baseId}-prop-pin`}
                  value={normalizedPin}
                  onChange={(e) => updateOut({ targetPin: e.target.value, isProportional: true })}
                  className="min-h-10 bg-bg-primary text-xs"
                >
                  <option value="">انتخاب خروجی PWM…</option>
                  {pwmTargets.map((seg) => (
                    <option key={seg.id} value={seg.pin.trim()}>
                      {seg.title} — GPIO {seg.pin}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-2 min-[380px]:grid-cols-3">
                <div className="space-y-1">
                  <Label htmlFor={`${baseId}-pmin`} className="text-xs text-text-secondary">
                    شروع خروجی
                  </Label>
                  <Input
                    id={`${baseId}-pmin`}
                    type="number"
                    dir="ltr"
                    min={0}
                    max={out.propUnit === "raw" ? MAX_ANALOG_OUTPUT_VALUE : 100}
                    value={out.outMin ?? 0}
                    onChange={(e) => {
                      const v = Number.parseFloat(e.target.value);
                      if (Number.isFinite(v)) updateOut({ outMin: v });
                    }}
                    className="h-9 bg-bg-primary font-mono text-xs tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`${baseId}-pmax`} className="text-xs text-text-secondary">
                    پایان خروجی
                  </Label>
                  <Input
                    id={`${baseId}-pmax`}
                    type="number"
                    dir="ltr"
                    min={0}
                    max={out.propUnit === "raw" ? MAX_ANALOG_OUTPUT_VALUE : 100}
                    value={out.outMax ?? 100}
                    onChange={(e) => {
                      const v = Number.parseFloat(e.target.value);
                      if (Number.isFinite(v)) updateOut({ outMax: v });
                    }}
                    className="h-9 bg-bg-primary font-mono text-xs tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`${baseId}-punit`} className="text-xs text-text-secondary">
                    واحد
                  </Label>
                  <Select
                    id={`${baseId}-punit`}
                    value={out.propUnit ?? "percent"}
                    onChange={(e) =>
                      updateOut({ propUnit: e.target.value === "raw" ? "raw" : "percent" })
                    }
                    className="h-9 bg-bg-primary text-xs"
                  >
                    <option value="percent">درصد (٪)</option>
                    <option value="raw">مقدار خام</option>
                  </Select>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label
                  htmlFor={`${baseId}-out-kind`}
                  className="text-xs font-semibold text-text-secondary"
                >
                  نوع عملیات خروجی
                </Label>
                <Select
                  id={`${baseId}-out-kind`}
                  value={out.actionKind}
                  onChange={(e) => {
                    const nextKind = e.target.value;

                    if (nextKind === "http") {
                      updateOut({
                        actionKind: "http",
                        targetPin: "",
                        actionOn: false,
                        analogMode: undefined,
                        targetValue: undefined,
                        effectConfig: undefined,
                        httpRequest: out.httpRequest ?? { method: "GET", url: "" },
                        notifyMessage: undefined,
                        notifyTone: undefined,
                      });
                    } else if (nextKind === "notify") {
                      updateOut({
                        actionKind: "notify",
                        targetPin: "",
                        actionOn: false,
                        analogMode: undefined,
                        targetValue: undefined,
                        effectConfig: undefined,
                        httpRequest: undefined,
                        notifyMessage: out.notifyMessage ?? "",
                        notifyTone: out.notifyTone ?? "info",
                      });
                    } else {
                      updateOut({
                        actionKind: "segment",
                        targetPin: outputSegments[0]?.pin.trim() ?? "",
                        actionOn: true,
                        notifyMessage: undefined,
                        notifyTone: undefined,
                      });
                    }
                  }}
                  className="min-h-10 bg-bg-primary text-xs font-semibold"
                >
                  <option value="segment">کنترل قطعه خروجی (ESP32)</option>
                  <option value="notify">نمایش پیام اعلان (فقط داشبورد)</option>
                  <option value="http">درخواست وب HTTP (Worker)</option>
                </Select>
              </div>

              {out.actionKind === "http" ? (
                <MacroHttpActionFields
                  index={0}
                  {...(out.httpRequest !== undefined ? { request: out.httpRequest } : {})}
                  onChange={(httpRequest) => updateOut({ httpRequest })}
                />
              ) : out.actionKind === "notify" ? (
                <div className="space-y-2 rounded-lg border border-border-color/70 bg-bg-primary/40 p-2.5">
                  <div className="space-y-1">
                    <Label
                      htmlFor={`${baseId}-out-notify-msg`}
                      className="text-xs font-semibold text-text-secondary"
                    >
                      متن پیام اعلان
                    </Label>
                    <Input
                      id={`${baseId}-out-notify-msg`}
                      type="text"
                      maxLength={200}
                      placeholder="درب ورودی باز شد!"
                      value={out.notifyMessage ?? ""}
                      onChange={(e) => updateOut({ notifyMessage: e.target.value })}
                      className="min-h-10 bg-bg-primary text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label
                      htmlFor={`${baseId}-out-notify-tone`}
                      className="text-xs font-semibold text-text-secondary"
                    >
                      نوع نمایش اعلان
                    </Label>
                    <Select
                      id={`${baseId}-out-notify-tone`}
                      value={out.notifyTone ?? "info"}
                      onChange={(e) => {
                        const tone = e.target.value;
                        updateOut({
                          notifyTone:
                            tone === "success" || tone === "warning" || tone === "error"
                              ? tone
                              : "info",
                        });
                      }}
                      className="min-h-10 bg-bg-primary text-xs font-semibold"
                    >
                      <option value="info">اطلاع‌رسانی</option>
                      <option value="warning">هشدار</option>
                      <option value="success">موفقیت</option>
                      <option value="error">خطا / بحرانی</option>
                    </Select>
                  </div>
                </div>
              ) : (
                <>
                  <div className="space-y-1">
                    <Label
                      htmlFor={`${baseId}-out-pin`}
                      className="text-xs font-semibold text-text-secondary"
                    >
                      قطعه مرجع خروجی
                    </Label>
                    <Select
                      id={`${baseId}-out-pin`}
                      value={normalizedPin}
                      onChange={(e) => {
                        const nextPin = e.target.value.trim();
                        const targetSeg = segments.find(
                          (s) => s.type !== "placeholder" && s.pin.trim() === nextPin,
                        );
                        if (isAnalogOutputSegment(targetSeg)) {
                          const nextRes = clampPwmResolution(
                            pinsPwmResolution[nextPin] ?? targetSeg?.pwmResolution,
                          );
                          const nextDuty = hasExplicitAnalogTargetValue(out.targetValue)
                            ? clampAnalogValue(out.targetValue, nextRes)
                            : percentToAnalogDuty(50, nextRes);
                          updateOut({
                            targetPin: nextPin,
                            analogMode: "set",
                            targetValue: nextDuty,
                            actionOn: nextDuty > 0,
                            stepDelta: undefined,
                            stepUnit: undefined,
                            powerToggle: undefined,
                            effectConfig: undefined,
                          });
                        } else {
                          updateOut({
                            targetPin: nextPin,
                            targetValue: undefined,
                            analogMode: undefined,
                            stepDelta: undefined,
                            stepUnit: undefined,
                            powerToggle: undefined,
                            effectConfig: undefined,
                          });
                        }
                      }}
                      className="min-h-10 bg-bg-primary text-xs font-semibold"
                    >
                      <option value="">انتخاب قطعه خروجی…</option>
                      {outputSegments.map((seg) => (
                        <option key={seg.id} value={seg.pin.trim()}>
                          {seg.title} — GPIO {seg.pin} (
                          {isAnalogOutputSegment(seg) ? "PWM آنالوگ" : "دیجیتال"})
                        </option>
                      ))}
                    </Select>
                  </div>

                  {!isAnalogTarget ? (
                    <div className="space-y-2">
                      <Label
                        htmlFor={`${baseId}-out-state`}
                        className="text-xs font-semibold text-text-secondary"
                      >
                        عملیات روی قطعه
                      </Label>
                      <Select
                        id={`${baseId}-out-state`}
                        value={
                          isLightingTarget && out.analogMode === "effect"
                            ? "effect"
                            : out.actionOn
                              ? "1"
                              : "0"
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === "effect" && isLightingTarget) {
                            updateOut({
                              actionOn: true,
                              analogMode: "effect",
                              targetValue: undefined,
                              effectConfig: normalizeRuleEffectConfig(out.effectConfig, false),
                            });
                            return;
                          }
                          updateOut({
                            actionOn: val === "1",
                            analogMode: undefined,
                            effectConfig: undefined,
                            targetValue: undefined,
                          });
                        }}
                        className="min-h-10 bg-bg-primary text-xs font-semibold"
                      >
                        <option value="1">روشن</option>
                        <option value="0">خاموش</option>
                        {isLightingTarget && (
                          <option value="effect">افکت چشمک‌زن (مستقل روی میکرو)</option>
                        )}
                      </Select>

                      {isLightingTarget && out.analogMode === "effect" && (
                        <RuleEffectActionFields
                          index={1}
                          isAnalog={false}
                          {...(out.effectConfig !== undefined ? { value: out.effectConfig } : {})}
                          onChange={(effectConfig) =>
                            updateOut({
                              analogMode: "effect",
                              actionOn: true,
                              targetValue: undefined,
                              effectConfig,
                            })
                          }
                        />
                      )}
                    </div>
                  ) : (
                    <MacroAnalogActionFields
                      index={0}
                      action={{
                        targetPin: out.targetPin,
                        actionOn: out.actionOn,
                        targetValue: out.targetValue,
                        analogMode:
                          out.analogMode ??
                          (hasExplicitAnalogTargetValue(out.targetValue) ? "set" : "power"),
                        stepDelta: out.stepDelta,
                        stepUnit: out.stepUnit,
                        powerToggle: out.powerToggle,
                        effectConfig: out.effectConfig,
                      }}
                      pwmResolution={targetPwmResolution}
                      allowLightingEffect={isLightingTarget}
                      onSelectEffect={(effectConfig) =>
                        updateOut({
                          analogMode: "effect",
                          actionOn: true,
                          targetValue: undefined,
                          stepDelta: undefined,
                          stepUnit: undefined,
                          powerToggle: undefined,
                          effectConfig,
                        })
                      }
                      onChange={(updates) =>
                        updateOut({
                          targetValue:
                            "targetValue" in updates ? updates.targetValue : out.targetValue,
                          actionOn:
                            "actionOn" in updates
                              ? (updates.actionOn ?? out.actionOn)
                              : out.actionOn,
                          analogMode: "analogMode" in updates ? updates.analogMode : out.analogMode,
                          stepDelta: "stepDelta" in updates ? updates.stepDelta : out.stepDelta,
                          stepUnit: "stepUnit" in updates ? updates.stepUnit : out.stepUnit,
                          powerToggle:
                            "powerToggle" in updates ? updates.powerToggle : out.powerToggle,
                          effectConfig: "analogMode" in updates ? undefined : out.effectConfig,
                        })
                      }
                    />
                  )}
                </>
              )}
            </div>
          )}

          <div className="pt-1">
            <DeleteButton
              size="sm"
              resetAfter={0}
              onConfirm={() => onDeleteNode(selectedNode.id)}
              label="حذف این گره خروجی"
            />
          </div>
        </div>
      );
    }

    // Default: Input Node / Overview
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
            {isAnalog
              ? `دقت ${resolution}-bit (${displayRange.unit})`
              : "ورودی دیجیتال (HIGH / LOW)"}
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
            <span className="font-bold text-text-primary">
              {summary.hasRules
                ? isAnalog
                  ? `${summary.rangeCount} بازه · ${summary.totalOutputs} خروجی`
                  : `${summary.highCount} فعال · ${summary.lowCount} غیرفعال`
                : "شرطی ثبت نشده"}
            </span>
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
                className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-lg md:min-h-9 border border-success/50 bg-success/10 px-2 text-xs font-bold md:text-xs text-success hover:bg-success hover:text-white"
              >
                <Plus className="size-3" aria-hidden="true" />
                <span>بازه آستانه</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onAddFlowNode({ kind: "digital_state", reqHold: 0 })}
                className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-lg md:min-h-9 border border-success/50 bg-success/10 px-2 text-xs font-bold md:text-xs text-success hover:bg-success hover:text-white"
              >
                <Plus className="size-3" aria-hidden="true" />
                <span>حالت محرک</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onAddFlowNode({ kind: "timer", actionType: 1, delay: 3 })}
              className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-lg md:min-h-9 border border-warning/50 bg-warning/10 px-2 text-xs font-bold md:text-xs text-warning hover:bg-warning hover:text-black"
            >
              <ClockIcon className="size-3" aria-hidden="true" />
              <span>تایمر</span>
            </button>

            <button
              type="button"
              onClick={() => onAddFlowNode({ kind: "guard", conditionLogic: "and" })}
              className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-lg md:min-h-9 border border-border-color bg-bg-primary px-2 text-xs font-semibold md:text-xs text-text-primary hover:border-accent3"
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
              className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-lg md:min-h-9 border border-accent3/50 bg-accent3/10 px-2 text-xs font-bold md:text-xs text-accent3 hover:bg-accent3 hover:text-accent3-foreground"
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
  };

  const activeStageIndex =
    selectedNode?.kind === "digital_state" || selectedNode?.kind === "analog_range"
      ? 1
      : selectedNode?.kind === "timer" || selectedNode?.kind === "guard"
        ? 2
        : selectedNode?.kind === "output" || selectedEdge
          ? 3
          : 0;

  const stageLabels = isAnalog
    ? (["ورودی", "بازه", "تایمر/شرط", "خروجی"] as const)
    : (["ورودی", "حالت", "تایمر/شرط", "خروجی"] as const);

  const asideRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!isOpen || embedded) return;
    const timer = window.setTimeout(() => asideRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [isOpen, embedded]);

  const inspectorInner = (
    <>
      <div className="shrink-0 space-y-2 border-b border-border-color px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <SlidersHorizontal className="size-4 shrink-0 text-accent3" aria-hidden="true" />
            <h3 className="heading-group min-w-0 truncate text-text-primary">
              {showRuleFields ? "تنظیمات کامل قاعده" : "تنظیمات گره"}
            </h3>
            {isDirty && (
              <span className="shrink-0 text-xs font-bold text-warning">· ذخیره‌نشده</span>
            )}
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن پنل تنظیمات گره"
              className="touch-target inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-secondary hover:text-text-primary md:min-h-0 md:min-w-0 md:size-8"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <Button
          size="sm"
          variant="outline"
          type="button"
          aria-pressed={showRuleFields}
          onClick={() => setShowRuleFields((value) => !value)}
        >
          {showRuleFields ? "بازگشت به تنظیمات گره" : "تنظیمات کامل قاعده"}
        </Button>

        {/* 4-Stage Pipeline Indicator */}
        {!showRuleFields && (
          <div className="grid grid-cols-4 gap-1 rounded-lg border border-border-color bg-bg-main p-0.5 text-xs font-semibold">
            {stageLabels.map((label, idx) => {
              const isCurrent = activeStageIndex === idx;
              const isPast = idx < activeStageIndex;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    if (idx === 0) onSelect({ kind: "node", nodeId: "input-root" });
                  }}
                  className={`cursor-pointer truncate rounded-md px-1 py-1 text-center transition-colors ${
                    isCurrent
                      ? "bg-accent3 text-accent3-foreground shadow-2xs"
                      : isPast
                        ? "text-accent3 hover:bg-card-bg-solid"
                        : "text-text-muted"
                  }`}
                >
                  {idx + 1}. {label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div
        data-canvas-scroll-area="true"
        className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-3"
      >
        {showRuleFields ? (
          <ConditionSegment
            segment={segment}
            rule={rule}
            updateLocalRule={(type, actions) =>
              onUpdateRule({ [type === "high" ? "highActions" : "lowActions"]: actions })
            }
            updateAnalogRanges={(ranges) => onUpdateRule({ analogRanges: ranges })}
          />
        ) : (
          renderInspectorBody()
        )}
      </div>

      <div
        className={`flex shrink-0 flex-wrap items-center gap-2 border-t border-border-color bg-bg-main/70 p-2.5 ${
          embedded || sheetMode
            ? "pb-[max(0.625rem,env(safe-area-inset-bottom,0px))]"
            : "pb-[var(--workspace-dock-clearance)] md:pb-2.5"
        }`}
      >
        <Button
          type="button"
          variant="accent"
          size="sm"
          disabled={saving}
          onClick={onSaveSegment}
          className="min-h-10 flex-1 rounded-xl px-3 text-xs font-bold"
        >
          {saving ? "در حال ثبت…" : "ثبت قاعده"}
        </Button>
        {isDirty && (
          <button
            type="button"
            aria-label="لغو تغییرات این ورودی"
            disabled={saving}
            onClick={onDiscardSegment}
            className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-1 rounded-xl border border-border-color bg-card-bg-solid px-2.5 text-xs font-semibold text-text-secondary hover:border-destructive/50 hover:text-destructive"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            <span>بازگردانی</span>
          </button>
        )}
      </div>
    </>
  );

  if (embedded) {
    if (!isOpen) return null;

    return (
      <aside
        dir="rtl"
        aria-label="بازرس تنظیمات گره"
        onPointerDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.stopPropagation()}
        className="flex h-full min-h-0 w-[clamp(17rem,26vw,21rem)] shrink-0 flex-col border-s border-border-color bg-card-bg-solid"
      >
        {inspectorInner}
      </aside>
    );
  }

  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <m.aside
          key="conditions-inspector-drawer"
          ref={asideRef}
          tabIndex={-1}
          dir="rtl"
          role="dialog"
          aria-modal="true"
          aria-label="بازرس تنظیمات گره"
          initial={
            shouldAnimateMotion
              ? { opacity: 0, ...(sheetMode ? { y: "100%" } : { x: "100%" }) }
              : false
          }
          animate={{
            opacity: 1,
            x: 0,
            y: 0,
            transition: {
              duration: shouldAnimateMotion ? DURATION.standard : 0,
              ease: EASE_DRAWER,
            },
          }}
          exit={
            shouldAnimateMotion
              ? {
                  opacity: 0,
                  ...(sheetMode ? { y: "100%" } : { x: "100%" }),
                  transition: {
                    duration: EXIT_DURATION.standard,
                    ease: EASE_OUT,
                  },
                }
              : { opacity: 0, transition: { duration: 0 } }
          }
          onPointerDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.stopPropagation()}
          className={
            sheetMode
              ? // Floating sheet: clears the mobile dock and never outgrows the canvas area.
                "absolute inset-x-0 bottom-[var(--workspace-dock-clearance)] z-30 flex max-h-[86%] w-full flex-col rounded-2xl border border-border-color bg-card-bg-solid shadow-2xl outline-none md:bottom-0"
              : "absolute inset-y-0 right-0 z-30 flex max-h-[100dvh] w-[min(20rem,92vw)] flex-col border-l border-border-color bg-card-bg-solid shadow-xl outline-none"
          }
        >
          {sheetMode && (
            <div
              aria-hidden="true"
              className="mx-auto mt-1.5 h-1 w-10 shrink-0 rounded-full bg-border-color"
            />
          )}
          <PresenceGate>
            {({ gate }) => (
              <div inert={gate.inert} style={gate.style} className="flex min-h-0 flex-1 flex-col">
                {inspectorInner}
              </div>
            )}
          </PresenceGate>
        </m.aside>
      )}
    </AnimatePresence>
  );
}
