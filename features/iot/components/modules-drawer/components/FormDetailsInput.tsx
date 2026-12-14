import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { memo, useEffect, useId, useState } from "react";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { getSegmentIcon, hasIcon } from "@/features/iot";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { cn } from "@/lib/utils";
import IconPicker from "./IconPicker";

// The shared picker already defers its catalogs until open. Keep its preview independent of title edits.
const IconPreview = memo(IconPicker);

interface FormDetailsInputProps {
  selectedType: string;
  customTitle: string;
  setCustomTitle: (val: string) => void;
  activeStateLabel: string;
  setActiveStateLabel: (val: string) => void;
  inactiveStateLabel: string;
  setInactiveStateLabel: (val: string) => void;
  groupName: string;
  setGroupName: (val: string) => void;
  segmentIcon: string;
  setSegmentIcon: (val: string) => void;
  groupIcon: string;
  setGroupIcon: (val: string) => void;
  existingGroups: string[];
  lockedGroupName?: string;
  titleSuggestions?: readonly string[];
}

export default function FormDetailsInput({
  selectedType,
  customTitle,
  activeStateLabel,
  setActiveStateLabel,
  inactiveStateLabel,
  setInactiveStateLabel,
  setCustomTitle,
  groupName,
  setGroupName,
  segmentIcon,
  setSegmentIcon,
  groupIcon,
  setGroupIcon,
  existingGroups,
  lockedGroupName,
  titleSuggestions = [],
}: FormDetailsInputProps) {
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const groupSelectId = `${baseId}-group-select`;
  const groupNewId = `${baseId}-group-new`;
  const [isNewGroup, setIsNewGroup] = useState(existingGroups.length === 0);

  const [existingGroupDraft, setExistingGroupDraft] = useState(() =>
    existingGroups.includes(groupName) ? groupName : (existingGroups[0] ?? groupName),
  );

  const [newGroupDraft, setNewGroupDraft] = useState(existingGroups.length === 0 ? groupName : "");
  const animationsEnabled = useIoTStore((state) => state.animationsEnabled);
  const SummaryIcon = hasIcon(segmentIcon) ? getSegmentIcon(segmentIcon) : null;

  useEffect(() => {
    if (existingGroups.length === 0 || existingGroups.includes(existingGroupDraft)) return;

    const fallbackGroup = existingGroups[0];

    if (!fallbackGroup) return;

    setExistingGroupDraft(fallbackGroup);

    if (!isNewGroup) setGroupName(fallbackGroup);
  }, [existingGroups, existingGroupDraft, isNewGroup, setGroupName]);

  const handleGroupModeChange = (nextIsNewGroup: boolean) => {
    setIsNewGroup(nextIsNewGroup);
    setGroupName(nextIsNewGroup ? newGroupDraft : existingGroupDraft);
  };

  return (
    <div className="space-y-6 @container">
      <div className="grid grid-cols-1 items-start gap-4 @min-[560px]:grid-cols-2">
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <Label htmlFor={titleId} className="text-sm font-semibold text-text-primary">
              نام قطعه
            </Label>
            <span className="text-xs font-normal text-text-secondary">(اختیاری)</span>
          </div>
          <Input
            id={titleId}
            name="segment-title"
            type="text"
            autoComplete="off"
            placeholder="مثال: چراغ پذیرایی یا پمپ حیاط…"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            className="h-11 text-start font-sans text-base sm:text-sm"
          />
          {titleSuggestions.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-text-secondary">
                پیشنهادهای سریع نام
              </legend>
              <div className="flex flex-wrap gap-2">
                {titleSuggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    aria-pressed={customTitle === suggestion}
                    aria-label={`استفاده از نام پیشنهادی ${suggestion}`}
                    onClick={() => setCustomTitle(suggestion)}
                    className={`relative min-h-11 cursor-pointer rounded-lg border px-3 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${animationsEnabled ? "transition-colors" : "transition-none"} motion-reduce:transition-none ${
                      customTitle === suggestion
                        ? "border-accent3 bg-accent3/10 text-accent3"
                        : "border-input bg-bg-main text-text-secondary hover:border-accent3 hover:text-text-primary"
                    }`}
                  >
                    {customTitle === suggestion && (
                      <Check aria-hidden="true" className="absolute start-0.5 top-0.5 size-3" />
                    )}
                    {suggestion}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <p className="text-xs leading-5 text-text-secondary">
            اگر نامی وارد نکن، نام پیش‌فرض بر اساس نوع قطعه و شماره GPIO ساخته می‌شود.
          </p>
        </div>

        <IconPreview label="آیکون قطعه" selectedIcon={segmentIcon} onSelectIcon={setSegmentIcon} />
      </div>

      {(selectedType === "gpio_toggle" || selectedType === "input") && (
        <fieldset className="space-y-3 rounded-xl border border-border-color bg-bg-main/60 p-3.5">
          <legend className="px-1 text-sm font-semibold text-text-primary">متن وضعیت‌ها</legend>
          <div className="grid grid-cols-1 gap-3 @min-[560px]:grid-cols-2">
            <div className="space-y-1.5">
              <Label
                htmlFor={`${baseId}-active-label`}
                className="text-xs font-medium text-text-secondary"
              >
                {selectedType === "input" ? "وقتی ورودی فعال است" : "وقتی خروجی فعال است"}
              </Label>
              <Input
                id={`${baseId}-active-label`}
                name="segment-active-label"
                value={activeStateLabel}
                onChange={(event) => setActiveStateLabel(event.target.value)}
                maxLength={24}
                placeholder={selectedType === "input" ? "فعال (مثلاً حضور)" : "روشن (مثلاً باز)"}
                autoComplete="off"
                className="h-10 text-start font-sans text-base sm:text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label
                htmlFor={`${baseId}-inactive-label`}
                className="text-xs font-medium text-text-secondary"
              >
                {selectedType === "input" ? "وقتی ورودی غیرفعال است" : "وقتی خروجی غیرفعال است"}
              </Label>
              <Input
                id={`${baseId}-inactive-label`}
                name="segment-inactive-label"
                value={inactiveStateLabel}
                onChange={(event) => setInactiveStateLabel(event.target.value)}
                maxLength={24}
                placeholder={
                  selectedType === "input" ? "غیرفعال (مثلاً بدون حضور)" : "خاموش (مثلاً بسته)"
                }
                autoComplete="off"
                className="h-10 text-start font-sans text-base sm:text-sm"
              />
            </div>
          </div>
          <p className="text-xs leading-5 text-text-secondary">
            این نوشته‌ها به‌جای متن پیش‌فرض وضعیت روی کارت قطعه نمایش داده می‌شوند.
          </p>
        </fieldset>
      )}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <Label
              htmlFor={!isNewGroup && existingGroups.length > 0 ? groupSelectId : groupNewId}
              className="text-sm font-semibold text-text-primary"
            >
              گروه و اتاق نمایش
            </Label>
            <p className="text-xs leading-5 text-text-secondary">
              گروه مشخص می‌کند قطعه در کدام بخش داشبورد نمایش داده شود.
            </p>
          </div>

          {!lockedGroupName && existingGroups.length > 0 && (
            <fieldset className="inline-grid grid-cols-2 gap-1 rounded-xl border border-input bg-bg-main p-1">
              <legend className="sr-only">نحوه انتخاب گروه</legend>
              <label
                className={cn(
                  "relative flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-3 text-xs font-semibold whitespace-nowrap focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring sm:text-[13px]",
                  animationsEnabled ? "transition-colors" : "transition-none",
                  "motion-reduce:transition-none",
                  !isNewGroup
                    ? "bg-accent3 text-accent3-foreground"
                    : "text-text-secondary hover:text-text-primary",
                )}
              >
                <input
                  type="radio"
                  name="segment-group-mode"
                  value="existing"
                  checked={!isNewGroup}
                  onChange={() => handleGroupModeChange(false)}
                  className="sr-only"
                />
                {!isNewGroup && (
                  <Check aria-hidden="true" className="absolute start-0.5 top-0.5 size-3" />
                )}
                گروه موجود
              </label>
              <label
                className={cn(
                  "relative flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-3 text-xs font-semibold whitespace-nowrap focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring sm:text-[13px]",
                  animationsEnabled ? "transition-colors" : "transition-none",
                  "motion-reduce:transition-none",
                  isNewGroup
                    ? "bg-accent3 text-accent3-foreground"
                    : "text-text-secondary hover:text-text-primary",
                )}
              >
                <input
                  type="radio"
                  name="segment-group-mode"
                  value="new"
                  checked={isNewGroup}
                  onChange={() => handleGroupModeChange(true)}
                  className="sr-only"
                />
                {isNewGroup && (
                  <Check aria-hidden="true" className="absolute start-0.5 top-0.5 size-3" />
                )}
                گروه جدید
              </label>
            </fieldset>
          )}
        </div>

        <AutoHeight className="min-w-0">
          <div className="min-w-0">
            {lockedGroupName ? (
              <div className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-border-color bg-bg-main px-3.5 py-2.5 text-sm text-text-primary">
                <span className="truncate font-bold">{lockedGroupName}</span>
                <span className="shrink-0 text-xs text-text-secondary">گروه اختصاصی برد کمکی</span>
              </div>
            ) : !isNewGroup && existingGroups.length > 0 ? (
              <Select
                id={groupSelectId}
                name="segment-group-existing"
                aria-label="انتخاب گروه موجود"
                value={existingGroupDraft}
                onChange={(e) => {
                  const nextGroup = e.target.value;
                  setExistingGroupDraft(nextGroup);
                  setGroupName(nextGroup);
                }}
                className="h-11 font-sans text-base sm:text-sm"
                dir="rtl"
              >
                {existingGroups.map((group) => (
                  <option key={group} value={group} className="bg-card-bg-solid">
                    {group}
                  </option>
                ))}
              </Select>
            ) : (
              <div className="grid grid-cols-1 items-start gap-4 @min-[560px]:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor={groupNewId} className="block text-sm font-bold text-text-primary">
                    نام گروه جدید
                  </Label>
                  <Input
                    id={groupNewId}
                    name="segment-group-new"
                    type="text"
                    autoComplete="off"
                    placeholder="مثال: پذیرایی، آشپزخانه، حیاط…"
                    value={newGroupDraft}
                    onChange={(e) => {
                      setNewGroupDraft(e.target.value);
                      setGroupName(e.target.value);
                    }}
                    className="h-11 text-start font-sans text-base sm:text-sm"
                  />
                </div>

                <IconPreview
                  label="آیکون گروه جدید"
                  selectedIcon={groupIcon}
                  onSelectIcon={setGroupIcon}
                />
              </div>
            )}
          </div>
        </AutoHeight>
      </div>

      <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border-color bg-bg-main/70 px-3.5 py-3">
      >
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-accent3/25 bg-accent3/10 text-accent3"
          aria-hidden="true"
        >
          {SummaryIcon ? (
            <SummaryIcon className="size-5" strokeWidth={1.8} />
          ) : (
            <span className="max-w-full truncate text-lg leading-none">
              {segmentIcon || "بدون آیکون"}
            </span>
          )}
        </span>
        <p className="min-w-0 text-sm leading-6 text-text-primary">
          <span className="font-semibold">پیش‌نمایش قطعه:</span>{" "}
          <span className="break-words">{customTitle.trim() || "نام پیش‌فرض قطعه"}</span>
          <span className="text-text-secondary"> در گروه </span>
          <span className="break-words font-semibold">{groupName.trim() || "نامشخص"}</span>
        </p>
      </div>
    </div>
  );
}
