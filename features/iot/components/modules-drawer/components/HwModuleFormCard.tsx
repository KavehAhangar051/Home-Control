"use client";

import { Cpu, Plus, X } from "@/components/ui/dashboard-direct-icons";
import type React from "react";
import { useId } from "react";
import { Alert } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { HwModuleKind } from "@/features/iot/hooks/store/types";
import {
  getHwModuleKindMeta,
  HW_MODULE_KINDS,
  isHwModuleKind,
  MAX_SHIFT_REG_CHIPS,
  SHIFT_REG_CHANNELS_PER_CHIP,
} from "@/features/iot/utils/hwModuleUtils";
import { toAsciiDigits } from "@/lib/persianText";

const CHIP_COUNT_OPTIONS = [1, 2, 3, 4] as const;

/**
 * Applies the module kind the user picked in the select.
 *
 * The select yields a plain string; only a value that is still one of the shipped module kinds is
 * forwarded, so the form never receives an unknown kind from a stale render.
 */
function applySelectedKind(selected: string, onKindChange: (kind: HwModuleKind) => void): void {
  if (isHwModuleKind(selected)) onKindChange(selected);
}

interface HwModuleFormCardProps {
  isEditMode: boolean;
  isCapacityFull: boolean;
  kind: HwModuleKind;
  title: string;
  groupName: string;
  chipCount: number;
  dataPin: string;
  clockPin: string;
  latchPin: string;
  formError: string | null;
  onKindChange: (kind: HwModuleKind) => void;
  onTitleChange: (val: string) => void;
  onGroupNameChange: (val: string) => void;
  onChipCountChange: (count: number) => void;
  onDataPinChange: (val: string) => void;
  onClockPinChange: (val: string) => void;
  onLatchPinChange: (val: string) => void;
  onCancelEdit: () => void;
  onSubmit: (event: React.FormEvent) => void;
}

export default function HwModuleFormCard({
  isEditMode,
  isCapacityFull,
  kind,
  title,
  groupName,
  chipCount,
  dataPin,
  clockPin,
  latchPin,
  formError,
  onKindChange,
  onTitleChange,
  onGroupNameChange,
  onChipCountChange,
  onDataPinChange,
  onClockPinChange,
  onLatchPinChange,
  onCancelEdit,
  onSubmit,
}: HwModuleFormCardProps) {
  const formId = useId();
  const kindMeta = getHwModuleKindMeta(kind);

  const pinFields = [
    {
      id: `${formId}-ds`,
      label: kindMeta.pinLabels[0],
      value: dataPin,
      onChange: onDataPinChange,
      placeholder: "14",
    },
    {
      id: `${formId}-shcp`,
      label: kindMeta.pinLabels[1],
      value: clockPin,
      onChange: onClockPinChange,
      placeholder: "12",
    },
    {
      id: `${formId}-stcp`,
      label: kindMeta.pinLabels[2],
      value: latchPin,
      onChange: onLatchPinChange,
      placeholder: "13",
    },
  ] as const;

  return (
    <div className="sm:bezel-shell">
      <div className="bezel-core space-y-fluid-sm p-fluid-md">
        <div className="flex flex-wrap items-center justify-between gap-fluid-sm border-b border-border-color/80 pb-fluid-sm">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border-color bg-bg-main text-accent3">
              <Cpu className="size-4" strokeWidth={1.7} aria-hidden="true" />
            </span>
            <div>
              <h2 className="heading-panel">
                {isEditMode ? "ویرایش ماژول آماده" : "افزودن ماژول آماده"}
              </h2>
              <p className="text-xs text-text-secondary">
                تعریف ماژول‌های چندپایه مانند شیفت‌رجیستر 74HC595 با گروه اختصاصی و اشتراک خروجی‌ها در
                سایر گروه‌ها
              </p>
            </div>
          </div>

          {isEditMode && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onCancelEdit}
              className="gap-1.5 text-xs"
            >
              <X className="size-3.5" aria-hidden="true" />
              انصراف از ویرایش
            </Button>
          )}
        </div>

        <form onSubmit={onSubmit} className="space-y-fluid-md">
          {formError && (
            <Alert variant="destructive" className="text-xs leading-6">
              {formError}
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-fluid-sm @xl/workspace:grid-cols-2">
            <div className="space-y-fluid-xs">
              <Label htmlFor={`${formId}-kind`} className="text-xs font-semibold text-text-primary">
                نوع ماژول
              </Label>
              <Select
                id={`${formId}-kind`}
                dir="rtl"
                value={kind}
                onChange={(e) => applySelectedKind(e.target.value, onKindChange)}
                className="h-11 w-full rounded-xl"
              >
                {HW_MODULE_KINDS.map((opt) => (
                  <option key={opt.kind} value={opt.kind}>
                    {opt.label}
                  </option>
                ))}
              </Select>
              <p className="text-[11px] leading-5 text-text-secondary">{kindMeta.description}</p>
            </div>

            <div className="space-y-fluid-xs">
              <Label
                htmlFor={`${formId}-chips`}
                className="text-xs font-semibold text-text-primary"
              >
                تعداد آی‌سی زنجیره‌ای ({chipCount * SHIFT_REG_CHANNELS_PER_CHIP} خروجی دیجیتال)
              </Label>
              <Select
                id={`${formId}-chips`}
                dir="rtl"
                value={String(chipCount)}
                onChange={(e) => onChipCountChange(Number(e.target.value) || 1)}
                className="h-11 w-full rounded-xl"
              >
                {CHIP_COUNT_OPTIONS.map((cnt) => (
                  <option key={cnt} value={String(cnt)}>
                    {cnt} عدد 74HC595 ({cnt * SHIFT_REG_CHANNELS_PER_CHIP} خروجی دیجیتال)
                  </option>
                ))}
              </Select>
              <p className="text-[11px] leading-5 text-text-secondary">
                حداکثر {MAX_SHIFT_REG_CHIPS} آی‌سی سری روی ۳ پایه ESP32 پشتیبانی می‌شود.
              </p>
            </div>

            <div className="space-y-fluid-xs">
              <Label
                htmlFor={`${formId}-title`}
                className="text-xs font-semibold text-text-primary"
              >
                نام ماژول
              </Label>
              <Input
                id={`${formId}-title`}
                value={title}
                onChange={(e) => onTitleChange(e.target.value)}
                placeholder="مثال: شیفت‌رجیستر روشنایی طبقه اول"
                className="h-11 text-base sm:text-sm"
              />
            </div>

            <div className="space-y-fluid-xs">
              <Label
                htmlFor={`${formId}-group`}
                className="text-xs font-semibold text-text-primary"
              >
                نام گروه اختصاصی ماژول
              </Label>
              <Input
                id={`${formId}-group`}
                value={groupName}
                onChange={(e) => onGroupNameChange(e.target.value)}
                placeholder="در صورت خالی بودن برابر نام ماژول است"
                className="h-11 text-base sm:text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {pinFields.map((pinField) => (
              <div key={pinField.id} className="space-y-fluid-xs">
                <Label htmlFor={pinField.id} className="text-xs font-semibold text-text-primary">
                  {pinField.label}
                </Label>
                <Input
                  id={pinField.id}
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  value={pinField.value}
                  onChange={(e) =>
                    pinField.onChange(toAsciiDigits(e.target.value).replace(/[^0-9]/g, ""))
                  }
                  placeholder={pinField.placeholder}
                  className="h-11 font-mono text-base tabular-nums sm:text-sm"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <Button
              type="submit"
              disabled={isCapacityFull}
              className="min-h-11 gap-2 px-5 text-xs font-semibold"
            >
              <Plus className="size-4" aria-hidden="true" />
              {isEditMode
                ? "ذخیره تغییرات ماژول"
                : `ثبت ماژول و ایجاد ${chipCount * SHIFT_REG_CHANNELS_PER_CHIP} خروجی`}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
