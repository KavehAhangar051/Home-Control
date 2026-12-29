"use client";

import { Plus } from "@/components/ui/dashboard-direct-icons";
import { Radio } from "@/components/ui/hugeicons-groups/controls";
import type React from "react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DeleteButton } from "@/components/ui/delete-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { Segment } from "@/features/iot/hooks/store/types";
import {
  BUS_ID_PIN_TRIGGER,
  type BusCodeItem,
  type BusConfigItem,
  type BusRuleActionKind,
  type BusRuleConditionItem,
  type BusRuleItem,
  toBusRuleActionKind,
} from "@/features/iot/services/mqtt/busPublishers";
import { toAsciiDigits } from "@/lib/persianText";

const CONDITION_OP_OPTIONS: readonly {
  value: string;
  label: string;
  needsValue: boolean;
  needsMax: boolean;
}[] = [
  { value: "0", label: "روشن باشد", needsValue: false, needsMax: false },
  { value: "1", label: "خاموش باشد", needsValue: false, needsMax: false },
  { value: "2", label: "بزرگ‌تر از (>)", needsValue: true, needsMax: false },
  { value: "3", label: "بزرگ‌تر مساوی (>=)", needsValue: true, needsMax: false },
  { value: "4", label: "کوچک‌تر از (<)", needsValue: true, needsMax: false },
  { value: "5", label: "کوچک‌تر مساوی (<=)", needsValue: true, needsMax: false },
  { value: "6", label: "مساوی با (==)", needsValue: true, needsMax: false },
  { value: "7", label: "بین دو مقدار", needsValue: true, needsMax: true },
  { value: "8", label: "خارج از بازه", needsValue: true, needsMax: true },
];

type TriggerSource = "bus_rx" | "pin";

function toTriggerEdge(raw: string): "any" | "high" | "low" {
  if (raw === "high") return "high";

  if (raw === "low") return "low";

  return "any";
}

interface BusRulesSectionProps {
  buses: BusConfigItem[];
  codes: BusCodeItem[];
  rules: BusRuleItem[];
  segments: Segment[];
  nextRuleId: () => number;
  onSaveRule: (rule: BusRuleItem) => void;
  onDeleteRule: (ruleId: number) => void;
}

export default function BusRulesSection({
  buses,
  codes,
  rules,
  segments,
  nextRuleId,
  onSaveRule,
  onDeleteRule,
}: BusRulesSectionProps) {
  const formId = useId();
  const rxCodes = codes.filter((c) => c.direction === 0);
  const txCodes = codes.filter((c) => c.direction === 1);

  const [label, setLabel] = useState("");
  const [triggerSource, setTriggerSource] = useState<TriggerSource>(
    rxCodes.length > 0 ? "bus_rx" : "pin",
  );
  const [rxCodeId, setRxCodeId] = useState<string>(rxCodes[0] ? String(rxCodes[0].codeId) : "");
  const [triggerPin, setTriggerPin] = useState<string>(segments[0] ? String(segments[0].pin) : "0");
  const [triggerMode, setTriggerMode] = useState<"any" | "high" | "low">("high");
  const [actionKind, setActionKind] = useState<BusRuleActionKind>(txCodes.length > 0 ? 2 : 0);
  const [targetPin, setTargetPin] = useState<string>(segments[0] ? String(segments[0].pin) : "2");
  const [targetState, setTargetState] = useState<string>("2");

  const [targetTxCodeId, setTargetTxCodeId] = useState<string>(
    txCodes[0] ? String(txCodes[0].codeId) : "",
  );

  const [delaySec, setDelaySec] = useState("0");
  const [logicOr, setLogicOr] = useState(false);
  const [conditions, setConditions] = useState<BusRuleConditionItem[]>([]);

  useEffect(() => {
    if (triggerSource === "bus_rx" && rxCodes.length === 0) {
      setTriggerSource("pin");
    }
  }, [rxCodes.length, triggerSource]);

  const effectiveRxCode = rxCodes.find((c) => String(c.codeId) === rxCodeId) ?? rxCodes[0] ?? null;

  const effectiveTxCode =
    txCodes.find((c) => String(c.codeId) === targetTxCodeId) ?? txCodes[0] ?? null;

  const addCondition = () => {
    if (conditions.length >= 4) return;

    const defaultPin = Number.parseInt(segments[0]?.pin ?? "0", 10);
    setConditions([
      ...conditions,
      { sourcePin: Number.isFinite(defaultPin) ? defaultPin : 0, op: 0, value: 0, maxValue: 0 },
    ]);
  };

  const updateCondition = (idx: number, patch: Partial<BusRuleConditionItem>) => {
    setConditions(conditions.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
  };

  const removeCondition = (idx: number) => {
    setConditions(conditions.filter((_, i) => i !== idx));
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const id = nextRuleId();

    if (id < 0) return;

    const isPinTrigger = triggerSource === "pin";

    if (!isPinTrigger && !effectiveRxCode) return;

    const isBusTx = actionKind === 2;

    if (isBusTx && !effectiveTxCode) return;

    const targetId = isBusTx && effectiveTxCode
      ? effectiveTxCode.busId
      : Number.parseInt(toAsciiDigits(targetPin), 10) || 0;

    const actionParam = isBusTx && effectiveTxCode
      ? effectiveTxCode.codeId
      : Number.parseInt(toAsciiDigits(targetState), 10) || 0;

    const sourceBusId = isPinTrigger ? BUS_ID_PIN_TRIGGER : (effectiveRxCode?.busId ?? 0);

    const sourceCodeId = isPinTrigger
      ? Number.parseInt(toAsciiDigits(triggerPin), 10) || 0
      : (effectiveRxCode?.codeId ?? 0);

    onSaveRule({
      ruleId: id,
      label: label.trim() || `قانون #${id}`,
      busId: sourceBusId,
      codeId: sourceCodeId,
      enabled: true,
      triggerMode: isPinTrigger ? triggerMode : undefined,
      actionKind,
      targetId,
      actionParam,
      delaySec: Number.parseInt(toAsciiDigits(delaySec), 10) || 0,
      logicOr,
      conditions,
    });
    setLabel("");
  };

  return (
    <Card className="p-fluid-md space-y-fluid-md">
      <div className="space-y-1">
        <h3 className="heading-group flex items-center gap-1.5">
          <Radio className="size-4" aria-hidden="true" />
          3. قوانین ورودی و خروجی باس (چندشرطی AND/OR)
        </h3>
        <p className="text-xs leading-5 text-text-secondary">
          هم از «کد دریافتی باس (RX)» و هم از «پین/دکمه/سنسور آنالوگ» می‌توانید به ارسال کد باس،
          کنترل خروجی دیجیتال یا PWM متصل شوید (تا 4 شرط ترکیبی).
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-fluid-sm">
        <div className="grid grid-cols-1 gap-fluid-sm @xl/workspace:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor={`${formId}-label`} className="text-xs font-semibold">
              عنوان قانون
            </Label>
            <Input
              id={`${formId}-label`}
              dir="rtl"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="مثال: فشردن دکمه ← ارسال SMS"
              className="h-10 rounded-xl"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${formId}-tsrc`} className="text-xs font-semibold">
              منبع محرک
            </Label>
            <Select
              id={`${formId}-tsrc`}
              dir="rtl"
              value={triggerSource}
              onChange={(e) => setTriggerSource(e.target.value === "pin" ? "pin" : "bus_rx")}
              className="h-10 w-full rounded-xl"
            >
              <option value="bus_rx" disabled={rxCodes.length === 0}>
                کد دریافتی باس (RX) {rxCodes.length === 0 ? "(کد RX ندارید)" : ""}
              </option>
              <option value="pin">تغییر وضعیت پین / دکمه / سنسور</option>
            </Select>
          </div>

          {triggerSource === "bus_rx" ? (
            <div className="space-y-1">
              <Label htmlFor={`${formId}-rx`} className="text-xs font-semibold">
                کد دریافتی RX
              </Label>
              <Select
                id={`${formId}-rx`}
                dir="rtl"
                value={effectiveRxCode ? String(effectiveRxCode.codeId) : ""}
                onChange={(e) => setRxCodeId(e.target.value)}
                className="h-10 w-full rounded-xl"
              >
                {rxCodes.map((c) => {
                  const busLabel = buses.find((b) => b.busId === c.busId)?.label ?? `#${c.busId}`;

                  return (
                    <option key={c.codeId} value={String(c.codeId)}>
                      {busLabel} → {c.label} (#{c.codeId})
                    </option>
                  );
                })}
              </Select>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              <div className="space-y-1">
                <Label htmlFor={`${formId}-ppin`} className="text-xs font-semibold">
                  پین محرک
                </Label>
                <Input
                  id={`${formId}-ppin`}
                  dir="ltr"
                  value={triggerPin}
                  onChange={(e) => setTriggerPin(e.target.value)}
                  className="h-10 rounded-xl text-center font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`${formId}-pedge`} className="text-xs font-semibold">
                  لبه/حالت
                </Label>
                <Select
                  id={`${formId}-pedge`}
                  dir="rtl"
                  value={triggerMode}
                  onChange={(e) => setTriggerMode(toTriggerEdge(e.target.value))}
                  className="h-10 w-full rounded-xl"
                >
                  <option value="high">روشن شدن (ON)</option>
                  <option value="low">خاموش شدن (OFF)</option>
                  <option value="any">هر تغییری</option>
                </Select>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-fluid-sm @xl/workspace:grid-cols-4">
          <div className="col-span-2 space-y-1">
            <Label htmlFor={`${formId}-kind`} className="text-xs font-semibold">
              نوع عملیات
            </Label>
            <Select
              id={`${formId}-kind`}
              dir="rtl"
              value={String(actionKind)}
              onChange={(e) => setActionKind(toBusRuleActionKind(e.target.value))}
              className="h-10 w-full rounded-xl"
            >
              <option value="2">ارسال کد روی باس (TX)</option>
              <option value="0">خروجی دیجیتال (روشن/خاموش/تغییر وضعیت)</option>
              <option value="1">خروجی PWM (مقدار آنالوگ)</option>
            </Select>
          </div>

          {actionKind === 2 ? (
            <div className="space-y-1">
              <Label htmlFor={`${formId}-tx`} className="text-xs font-semibold">
                کد خروجی TX
              </Label>
              <Select
                id={`${formId}-tx`}
                dir="rtl"
                value={effectiveTxCode ? String(effectiveTxCode.codeId) : ""}
                onChange={(e) => setTargetTxCodeId(e.target.value)}
                className="h-10 w-full rounded-xl"
              >
                {txCodes.map((c) => (
                  <option key={c.codeId} value={String(c.codeId)}>
                    باس #{c.busId} → {c.label} (#{c.codeId})
                  </option>
                ))}
              </Select>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              <div className="space-y-1">
                <Label htmlFor={`${formId}-tpin`} className="text-xs font-semibold">
                  پین هدف
                </Label>
                <Input
                  id={`${formId}-tpin`}
                  dir="ltr"
                  value={targetPin}
                  onChange={(e) => setTargetPin(e.target.value)}
                  className="h-10 rounded-xl text-center font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`${formId}-tval`} className="text-xs font-semibold">
                  {actionKind === 1 ? "PWM" : "0/1/2"}
                </Label>
                <Input
                  id={`${formId}-tval`}
                  dir="ltr"
                  value={targetState}
                  onChange={(e) => setTargetState(e.target.value)}
                  className="h-10 rounded-xl text-center font-mono"
                />
              </div>
            </div>
          )}

          <div className="space-y-1">
            <Label htmlFor={`${formId}-delay`} className="text-xs font-semibold">
              تأخیر اجرا (ثانیه)
            </Label>
            <Input
              id={`${formId}-delay`}
              dir="ltr"
              value={delaySec}
              onChange={(e) => setDelaySec(e.target.value)}
              className="h-10 rounded-xl text-center font-mono"
            />
          </div>
        </div>

        <div className="space-y-2 rounded-xl border border-border/60 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-text-primary">
              شرط‌های نگهبان ({conditions.length}/4)
            </span>
            <div className="flex items-center gap-2">
              {conditions.length > 1 && (
                <Select
                  aria-label="منطق ترکیب شرط‌ها"
                  dir="ltr"
                  value={logicOr ? "or" : "and"}
                  onChange={(e) => setLogicOr(e.target.value === "or")}
                  className="h-8 rounded-lg text-xs font-mono"
                >
                  <option value="and">AND (همه)</option>
                  <option value="or">OR (حداقل یکی)</option>
                </Select>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={conditions.length >= 4}
                onClick={addCondition}
                className="h-8 gap-1 text-micro"
              >
                <Plus className="size-3" aria-hidden="true" />
                افزودن شرط
              </Button>
            </div>
          </div>

          {conditions.map((cond, idx) => {
            const opMeta =
              CONDITION_OP_OPTIONS.find((o) => o.value === String(cond.op)) ??
              CONDITION_OP_OPTIONS[0];
            if (!opMeta) return null;

            // Condition rows are positional and fully controlled: the rule model has no
            // per-condition id, and deriving one from the editable op/pin would remount the
            // row (and drop focus) on every keystroke.
            const rowKey = `cond-${idx}`;

            return (
              <div
                key={rowKey}
                className="grid grid-cols-2 items-center gap-2 @xl/workspace:grid-cols-5"
              >
                <Input
                  aria-label="پین شرط"
                  dir="ltr"
                  value={String(cond.sourcePin)}
                  onChange={(e) =>
                    updateCondition(idx, {
                      sourcePin: Number.parseInt(toAsciiDigits(e.target.value), 10) || 0,
                    })
                  }
                  placeholder="GPIO"
                  className="h-9 rounded-lg text-center font-mono text-xs"
                />
                <Select
                  aria-label="عملگر شرط"
                  dir="rtl"
                  value={String(cond.op)}
                  onChange={(e) =>
                    updateCondition(idx, { op: Number.parseInt(e.target.value, 10) || 0 })
                  }
                  className="h-9 rounded-lg text-xs"
                >
                  {CONDITION_OP_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
                {opMeta.needsValue && (
                  <Input
                    aria-label="مقدار شرط"
                    dir="ltr"
                    value={String(cond.value)}
                    onChange={(e) =>
                      updateCondition(idx, {
                        value: Number.parseInt(toAsciiDigits(e.target.value), 10) || 0,
                      })
                    }
                    placeholder="مقدار"
                    className="h-9 rounded-lg text-center font-mono text-xs"
                  />
                )}
                {opMeta.needsMax && (
                  <Input
                    aria-label="سقف بازه"
                    dir="ltr"
                    value={String(cond.maxValue)}
                    onChange={(e) =>
                      updateCondition(idx, {
                        maxValue: Number.parseInt(toAsciiDigits(e.target.value), 10) || 0,
                      })
                    }
                    placeholder="سقف"
                    className="h-9 rounded-lg text-center font-mono text-xs"
                  />
                )}
                <DeleteButton
                  onClick={() => removeCondition(idx)}
                  aria-label={`حذف شرط ${idx + 1}`}
                />
              </div>
            );
          })}
        </div>

        <div className="flex justify-end">
          <Button
            type="submit"
            size="sm"
            disabled={
              rules.length >= 32 ||
              (triggerSource === "bus_rx" && !effectiveRxCode) ||
              (actionKind === 2 && !effectiveTxCode)
            }
            className="gap-1.5"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            ذخیره قانون روی برد
          </Button>
        </div>
      </form>

      {rules.length > 0 && (
        <div className="divide-y divide-border/60 rounded-xl border border-border/60">
          {rules.map((rule) => (
            <div
              key={rule.ruleId}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="font-semibold text-text-primary">
                  #{rule.ruleId} — {rule.label}
                </div>
                <div className="font-mono text-micro text-text-secondary" dir="ltr">
                  {rule.busId === BUS_ID_PIN_TRIGGER
                    ? `PIN(${rule.codeId}:${rule.triggerMode ?? "any"})`
                    : `RX(bus=${rule.busId}, code=${rule.codeId})`}
                  {rule.conditions.length > 0
                    ? ` IF(${rule.logicOr ? "OR" : "AND"}:${rule.conditions.length})`
                    : ""}
                  {` -> kind=${rule.actionKind} target=${rule.targetId} param=${rule.actionParam}`}
                  {rule.delaySec > 0 ? ` delay=${rule.delaySec}s` : ""}
                </div>
              </div>
              <DeleteButton
                onClick={() => onDeleteRule(rule.ruleId)}
                aria-label={`حذف قانون ${rule.label}`}
              />
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
