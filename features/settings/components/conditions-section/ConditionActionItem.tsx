import { useId } from "react";
import { DeleteButton } from "@/components/ui/delete-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { ConditionLogic, RuleGuardCondition } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { RuleGuardConditionsEditor } from "@/features/settings/components/shared/ActionConditionsEditor";
import { MacroAnalogActionFields } from "@/features/settings/components/macros-section/MacroAnalogActionFields";
import {
  clampAnalogValue,
  clampPwmResolution,
  hasExplicitAnalogTargetValue,
  isAnalogOutputSegment,
  percentToAnalogDuty,
} from "@/features/iot/utils/analogOutput";

export interface ConditionAction {
  reqHold: number;
  targetPin: string;
  actionOn: boolean;
  actionType?: number;
  delay?: number;
  /** Optional explicit PWM duty cycle (`0..4095`). */
  targetValue?: number | null;
  analogMode?: "set" | "step" | "power";
  stepDelta?: number;
  stepUnit?: "percent" | "raw";
  powerToggle?: boolean;
  conditions?: RuleGuardCondition[];
  conditionLogic?: ConditionLogic;
}

interface Props {
  action: ConditionAction;
  idx: number;
  inputPin: string;
  onRemove: () => void;
  onUpdate: (updates: Partial<ConditionAction>) => void;
}

export function ConditionActionItem({ action, idx, inputPin, onRemove, onUpdate }: Props) {
  const baseId = useId();
  const holdId = `${baseId}-hold`;
  const pinId = `${baseId}-pin`;
  const stateId = `${baseId}-state`;
  const typeId = `${baseId}-type`;
  const delayId = `${baseId}-delay`;

  const segments = useIoTStore((state) => state.segments);
  const pinsPwmResolution = useIoTStore((state) => state.pinsPwmResolution);

  const normalizedPin = action.targetPin.trim();

  const matchedSegment = normalizedPin
    ? segments.find((s) => s.type !== "placeholder" && s.pin.trim() === normalizedPin)
    : undefined;

  const isAnalogTarget =
    isAnalogOutputSegment(matchedSegment) ||
    hasExplicitAnalogTargetValue(action.targetValue) ||
    action.analogMode !== undefined;

  const resolution = clampPwmResolution(
    pinsPwmResolution[normalizedPin] ?? matchedSegment?.pwmResolution,
  );

  return (
    <div className="bg-card-bg-solid p-4 rounded-xl border border-border-color relative shadow-sm">
      <DeleteButton
        size="sm"
        resetAfter={0}
        onConfirm={onRemove}
        label="حذف عملیات"
        className="absolute top-2.5 left-2.5 z-10"
      />
      <div className="flex flex-col gap-3 text-xs pr-2">
        <div>
          <Label htmlFor={holdId} className="block font-semibold mb-1.5">
            الگوی فشردن کلید
          </Label>
          <Select
            id={holdId}
            aria-label="الگوی فشردن کلید"
            value={action.reqHold}
            onChange={(e) => {
              const val = Number.parseInt(e.target.value, 10);
              onUpdate({ reqHold: val });
            }}
            className="bg-bg-primary p-2.5 rounded-lg text-xs"
          >
            <option value={0}>یک‌بار فشردن (لحظه‌ای)</option>
            <option value={-1}>دو بار فشردن سریع</option>
            <option value={3}>نگه‌داشتن به‌مدت ۳ ثانیه</option>
            <option value={5}>نگه‌داشتن به‌مدت ۵ ثانیه</option>
            <option value={10}>نگه‌داشتن به‌مدت ۱۰ ثانیه</option>
          </Select>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <Label htmlFor={pinId} className="block font-semibold mb-1.5">
              پایه خروجی GPIO
            </Label>
            <Input
              id={pinId}
              aria-label="پایه هدف GPIO"
              type="text"
              placeholder="مثال: 4"
              value={action.targetPin}
              onChange={(e) => {
                const targetPin = e.target.value.replace(/[^0-9]/g, "");

                const targetSegment = segments.find(
                  (segment) => segment.type !== "placeholder" && segment.pin.trim() === targetPin,
                );

                if (isAnalogOutputSegment(targetSegment)) {
                  const nextResolution = clampPwmResolution(
                    pinsPwmResolution[targetPin] ?? targetSegment?.pwmResolution,
                  );

                  const nextDuty = hasExplicitAnalogTargetValue(action.targetValue)
                    ? clampAnalogValue(action.targetValue, nextResolution)
                    : percentToAnalogDuty(50, nextResolution);

                  onUpdate({
                    targetPin,
                    analogMode: "set",
                    targetValue: nextDuty,
                    actionOn: nextDuty > 0,
                    stepDelta: undefined,
                    stepUnit: undefined,
                    powerToggle: undefined,
                  });
                } else {
                  onUpdate({
                    targetPin,
                    targetValue: undefined,
                    analogMode: undefined,
                    stepDelta: undefined,
                    stepUnit: undefined,
                    powerToggle: undefined,
                  });
                }
              }}
              className="bg-bg-primary p-2.5 rounded-lg text-xs text-left font-mono tabular-nums"
              dir="ltr"
            />
            {matchedSegment && (
              <p className="mt-1 text-xs text-text-muted truncate">
                متصل به: <span className="text-text-secondary">{matchedSegment.title}</span>
                {isAnalogOutputSegment(matchedSegment) && (
                  <span className="ms-1 text-accent3 font-medium">(PWM {resolution}-bit)</span>
                )}
              </p>
            )}
          </div>
          {!isAnalogTarget && (
            <div className="flex-1">
              <Label htmlFor={stateId} className="block font-semibold mb-1.5">
                وضعیت خروجی
              </Label>
              <Select
                id={stateId}
                aria-label="وضعیت خروجی"
                value={action.actionOn ? "1" : "0"}
                onChange={(e) => {
                  const updates: Partial<ConditionAction> = {
                    actionOn: e.target.value === "1",
                  };

                  if (isAnalogTarget) updates.targetValue = -1;

                  onUpdate(updates);
                }}
                className="bg-bg-primary p-2.5 rounded-lg text-xs"
              >
                <option value="1">{isAnalogTarget ? "روشن (بازیابی آخرین شدت)" : "روشن"}</option>
                <option value="0">خاموش</option>
              </Select>
            </div>
          )}
        </div>

        {isAnalogTarget && (
          <MacroAnalogActionFields
            index={idx + 1}
            action={{
              targetPin: action.targetPin,
              actionOn: action.actionOn,
              targetValue: action.targetValue,
              analogMode:
                action.analogMode ??
                (hasExplicitAnalogTargetValue(action.targetValue) ? "set" : "power"),
              stepDelta: action.stepDelta,
              stepUnit: action.stepUnit,
              powerToggle: action.powerToggle,
            }}
            pwmResolution={resolution}
            onChange={(updates) =>
              onUpdate({
                targetValue: "targetValue" in updates ? updates.targetValue : action.targetValue,
                actionOn:
                  "actionOn" in updates ? (updates.actionOn ?? action.actionOn) : action.actionOn,
                analogMode: "analogMode" in updates ? updates.analogMode : action.analogMode,
                stepDelta: "stepDelta" in updates ? updates.stepDelta : action.stepDelta,
                stepUnit: "stepUnit" in updates ? updates.stepUnit : action.stepUnit,
                powerToggle: "powerToggle" in updates ? updates.powerToggle : action.powerToggle,
              })
            }
          />
        )}

        <div>
          <Label htmlFor={typeId} className="block font-semibold mb-1.5">
            زمان‌بندی عملیات
          </Label>
          <Select
            id={typeId}
            aria-label="زمان‌بندی عملیات"
            value={action.actionType || 0}
            onChange={(e) => onUpdate({ actionType: Number.parseInt(e.target.value, 10) })}
            className="bg-bg-primary p-2.5 rounded-lg text-xs"
          >
            <option value={0}>فوری</option>
            <option value={1}>اجرا پس از تأخیر</option>
            <option value={2}>اجرا برای مدت مشخص</option>
          </Select>
        </div>
        {(action.actionType || 0) > 0 && (
          <div>
            <Label htmlFor={delayId} className="block font-semibold mb-1.5">
              {action.actionType === 1 ? "مدت تأخیر (ثانیه)" : "مدت اجرا (ثانیه)"}
            </Label>
            <Input
              id={delayId}
              aria-label={action.actionType === 1 ? "مدت تأخیر به ثانیه" : "مدت اجرا به ثانیه"}
              type="number"
              min="1"
              max="60"
              value={action.delay || 10}
              onChange={(e) => {
                const raw = e.target.value;

                if (!raw) {
                  onUpdate({ delay: undefined });

                  return;
                }

                const parsed = Number.parseInt(raw, 10);

                if (!Number.isNaN(parsed)) {
                  onUpdate({ delay: parsed });
                }
              }}
              className="bg-bg-primary p-2.5 rounded-lg text-xs text-left"
              dir="ltr"
            />
          </div>
        )}

        <RuleGuardConditionsEditor
          actionLabel={`عملیات ${idx + 1}`}
          conditions={action.conditions}
          conditionLogic={action.conditionLogic}
          segments={segments}
          excludeSourcePin={inputPin}
          onChange={(conditions, conditionLogic) => onUpdate({ conditions, conditionLogic })}
        />
      </div>
    </div>
  );
}
