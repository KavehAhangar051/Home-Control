/**
 * اجرای واقعی فرمان صوتی فقط روی سگمنت‌های خروجی دیجیتال.
 *
 * همهٔ عملیات فرمان در یک فریم دسته‌ای از `syncBatchPins` می‌روند. اگر المان(های) هدف
 * از قبل در وضعیت خواسته‌شده باشند، هیچ فریمی ارسال نمی‌شود و پیام دقیق «المان مربوطه در
 * حالتی که میخواستید بود و تغییری ایجاد نشد» نمایش داده می‌شود.
 */

import type { VoiceCommand } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { defaultDeviceSyncGateway } from "@/features/iot/services/deviceGatewayAdapter";
import { getIoTStoreSnapshot } from "@/features/iot/services/storeBridge";
import { isAnalogOutputType } from "@/features/iot/utils/analogOutput";
import { isReadOnlyInputSegment } from "@/features/iot/utils/analogInput";

/** نتیجهٔ اجرای یک فرمان صوتی. */
export type VoiceExecutionStatus = "executed" | "partial" | "already" | "no-segment" | "failed";

/** پیام آمادهٔ نمایش به کاربر به‌همراه وضعیت اجرا. */
export interface VoiceExecutionResult {
  status: VoiceExecutionStatus;
  message: string;
}

/**
 * فرمان صوتی را فقط روی سگمنت‌های دیجیتال خروجی اجرا و پیام مناسب را نشان می‌دهد.
 */
export async function executeVoiceCommand(command: VoiceCommand): Promise<VoiceExecutionResult> {
  const state = useIoTStore.getState();
  const segmentByPin = new Map(state.segments.map((segment) => [segment.pin, segment] as const));
  const showToast = getIoTStoreSnapshot().showToast;

  const todo: Array<{ targetPin: string; actionOn: boolean }> = [];
  const seenPins = new Set<string>();
  let alreadyCount = 0;

  for (const action of command.actions) {
    if (
      (action.actionKind !== undefined && action.actionKind !== "segment") ||
      !action.targetPin ||
      typeof action.actionOn !== "boolean"
    ) {
      continue;
    }
    const pin = action.targetPin;
    if (seenPins.has(pin)) continue;
    seenPins.add(pin);

    const segment = segmentByPin.get(pin);
    if (
      !segment ||
      segment.type === "placeholder" ||
      isReadOnlyInputSegment(segment) ||
      isAnalogOutputType(segment.type)
    ) {
      continue;
    }

    const isPush = segment.mode === "push";
    if (!isPush && state.pinsState[pin] === action.actionOn) {
      alreadyCount += 1;
      continue;
    }
    todo.push({ targetPin: pin, actionOn: action.actionOn });
  }

  if (todo.length === 0 && alreadyCount > 0) {
    const message = "المان مربوطه در حالتی که میخواستید بود و تغییری ایجاد نشد";
    showToast(message, "success");
    return { status: "already", message };
  }

  if (todo.length === 0) {
    const message = "سگمنت خروجی دیجیتال مربوط به این فرمان پیدا نشد.";
    showToast(message, "error");
    return { status: "no-segment", message };
  }

  const sent = await defaultDeviceSyncGateway.syncBatchPins(todo, "voice");
  if (!sent) {
    const message = "ارسال فرمان به دستگاه ناموفق بود؛ اتصال را بررسی کنید.";
    showToast(message, "error");
    return { status: "failed", message };
  }

  const message =
    alreadyCount > 0
      ? "انجام شد؛ بخشی از المان‌ها از قبل در همان حالت بودند و تغییری نکردند."
      : "انجام شد.";
  showToast(message, "success");
  return { status: alreadyCount > 0 ? "partial" : "executed", message };
}
