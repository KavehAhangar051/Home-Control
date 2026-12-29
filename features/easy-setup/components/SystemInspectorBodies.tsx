"use client";

import { useId } from "react";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { DashboardSlider } from "@/components/motion/dashboard-slider";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { DashboardIconPicker } from "@/components/reui/dashboard-icon-picker";
import { Button } from "@/components/ui/button";
import {
  Check,
  Info,
  Play,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  SlidersHorizontal,
  Square,
  Trash2,
} from "@/components/ui/dashboard-direct-icons";
import { DeleteButton } from "@/components/ui/delete-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MacroGlyph } from "@/features/dashboard";
import { withStableActionEntries } from "@/features/easy-setup/model/stableActionEntries";
import {
  type Automation,
  analogDutyToPercent,
  clampAdcResolution,
  clampPwmResolution,
  formatSegmentPinLabel,
  getAdcMaxValue,
  getAnalogMaxDuty,
  isAnalogInputSegment,
  isAnalogOutputSegment,
  isControllableMacroOutput,
  isLightingOutputSegment,
  isReadOnlyInputSegment,
  type Macro,
  type OutputDeviceCategory,
  percentToAnalogDuty,
  type Segment,
  useIoTStore,
  type VoiceCommand,
} from "@/features/iot";
import {
  FLASHER_EFFECT_META,
  type LightingEngineSnapshot,
  MAX_FLASHER_INTERVAL_MS,
  MIN_FLASHER_INTERVAL_MS,
  SPEED_PRESETS,
  STOP_BEHAVIOR_OPTIONS,
  startFlasher,
  stopFlasher,
  updateFlasherConfig,
} from "@/features/lighting";
import { AnalogRangeBarSlider } from "@/features/settings/public/AnalogRangeBarSlider";
import { cn } from "@/lib/utils";

interface SegmentInspectorProps {
  segment: Segment;
  onTogglePin: (pin: string) => void;
  onSetPinAnalog: (pin: string, rawDuty: number) => void;
  onUpdateSegmentTitle: (segmentId: string, title: string) => void;
  onUpdateSegmentMode: (segmentId: string, mode: "switch" | "push") => void;
  onUpdateOutputCategory: (segmentId: string, category: OutputDeviceCategory) => void;
  onOpenBoardRules: (segmentId: string) => void;
  onRemoveSegment: (id: string) => void;
}

export function SegmentNodeInspector({
  segment,
  onTogglePin,
  onSetPinAnalog,
  onUpdateSegmentTitle,
  onUpdateSegmentMode,
  onUpdateOutputCategory,
  onOpenBoardRules,
  onRemoveSegment,
}: SegmentInspectorProps) {
  const baseId = useId();
  const isInput = isReadOnlyInputSegment(segment);
  const isAnalogIn = isAnalogInputSegment(segment);
  const isAnalogOut = isAnalogOutputSegment(segment);
  const isPinOn = useIoTStore((s) => Boolean(s.pinsState[segment.pin]));
  const rawAnalog = useIoTStore((s) => s.pinsAnalogValue[segment.pin] ?? segment.analogValue ?? 0);
  const storedRes = useIoTStore((s) => s.pinsPwmResolution[segment.pin]);
  const pwmRes = clampPwmResolution(storedRes ?? segment.pwmResolution);
  const pwmMaxDuty = getAnalogMaxDuty(pwmRes);
  const adcMax = isAnalogIn ? getAdcMaxValue(clampAdcResolution(segment.adcResolution)) : 0;
  const livePercent = isAnalogOut ? analogDutyToPercent(rawAnalog, pwmRes) : isPinOn ? 100 : 0;

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor={`${baseId}-title`} className="text-xs font-semibold text-text-secondary">
          نام قطعه
        </Label>
        <Input
          id={`${baseId}-title`}
          value={segment.title}
          onChange={(e) => onUpdateSegmentTitle(segment.id, e.target.value)}
          className="h-11 bg-bg-primary text-base @min-[720px]/easy-setup:h-9 @min-[720px]/easy-setup:text-sm"
        />
      </div>

      <div className="rounded-lg border border-border-color/70 bg-bg-primary/60 p-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-text-muted">پایه سخت‌افزار</span>
          <span dir="ltr" className="font-mono font-bold text-accent3">
            {formatSegmentPinLabel(segment)}
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className="text-text-muted">گروه</span>
          <span className="font-semibold text-text-primary">{segment.group || "عمومی"}</span>
        </div>
      </div>

      {!isInput && (
        <div className="space-y-2.5 rounded-xl border border-border-color/80 bg-bg-primary/45 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-text-primary">کنترل زنده</span>
            {!isAnalogOut && (
              <Button
                type="button"
                size="sm"
                variant={isPinOn ? "accent" : "outline"}
                onClick={() => onTogglePin(segment.pin)}
                aria-pressed={isPinOn}
                aria-label={isPinOn ? `خاموش کردن ${segment.title}` : `روشن کردن ${segment.title}`}
                className="min-h-11 text-xs @min-[720px]/easy-setup:min-h-8"
              >
                {isPinOn ? "روشن" : "خاموش"}
              </Button>
            )}
          </div>

          {isAnalogOut && (
            <div className="flex min-w-0 items-center gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant={isPinOn ? "accent" : "outline"}
                onClick={() => onTogglePin(segment.pin)}
                aria-pressed={isPinOn}
                aria-label={
                  isPinOn
                    ? `خاموش کردن خروجی PWM ${segment.title}`
                    : `روشن کردن خروجی PWM ${segment.title}`
                }
                className="min-h-11 min-w-[4.5rem] shrink-0 gap-1.5 px-2 text-xs @min-[720px]/easy-setup:min-h-9"
              >
                {isPinOn ? <Power className="size-3.5" /> : <PowerOff className="size-3.5" />}
                {isPinOn ? "روشن" : "خاموش"}
              </Button>
              <div className="min-w-0 flex-1">
                <DashboardSlider
                  defaultVariant="fluid"
                  label="شدت خروجی PWM"
                  value={livePercent}
                  min={0}
                  max={100}
                  step={1}
                  format={(val) => `${Math.round(val)}%`}
                  onValueChange={(pct) =>
                    onSetPinAnalog(segment.pin, percentToAnalogDuty(pct, pwmRes))
                  }
                />
              </div>
            </div>
          )}

          {!isAnalogOut && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs text-text-secondary">حالت عملکرد</span>
              <div className="flex gap-1">
                {(["switch", "push"] as const).map((mode) => {
                  const active = (segment.mode ?? "switch") === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onUpdateSegmentMode(segment.id, mode)}
                      className={`min-h-11 cursor-pointer rounded-md border px-2.5 text-xs font-semibold pointer-fine:min-h-8 ${
                        active
                          ? "border-accent3 bg-accent3/15 text-accent3"
                          : "border-border-color bg-bg-primary text-text-muted"
                      }`}
                    >
                      {mode === "switch" ? "کلید" : "لحظه‌ای"}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-xs text-text-secondary">دسته‌بندی</span>
            <div className="flex gap-1">
              {(["other", "lighting"] as const).map((cat) => {
                const resolvedCategory =
                  segment.outputCategory ??
                  (isLightingOutputSegment(segment) ? "lighting" : "other");
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={resolvedCategory === cat}
                    onClick={() => onUpdateOutputCategory(segment.id, cat)}
                    className={`min-h-11 cursor-pointer rounded-md border px-2.5 text-xs font-semibold pointer-fine:min-h-8 ${
                      resolvedCategory === cat
                        ? "border-accent3 bg-accent3/15 text-accent3"
                        : "border-border-color bg-bg-primary text-text-muted"
                    }`}
                  >
                    {cat === "lighting" ? "تجهیز روشنایی" : "سایر خروجی‌ها"}
                  </button>
                );
              })}
            </div>
          </div>

          {isAnalogOut && (
            <p className="text-xs tabular-nums text-text-muted">
              دقت PWM: {pwmRes} بیت (بیشینه {pwmMaxDuty})
            </p>
          )}
        </div>
      )}

      {isInput && (
        <div className="space-y-2 rounded-xl border border-accent3/35 bg-accent3/5 p-2.5">
          <div className="text-xs font-bold text-text-primary">
            {isAnalogIn ? "ورودی آنالوگ" : "ورودی دیجیتال"}
          </div>
          <p className="text-xs leading-relaxed tabular-nums text-text-secondary">
            {isAnalogIn
              ? `مقدار ${rawAnalog} از ${adcMax} · ${(segment.rule?.analogRanges?.length ?? 0) > 0 ? `${segment.rule?.analogRanges?.length ?? 0} بازه` : "بدون بازه"}`
              : `وضعیت: ${isPinOn ? "فعال" : "غیرفعال"} · ${
                  (segment.rule?.highActions?.length ?? 0) +
                    (segment.rule?.lowActions?.length ?? 0) >
                  0
                    ? `${(segment.rule?.highActions?.length ?? 0) + (segment.rule?.lowActions?.length ?? 0)} شرط برد`
                    : "بدون شرط"
                }`}
          </p>
          <Button
            type="button"
            variant="accent"
            size="sm"
            onClick={() => onOpenBoardRules(segment.id)}
            className="min-h-11 w-full gap-1.5 text-xs @min-[720px]/easy-setup:min-h-9"
          >
            <SlidersHorizontal className="size-3.5" aria-hidden="true" />
            <span>ویرایش شرط‌های برد</span>
          </Button>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-border-color pt-3">
        <span className="text-xs text-text-muted">حذف قطعه از داشبورد و سخت‌افزار</span>
        <DeleteButton
          size="sm"
          resetAfter={0}
          onConfirm={() => onRemoveSegment(segment.id)}
          label={`حذف ${segment.title}`}
        />
      </div>
    </div>
  );
}

interface MacroInspectorProps {
  macro: Macro;
  segments: readonly Segment[];
  pinsPwmResolution: Readonly<Record<string, number>>;
  onExecuteMacro: (macro: Macro) => void;
  onUpdateMacro: (macroId: string, updater: (prev: Macro) => Macro) => void;
  onDeleteMacro: (macroId: string) => void;
}

export function MacroNodeInspector({
  macro,
  segments,
  pinsPwmResolution,
  onExecuteMacro,
  onUpdateMacro,
  onDeleteMacro,
}: MacroInspectorProps) {
  const baseId = useId();
  const controllableOutputs = segments.filter(isControllableMacroOutput);

  const analogCount = macro.actions.filter((act) => {
    const targetSeg = segments.find((s) => s.pin.trim() === act.targetPin.trim());

    return Boolean(targetSeg && isAnalogOutputSegment(targetSeg));
  }).length;

  const httpCount = macro.actions.filter((act) => act.actionKind === "http").length;

  const digitalCount = macro.actions.length - analogCount - httpCount;

  const attachedPins = new Set(
    macro.actions
      .filter((act) => act.actionKind !== "http" && act.targetPin.trim())
      .map((act) => act.targetPin.trim()),
  );

  return (
    <div className="space-y-fluid-sm">
      <div className="flex min-w-0 items-center gap-2.5 rounded-xl border border-border-color bg-bg-primary/60 p-2.5 @min-[360px]/inspector:gap-3 @min-[360px]/inspector:p-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-card-hover-bg text-accent3 @min-[360px]/inspector:size-11">
          <MacroGlyph
            {...(macro.icon !== undefined ? { icon: macro.icon } : {})}
            className="size-4 @min-[360px]/inspector:size-5"
          />
        </span>
        <ul
          aria-label="انواع عملیات دکمه"
          className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-text-secondary"
        >
          {macro.actions.length === 0 ? (
            <li className="inline-flex h-5 items-center rounded-md border border-border-color bg-bg-primary px-1.5">
              بدون عملیات
            </li>
          ) : (
            <>
              {digitalCount > 0 && (
                <li className="inline-flex h-5 items-center rounded-md border border-border-color bg-bg-primary px-1.5 tabular-nums">
                  {digitalCount} دیجیتال
                </li>
              )}
              {analogCount > 0 && (
                <li className="inline-flex h-5 items-center rounded-md border border-border-color bg-bg-primary px-1.5 tabular-nums">
                  {analogCount} آنالوگ
                </li>
              )}
              {httpCount > 0 && (
                <li className="inline-flex h-5 items-center rounded-md border border-border-color bg-bg-primary px-1.5 tabular-nums">
                  {httpCount} HTTP
                </li>
              )}
            </>
          )}
        </ul>
      </div>

      <div className="grid items-start gap-fluid-sm @min-[360px]/inspector:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <div className="space-y-1.5">
          <Label htmlFor={`${baseId}-mtitle`}>نام دکمه</Label>
          <Input
            id={`${baseId}-mtitle`}
            value={macro.title}
            maxLength={40}
            placeholder="حالت سینما"
            onChange={(e) => onUpdateMacro(macro.id, (cur) => ({ ...cur, title: e.target.value }))}
            className="min-h-11 bg-bg-primary text-base pointer-fine:min-h-10 pointer-fine:text-sm"
          />
        </div>
        <div className="min-w-0 space-y-1.5 [&>div>span:first-child]:text-xs [&>div>span:first-child]:font-semibold">
          <DashboardIconPicker
            label="آیکون دکمه"
            isOptional
            selectedIcon={macro.icon ?? ""}
            onSelectIcon={(icon) => onUpdateMacro(macro.id, (cur) => ({ ...cur, icon }))}
            allowCustomText
            inputId={`${baseId}-micon`}
          />
        </div>
      </div>

      <Button
        type="button"
        variant="accent"
        size="sm"
        onClick={() => onExecuteMacro(macro)}
        className="min-h-11 w-full gap-1.5 text-xs font-semibold pointer-fine:min-h-9 pointer-fine:text-sm"
      >
        <Play className="size-4 shrink-0" aria-hidden="true" />
        <span>اجرای آزمایشی</span>
      </Button>

      <div className="space-y-fluid-xs border-t border-border-color pt-fluid-sm">
        <h2 className="heading-subgroup">عملیات‌ها</h2>

        {macro.actions.length === 0 && (
          <div className="flex items-start gap-2 rounded-xl border border-dashed border-border-color bg-bg-primary/40 px-3 py-2.5 text-xs leading-5 text-text-secondary">
            <Info
              className="mt-0.5 size-4 shrink-0 text-accent3"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <p className="text-pretty">
              {controllableOutputs.length > 0
                ? "هنوز عملیاتی ندارد. یکی از خروجی‌های زیر را اضافه کن یا با سیم از بوم وصل کن."
                : "هنوز عملیاتی ندارد. از زبانه «قطعه‌ها» خروجی بساز یا با سیم از بوم وصل کن."}
            </p>
          </div>
        )}

        {withStableActionEntries(macro.actions).map(({ action: act, index: idx, key }) => {
          const targetSeg = segments.find((s) => s.pin.trim() === act.targetPin.trim());
          const isAnalog = Boolean(targetSeg && isAnalogOutputSegment(targetSeg));

          const targetName =
            act.actionKind === "http"
              ? (act.httpRequest?.url ?? "درخواست HTTP")
              : (targetSeg?.title ?? `GPIO ${act.targetPin}`);

          const pinLabel = targetSeg ? formatSegmentPinLabel(targetSeg) : act.targetPin;

          const res = clampPwmResolution(
            pinsPwmResolution[act.targetPin] ?? targetSeg?.pwmResolution,
          );

          const pct =
            act.targetValue !== null &&
            act.targetValue !== undefined &&
            Number.isFinite(act.targetValue)
              ? analogDutyToPercent(act.targetValue, res)
              : act.actionOn
                ? 100
                : 0;

          return (
            <div
              key={key}
              className="min-w-0 space-y-2 rounded-xl border border-border-color bg-bg-primary/60 p-2.5"
            >
              <div className="flex min-w-0 items-center gap-2">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div
                    className="truncate text-xs font-semibold text-text-primary"
                    title={targetName}
                  >
                    {act.actionKind === "http" ? "درخواست HTTP" : targetName}
                  </div>
                  {act.actionKind === "http" ? (
                    <div dir="ltr" className="truncate text-xs text-text-muted" title={targetName}>
                      {targetName}
                    </div>
                  ) : (
                    <div className="truncate text-xs text-text-muted" title={pinLabel}>
                      <bdi dir="auto">{pinLabel}</bdi>
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {act.actionKind !== "http" && (
                    <Button
                      type="button"
                      size="sm"
                      variant={act.actionOn ? "accent" : "outline"}
                      aria-label={
                        act.actionOn ? `خاموش کردن ${targetName}` : `روشن کردن ${targetName}`
                      }
                      onClick={() =>
                        onUpdateMacro(macro.id, (cur) => ({
                          ...cur,
                          actions: cur.actions.map((item, aIdx) =>
                            aIdx === idx ? { ...item, actionOn: !item.actionOn } : item,
                          ),
                        }))
                      }
                      className="min-h-11 gap-1 px-2.5 text-xs font-semibold pointer-fine:min-h-8 pointer-fine:px-2"
                    >
                      {act.actionOn ? (
                        <Power className="size-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <PowerOff className="size-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{act.actionOn ? "روشن" : "خاموش"}</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={
                      act.actionKind === "http" ? "حذف عملیات HTTP" : `حذف عملیات ${targetName}`
                    }
                    onClick={() =>
                      onUpdateMacro(macro.id, (cur) => ({
                        ...cur,
                        actions: cur.actions.filter((_, aIdx) => aIdx !== idx),
                      }))
                    }
                    className="size-11 shrink-0 rounded-lg text-text-muted hover:bg-destructive-soft hover:text-destructive pointer-fine:size-8"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>

              {isAnalog && act.actionKind !== "http" && (
                <DashboardSlider
                  defaultVariant="fluid"
                  label="شدت"
                  matchControlHeight
                  value={pct}
                  min={0}
                  max={100}
                  step={1}
                  format={(val) => `${Math.round(val)}%`}
                  onValueChange={(nextPct) =>
                    onUpdateMacro(macro.id, (cur) => ({
                      ...cur,
                      actions: cur.actions.map((item, aIdx) =>
                        aIdx === idx
                          ? {
                              ...item,
                              analogMode: "set",
                              actionOn: nextPct > 0,
                              targetValue: percentToAnalogDuty(nextPct, res),
                            }
                          : item,
                      ),
                    }))
                  }
                />
              )}
            </div>
          );
        })}

        <div className="space-y-2 pt-1">
          <span className="block heading-subgroup">افزودن خروجی</span>
          {controllableOutputs.length > 0 ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                {controllableOutputs.map((seg) => {
                  const isAttached = attachedPins.has(seg.pin.trim());

                  return (
                    <Button
                      key={seg.id}
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isAttached}
                      aria-label={isAttached ? `${seg.title} متصل است` : `افزودن ${seg.title}`}
                      onClick={() => {
                        const cleanPin = seg.pin.trim();
                        const isAnalog = isAnalogOutputSegment(seg);

                        const res = clampPwmResolution(
                          pinsPwmResolution[cleanPin] ?? seg.pwmResolution,
                        );

                        onUpdateMacro(macro.id, (cur) => ({
                          ...cur,
                          actions: [
                            ...cur.actions,
                            {
                              actionKind: "segment",
                              targetPin: cleanPin,
                              actionOn: true,
                              ...(isAnalog ? { analogMode: "set" as const } : {}),
                              targetValue: isAnalog ? percentToAnalogDuty(80, res) : null,
                            },
                          ],
                        }));
                      }}
                      className={cn(
                        "min-h-11 max-w-full gap-1.5 rounded-lg px-2.5 text-xs font-semibold pointer-fine:min-h-8",
                        isAttached
                          ? "border-accent3/40 bg-accent3/10 text-accent3"
                          : "border-dashed text-text-secondary hover:border-accent3 hover:text-accent3",
                      )}
                    >
                      {isAttached ? (
                        <Check className="size-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Plus className="size-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span className="truncate">{seg.title}</span>
                    </Button>
                  );
                })}
              </div>
              {controllableOutputs.every((seg) => attachedPins.has(seg.pin.trim())) && (
                <p className="text-xs leading-5 text-text-muted">
                  همه خروجی‌ها به این دکمه وصل شده‌اند.
                </p>
              )}
            </>
          ) : (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-border-color/80 bg-bg-primary/60 px-3 py-2.5 text-xs leading-5 text-text-secondary"
            >
              <Info className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <p className="text-pretty">
                {controllableOutputs.length === 0
                  ? "خروجی دیجیتال یا PWM تعریف نشده است؛ از بخش «قطعه‌ها» خروجی بساز."
                  : "همه خروجی‌ها به این دکمه وصل شده‌اند."}
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="flex min-w-0 items-center justify-between gap-2 border-t border-border-color pt-fluid-sm">
        <span className="text-xs text-text-secondary">حذف دکمه</span>
        <DeleteButton
          size="sm"
          resetAfter={0}
          classNames={{
            root: "shrink-0",
            tile: "min-h-11 min-w-11 pointer-fine:min-h-8 pointer-fine:min-w-8",
          }}
          onConfirm={() => onDeleteMacro(macro.id)}
          label={`حذف ${macro.title || "دکمه سفارشی"}`}
        />
      </div>
    </div>
  );
}

interface VoiceInspectorProps {
  command: VoiceCommand;
  segments: readonly Segment[];
  macros: readonly Macro[];
  onUpdateCommand: (id: string, updater: (prev: VoiceCommand) => VoiceCommand) => void;
  onDeleteCommand: (id: string) => void;
}

export function VoiceNodeInspector({
  command,
  segments,
  macros,
  onUpdateCommand,
  onDeleteCommand,
}: VoiceInspectorProps) {
  const baseId = useId();
  const outputs = segments.filter((s) => !isReadOnlyInputSegment(s) && s.type !== "placeholder");
  const addedPins = new Set(
    command.actions
      .map((act) => act.targetPin?.trim())
      .filter((pin): pin is string => Boolean(pin)),
  );
  const addedMacroIds = new Set(
    command.actions.map((act) => act.targetMacro).filter((id): id is string => Boolean(id)),
  );
  const availableOutputs = outputs.filter((seg) => !addedPins.has(seg.pin.trim()));
  const availableMacros = macros.filter((m) => !addedMacroIds.has(m.id));

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor={`${baseId}-vphrase`} className="text-xs font-semibold text-text-secondary">
          عبارت فرمان صوتی
        </Label>
        <Input
          id={`${baseId}-vphrase`}
          value={command.phrase}
          onChange={(e) =>
            onUpdateCommand(command.id, (cur) => ({ ...cur, phrase: e.target.value }))
          }
          placeholder="چراغ حال را روشن کن"
          className="h-11 bg-bg-primary text-base @min-[720px]/easy-setup:h-9 @min-[720px]/easy-setup:text-sm"
        />
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-text-secondary">نوع تطابق</span>
        <div className="flex gap-1">
          {(["semantic", "exact"] as const).map((mode) => {
            const active = (command.matchingMode ?? "semantic") === mode;
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={active}
                title={mode === "semantic" ? "تطابق بر اساس معنا" : "تطابق دقیق با عبارت"}
                onClick={() =>
                  onUpdateCommand(command.id, (cur) => ({ ...cur, matchingMode: mode }))
                }
                className={`min-h-11 cursor-pointer rounded-md border px-2.5 text-xs font-semibold @min-[720px]/easy-setup:min-h-8 ${
                  active
                    ? "border-accent3 bg-accent3/15 text-accent3"
                    : "border-border-color bg-bg-primary text-text-muted"
                }`}
              >
                {mode === "semantic" ? "معنایی" : "دقیق"}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2 border-t border-border-color pt-2.5">
        <span className="block text-xs font-bold text-text-primary">
          عملیات فرمان ({command.actions.length})
        </span>

        {withStableActionEntries(command.actions).map(({ action: act, index: idx, key }) => {
          const macroTarget = act.targetMacro
            ? macros.find((m) => m.id === act.targetMacro)
            : undefined;

          const segTarget = act.targetPin
            ? segments.find((s) => s.pin.trim() === act.targetPin?.trim())
            : undefined;
          const actionTargetName = macroTarget
            ? `دکمه ${macroTarget.title}`
            : (segTarget?.title ?? `خروجی ${act.targetPin ?? "?"}`);

          return (
            <div
              key={key}
              className="flex items-center justify-between gap-2 rounded-lg border border-border-color bg-bg-primary/60 p-2 text-xs"
            >
              <span className="truncate font-semibold text-text-primary">
                {macroTarget
                  ? `دکمه: ${macroTarget.title}`
                  : (segTarget?.title ?? `GPIO ${act.targetPin ?? "?"}`)}
              </span>
              <div className="flex items-center gap-1">
                {!macroTarget && (
                  <button
                    type="button"
                    aria-label={
                      act.actionOn === false
                        ? `روشن کردن ${actionTargetName}`
                        : `خاموش کردن ${actionTargetName}`
                    }
                    onClick={() =>
                      onUpdateCommand(command.id, (cur) => ({
                        ...cur,
                        actions: cur.actions.map((item, aIdx) =>
                          aIdx === idx ? { ...item, actionOn: item.actionOn === false } : item,
                        ),
                      }))
                    }
                    className={`min-h-11 cursor-pointer rounded px-2.5 text-xs font-bold @min-[720px]/easy-setup:min-h-8 ${
                      act.actionOn === false
                        ? "bg-warning/15 text-warning"
                        : "bg-success/15 text-success"
                    }`}
                  >
                    {act.actionOn === false ? "خاموش" : "روشن"}
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`حذف ${actionTargetName} از فرمان`}
                  onClick={() =>
                    onUpdateCommand(command.id, (cur) => ({
                      ...cur,
                      actions: cur.actions.filter((_, aIdx) => aIdx !== idx),
                    }))
                  }
                  className="grid size-11 cursor-pointer place-items-center rounded-lg text-text-muted hover:bg-destructive-soft hover:text-destructive @min-[720px]/easy-setup:size-8"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}

        {availableOutputs.length > 0 || availableMacros.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {availableOutputs.map((seg) => (
              <button
                key={seg.id}
                type="button"
                onClick={() =>
                  onUpdateCommand(command.id, (cur) => ({
                    ...cur,
                    actions: [...cur.actions, { targetPin: seg.pin.trim(), actionOn: true }],
                  }))
                }
                className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-md border border-dashed border-border-color bg-bg-main px-2.5 text-xs font-semibold text-text-secondary hover:border-accent3 hover:text-accent3 @min-[720px]/easy-setup:min-h-8"
              >
                <Plus className="size-3" aria-hidden="true" />
                <span>{seg.title}</span>
              </button>
            ))}
            {availableMacros.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() =>
                  onUpdateCommand(command.id, (cur) => ({
                    ...cur,
                    actions: [...cur.actions, { targetMacro: m.id }],
                  }))
                }
                className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-md border border-dashed border-accent3/50 bg-accent3/5 px-2.5 text-xs font-semibold text-accent3 @min-[720px]/easy-setup:min-h-8"
              >
                <Plus className="size-3" aria-hidden="true" />
                <span>دکمه: {m.title}</span>
              </button>
            ))}
          </div>
        ) : (
          <p role="status" className="pt-1 text-xs leading-5 text-pretty text-text-muted">
            {outputs.length === 0 && macros.length === 0
              ? "هنوز خروجی یا دکمه‌ای برای وصل‌کردن نداری. از بخش «قطعه‌ها» خروجی و از «افزودن دکمه» دکمه بساز."
              : "همه خروجی‌ها و دکمه‌ها به این فرمان وصل شده‌اند."}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-border-color pt-3">
        <span className="text-xs text-text-muted">حذف فرمان صوتی</span>
        <DeleteButton
          size="sm"
          resetAfter={0}
          onConfirm={() => onDeleteCommand(command.id)}
          label={`حذف ${command.phrase}`}
        />
      </div>
    </div>
  );
}

export function LightingNodeInspector({
  snapshot,
  segments,
}: {
  snapshot: LightingEngineSnapshot;
  segments: readonly Segment[];
}) {
  const lightingSegments = segments.filter((s) => isLightingOutputSegment(s));
  const { config, isRunning } = snapshot;

  return (
    <div className="space-y-3">
      <Button
        type="button"
        variant={isRunning ? "destructive" : "accent"}
        size="sm"
        disabled={!isRunning && config.selectedSegmentIds.length === 0}
        onClick={() => (isRunning ? stopFlasher() : startFlasher())}
        className="min-h-11 w-full gap-1.5 text-xs font-bold @min-[720px]/easy-setup:min-h-9"
      >
        {isRunning ? (
          <>
            <Square className="size-3.5" aria-hidden="true" />
            <span>توقف رقص نور</span>
          </>
        ) : (
          <>
            <Play className="size-3.5" aria-hidden="true" />
            <span>شروع رقص نور</span>
          </>
        )}
      </Button>

      <div className="space-y-1.5">
        <span className="block text-xs font-bold text-text-primary">الگوی افکت</span>
        <div className="grid grid-cols-2 gap-1.5">
          {FLASHER_EFFECT_META.map((effect) => {
            const active = config.effectId === effect.id;

            return (
              <button
                key={effect.id}
                type="button"
                aria-pressed={active}
                onClick={() => updateFlasherConfig({ effectId: effect.id })}
                className={`min-h-11 cursor-pointer rounded-lg border px-2 py-2 text-start transition-colors @min-[720px]/easy-setup:min-h-9 ${
                  active
                    ? "border-accent3 bg-accent3/15 text-accent3"
                    : "border-border-color bg-bg-primary text-text-secondary hover:border-accent3/50"
                }`}
              >
                <div className="text-xs font-bold">{effect.title}</div>
                <div className="text-xs text-text-muted">{effect.badge}</div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="block text-xs font-bold text-text-primary">بازه شدت نور (%)</span>
        <AnalogRangeBarSlider
          compact
          domainMin={0}
          domainMax={100}
          minValue={config.minPercent}
          maxValue={config.maxPercent}
          unit="%"
          precision={0}
          tone="warning"
          ariaLabelPrefix="بازه شدت رقص نور"
          onRangeChange={(minPercent, maxPercent) =>
            updateFlasherConfig({ minPercent, maxPercent })
          }
        />
      </div>

      <div className="space-y-1.5">
        <span className="block text-xs font-bold text-text-primary">سرعت (میلی‌ثانیه)</span>
        <DashboardSlider
          defaultVariant="fluid"
          value={config.intervalMs}
          min={MIN_FLASHER_INTERVAL_MS}
          max={MAX_FLASHER_INTERVAL_MS}
          step={50}
          format={(ms) => `${Math.round(ms)}ms`}
          onValueChange={(intervalMs) => updateFlasherConfig({ intervalMs })}
        />
        <div className="flex flex-wrap gap-1">
          {SPEED_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              aria-pressed={config.intervalMs === preset.intervalMs}
              onClick={() => updateFlasherConfig({ intervalMs: preset.intervalMs })}
              className={`min-h-11 cursor-pointer rounded-md border px-2.5 text-xs font-semibold @min-[720px]/easy-setup:min-h-8 ${
                config.intervalMs === preset.intervalMs
                  ? "border-accent3 bg-accent3/15 text-accent3"
                  : "border-border-color bg-bg-primary text-text-muted"
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5 border-t border-border-color pt-2">
        <span className="block text-xs font-bold text-text-primary">
          چراغ‌های انتخاب‌شده ({config.selectedSegmentIds.length})
        </span>
        {lightingSegments.length === 0 ? (
          <p className="text-xs leading-5 text-pretty text-text-muted">
            هنوز خروجی روشنایی نداری. یک خروجی را انتخاب کن و دسته‌بندی‌اش را «تجهیز روشنایی» بگذار.
          </p>
        ) : (
          <div className="flex flex-wrap gap-1">
            {lightingSegments.map((seg) => {
              const selected = config.selectedSegmentIds.includes(seg.id);

              return (
                <button
                  key={seg.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    const next = selected
                      ? config.selectedSegmentIds.filter((id) => id !== seg.id)
                      : [...config.selectedSegmentIds, seg.id];

                    updateFlasherConfig({ selectedSegmentIds: next });
                  }}
                  className={`min-h-11 cursor-pointer rounded-md border px-2.5 text-xs font-semibold @min-[720px]/easy-setup:min-h-8 ${
                    selected
                      ? "border-success/60 bg-success/15 text-success"
                      : "border-border-color bg-bg-primary text-text-muted"
                  }`}
                >
                  {seg.title}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="space-y-1 border-t border-border-color pt-2">
        <span className="block text-xs text-text-secondary">رفتار هنگام توقف</span>
        <div className="grid grid-cols-3 gap-1">
          {STOP_BEHAVIOR_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={config.stopBehavior === opt.value}
              onClick={() => updateFlasherConfig({ stopBehavior: opt.value })}
              className={`min-h-11 cursor-pointer rounded-md border px-1.5 py-1 text-xs font-semibold @min-[720px]/easy-setup:min-h-8 ${
                config.stopBehavior === opt.value
                  ? "border-accent3 bg-accent3/15 text-accent3"
                  : "border-border-color bg-bg-primary text-text-muted"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SystemSettingsNodeInspector({
  onSyncCloud,
  onOpenSettingsTab,
}: {
  onSyncCloud: () => void;
  onOpenSettingsTab: (tab: string) => void;
}) {
  const isDark = useIoTStore((s) => s.isDark);
  const toggleTheme = useIoTStore((s) => s.toggleTheme);
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const setAnimationsEnabled = useIoTStore((s) => s.setAnimationsEnabled);
  const manualSaveMode = useIoTStore((s) => s.manualSaveMode);
  const setManualSaveMode = useIoTStore((s) => s.setManualSaveMode);
  const headerTitle = useIoTStore((s) => s.headerTitle);
  const setHeaderTitle = useIoTStore((s) => s.setHeaderTitle);
  const workspaceDisplayMode = useIoTStore((s) => s.workspaceDisplayMode);
  const setWorkspaceDisplayMode = useIoTStore((s) => s.setWorkspaceDisplayMode);
  const reduceMotion = useDashboardReducedMotion();
  const titleId = useId();

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor={titleId} className="text-xs font-semibold text-text-secondary">
          عنوان داشبورد
        </Label>
        <Input
          id={titleId}
          value={headerTitle}
          onChange={(e) => setHeaderTitle(e.target.value)}
          className="h-11 bg-bg-primary text-base @min-[720px]/easy-setup:h-9 @min-[720px]/easy-setup:text-sm"
        />
      </div>

      <div className="space-y-1.5">
        <span className="block text-xs font-semibold text-text-secondary">حالت نمایش خانه</span>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { id: "grid", label: "شبکه‌ای" },
              { id: "trellis", label: "ترلیس" },
              { id: "canvas", label: "بوم آزاد" },
              { id: "spatial", label: "سه‌بعدی" },
            ] as const
          ).map((mode) => (
            <Button
              key={mode.id}
              type="button"
              size="sm"
              variant={workspaceDisplayMode === mode.id ? "accent" : "outline"}
              aria-pressed={workspaceDisplayMode === mode.id}
              onClick={() => setWorkspaceDisplayMode(mode.id)}
              className="min-h-11 w-full px-2 text-xs font-semibold @min-[720px]/easy-setup:min-h-8"
            >
              {mode.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="space-y-1 rounded-xl border border-border-color bg-bg-primary/60 p-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          role="switch"
          aria-checked={isDark}
          onClick={toggleTheme}
          className="min-h-11 w-full justify-between px-2 text-xs font-semibold text-text-primary hover:bg-card-bg-solid @min-[720px]/easy-setup:min-h-9"
        >
          <span>تم تیره</span>
          <GrainToggleEffect
            value={isDark}
            size="xs"
            onColor="var(--accent3)"
            offColor="var(--bg-main)"
            reducedMotion={reduceMotion}
          />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          role="switch"
          aria-checked={animationsEnabled}
          onClick={() => setAnimationsEnabled(!animationsEnabled)}
          className="min-h-11 w-full justify-between px-2 text-xs font-semibold text-text-primary hover:bg-card-bg-solid @min-[720px]/easy-setup:min-h-9"
        >
          <span>انیمیشن‌های رابط کاربری</span>
          <GrainToggleEffect
            value={animationsEnabled}
            size="xs"
            onColor="var(--accent3)"
            offColor="var(--bg-main)"
            reducedMotion={reduceMotion}
          />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          role="switch"
          aria-checked={manualSaveMode}
          onClick={() => setManualSaveMode(!manualSaveMode)}
          className="min-h-11 w-full justify-between px-2 text-xs font-semibold text-text-primary hover:bg-card-bg-solid @min-[720px]/easy-setup:min-h-9"
        >
          <span>حالت ذخیره دستی</span>
          <GrainToggleEffect
            value={manualSaveMode}
            size="xs"
            onColor="var(--warning)"
            offColor="var(--bg-main)"
            reducedMotion={reduceMotion}
          />
        </Button>
      </div>

      <Button
        type="button"
        variant="accent"
        size="sm"
        onClick={onSyncCloud}
        className="min-h-11 w-full gap-1.5 text-xs font-bold @min-[720px]/easy-setup:min-h-9"
      >
        <RefreshCw className="size-3.5" aria-hidden="true" />
        <span>ذخیره و همگام‌سازی تنظیمات</span>
      </Button>

      <div className="grid grid-cols-2 gap-1.5 border-t border-border-color pt-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onOpenSettingsTab("mqtt")}
          className="min-h-11 w-full px-2 text-xs font-semibold @min-[720px]/easy-setup:min-h-9"
        >
          تنظیمات MQTT
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onOpenSettingsTab("wifi")}
          className="min-h-11 w-full px-2 text-xs font-semibold @min-[720px]/easy-setup:min-h-9"
        >
          تنظیمات Wi-Fi
        </Button>
      </div>
    </div>
  );
}

export function AutomationSummaryInspector({
  automation,
  onToggleEnabled,
  onOpenAutomations,
  onDeleteAutomation,
}: {
  automation: Automation;
  onToggleEnabled: () => void;
  onOpenAutomations: () => void;
  onDeleteAutomation: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-border-color bg-bg-primary/60 p-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate font-bold text-text-primary">{automation.title}</span>
          <span
            className={`shrink-0 rounded-md border px-2 py-0.5 text-xs font-bold ${
              automation.enabled
                ? "border-success/50 bg-success/15 text-success"
                : "border-border-color bg-card-bg-solid text-text-muted"
            }`}
          >
            {automation.enabled ? "فعال" : "غیرفعال"}
          </span>
        </div>
        <div className="mt-1 tabular-nums text-text-muted">
          ساعت {automation.time} ·{" "}
          {automation.actions.length > 0 ? `${automation.actions.length} عملیات` : "بدون عملیات"}
        </div>
      </div>

      <Button
        type="button"
        variant={automation.enabled ? "outline" : "accent"}
        size="sm"
        onClick={onToggleEnabled}
        className="min-h-11 w-full text-xs @min-[720px]/easy-setup:min-h-9"
      >
        {automation.enabled ? "غیرفعال کردن اتوماسیون" : "فعال کردن اتوماسیون"}
      </Button>

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onOpenAutomations}
        className="min-h-11 w-full text-xs @min-[720px]/easy-setup:min-h-9"
      >
        مدیریت اتوماسیون
      </Button>

      <div className="flex items-center justify-between border-t border-border-color pt-3">
        <span className="text-xs text-text-muted">حذف اتوماسیون</span>
        <DeleteButton
          size="sm"
          resetAfter={0}
          onConfirm={onDeleteAutomation}
          label={`حذف ${automation.title}`}
        />
      </div>
    </div>
  );
}
