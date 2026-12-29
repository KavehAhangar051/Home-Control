"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ColorPicker,
  ColorPickerArea,
  ColorPickerContent,
  ColorPickerEyeDropper,
  ColorPickerHexInput,
  ColorPickerHue,
  ColorPickerPreset,
  ColorPickerPresets,
  ColorPickerTrigger,
} from "@/components/motion/color-picker";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Layers3, Palette, RefreshCw } from "@/components/ui/dashboard-direct-icons";
import { Select } from "@/components/ui/select";
import { buildSegmentPersonalizationStyle } from "@/features/iot/components/sortable-segment-card/hooks/segmentPersonalizationStyle";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  type GroupBackgroundPattern,
  type GroupPersonalization,
  usePreferencesStore,
} from "@/features/iot/hooks/usePreferencesStore";
import { getSegmentGroups, isSegmentInGroup } from "@/features/iot/utils/hwModuleUtils";

const QUICK_SWATCHES = [
  "#E5E7EB",
  "#3B82F6",
  "#06B6D4",
  "#10B981",
  "#F59E0B",
  "#8B5CF6",
  "#EC4899",
  "#F97316",
] as const;

const EMPTY_GROUP_PERSONALIZATION: GroupPersonalization = {};

const GROUP_PATTERN_OPTIONS: ReadonlyArray<{
  value: GroupBackgroundPattern | "none";
  title: string;
  description: string;
}> = [
  { value: "none", title: "ساده", description: "بدون پترن" },
  { value: "dots", title: "نقطه‌ای", description: "نقاط منظم و ظریف" },
  { value: "grid", title: "شبکه‌ای", description: "خطوط شبکه‌ای" },
  { value: "diagonal", title: "مورب", description: "خطوط مورب ظریف" },
  { value: "stripes", title: "راه‌راه", description: "نوارهای تکرارشونده" },
  { value: "crosshatch", title: "چهارخانه", description: "بافت متقاطع" },
];

export default function GroupPersonalizationSection() {
  const segments = useIoTStore((state) => state.segments);

  const groupNames = useMemo(
    () =>
      Array.from(
        new Set(
          segments
            .filter((segment) => segment.type !== "placeholder")
            .flatMap((segment) => getSegmentGroups(segment)),
        ),
      ),
    [segments],
  );

  const [selectedGroupName, setSelectedGroupName] = useState(() => groupNames[0] ?? "");

  const [draftPersonalization, setDraftPersonalization] = useState<GroupPersonalization>(
    EMPTY_GROUP_PERSONALIZATION,
  );

  const [openPicker, setOpenPicker] = useState<"background" | "accent" | null>(null);

  const personalization = usePreferencesStore(
    (state) => state.groupPersonalizations[selectedGroupName] ?? EMPTY_GROUP_PERSONALIZATION,
  );

  const setGroupPersonalization = usePreferencesStore((state) => state.setGroupPersonalization);

  const groupSegments = useMemo(
    () =>
      segments.filter(
        (segment) => segment.type !== "placeholder" && isSegmentInGroup(segment, selectedGroupName),
      ),
    [segments, selectedGroupName],
  );

  const hasUnsavedChanges =
    (draftPersonalization.backgroundColor ?? "") !== (personalization.backgroundColor ?? "") ||
    (draftPersonalization.accentColor ?? "") !== (personalization.accentColor ?? "") ||
    (draftPersonalization.backgroundPattern ?? "none") !==
      (personalization.backgroundPattern ?? "none");

  useEffect(() => {
    if (!groupNames.length) {
      setSelectedGroupName("");

      return;
    }

    const firstGroup = groupNames[0];
    if (firstGroup && !groupNames.includes(selectedGroupName)) {
      setSelectedGroupName(firstGroup);
    }
  }, [groupNames, selectedGroupName]);

  useEffect(() => {
    setDraftPersonalization({
      ...(personalization.backgroundColor !== undefined
        ? { backgroundColor: personalization.backgroundColor }
        : {}),
      ...(personalization.accentColor !== undefined
        ? { accentColor: personalization.accentColor }
        : {}),
      ...(personalization.backgroundPattern !== undefined
        ? { backgroundPattern: personalization.backgroundPattern }
        : {}),
    });
  }, [
    personalization.backgroundColor,
    personalization.accentColor,
    personalization.backgroundPattern,
  ]);

  const previewStyle = buildSegmentPersonalizationStyle(undefined, draftPersonalization);
  const selectedPattern = draftPersonalization.backgroundPattern ?? "none";

  if (!groupNames.length) {
    return (
      <section
        className="space-y-3 text-start"
        dir="rtl"
        aria-labelledby="group-personalization-title"
      >
        <div className="flex items-center gap-2">
          <Layers3 className="size-4 text-accent3" aria-hidden="true" />
          <h2 id="group-personalization-title" className="heading-panel">
            شخصی‌سازی گروه‌ها
          </h2>
        </div>
        <div className="rounded-xl border border-dashed border-border-color bg-bg-main/60 px-4 py-9 text-center">
          <p className="text-sm font-semibold text-text-primary">
            هنوز گروهی برای شخصی‌سازی وجود ندارد
          </p>
          <p className="mt-1 text-xs leading-5 text-text-secondary">
            ابتدا یک قطعه به گروه موردنظر اضافه کن.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      className="space-y-6 text-start"
      dir="rtl"
      aria-labelledby="group-personalization-title"
    >
      <header className="space-y-1">
        <div className="flex items-center gap-2">
          <Layers3 className="size-4 text-accent3" aria-hidden="true" />
          <h2 id="group-personalization-title" className="heading-panel">
            شخصی‌سازی گروه‌ها
          </h2>
        </div>
        <p className="text-xs leading-5 text-text-secondary">
          رنگ و پترن را یک‌بار انتخاب کن تا روی تمام قطعات گروه اعمال شود. تنظیمات اختصاصی هر قطعه
          برای همان ویژگی اولویت دارد.
        </p>
      </header>

      <div className="space-y-1.5">
        <label
          htmlFor="group-personalization-target"
          className="block text-xs font-medium text-text-secondary"
        >
          انتخاب گروه
        </label>
        <Select
          id="group-personalization-target"
          value={selectedGroupName}
          onChange={(event) => setSelectedGroupName(event.target.value)}
          dir="rtl"
          className="h-11 w-full rounded-xl"
        >
          {groupNames.map((groupName) => (
            <option key={groupName} value={groupName}>
              {groupName}
            </option>
          ))}
        </Select>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h3 className="heading-group">پیش‌نمایش گروه</h3>
          <span className="text-xs text-text-muted">{groupSegments.length} قطعه در این گروه</span>
        </div>
        <Card
          className="!gap-3 !rounded-xl !border !p-4 !shadow-none transition-[background-color,border-color] duration-150"
          style={previewStyle}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-text-primary">
                {selectedGroupName}
              </p>
              <p className="mt-1 text-xs text-text-secondary">نمونه ظاهر قطعات این گروه</p>
            </div>
            <span
              className="size-9 shrink-0 rounded-lg border border-border-color/70 bg-card-bg-solid"
              style={
                draftPersonalization.accentColor
                  ? { borderColor: draftPersonalization.accentColor }
                  : undefined
              }
              aria-hidden="true"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {groupSegments.slice(0, 2).map((segment) => (
              <div
                key={segment.id}
                className="min-w-0 rounded-lg border border-border-color/60 bg-card-bg/70 px-3 py-2 text-xs font-medium text-text-primary"
              >
                <span className="block truncate" title={segment.title}>
                  {segment.title}
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-3 @md/workspace:grid-cols-2">
        <div
          className={`relative space-y-2 rounded-xl border border-border-color bg-card-bg-solid p-3 ${openPicker === "background" ? "z-30" : "z-0"}`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="heading-group">رنگ پس‌زمینه گروه</h3>
              <p className="mt-1 text-xs text-text-secondary">
                به‌صورت ملایم با سطح کارت ترکیب می‌شود.
              </p>
            </div>
            <ColorPicker
              value={draftPersonalization.backgroundColor || "#26313F"}
              onValueChange={(color) =>
                setDraftPersonalization((current) => ({ ...current, backgroundColor: color }))
              }
              alpha={false}
              open={openPicker === "background"}
              onOpenChange={(open) => setOpenPicker(open ? "background" : null)}
            >
              <ColorPickerTrigger />
              <ColorPickerContent align="start">
                <ColorPickerArea />
                <div className="flex items-center gap-2">
                  <ColorPickerEyeDropper />
                  <div className="flex flex-1 flex-col gap-2">
                    <ColorPickerHue />
                  </div>
                </div>
                <ColorPickerHexInput />
                <ColorPickerPresets>
                  {QUICK_SWATCHES.map((color) => (
                    <ColorPickerPreset key={color} value={color} />
                  ))}
                </ColorPickerPresets>
              </ColorPickerContent>
            </ColorPicker>
          </div>
          {draftPersonalization.backgroundColor && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 px-2 text-xs"
              onClick={() =>
                setDraftPersonalization(({ backgroundColor: _removed, ...current }) => current)
              }
            >
              حذف رنگ پس‌زمینه
            </Button>
          )}
        </div>

        <div
          className={`relative space-y-2 rounded-xl border border-border-color bg-card-bg-solid p-3 ${openPicker === "accent" ? "z-30" : "z-0"}`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="heading-group">رنگ حاشیه گروه</h3>
              <p className="mt-1 text-xs text-text-secondary">برای تشخیص سریع‌تر قطعات هم‌گروه.</p>
            </div>
            <ColorPicker
              value={draftPersonalization.accentColor || "#3B82F6"}
              onValueChange={(color) =>
                setDraftPersonalization((current) => ({ ...current, accentColor: color }))
              }
              alpha={false}
              open={openPicker === "accent"}
              onOpenChange={(open) => setOpenPicker(open ? "accent" : null)}
            >
              <ColorPickerTrigger />
              <ColorPickerContent align="start">
                <ColorPickerArea />
                <div className="flex items-center gap-2">
                  <ColorPickerEyeDropper />
                  <div className="flex flex-1 flex-col gap-2">
                    <ColorPickerHue />
                  </div>
                </div>
                <ColorPickerHexInput />
                <ColorPickerPresets>
                  {QUICK_SWATCHES.map((color) => (
                    <ColorPickerPreset key={color} value={color} />
                  ))}
                </ColorPickerPresets>
              </ColorPickerContent>
            </ColorPicker>
          </div>
          {draftPersonalization.accentColor && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 px-2 text-xs"
              onClick={() =>
                setDraftPersonalization(({ accentColor: _removed, ...current }) => current)
              }
            >
              حذف رنگ حاشیه
            </Button>
          )}
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Palette className="size-4 text-accent3" aria-hidden="true" />
          <h3 className="heading-group">الگوی پس‌زمینه</h3>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {GROUP_PATTERN_OPTIONS.map((option) => {
            const isSelected = selectedPattern === option.value;

            const { backgroundPattern: _pattern, ...draftWithoutPattern } = draftPersonalization;
            const patternStyle = buildSegmentPersonalizationStyle(undefined, {
              ...draftWithoutPattern,
              ...(option.value !== "none" ? { backgroundPattern: option.value } : {}),
            });

            return (
              <button
                key={option.value}
                type="button"
                onClick={() =>
                  setDraftPersonalization(({ backgroundPattern: _removed, ...current }) =>
                    option.value === "none"
                      ? current
                      : { ...current, backgroundPattern: option.value },
                  )
                }
                aria-pressed={isSelected}
                className={`flex min-h-16 items-center gap-2 rounded-lg border p-2 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${isSelected ? "border-accent3 bg-card-hover-bg" : "border-border-color bg-card-bg-solid hover:bg-card-hover-bg/60"}`}
              >
                <span
                  className="size-10 shrink-0 rounded-md border border-border-color/60 bg-card-bg"
                  style={patternStyle}
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-text-primary">
                    {option.title}
                  </span>
                  <span className="mt-0.5 block text-xs text-text-muted">{option.description}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-color pt-3">
        <Button
          type="button"
          variant="default"
          size="sm"
          onClick={() => {
            const hasAnyValue =
              Boolean(draftPersonalization.backgroundColor) ||
              Boolean(draftPersonalization.accentColor) ||
              Boolean(draftPersonalization.backgroundPattern);

            if (hasAnyValue) setGroupPersonalization(selectedGroupName, draftPersonalization);
            else setGroupPersonalization(selectedGroupName, null);
          }}
          disabled={!hasUnsavedChanges}
          className="min-h-10 gap-2 text-xs"
        >
          ذخیره تغییرات گروه
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setDraftPersonalization({})}
          disabled={
            !draftPersonalization.backgroundColor &&
            !draftPersonalization.accentColor &&
            !draftPersonalization.backgroundPattern
          }
          className="min-h-10 gap-2 text-xs"
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          بازنشانی پیش‌نویس
        </Button>
      </div>
    </section>
  );
}
