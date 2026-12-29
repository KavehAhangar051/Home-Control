"use client";

import { useId } from "react";
import { Scissors } from "@/components/ui/dashboard-direct-icons";
import { DeleteButton } from "@/components/ui/delete-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { Segment } from "@/features/iot";
import {
  clampAnalogValue,
  clampPwmResolution,
  hasExplicitAnalogTargetValue,
  isAnalogOutputSegment,
  isLightingOutputSegment,
  MAX_ANALOG_OUTPUT_VALUE,
  normalizeRuleEffectConfig,
  percentToAnalogDuty,
  RuleEffectActionFields,
  RuleGuardConditionsEditor,
} from "@/features/iot";
import { MacroAnalogActionFields } from "@/features/settings/components/macros-section/MacroAnalogActionFields";
import { MacroHttpActionFields } from "@/features/settings/components/macros-section/MacroHttpActionFields";
import { BackToInputHeader } from "./ConditionInspectorInputPanels";
import {
  type ConditionFlowGraph,
  describeFlowNodeCard,
  type FlowEdge,
  type FlowGuardData,
  type FlowNode,
  type FlowOutputData,
  type FlowTimerData,
} from "./conditionFlowGraph";

const TIMER_PRESETS = [1, 3, 5, 10, 30] as const;

interface EdgeInspectorPanelProps {
  edge: FlowEdge;
  flowGraph: ConditionFlowGraph;
  segment: Segment;
  segments: Segment[];
  pinsPwmResolution: Record<string, number>;
  onBack: () => void;
  onDeleteEdge: (edgeId: string) => void;
}

export function EdgeInspectorPanel({
  edge,
  flowGraph,
  segment,
  segments,
  pinsPwmResolution,
  onBack,
  onDeleteEdge,
}: EdgeInspectorPanelProps) {
  const srcNode = flowGraph.nodes.find((n) => n.id === edge.sourceNodeId);
  const dstNode = flowGraph.nodes.find((n) => n.id === edge.targetNodeId);

  const srcDesc = srcNode
    ? describeFlowNodeCard(srcNode, segment, segments, pinsPwmResolution)
    : null;

  const dstDesc = dstNode
    ? describeFlowNodeCard(dstNode, segment, segments, pinsPwmResolution)
    : null;

  return (
    <div className="space-y-3">
      <BackToInputHeader title="اتصال سیم (Wire)" onBack={onBack} />

      <div className="space-y-2 rounded-xl border border-border-color bg-bg-primary/60 p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-text-muted">مبدأ:</span>
          <span className="font-bold text-text-primary">{srcDesc?.title ?? edge.sourceNodeId}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-text-muted">پورت خروجی:</span>
          <span dir="ltr" className="font-mono font-bold text-accent3">
            {edge.sourcePortId}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-text-muted">مقصد:</span>
          <span className="font-bold text-text-primary">{dstDesc?.title ?? edge.targetNodeId}</span>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onDeleteEdge(edge.id)}
        className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-destructive/50 bg-destructive-soft px-3 py-2 text-xs font-bold text-destructive hover:bg-destructive hover:text-destructive-foreground"
      >
        <Scissors className="size-3.5" aria-hidden="true" />
        <span>قطع این سیم (Delete)</span>
      </button>
    </div>
  );
}

interface TimerInspectorPanelProps {
  node: FlowNode;
  onBack: () => void;
  onUpdateNodeData: (nodeId: string, updater: (node: FlowNode) => FlowNode["data"]) => void;
  onDeleteNode: (nodeId: string) => void;
}

function getTimerDurationLabel(actionType: 1 | 2 | 3): string {
  switch (actionType) {
    case 1:
      return "مدت تأخیر (ثانیه)";
    case 3:
      return "مدت کل تکرار (ثانیه)";
    default:
      return "مدت اجرا (ثانیه)";
  }
}

export function TimerInspectorPanel({
  node,
  onBack,
  onUpdateNodeData,
  onDeleteNode,
}: TimerInspectorPanelProps) {
  const baseId = useId();
  // SAFETY: Caller only mounts this panel when `node.kind === "timer"`.
  const tm = node.data as FlowTimerData;

  return (
    <div className="space-y-3">
      <BackToInputHeader title="تنظیمات گره تایمر" onBack={onBack} />

      <div className="space-y-1.5">
        <Label htmlFor={`${baseId}-tm-mode`} className="text-xs font-semibold text-text-secondary">
          حالت زمان‌بندی
        </Label>
        <Select
          id={`${baseId}-tm-mode`}
          value={tm.actionType}
          onChange={(e) => {
            const raw = Number.parseInt(e.target.value, 10);
            let nextType: 1 | 2 | 3 = 1;

            if (raw === 2) nextType = 2;
            else if (raw === 3) nextType = 3;

            onUpdateNodeData(node.id, (prev) => {
              // SAFETY: `node.kind === "timer"` keeps `prev.data` as `FlowTimerData`.
              const current = prev.data as FlowTimerData;
              const { periodicIntervalSec: _prevInterval, ...base } = current;

              const nextData: FlowTimerData = {
                ...base,
                actionType: nextType,
                delay:
                  nextType === 3
                    ? Math.max(current.periodicIntervalSec || 1, current.delay || 10)
                    : Math.min(60, Math.max(1, current.delay || 1)),
              };

              if (nextType === 3) {
                nextData.periodicIntervalSec = Math.max(1, current.periodicIntervalSec || 1);
              }

              return nextData;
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

              onUpdateNodeData(node.id, (prev) => {
                // SAFETY: `node.kind === "timer"` keeps `prev.data` as `FlowTimerData`.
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
        <Label htmlFor={`${baseId}-tm-sec`} className="text-xs font-semibold text-text-secondary">
          {getTimerDurationLabel(tm.actionType)}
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

            onUpdateNodeData(node.id, (prev) => {
              // SAFETY: `node.kind === "timer"` keeps `prev.data` as `FlowTimerData`.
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
                onUpdateNodeData(node.id, (prev) => ({
                  // SAFETY: `node.kind === "timer"` keeps `prev.data` as `FlowTimerData`.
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
        onConfirm={() => onDeleteNode(node.id)}
        label="حذف این تایمر"
      />
    </div>
  );
}

interface GuardInspectorPanelProps {
  node: FlowNode;
  segment: Segment;
  segments: Segment[];
  onBack: () => void;
  onUpdateNodeData: (nodeId: string, updater: (node: FlowNode) => FlowNode["data"]) => void;
  onDeleteNode: (nodeId: string) => void;
}

export function GuardInspectorPanel({
  node,
  segment,
  segments,
  onBack,
  onUpdateNodeData,
  onDeleteNode,
}: GuardInspectorPanelProps) {
  // SAFETY: Caller only mounts this panel when `node.kind === "guard"`.
  const gd = node.data as FlowGuardData;

  return (
    <div className="space-y-3">
      <BackToInputHeader title="تنظیمات گره پیش‌شرط اجرا" onBack={onBack} />

      <RuleGuardConditionsEditor
        variant="inline"
        actionLabel="پیش‌شرط کمکی"
        conditions={gd.conditions}
        conditionLogic={gd.conditionLogic}
        segments={segments}
        excludeSourcePin={segment.pin}
        onChange={(conditions, conditionLogic) =>
          onUpdateNodeData(node.id, () => ({
            conditionLogic: conditionLogic ?? "and",
            conditions: conditions ?? [],
          }))
        }
      />

      <DeleteButton
        size="sm"
        resetAfter={0}
        onConfirm={() => onDeleteNode(node.id)}
        label="حذف این گره شرط کمکی"
      />
    </div>
  );
}

interface OutputInspectorPanelProps {
  node: FlowNode;
  flowGraph: ConditionFlowGraph;
  segments: Segment[];
  outputSegments: Segment[];
  pinsPwmResolution: Record<string, number>;
  onBack: () => void;
  onUpdateNodeData: (nodeId: string, updater: (node: FlowNode) => FlowNode["data"]) => void;
  onDeleteNode: (nodeId: string) => void;
}

export function OutputInspectorPanel({
  node,
  flowGraph,
  segments,
  outputSegments,
  pinsPwmResolution,
  onBack,
  onUpdateNodeData,
  onDeleteNode,
}: OutputInspectorPanelProps) {
  const baseId = useId();
  // SAFETY: Caller only mounts this panel when `node.kind === "output"`.
  const out = node.data as FlowOutputData;
  const incomingEdge = flowGraph.edges.find((e) => e.targetNodeId === node.id);

  const isProportionalMode =
    Boolean(out.isProportional) || incomingEdge?.sourcePortId === "out-prop";

  const updateOut = (patch: { [K in keyof FlowOutputData]?: FlowOutputData[K] | undefined }) => {
    onUpdateNodeData(node.id, (prev) => {
      // SAFETY: `node.kind === "output"` keeps `prev.data` as `FlowOutputData`, and `patch` only supplies optional updates.
      const prevOut = prev.data as FlowOutputData;

      // SAFETY: Callers pass `undefined` to clear optional FlowOutputData fields while preserving required ones from `prevOut`.
      return {
        ...prevOut,
        ...patch,
      } as FlowOutputData;
    });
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

  const digitalStateValue =
    isLightingTarget && out.analogMode === "effect" ? "effect" : out.actionOn ? "1" : "0";

  const renderStandardActionFields = () => {
    if (out.actionKind === "http") {
      return (
        <MacroHttpActionFields
          index={0}
          {...(out.httpRequest !== undefined ? { request: out.httpRequest } : {})}
          onChange={(httpRequest) => updateOut({ httpRequest })}
        />
      );
    }

    if (out.actionKind === "notify") {
      return (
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
                    tone === "success" || tone === "warning" || tone === "error" ? tone : "info",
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
      );
    }

    return (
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

                return;
              }

              updateOut({
                targetPin: nextPin,
                targetValue: undefined,
                analogMode: undefined,
                stepDelta: undefined,
                stepUnit: undefined,
                powerToggle: undefined,
                effectConfig: undefined,
              });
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
              value={digitalStateValue}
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
              {isLightingTarget && <option value="effect">افکت چشمک‌زن (مستقل روی میکرو)</option>}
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
                out.analogMode ?? (hasExplicitAnalogTargetValue(out.targetValue) ? "set" : "power"),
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
                targetValue: "targetValue" in updates ? updates.targetValue : out.targetValue,
                actionOn: "actionOn" in updates ? (updates.actionOn ?? out.actionOn) : out.actionOn,
                analogMode: "analogMode" in updates ? updates.analogMode : out.analogMode,
                stepDelta: "stepDelta" in updates ? updates.stepDelta : out.stepDelta,
                stepUnit: "stepUnit" in updates ? updates.stepUnit : out.stepUnit,
                powerToggle: "powerToggle" in updates ? updates.powerToggle : out.powerToggle,
                effectConfig: "analogMode" in updates ? undefined : out.effectConfig,
              })
            }
          />
        )}
      </>
    );
  };

  return (
    <div className="space-y-3">
      <BackToInputHeader title="تنظیمات قطعه مرجع و عملیات" onBack={onBack} />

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

          {renderStandardActionFields()}
        </div>
      )}

      <div className="pt-1">
        <DeleteButton
          size="sm"
          resetAfter={0}
          onConfirm={() => onDeleteNode(node.id)}
          label="حذف این گره خروجی"
        />
      </div>
    </div>
  );
}
