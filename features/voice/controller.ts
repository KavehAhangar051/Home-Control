/**
 * کنترل‌کنندهٔ مرکزی کنترل صوتی.
 *
 * لایهٔ نیتیو صدا را می‌شنود و متن کاندید را روی سکوت لحظه‌ای می‌فرستد؛ این ماژول آن را
 * با فرمان‌های کاربر تطبیق می‌دهد و اجرای واقعی را به executor می‌سپارد. وضعیت برای
 * نمایش در تنظیمات با یک store سبک خارجی نگه داشته می‌شود.
 */

import { useSyncExternalStore } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import {
  addVoiceAsrListener,
  getVoiceAsrStatus,
  importVoiceModel,
  requestVoiceMicrophonePermission,
  setVoiceAsrConfig,
  startVoiceListening,
  stopVoiceListening,
} from "@/lib/capacitor/voice-asr";
import { isAndroidNativePlatform } from "@/lib/capacitor/runtime";
import { executeVoiceCommand } from "./executor";
import { isWakeOnlyText, matchVoiceText } from "./matcher";

/** وضعیت قابل‌نمایش کنترل صوتی. */
export interface VoiceControlState {
  supported: boolean;
  hasModel: boolean;
  hasVad: boolean;
  modelBytes: number;
  listening: boolean;
  lastHeard: string;
  lastResult: string;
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
  error: "",
};

let snapshot: VoiceControlState = INITIAL_STATE;
const listeners = new Set<() => void>();
let initialized = false;

/** جایگزینی snapshot و خبرکردن شنونده‌ها. */
function setSnapshot(patch: Partial<VoiceControlState>): void {
  snapshot = { ...snapshot, ...patch };
  for (const listener of listeners) listener();
}

/** اشتراک در تغییر وضعیت (برای useSyncExternalStore). */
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

/** پیکربندی فعلی (بیدارباش، حساسیت و بوق) را به سرویس نیتیو می‌فرستد. */
async function syncConfigToNative(): Promise<void> {
  const prefs = usePreferencesStore.getState();
  await setVoiceAsrConfig({
    wakeWord: prefs.alwaysOnWakeWord.trim() || "هی خانه",
    sensitivity: prefs.alwaysOnSensitivity,
    feedbackEnabled: prefs.alwaysOnWakeFeedbackEnabled,
  });
}

/**
 * اگر مدل وارد شده و مجوز میکروفون هست، سرویس شنود را شروع می‌کند.
 * خروجی: true یعنی شنود شروع شد.
 */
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
  await syncConfigToNative();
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

/**
 * ورود فایل مدل با انتخاب‌گر سیستم و شروع خودکار شنود اگر کلید روشن باشد.
 * خروجی: نتیجهٔ ورود (حجم و هش) یا null در صورت لغو/خطا.
 */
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

/**
 * راه‌اندازی کنترل صوتی برای عمر اپ: شنونده‌های رویداد نیتیو و اشتراک تغییر تنظیمات/فرمان‌ها.
 * خروجی: تابع پاک‌سازی برای unmount ریشه.
 */
export function initVoiceControl(): () => void {
  if (initialized) return () => {};
  initialized = true;

  if (!isAndroidNativePlatform()) {
    setSnapshot({ supported: false, error: "کنترل صوتی فقط در اپ اندروید فعال است." });
    return () => {
      initialized = false;
    };
  }

  const removals: Array<() => void> = [];
  const unsubscribes: Array<() => void> = [];
  let disposed = false;

  const handleCandidate = async (text: string): Promise<void> => {
    const prefs = usePreferencesStore.getState();
    if (!prefs.alwaysOnVoiceEnabled || text.trim().length === 0) return;
    setSnapshot({ lastHeard: text });
    const wakeWord = prefs.alwaysOnWakeWord.trim() || "هی خانه";
    if (isWakeOnlyText(text, wakeWord)) {
      setSnapshot({ lastResult: "بیدار شدم؛ فرمان را بگویید." });
      return;
    }
    const match = matchVoiceText(text, useIoTStore.getState().voiceCommands, wakeWord);
    if (!match) {
      setSnapshot({ lastResult: `فرمانی با این متن پیدا نشد: ${text}` });
      return;
    }
    const result = await executeVoiceCommand(match.command);
    if (!disposed) setSnapshot({ lastResult: result.message });
  };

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
    await syncConfigToNative();

    removals.push(
      await addVoiceAsrListener("candidate", (event) => {
        void handleCandidate(event.text);
      }),
      await addVoiceAsrListener("partial", (event) => {
        if (event.text && event.text !== snapshot.lastHeard) setSnapshot({ lastHeard: event.text });
      }),
      await addVoiceAsrListener("wake", () => {
        setSnapshot({ lastResult: "بیدار شدم؛ فرمان را بگویید." });
      }),
      await addVoiceAsrListener("state", (event) => {
        setSnapshot({ listening: event.listening });
      }),
      await addVoiceAsrListener("error", (event) => {
        setSnapshot({ error: event.message });
      }),
    );
    if (disposed) return;

    // با تغییر فرمان‌ها یا تنظیمات صدا، پیکربندی نیتیو به‌روز می‌شود.
    unsubscribes.push(
      useIoTStore.subscribe(
        (state) => state.voiceCommands,
        () => {
          void syncConfigToNative();
        },
      ),
      usePreferencesStore.subscribe(
        (state) => state.alwaysOnWakeWord,
        () => {
          void syncConfigToNative();
        },
      ),
      usePreferencesStore.subscribe(
        (state) => state.alwaysOnSensitivity,
        () => {
          void syncConfigToNative();
        },
      ),
      usePreferencesStore.subscribe(
        (state) => state.alwaysOnWakeFeedbackEnabled,
        () => {
          void syncConfigToNative();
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

    // اگر کلید از قبل روشن است و مدل وارد شده، شنود همیشه‌روشن را برگردان.
    const prefs = usePreferencesStore.getState();
    if (
      prefs.alwaysOnVoiceEnabled &&
      prefs.alwaysOnWakeWordEnabled &&
      status.hasModel &&
      status.hasVad
    ) {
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
