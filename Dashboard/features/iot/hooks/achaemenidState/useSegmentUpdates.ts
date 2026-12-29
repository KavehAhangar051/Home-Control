import { useCallback } from "react";
import type { SegmentRule } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { isSegmentRuleActive } from "@/features/iot/services/cloudflare/mappers";
import { defaultDeviceSyncGateway } from "@/features/iot/services/deviceGatewayAdapter";
import { withSegmentPublishers } from "@/features/iot/services/mqtt/lazyPublishers";
import { saveSegmentRuleEdits } from "@/features/iot/services/segmentRuleJournal";
import {
  type AnalogInputSegmentOptions,
  clampAdcResolution,
  getDefaultAnalogInputInterpretation,
  isAnalogInputSegment,
  isReadOnlyInputSegment,
  isValidAdc1Pin,
  normalizeAnalogInputConfig,
  normalizeAnalogInputInterpretation,
  rescaleAnalogInputInterpretation,
} from "@/features/iot/utils/analogInput";
import { isValidManagedPin, isVirtualSegment } from "@/features/iot/utils/auxNodeUtils";
import { isOutputSegmentType, type OutputDeviceCategory } from "@/features/iot/utils/outputDevice";
import {
  canBridgeUserEditHardwareConfig,
  getActiveAuthUserSnapshot,
  reportAuthAuditEvent,
} from "@/lib/authSessionBridge";
import { persistLocalEspConfigSnapshot } from "./core/buildEspConfig";
import { validateAnalogRangeRuleList, validateRuleActionList } from "./core/segmentOperations";

function canEditSegmentConfig(target: string): boolean {
  if (canBridgeUserEditHardwareConfig(getActiveAuthUserSnapshot())) {
    return true;
  }

  reportAuthAuditEvent({
    action: "access.denied",
    target,
    allowed: false,
    detail: "تلاش برای تغییر تنظیمات سگمنت بدون مجوز پیکربندی سخت‌افزار",
  });
  useIoTStore.getState().showToast("مجوز ویرایش تنظیمات قطعات را نداری.", "error");

  return false;
}

export function useSegmentUpdates() {
  const setSegments = useIoTStore((state) => state.setSegments);

  const handleUpdateSegmentMode = useCallback(
    (id: string, mode: "switch" | "push") => {
      if (!canEditSegmentConfig(`segment:mode:${id}`)) return;

      setSegments((prev) => {
        const target = prev.find((s) => s.id === id);

        if (!target || target.mode === mode) return prev;

        return prev.map((s) => (s.id === id ? { ...s, mode } : s));
      });
      void persistLocalEspConfigSnapshot();
    },
    [setSegments],
  );

  const handleUpdateSegmentAutoOff = useCallback(
    (id: string, auto_off: number) => {
      if (!canEditSegmentConfig(`segment:auto_off:${id}`)) return;

      setSegments((prev) => {
        const target = prev.find((s) => s.id === id);

        if (!target || target.auto_off === auto_off) return prev;

        return prev.map((s) => (s.id === id ? { ...s, auto_off } : s));
      });
      void persistLocalEspConfigSnapshot();
    },
    [setSegments],
  );

  const handleUpdateSegmentRule = useCallback(
    (id: string, rule: SegmentRule) => {
      if (!canEditSegmentConfig(`segment:rule:${id}`)) return;

      const store = useIoTStore.getState();
      const targetSegment = store.segments.find((segment) => segment.id === id);

      if (!targetSegment || !isReadOnlyInputSegment(targetSegment)) {
        store.showToast("قطعه ورودی مورد نظر در داشبورد پیدا نشد.", "error");

        return;
      }

      const inputPin = Number(targetSegment.pin);

      if (!isValidManagedPin(inputPin)) {
        store.showToast("شماره پایه قطعه ورودی معتبر نیست.", "error");

        return;
      }

      if (isAnalogInputSegment(targetSegment) && rule.analogRanges !== undefined) {
        const rangeError = validateAnalogRangeRuleList(
          rule.analogRanges,
          targetSegment.pin,
          targetSegment.adcResolution,
          store.segments,
        );

        if (rangeError !== null) {
          store.showToast(`خطا در بازه آنالوگ: ${rangeError}`, "error");

          return;
        }

        const nextRule: SegmentRule = {
          ...rule,
          active: isSegmentRuleActive(rule),
        };

        saveSegmentRuleEdits([
          {
            segmentId: id,
            rule: nextRule,
            ...(targetSegment.adcResolution !== undefined
              ? { adcResolution: targetSegment.adcResolution }
              : {}),
          },
        ]);
        setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, rule: nextRule } : s)));
        void persistLocalEspConfigSnapshot();
        const analogRanges = rule.analogRanges;
        const segmentsSnapshot = store.segments;
        withSegmentPublishers(({ publishUpdateAnalogRangeRulesCommand }) => {
          publishUpdateAnalogRangeRulesCommand(inputPin, analogRanges, segmentsSnapshot);
        });

        return;
      }

      const errorMessage =
        validateRuleActionList(rule.highActions, store.segments, targetSegment.pin) ??
        validateRuleActionList(rule.lowActions, store.segments, targetSegment.pin);

      if (errorMessage !== null) {
        store.showToast(`خطا در پایه: ${errorMessage}`, "error");

        return;
      }

      const nextRule: SegmentRule = {
        ...rule,
        active: isSegmentRuleActive(rule),
      };

      saveSegmentRuleEdits([
        {
          segmentId: id,
          rule: nextRule,
          ...(targetSegment.adcResolution !== undefined
            ? { adcResolution: targetSegment.adcResolution }
            : {}),
        },
      ]);
      setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, rule: nextRule } : s)));
      void persistLocalEspConfigSnapshot();
      const highActions = rule.highActions || [];
      const lowActions = rule.lowActions || [];
      const segmentsSnapshot = store.segments;
      withSegmentPublishers(({ publishUpdateRuleCommand }) => {
        publishUpdateRuleCommand(inputPin, highActions, lowActions, segmentsSnapshot);
      });
    },
    [setSegments],
  );

  const handleUpdateAnalogInputConfig = useCallback(
    (id: string, config: AnalogInputSegmentOptions): boolean => {
      if (!canEditSegmentConfig(`segment:adc:${id}`)) return false;

      const store = useIoTStore.getState();
      const targetSegment = store.segments.find((segment) => segment.id === id);

      if (!targetSegment || !isAnalogInputSegment(targetSegment)) {
        store.showToast("قطعه ورودی آنالوگ مورد نظر پیدا نشد.", "error");

        return false;
      }

      if (!isVirtualSegment(targetSegment) && !isValidAdc1Pin(targetSegment.pin)) {
        store.showToast("پایه انتخاب‌شده جزء کانال‌های مجاز ADC1 نیست.", "error");

        return false;
      }

      const previousResolution = clampAdcResolution(targetSegment.adcResolution);
      const nextSource = config.source ?? targetSegment.analogInputSource ?? "sensor";

      const nextAdcResolution = config.adcResolution ?? targetSegment.adcResolution;
      const nextAdcSampleIntervalMs =
        config.adcSampleIntervalMs ?? targetSegment.adcSampleIntervalMs;
      const nextAdcDeltaThreshold = config.adcDeltaThreshold ?? targetSegment.adcDeltaThreshold;
      const nextAdcHighThreshold = config.adcHighThreshold ?? targetSegment.adcHighThreshold;
      const nextAdcLowThreshold = config.adcLowThreshold ?? targetSegment.adcLowThreshold;

      const normalized = normalizeAnalogInputConfig({
        ...(nextAdcResolution !== undefined ? { adcResolution: nextAdcResolution } : {}),
        ...(nextAdcSampleIntervalMs !== undefined
          ? { adcSampleIntervalMs: nextAdcSampleIntervalMs }
          : {}),
        ...(nextAdcDeltaThreshold !== undefined
          ? { adcDeltaThreshold: nextAdcDeltaThreshold }
          : {}),
        ...(nextAdcHighThreshold !== undefined ? { adcHighThreshold: nextAdcHighThreshold } : {}),
        ...(nextAdcLowThreshold !== undefined ? { adcLowThreshold: nextAdcLowThreshold } : {}),
      });

      const currentInterpretation =
        targetSegment.analogInterpretation ??
        getDefaultAnalogInputInterpretation(previousResolution);

      const rescaledInterpretation = rescaleAnalogInputInterpretation(
        currentInterpretation,
        nextSource,
        previousResolution,
        normalized.adcResolution,
      );

      const nextInterpretation = normalizeAnalogInputInterpretation(
        config.interpretation ?? rescaledInterpretation,
        nextSource,
        normalized.adcResolution,
      );

      setSegments((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                adcResolution: normalized.adcResolution,
                adcSampleIntervalMs: normalized.adcSampleIntervalMs,
                adcDeltaThreshold: normalized.adcDeltaThreshold,
                adcHighThreshold: normalized.adcHighThreshold,
                adcLowThreshold: normalized.adcLowThreshold,
                analogInputSource: nextSource,
                analogInterpretation: nextInterpretation,
              }
            : s,
        ),
      );

      store.setPinsPwmResolution((prev) =>
        prev[targetSegment.pin] === normalized.adcResolution
          ? prev
          : { ...prev, [targetSegment.pin]: normalized.adcResolution },
      );
      void persistLocalEspConfigSnapshot();

      const previousAdcConfig = normalizeAnalogInputConfig(targetSegment);

      const hasAdcChanges =
        normalized.adcResolution !== previousAdcConfig.adcResolution ||
        normalized.adcSampleIntervalMs !== previousAdcConfig.adcSampleIntervalMs ||
        normalized.adcDeltaThreshold !== previousAdcConfig.adcDeltaThreshold ||
        normalized.adcHighThreshold !== previousAdcConfig.adcHighThreshold ||
        normalized.adcLowThreshold !== previousAdcConfig.adcLowThreshold;

      const { adcResolution: _prevAdcRes, ...normalizedWithoutRes } = normalized;
      const delivered = hasAdcChanges
        ? defaultDeviceSyncGateway.updateAnalogInputConfig(targetSegment.pin, {
            ...normalizedWithoutRes,
            ...(config.adcResolution !== undefined
              ? { adcResolution: normalized.adcResolution }
              : {}),
          })
        : true;

      store.showToast(
        delivered
          ? hasAdcChanges
            ? "تنظیمات ADC و تفسیر مقدار ذخیره شدند."
            : "تنظیمات تفسیر مقدار در داشبورد ذخیره شدند."
          : "تنظیمات در داشبورد ذخیره شد اما ارتباط با دستگاه برقرار نیست.",
        delivered ? "success" : "error",
      );

      return delivered;
    },
    [setSegments],
  );

  const handleUpdateOutputCategory = useCallback(
    (id: string, outputCategory: OutputDeviceCategory) => {
      if (!canEditSegmentConfig(`segment:category:${id}`)) return;

      const store = useIoTStore.getState();
      const targetSegment = store.segments.find((segment) => segment.id === id);

      if (!targetSegment || !isOutputSegmentType(targetSegment.type)) return;

      if (targetSegment.outputCategory === outputCategory) return;

      if (outputCategory === "other") {
        void import("@/features/lighting").then(({ isSegmentActiveInFlasher, stopFlasher }) => {
          if (isSegmentActiveInFlasher(id)) {
            stopFlasher("off");
          }
        });
      }

      setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, outputCategory } : s)));
      void persistLocalEspConfigSnapshot();
      store.showToast(
        outputCategory === "lighting"
          ? `«${targetSegment.title}» به‌عنوان تجهیز روشنایی تنظیم شد.`
          : `«${targetSegment.title}» به سایر تجهیزات تغییر یافت.`,
        "success",
      );
    },
    [setSegments],
  );

  const handleUpdateOutputPolarity = useCallback(
    (id: string, invertOutput: boolean) => {
      if (!canEditSegmentConfig(`segment:polarity:${id}`)) return;

      // Update configuration only. The next output command uses the new polarity.
      setSegments((previous) => {
        const target = previous.find((segment) => segment.id === id);

        if (
          !target ||
          !isOutputSegmentType(target.type) ||
          (target.invertOutput === true) === invertOutput
        ) {
          return previous;
        }

        return previous.map((segment) =>
          segment.id === id ? { ...segment, invertOutput } : segment,
        );
      });
      void persistLocalEspConfigSnapshot();
    },
    [setSegments],
  );

  return {
    handleUpdateSegmentMode,
    handleUpdateSegmentAutoOff,
    handleUpdateSegmentRule,
    handleUpdateAnalogInputConfig,
    handleUpdateOutputCategory,
    handleUpdateOutputPolarity,
  };
}
