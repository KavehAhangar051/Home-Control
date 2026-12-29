/**
 * کنترل‌کنندهٔ مرکزی دستیار هوش مصنوعی آفلاین.
 *
 * عبارت‌های فرمان کاربر را برای ContextGraph به موتور نیتیو می‌فرستد، خروجی تشخیص
 * گفتار را با matcher فارسی تطبیق می‌دهد و اجرا را به executor می‌سپارد.
 */

import { useSyncExternalStore } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { isAndroidNativePlatform } from "@/lib/capacitor/runtime";
import {
  addVoiceAsrListener,
  getVoiceAsrStatus,
  importVoiceModel,
  requestVoiceMicrophonePermission,
  setVoiceContextPhrases,
  startVoiceListening,
  stopVoiceListening,
} from "@/lib/capacitor/voice-asr";
import { executeVoiceCommand } from "./executor";
import { isWakeOnlyText, matchVoiceText } from "./matcher";

/** وضعیت قابل‌نمایش دستیار هوش مصنوعی. */
export interface VoiceControlState {
  supported: boolean;
  hasModel: boolean;
  hasVad: boolean;
  modelBytes: number;
  listening: boolean;
  lastHeard: string;
  lastResult: string;
  lastDecodeMs: number | null;
  error: string;
}

const INITIAL_STATE: VoiceControlState = {
  supported: false,
  hasModel: false,
  hasVad: false,
  modelBytes: 0,
  listening: false,
  lastHeard: "",
  lastResult: "",
  lastDecodeMs: null,
  error: "",
};

let snapshot: VoiceControlState = INITIAL_STATE;
const listeners = new Set<() => void>();
let initialized = false;

function setSnapshot(patch: Partial<VoiceControlState>): void {
  snapshot = { ...snapshot, ...patch };
  for (const listener of listeners) listener();
}

function subscribeToState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** خواندن وضعیت فعلی برای هوک React. */
export function useVoiceControlStatus(): VoiceControlState {
  return useSyncExternalStore(
    subscribeToState,
    () => snapshot,
    () => snapshot,
  );
}

/** ارسال لیست عبارت‌های فرمان به سرویس نیتیو برای بایاس ContextGraph. */
async function syncContextToNative(): Promise<void> {
  const phrases = useIoTStore
    .getState()
    .voiceCommands.map((cmd) => cmd.phrase.trim())
    .filter(Boolean);
  await setVoiceContextPhrases(phrases);
}

/** پردازش متن کاندید (چه از میکروفون و چه از دکمهٔ تست متنی در تنظیمات). */
export async function processVoiceCandidateText(
  text: string,
  decodeMs: number | null = null,
): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed) return "";

  setSnapshot({
    lastHeard: trimmed,
    ...(decodeMs !== null ? { lastDecodeMs: decodeMs } : {}),
  });

  if (isWakeOnlyText(trimmed)) {
    const message = "بیدار شدم؛ فرمان را بگویید.";
    setSnapshot({ lastResult: message });
    return message;
  }

  const match = matchVoiceText(trimmed, useIoTStore.getState().voiceCommands);
  if (!match) {
    const message = `فرمانی با این متن پیدا نشد: ${trimmed}`;
    setSnapshot({ lastResult: message });
    return message;
  }

  const result = await executeVoiceCommand(match.command);
  setSnapshot({ lastResult: result.message });
  return result.message;
}

/** اگر مدل وارد شده و مجوز میکروفون هست، سرویس شنود را شروع می‌کند. */
export async function startVoiceControl(): Promise<boolean> {
  if (!isAndroidNativePlatform()) return false;
  const status = await getVoiceAsrStatus();
  setSnapshot({
    supported: status.supported,
    hasModel: status.hasModel,
    hasVad: status.hasVad,
    modelBytes: status.modelBytes,
    error: status.error ?? "",
  });
  if (!status.hasModel) {
    setSnapshot({ error: "ابتدا فایل مدل صوتی (.tzf) را وارد کنید." });
    return false;
  }
  if (!status.hasVad) {
    setSnapshot({
      error: "فایل VAD داخل بیلد نیست؛ `scripts/build-voice-engine.mjs` را اجرا کنید.",
    });
    return false;
  }
  const permissionGranted = await requestVoiceMicrophonePermission();
  if (!permissionGranted) {
    setSnapshot({ error: "مجوز میکروفون داده نشد؛ بدون آن شنود ممکن نیست." });
    return false;
  }
  await syncContextToNative();
  await startVoiceListening();
  setSnapshot({ listening: true, error: "" });
  return true;
}

/** توقف سرویس شنود. */
export async function stopVoiceControl(): Promise<void> {
  if (!isAndroidNativePlatform()) return;
  await stopVoiceListening();
  setSnapshot({ listening: false });
}

/** ورود فایل مدل با انتخاب‌گر سیستم و شروع خودکار شنود اگر کلید روشن باشد. */
export async function importVoiceModelAndMaybeStart(): Promise<{
  bytes: number;
  sha256: string;
} | null> {
  try {
    const result = await importVoiceModel();
    setSnapshot({ hasModel: true, modelBytes: result.bytes, error: "" });
    if (usePreferencesStore.getState().alwaysOnVoiceEnabled) {
      await startVoiceControl();
    }
    return result;
  } catch (error) {
    setSnapshot({ error: error instanceof Error ? error.message : "ورود مدل انجام نشد." });
    return null;
  }
}

/** راه‌اندازی دستیار صوتی برای عمر اپ. */
export function initVoiceControl(): () => void {
  if (initialized) return () => {};
  initialized = true;

  if (!isAndroidNativePlatform()) {
    setSnapshot({ supported: false, error: "کنترل صوتی آفلاین فقط در اپ اندروید فعال است." });
    return () => {
      initialized = false;
    };
  }

  const removals: Array<() => void> = [];
  const unsubscribes: Array<() => void> = [];
  let disposed = false;

  void (async () => {
    const status = await getVoiceAsrStatus();
    if (disposed) return;
    setSnapshot({
      supported: status.supported,
      hasModel: status.hasModel,
      hasVad: status.hasVad,
      modelBytes: status.modelBytes,
      listening: status.listening,
      error: status.error ?? "",
    });
    await syncContextToNative();

    removals.push(
      await addVoiceAsrListener("candidate", (event) => {
        if (!usePreferencesStore.getState().alwaysOnVoiceEnabled) return;
        void processVoiceCandidateText(event.text, event.decodeMs ?? null);
      }),
      await addVoiceAsrListener("wake", (event) => {
        setSnapshot({
          lastHeard: event.text,
          lastResult: "بیدار شدم؛ فرمان را بگویید.",
          ...(event.decodeMs !== undefined ? { lastDecodeMs: event.decodeMs } : {}),
        });
      }),
      await addVoiceAsrListener("state", (event) => {
        setSnapshot({ listening: event.listening });
      }),
      await addVoiceAsrListener("error", (event) => {
        setSnapshot({ error: event.message });
      }),
    );
    if (disposed) return;

    unsubscribes.push(
      useIoTStore.subscribe(
        (state) => state.voiceCommands,
        () => {
          void syncContextToNative();
        },
      ),
      usePreferencesStore.subscribe(
        (state) => state.alwaysOnVoiceEnabled,
        (enabled) => {
          if (enabled) {
            void startVoiceControl();
          } else {
            void stopVoiceControl();
          }
        },
      ),
    );

    const prefs = usePreferencesStore.getState();
    if (prefs.alwaysOnVoiceEnabled && status.hasModel && status.hasVad) {
      await startVoiceControl();
    }
  })();

  return () => {
    disposed = true;
    initialized = false;
    for (const remove of removals) remove();
    for (const unsubscribe of unsubscribes) unsubscribe();
    void stopVoiceListening().catch(() => {});
  };
}
