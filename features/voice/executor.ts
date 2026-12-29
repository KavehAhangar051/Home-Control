/**
 * اجرای واقعی فرمان صوتی روی سگمنت‌ها.
 *
 * همهٔ عملیات فرمان در یک فریم دسته‌ای از `syncBatchPins` می‌روند تا اینورژن خروجی و
 * تایمر `auto_off` سگمنت‌ها در همان لایهٔ موجود پروژه اعمال شود. سگمنتی که از قبل در
 * وضعیت خواسته‌شده است، فریم نمی‌گیرد.
 */

import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import type { VoiceCommand } from "@/features/iot/hooks/store/types";
import { defaultDeviceSyncGateway } from "@/features/iot/services/deviceGatewayAdapter";
import { getIoTStoreSnapshot } from "@/features/iot/services/storeBridge";
import { isAnalogOutputType } from "@/features/iot/utils/analogOutput";

/** نتیجهٔ اجرای یک فرمان صوتی. */
export type VoiceExecutionStatus = "executed" | "partial" | "already" | "no-segment" | "failed";

/** پیام آمادهٔ نمایش به کاربر به‌همراه وضعیت اجرا. */
export interface VoiceExecutionResult {
  status: VoiceExecutionStatus;
  message: string;
}

/**
 * فرمان صوتی را اجرا و پیام مناسب را نشان می‌دهد.
 * ورودی: فرمان تطبیق‌خورده. خروجی: وضعیت اجرا و پیام نمایش‌داده‌شده.
 */
export async function executeVoiceCommand(command: VoiceCommand): Promise<VoiceExecutionResult> {
  const state = useIoTStore.getState();
  const segmentByPin = new Map(state.segments.map((segment) => [segment.pin, segment] as const));
  const showToast = getIoTStoreSnapshot().showToast;

  const todo: Array<{ targetPin: string; actionOn: boolean }> = [];
  const seenPins = new Set<string>();
  let alreadyCount = 0;

  for (const action of command.actions) {
    // نسخهٔ اول فقط سگمنت دیجیتال را با صدا اجرا می‌کند؛ اعلان و ماکرو دست نمی‌خورند.
    if (
      action.actionKind === "notify" ||
      !action.targetPin ||
      typeof action.actionOn !== "boolean"
    ) {
      continue;
    }
    const pin = action.targetPin;
    if (seenPins.has(pin)) continue;
    seenPins.add(pin);

    const segment = segmentByPin.get(pin);
    if (!segment || isAnalogOutputType(segment.type)) {
      continue;
    }

    // سگمنت push لحظه‌ای است و وضعیت «از قبل» ندارد؛ همیشه اجرا می‌شود.
    const isPush = segment.mode === "push";
    if (!isPush && state.pinsState[pin] === action.actionOn) {
      alreadyCount += 1;
      continue;
    }
    todo.push({ targetPin: pin, actionOn: action.actionOn });
  }

  if (todo.length === 0 && alreadyCount > 0) {
    const message = "تغییری ایجاد نشد؛ المان مربوطه از قبل در حالتی بود که می‌خواستید.";
    showToast(message, "success");
    return { status: "already", message };
  }

  if (todo.length === 0) {
    const message = "سگمنت مربوط به این فرمان پیدا نشد.";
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
