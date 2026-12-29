/**
 * @file features/settings/components/conditions-section/conditionFlowGraph/flowGraphDescribe.ts
 * @description Human-readable card text for condition flow nodes.
 */

import type {
  Segment,
} from "@/features/iot";

import {
  analogInputRawToDisplayValue,
  clampAdcResolution,
  clampAdcValue,
  getAdcMaxValue,
  getAnalogInputDisplayRange,
  isAnalogInputSegment,
  isDigitalSensorInput,
  isReadOnlyInputSegment,
  normalizeAnalogInputInterpretation,
  RULE_TRIGGER_DOUBLE_CLICK,
} from "@/features/iot";

import {
  formatActionTimingLabel,
  formatOutputActionSummary,
  formatTriggerPatternLabel,
} from "../conditionCircuitModel";

import type {
  FlowAnalogRangeData,
  FlowDigitalStateData,
  FlowGuardData,
  FlowNode,
  FlowOutputData,
  FlowTimerData,
  FlowTone,
} from "./flowGraphTypes";

export function describeFlowNodeCard(
  node: FlowNode,
  segment: Segment,
  allSegments: readonly Segment[],
  pinsPwmResolution: Record<string, number>,
): {
  code: string;
  title: string;
  subtitle: string;
  tone: FlowTone;
} {
  const isAnalog = isAnalogInputSegment(segment);
  const isSensor = !isAnalog && isDigitalSensorInput(segment.type, segment.digitalInputSource);
  const allOutputs = allSegments.filter(
    (s) => s.type !== "placeholder" && !isReadOnlyInputSegment(s) && s.pin.trim().length > 0,
  );

  switch (node.kind) {
    case "input":
      return {
        code: `${isAnalog ? "AI" : "DI"} · GPIO ${segment.pin}`,
        title: segment.title,
        subtitle: isAnalog
          ? "سنسور آنالوگ"
          : isSensor
            ? "سنسور دیجیتال دوحالته"
            : "کلید / شستی دیجیتال",
        tone: "accent",
      };

    case "digital_state": {
      const ds = node.data as FlowDigitalStateData;
      return {
        code:
          ds.reqHold === RULE_TRIGGER_DOUBLE_CLICK
            ? "DBL"
            : ds.reqHold > 0
              ? `H·${ds.reqHold}s`
              : ds.reqHold < 0
                ? "RPT"
                : "TRG",
        title: "حالت محرک دیجیتال",
        subtitle: formatTriggerPatternLabel(ds.reqHold, isSensor),
        tone: "success",
      };
    }

    case "analog_range": {
      const ar = node.data as FlowAnalogRangeData;
      const res = clampAdcResolution(pinsPwmResolution[segment.pin] ?? segment.adcResolution);
      const maxAdc = getAdcMaxValue(res);
      const interp = normalizeAnalogInputInterpretation(
        segment.analogInterpretation,
        segment.analogInputSource ?? "sensor",
        res,
      );
      const dispRange = getAnalogInputDisplayRange(interp, res);
      const toDisp = (raw: number) => analogInputRawToDisplayValue(raw, interp, res);
      const fmt = (val: number) =>
        dispRange.precision > 0 ? val.toFixed(dispRange.precision) : String(Math.round(val));
      const d1 = toDisp(ar.minValue);
      const d2 = toDisp(ar.maxValue);
      const minD = Math.min(d1, d2);
      const maxD = Math.max(d1, d2);
      const dir = toDisp(maxAdc) >= toDisp(0) ? 1 : -1;
      const hystD = Math.abs(toDisp(clampAdcValue(ar.minValue + dir * ar.hysteresis, res)) - d1);

      return {
        code: "CMP · بازه",
        title: `بازه (${fmt(minD)} تا ${fmt(maxD)} ${dispRange.unit})`,
        subtitle: `هیسترزیس: ±${fmt(hystD)} ${dispRange.unit}${
          ar.triggerOnBoot ? " · درون بازه در شروع" : ""
        }`,
        tone: ar.gaugeTone,
      };
    }

    case "timer": {
      const tm = node.data as FlowTimerData;
      const label =
        formatActionTimingLabel(tm.actionType, tm.delay, tm.periodicIntervalSec) ??
        `${tm.delay} ثانیه`;
      return {
        code: tm.actionType === 1 ? "T·ON" : tm.actionType === 3 ? "T·LOOP" : "T·PULSE",
        title: label,
        subtitle:
          tm.actionType === 1
            ? "تأخیر پیش از اجرای خروجی"
            : tm.actionType === 3
              ? "تکرار دوره‌ای روی میکرو"
              : "اجرای موقت زمان‌دار خروجی",
        tone: "warning",
      };
    }

    case "guard": {
      const gd = node.data as FlowGuardData;
      const enabledCount = gd.conditions.filter((c) => c.enabled !== false).length;
      return {
        code: gd.conditionLogic === "or" ? "B·OR" : "B·AND",
        title: gd.conditionLogic === "or" ? "شرط کمکی (OR)" : "شرط کمکی (AND)",
        subtitle:
          enabledCount > 0 ? `${enabledCount} شرط فعال بررسی می‌شود` : "بدون شرط (همیشه مجاز)",
        tone: "accent",
      };
    }

    case "output": {
      const out = node.data as FlowOutputData;
      const targetSeg = allOutputs.find((s) => s.pin.trim() === out.targetPin.trim());
      const outIdx = allOutputs.findIndex((s) => s.pin.trim() === out.targetPin.trim());
      const code =
        out.actionKind === "notify"
          ? "TOAST"
          : out.actionKind === "http"
            ? "HTTP"
            : outIdx >= 0
              ? `Q${outIdx + 1}`
              : out.targetPin
                ? `GPIO ${out.targetPin}`
                : "Q?";

      if (out.isProportional) {
        const unit = out.propUnit === "raw" ? " خام" : "%";
        return {
          code: `${code} · PWM`,
          title: targetSeg?.title || (out.targetPin ? `GPIO ${out.targetPin}` : "خروجی PWM"),
          subtitle: `نگاشت تناسبی ${out.outMin ?? 0}${unit} ← ${out.outMax ?? 100}${unit}`,
          tone: "accent",
        };
      }

      return {
        code,
        title:
          out.actionKind === "notify"
            ? "پیام اعلان (داشبورد)"
            : out.actionKind === "http"
              ? "درخواست وب (HTTP)"
              : targetSeg?.title || (out.targetPin ? `GPIO ${out.targetPin}` : "قطعه انتخاب‌نشده"),
        subtitle: formatOutputActionSummary({ ...out }, targetSeg, pinsPwmResolution),
        tone: out.actionKind === "notify" ? "accent" : out.actionOn ? "success" : "warning",
      };
    }
  }
}
