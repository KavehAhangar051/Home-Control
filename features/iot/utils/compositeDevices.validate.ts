import type { Segment } from "@/features/iot/hooks/store/types";
import type { CompositeDevice } from "@/features/iot/services/config/types";
import { isAnalogInputSegment, isDigitalInputSegment } from "@/features/iot/utils/analogInput";
import { isAnalogOutputSegment } from "@/features/iot/utils/analogOutput";
import { isOutputSegmentType } from "@/features/iot/utils/outputDevice";

export interface CompositeValidationResult {
  valid: boolean;
  errorMessage?: string;
}

/** Validates a composite device against the currently registered hardware segments. */
export function validateCompositeDeviceDraft(
  device: CompositeDevice,
  segments: readonly Segment[],
): CompositeValidationResult {
  if (!device.title.trim()) {
    return { valid: false, errorMessage: "نام تجهیز ترکیبی را وارد کن." };
  }

  if (!device.group.trim()) {
    return { valid: false, errorMessage: "گروه نمایش این تجهیز را مشخص کن." };
  }

  const byId = new Map<string, Segment>();

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (!seg) continue;
    byId.set(seg.id, seg);
  }

  if (device.kind === "thermostat") {
    const sensor = byId.get(device.thermostat.sensorSegmentId);

    if (!sensor || !isAnalogInputSegment(sensor)) {
      return {
        valid: false,
        errorMessage: "برای ترموستات، یک قطعه ورودی آنالوگ (سنسور دما) انتخاب کن.",
      };
    }

    if (device.thermostat.outputs.length === 0) {
      return {
        valid: false,
        errorMessage: "حداقل یک خروجی گرمایش یا سرمایش برای ترموستات انتخاب کن.",
      };
    }

    for (let i = 0; i < device.thermostat.outputs.length; i++) {
      const output = device.thermostat.outputs[i];
      if (!output) continue;
      const target = byId.get(output.segmentId);

      if (!target || !isOutputSegmentType(target.type)) {
        return {
          valid: false,
          errorMessage: "یکی از خروجی‌های انتخاب‌شده برای ترموستات معتبر نیست.",
        };
      }
    }

    return { valid: true };
  }

  if (device.kind === "smart_door") {
    const sensor = byId.get(device.smartDoor.sensorSegmentId);
    const control = byId.get(device.smartDoor.controlSegmentId);

    if (!sensor || !isDigitalInputSegment(sensor)) {
      return {
        valid: false,
        errorMessage: "برای در هوشمند، یک ورودی دیجیتال (سنسور باز/بسته بودن در) انتخاب کن.",
      };
    }

    if (!control || control.type !== "gpio_toggle") {
      return {
        valid: false,
        errorMessage: "برای در هوشمند، یک خروجی دیجیتال (فرمان باز/بسته کردن) انتخاب کن.",
      };
    }

    if (device.smartDoor.lockSegmentId) {
      const lockSeg = byId.get(device.smartDoor.lockSegmentId);

      if (!lockSeg || lockSeg.type !== "gpio_toggle" || lockSeg.id === control.id) {
        return {
          valid: false,
          errorMessage: "خروجی قفل در باید یک خروجی دیجیتال مجزا از فرمان اصلی در باشد.",
        };
      }
    }

    return { valid: true };
  }

  if (device.kind === "rgb_controller") {
    const { redSegmentId, greenSegmentId, blueSegmentId, whiteSegmentId } = device.rgbController;

    if (
      redSegmentId === greenSegmentId ||
      redSegmentId === blueSegmentId ||
      greenSegmentId === blueSegmentId
    ) {
      return {
        valid: false,
        errorMessage: "کانال‌های قرمز، سبز و آبی باید سه خروجی آنالوگ متفاوت باشند.",
      };
    }

    const r = byId.get(redSegmentId);
    const g = byId.get(greenSegmentId);
    const b = byId.get(blueSegmentId);

    if (
      !r ||
      !isAnalogOutputSegment(r) ||
      !g ||
      !isAnalogOutputSegment(g) ||
      !b ||
      !isAnalogOutputSegment(b)
    ) {
      return {
        valid: false,
        errorMessage: "هر سه کانال RGB باید از نوع خروجی آنالوگ (PWM) باشند.",
      };
    }

    if (whiteSegmentId) {
      const w = byId.get(whiteSegmentId);

      if (
        !w ||
        !isAnalogOutputSegment(w) ||
        whiteSegmentId === redSegmentId ||
        whiteSegmentId === greenSegmentId ||
        whiteSegmentId === blueSegmentId
      ) {
        return {
          valid: false,
          errorMessage: "کانال سفید (W) باید یک خروجی آنالوگ مجزا باشد.",
        };
      }
    }

    return { valid: true };
  }

  if (device.customBundle.memberSegmentIds.length < 2) {
    return {
      valid: false,
      errorMessage: "برای تجهیز ترکیبی سفارشی حداقل 2 قطعه انتخاب کن.",
    };
  }

  for (let i = 0; i < device.customBundle.memberSegmentIds.length; i++) {
    const memberId = device.customBundle.memberSegmentIds[i];
    if (!memberId) continue;
    const member = byId.get(memberId);

    if (!member || member.type === "placeholder") {
      return {
        valid: false,
        errorMessage: "همه قطعات انتخاب‌شده باید فعال و معتبر باشند.",
      };
    }
  }

  return { valid: true };
}
