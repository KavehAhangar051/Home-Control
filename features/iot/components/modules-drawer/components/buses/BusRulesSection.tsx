"use client";

import { Plus } from "@/components/ui/dashboard-direct-icons";
import type React from "react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DeleteButton } from "@/components/ui/delete-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { Segment } from "@/features/iot/hooks/store/types";
import {
  type BusCodeItem,
  type BusConfigItem,
  type BusRuleActionKind,
  type BusRuleConditionItem,
  type BusRuleItem,
  toBusRuleActionKind,
} from "@/features/iot/services/mqtt/busPublishers";
import { toAsciiDigits } from "@/lib/persianText";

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
  const [rxCodeId, setRxCodeId] = useState<string>(rxCodes[0] ? String(rxCodes[0].codeId) : "");
  const [actionKind, setActionKind] = useState<BusRuleActionKind>(0);
  const [targetPin, setTargetPin] = useState<string>(segments[0] ? String(segments[0].pin) : "2");
  const [targetState, setTargetState] = useState<string>("2"); // 0=OFF, 1=ON, 2=TOGGLE

  const [targetTxCodeId, setTargetTxCodeId] = useState<string>(
    txCodes[0] ? String(txCodes[0].codeId) : "",
  );

  const [delaySec, setDelaySec] = useState("0");
  const [guardPin, setGuardPin] = useState("");
  const [guardOp, setGuardOp] = useState("0"); // 0=is_on, 1=is_off

  const effectiveRxCode =
    rxCodes.find((c) => String(c.codeId) === rxCodeId) ?? rxCodes[0] ?? null;

  const effectiveTxCode =
    txCodes.find((c) => String(c.codeId) === targetTxCodeId) ?? txCodes[0] ?? null;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const id = nextRuleId();

    if (id < 0 || !effectiveRxCode) return;

    const conditions: BusRuleConditionItem[] = [];
    const parsedGuardPin = Number.parseInt(toAsciiDigits(guardPin), 10);

    if (guardPin.trim() !== "" && Number.isFinite(parsedGuardPin) && parsedGuardPin >= 0) {
      conditions.push({
        sourcePin: parsedGuardPin,
        op: Number(guardOp),
        value: 0,
        maxValue: 0,
      });
    }

    const isBusTx = actionKind === 2;

    if (isBusTx && !effectiveTxCode) return;

    const targetId = isBusTx
      ? effectiveTxCode.busId
      : Number.parseInt(toAsciiDigits(targetPin), 10) || 0;

    const actionParam = isBusTx
      ? effectiveTxCode.codeId
      : Number.parseInt(toAsciiDigits(targetState), 10) || 0;

    onSaveRule({
      ruleId: id,
      label: label.trim() || `قانون #${id}`,
      busId: effectiveRxCode.busId,
      codeId: effectiveRxCode.codeId,
      enabled: true,
      actionKind,
      targetId,
      actionParam,
      delaySec: Number.parseInt(toAsciiDigits(delaySec), 10) || 0,
      logicOr: false,
      conditions,
    });
    setLabel("");
  };

  return (
    <Card className="p-fluid-md space-y-fluid-md">
      <div className="space-y-1">
        <h3 className="text-sm font-bold text-text-primary">۳. قوانین ورودی و خروجی باس</h3>
        <p className="text-xs leading-5 text-text-secondary">
          اگر باس X کد A را دریافت کرد → شرط اختیاری Y بررسی شود → خروجی دیجیتال، PWM یا یک کد روی باس دیگر اجرا شود.
        </p>
      </div>

      {rxCodes.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-3 text-xs text-text-secondary">
          برای ساخت قانون، ابتدا در بخش ۲ حداقل یک کد با جهت «دریافت (ورودی / RX)» ثبت کنید.
        </p>
      ) : (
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
                placeholder="مثال: اگر زنگ آمد چراغ روشن شود"
                className="h-10 rounded-xl"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor={`${formId}-rx`} className="text-xs font-semibold">
                محرک (کد دریافتی RX)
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

            <div className="space-y-1">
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
                <option value="0">خروجی دیجیتال (روشن/خاموش/تغییر وضعیت)</option>
                <option value="1">خروجی PWM (مقدار آنالوگ)</option>
                <option value="2">ارسال کد روی باس (TX)</option>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-fluid-sm @xl/workspace:grid-cols-4">
            {actionKind === 2 ? (
              <div className="col-span-2 space-y-1">
                <Label htmlFor={`${formId}-tx`} className="text-xs font-semibold">
                  کد خروجی TX هدف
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
              <>
                <div className="space-y-1">
                  <Label htmlFor={`${formId}-tpin`} className="text-xs font-semibold">
                    پین / سگمنت هدف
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
                    {actionKind === 1 ? "مقدار PWM" : "وضعیت (0/1/2=تغییر)"}
                  </Label>
                  <Input
                    id={`${formId}-tval`}
                    dir="ltr"
                    value={targetState}
                    onChange={(e) => setTargetState(e.target.value)}
                    className="h-10 rounded-xl text-center font-mono"
                  />
                </div>
              </>
            )}

            <div className="space-y-1">
              <Label htmlFor={`${formId}-gpin`} className="text-xs font-semibold">
                پین شرط (اختیاری)
              </Label>
              <Input
                id={`${formId}-gpin`}
                dir="ltr"
                value={guardPin}
                onChange={(e) => setGuardPin(e.target.value)}
                placeholder="خالی = بدون شرط"
                className="h-10 rounded-xl text-center font-mono"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor={`${formId}-gop`} className="text-xs font-semibold">
                شرط / تأخیر (ثانیه)
              </Label>
              <div className="flex gap-1.5">
                <Select
                  id={`${formId}-gop`}
                  dir="rtl"
                  value={guardOp}
                  onChange={(e) => setGuardOp(e.target.value)}
                  className="h-10 flex-1 rounded-xl"
                >
                  <option value="0">روشن باشد</option>
                  <option value="1">خاموش باشد</option>
                </Select>
                <Input
                  aria-label="تأخیر به ثانیه"
                  dir="ltr"
                  value={delaySec}
                  onChange={(e) => setDelaySec(e.target.value)}
                  className="h-10 w-14 rounded-xl text-center font-mono"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              type="submit"
              size="sm"
              disabled={rules.length >= 32 || (actionKind === 2 && !effectiveTxCode)}
              className="gap-1.5"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              ذخیره قانون روی برد
            </Button>
          </div>
        </form>
      )}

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
                <div className="font-mono text-[11px] text-text-secondary" dir="ltr">
                  RX(bus={rule.busId}, code={rule.codeId})
                  {rule.conditions.length > 0 ? ` IF pin${rule.conditions[0].sourcePin}:${rule.conditions[0].op}` : ""}
                  {` -> kind=${rule.actionKind} target=${rule.targetId} param=${rule.actionParam}`}
                  {rule.delaySec > 0 ? ` delay=${rule.delaySec}s` : ""}
                </div>
              </div>
              <DeleteButton onClick={() => onDeleteRule(rule.ruleId)} aria-label={`حذف قانون ${rule.label}`} />
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
