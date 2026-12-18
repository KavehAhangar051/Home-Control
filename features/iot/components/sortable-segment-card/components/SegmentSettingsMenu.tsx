import { Sparkles, Square, X } from "@/components/ui/dashboard-direct-icons";
import { AnimatePresence, m } from "motion/react";
import dynamic from "next/dynamic";
import React from "react";
import { createPortal } from "react-dom";
import { CenterMorphModal } from "@/components/motion/center-morph-modal";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Button } from "@/components/ui/button";
import { DeleteButton } from "@/components/ui/delete-button";
import { Select } from "@/components/ui/select";
import { useOptionalDashboardActions } from "@/features/dashboard";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  adcValueToPercent,
  adcValueToVoltage,
  clampAdcResolution,
  clampAdcValue,
  getAdcMaxValue,
  isAnalogInputSegment,
  isReadOnlyInputSegment,
} from "@/features/iot/utils/analogInput";
import {
  analogDutyToPercent,
  clampAnalogValue,
  clampPwmFrequency,
  clampPwmResolution,
  getAnalogMaxDuty,
  isAnalogOutputSegment,
} from "@/features/iot/utils/analogOutput";
import { getSegmentIcon, hasIcon } from "@/features/iot/utils/icons";
import {
  isLightingOutputSegment,
  isOutputSegmentType,
  OUTPUT_DEVICE_CATEGORY_OPTIONS,
} from "@/features/iot/utils/outputDevice";
import { toggleSingleSegmentFlasher, useIsSegmentFlashing } from "@/features/lighting";
import { PresenceGate } from "@/lib/presence-gate";
import type { SegmentData } from "../core/types";
import type { SegmentMenuPosition } from "../hooks/useCardHeaderLayout";
import SegmentControls from "./SegmentControls";

const AnalogInputConfigEditor = dynamic(() => import("./AnalogInputConfigEditor"), {
  ssr: false,
});

interface SegmentSettingsMenuProps {
  segment: SegmentData;
  isSettingsOpen: boolean;
  onCloseMenu: () => void;
  onExitComplete?: () => void;
  menuPosition: SegmentMenuPosition | null;
  menuRef: React.RefObject<HTMLDivElement | null>;
  showIconInMenu: boolean;
  isPinOn: boolean;
  isUltraCompact: boolean;
  onRemove: (id: string) => void;
  onUpdateSegmentMode?: (id: string, mode: "switch" | "push") => void;
  onUpdateSegmentAutoOff?: (id: string, autoOff: number) => void;
  mode: "switch" | "push";
  countdown?: number | null;
  autoOffMenuProps: {
    showAutoOffMenu: boolean;
    setShowAutoOffMenu: (val: boolean) => void;
    autoOffButtonRef: React.RefObject<HTMLButtonElement | null>;
    autoOffMenuRef: React.RefObject<HTMLDivElement | null>;
  };
}

/**
 * Popover settings panel for an individual Smart Home device segment.
 * Portaled to document.body so it always stacks above all segment cards,
 * group containers, and Trellis panels without clipping.
 */
export default function SegmentSettingsMenu({
  segment,
  isSettingsOpen,
  onCloseMenu,
  onExitComplete,
  menuRef,
  isPinOn,
  onRemove,
  onUpdateSegmentMode,
  onUpdateSegmentAutoOff,
  mode,
  countdown,
  autoOffMenuProps,
}: SegmentSettingsMenuProps) {
  const dashboard = useOptionalDashboardActions();
  const handleUpdateOutputCategory = dashboard?.handleUpdateOutputCategory;
  const handleUpdateOutputPolarity = dashboard?.handleUpdateOutputPolarity;
  const invertOutput = useIoTStore(
    (state) => state.segments.find((item) => item.id === segment.id)?.invertOutput === true,
  );
  const setActiveWorkspaceView = useIoTStore((s) => s.setActiveWorkspaceView);
  const setActiveLightingTab = useIoTStore((s) => s.setActiveLightingTab);
  const isSegmentFlashing = useIsSegmentFlashing(segment.id);
  const liveAnalogValue = useIoTStore((s) => s.pinsAnalogValue[segment.pin]);
  const livePwmResolution = useIoTStore((s) => s.pinsPwmResolution[segment.pin]);
  const reduceMotion = useDashboardReducedMotion();
  const isAnalogOutput = isAnalogOutputSegment(segment);
  const isAnalogInput = isAnalogInputSegment(segment);
  const isReadOnlyInput = isReadOnlyInputSegment(segment);
  const isOutputSegment = isOutputSegmentType(segment.type);
  const isLightingOutput = isLightingOutputSegment(segment);

  const isFlashingHere = isLightingOutput && isSegmentFlashing;

  const pwmRes = clampPwmResolution(livePwmResolution ?? segment.pwmResolution);
  const pwmFreq = clampPwmFrequency(segment.pwmFrequency);
  const maxDuty = getAnalogMaxDuty(pwmRes);

  const currentDuty =
    liveAnalogValue !== undefined
      ? clampAnalogValue(liveAnalogValue, pwmRes)
      : isPinOn
        ? clampAnalogValue(segment.analogValue ?? maxDuty, pwmRes)
        : 0;

  const currentPercent = analogDutyToPercent(currentDuty, pwmRes);

  const adcRes = clampAdcResolution(livePwmResolution ?? segment.adcResolution);
  const adcMax = getAdcMaxValue(adcRes);
  const adcRaw = clampAdcValue(liveAnalogValue ?? segment.analogValue ?? 0, adcRes);
  const adcPercent = adcValueToPercent(adcRaw, adcRes);
  const adcVoltage = adcValueToVoltage(adcRaw, adcRes);

  React.useEffect(() => {
    if (!isSettingsOpen) return;
    const frame = requestAnimationFrame(() => menuRef.current?.focus({ preventScroll: true }));

    return () => cancelAnimationFrame(frame);
  }, [isSettingsOpen, menuRef]);

  if (typeof document === "undefined") return null;

  const menuNode = (
    <CenterMorphModal
      key="segment-settings-menu"
      ref={menuRef}
      reducedMotion={reduceMotion}
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="segment-settings-title"
      tabIndex={-1}
      className="fixed inset-0 z-[180] m-auto flex h-fit max-h-[min(90dvh,48rem)] w-[min(100%-1rem,32rem)] max-w-full flex-col overflow-hidden rounded-2xl border border-border-color bg-card-bg-solid shadow-2xl outline-none sm:w-[min(100%-2rem,34rem)]"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onCloseMenu();

          return;
        }

        if (event.key === "Tab") {
          const focusable = event.currentTarget.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          );

          const first = focusable[0];
          const last = focusable[focusable.length - 1];

          if (!first || !last) {
            event.preventDefault();
          } else if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <PresenceGate>
        {({ gate }) => (
          <div
            inert={gate.inert}
            style={gate.style}
            className="relative flex min-h-0 w-full flex-1 flex-col gap-4 overflow-y-auto overscroll-contain bg-card-bg-solid p-4 text-start [scrollbar-gutter:stable] sm:gap-5 sm:p-6"
          >
            {/* Segment Identity & Pin Metadata */}
            <div className="flex items-center justify-between gap-3 border-b border-border-color pb-4">
              <div className="flex min-w-0 items-center gap-2">
                <div
                  className={`size-10 rounded-xl flex items-center justify-center shrink-0 ${
                    isPinOn
                      ? "bg-accent3-transparent text-accent3"
                      : "bg-muted text-muted-foreground"
                  }`}
                  aria-hidden="true"
                >
                  {segment.icon && !hasIcon(segment.icon) ? (
                    <span className="text-xs leading-none flex items-center justify-center size-4">
                      {segment.icon}
                    </span>
                  ) : (
                    React.createElement(getSegmentIcon(segment.icon), { className: "size-4" })
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <span
                    id="segment-settings-title"
                    className="block truncate font-sans text-sm font-bold text-text-primary"
                    title={segment.title}
                  >
                    {segment.title}
                  </span>
                  <span className="mt-1 block text-xs tabular-nums text-text-muted">
                    پایه{" "}
                    <bdi dir="ltr" className="tabular-nums">
                      {segment.pin}
                    </bdi>{" "}
                    ·{" "}
                    {isAnalogOutput ? (
                      <bdi dir="ltr" className="tabular-nums">
                        {currentPercent}% ({currentDuty}/{maxDuty})
                      </bdi>
                    ) : isAnalogInput ? (
                      <bdi dir="ltr" className="tabular-nums">
                        {adcPercent}% · ~{adcVoltage}V ({adcRaw}/{adcMax})
                      </bdi>
                    ) : isPinOn ? (
                      "روشن"
                    ) : (
                      "خاموش"
                    )}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseMenu}
                aria-label="بستن تنظیمات قطعه"
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-text-muted hover:bg-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            {/* PWM Hardware Metadata for analog_output */}
            {isAnalogOutput && (
              <section aria-label="مشخصات خروجی آنالوگ" className="grid grid-cols-2 gap-3">
                <div className="min-w-0 rounded-2xl border border-border-color bg-secondary p-3 sm:p-4">
                  <span className="block text-xs font-medium text-text-muted">رزولوشن PWM</span>
                  <span
                    className="mt-2 block truncate font-mono text-sm font-bold text-text-primary"
                    dir="ltr"
                  >
                    {pwmRes}-bit
                  </span>
                  <span className="mt-0.5 flex items-center gap-1 text-[11px] text-text-muted">
                    <span>بازه</span>
                    <bdi dir="ltr">0–{maxDuty}</bdi>
                  </span>
                </div>
                <div className="min-w-0 rounded-2xl border border-border-color bg-secondary p-3 sm:p-4">
                  <span className="block text-xs font-medium text-text-muted">فرکانس LEDC</span>
                  <span
                    className="mt-2 block font-mono text-sm font-bold text-text-primary"
                    dir="ltr"
                  >
                    {pwmFreq} Hz
                  </span>
                  <span className="mt-0.5 block text-[11px] text-text-muted">فرکانس خروجی</span>
                </div>
              </section>
            )}

            {/* Live ADC1 Parameter Editor for analog_input */}
            {isAnalogInput && <AnalogInputConfigEditor segment={segment} onApplied={onCloseMenu} />}

            {/* Mode & Auto-Off Timer Controls */}
            {onUpdateSegmentMode && !isReadOnlyInput && (
              <section className="flex flex-col gap-2.5">
                <div>
                  <h3 className="heading-group">
                    {isAnalogOutput ? "تایمر خاموشی خودکار" : "حالت کلید و تایمر خودکار"}
                  </h3>
                  {isAnalogOutput && (
                    <p className="mt-1 text-xs leading-relaxed text-text-muted">
                      پس از زمان تعیین‌شده، خروجی به‌طور خودکار خاموش می‌شود.
                    </p>
                  )}
                </div>
                <div
                  className={`flex min-h-16 rounded-2xl border border-border-color bg-secondary p-3 ${isAnalogOutput ? "items-center justify-center" : "flex-col items-stretch gap-3"}`}
                >
                  <SegmentControls
                    segment={segment}
                    mode={mode}
                    onUpdateSegmentMode={onUpdateSegmentMode}
                    onUpdateSegmentAutoOff={onUpdateSegmentAutoOff}
                    countdown={countdown}
                    {...autoOffMenuProps}
                    inlineAutoOff
                  />
                </div>
              </section>
            )}

            {/* Output Device Category (Lighting vs Other) */}
            {isOutputSegment && handleUpdateOutputCategory && (
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-semibold text-text-secondary">
                  نوع دستگاه متصل
                </span>
                <Select
                  aria-label={`نوع دستگاه متصل به ${segment.title}`}
                  value={segment.outputCategory === "lighting" ? "lighting" : "other"}
                  onChange={(event) => {
                    const next = event.target.value;

                    if (next === "lighting" || next === "other") {
                      handleUpdateOutputCategory(segment.id, next);
                    }
                  }}
                  className="min-h-11 rounded-xl font-sans text-xs"
                >
                  {OUTPUT_DEVICE_CATEGORY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value} className="bg-card-bg-solid">
                      {option.label}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            {isOutputSegment && handleUpdateOutputPolarity && (
              <label className="flex min-h-11 items-center gap-3 rounded-xl border border-border-color bg-secondary p-3">
                <input
                  type="checkbox"
                  checked={invertOutput}
                  onChange={(event) => handleUpdateOutputPolarity(segment.id, event.target.checked)}
                />
                <span className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-text-primary">وارونگی خروجی</span>
                  <span className="text-xs leading-relaxed text-text-muted">
                    {isAnalogOutput
                      ? "مثلاً ۷۰٪ در داشبورد، حدود ۳۰٪ برای ESP می‌فرستد."
                      : "روشن در داشبورد، سطح پایین (۰) برای ESP می‌فرستد."}{" "}
                    تغییر از فرمان بعدی اعمال می‌شود.
                  </span>
                </span>
              </label>
            )}

            {/* Flasher / Light-Show Controls — strictly exposed only for lighting outputs */}
            {isLightingOutput && (
              <div className="flex flex-col gap-1.5 rounded-xl border border-accent3/30 bg-accent3/8 p-2.5">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-text-primary">
                  <Sparkles className="size-3.5 text-accent3" aria-hidden="true" />
                  <span>رقص نور و فلاشر</span>
                </span>
                <div className="grid grid-cols-1 gap-1.5 min-[320px]:grid-cols-2">
                  <Button
                    variant={isFlashingHere ? "destructive" : "accent"}
                    size="sm"
                    onClick={() => toggleSingleSegmentFlasher(segment.id)}
                    className="min-h-11 min-w-11 gap-1 px-2 text-[11px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                  >
                    {isFlashingHere ? (
                      <>
                        <Square className="size-3 fill-current" aria-hidden="true" />
                        <span>توقف فلاشر</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="size-3" aria-hidden="true" />
                        <span>شروع فلاشر</span>
                      </>
                    )}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      onCloseMenu();
                      setActiveLightingTab("flasher");
                      setActiveWorkspaceView("lighting");
                    }}
                    className="min-h-11 min-w-11 px-2 text-[11px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                  >
                    مدیریت روشنایی
                  </Button>
                </div>
              </div>
            )}

            {/* Destructive Action */}
            <div className="pt-1.5 border-t border-border-color">
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-secondary">
                <span className="text-xs font-bold text-destructive truncate">
                  حذف این قطعه از داشبورد
                </span>
                <DeleteButton
                  size="default"
                  resetAfter={0}
                  onConfirm={() => {
                    onCloseMenu();
                    onRemove(segment.id);
                  }}
                  label={`حذف قطعه ${segment.title}`}
                />
              </div>
            </div>
          </div>
        )}
      </PresenceGate>
    </CenterMorphModal>
  );

  return createPortal(
    <>
      <AnimatePresence>
        {isSettingsOpen && (
          <m.button
            key="segment-settings-backdrop"
            type="button"
            aria-label="بستن تنظیمات قطعه"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={reduceMotion ? { duration: 0 } : { duration: 0.18 }}
            className="fixed inset-0 z-[179] cursor-default bg-black/45 backdrop-blur-[2px]"
            onClick={onCloseMenu}
          />
        )}
      </AnimatePresence>
      <AnimatePresence onExitComplete={onExitComplete}>
        {isSettingsOpen && menuNode}
      </AnimatePresence>
    </>,
    document.body,
  );
}
