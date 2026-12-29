import { registerPlugin } from "@capacitor/core";
import { isAndroidNativePlatform } from "./runtime";

/** وضعیت موتور گفتار نیتیو (tinyasr) از دید پل Capacitor. */
export interface VoiceAsrStatus {
  /** کتابخانهٔ نیتیو در بیلد حاضر موجود و بارگذاری‌شدنی است. */
  supported: boolean;
  /** فایل مدل `.tzf` وارد شده است. */
  hasModel: boolean;
  /** حجم فایل مدل به بایت (۰ اگر وارد نشده). */
  modelBytes: number;
  /** فایل VAD سیلرو داخل APK هست. */
  hasVad: boolean;
  /** سرویس شنود پس‌زمینه در حال اجراست. */
  listening: boolean;
  /** نسخهٔ API موتور (۱۰ برای tinyasr فعلی). */
  version: number;
  /** پیام خطای آخر، اگر باشد. */
  error?: string;
}

/** کاندید فرمان که نیتیو روی سکوت (F1) یا پایان اجباری (F2) فرستاده است. */
export interface VoiceAsrCandidate {
  text: string;
  path: "F1" | "F2";
}

interface VoiceAsrPlugin {
  getStatus(): Promise<VoiceAsrStatus>;
  importModel(): Promise<{ bytes: number; sha256: string }>;
  setConfig(options: {
    wakeWord: string;
    sensitivity: "quiet" | "balanced" | "noisy";
    feedbackEnabled: boolean;
  }): Promise<void>;
  startListening(): Promise<void>;
  stopListening(): Promise<void>;
  requestPermissions(options?: { permissions: ["microphone"] }): Promise<{
    microphone: string;
  }>;
  checkPermissions(): Promise<{ microphone: string }>;
  addListener(
    eventName: "candidate",
    listenerFunc: (event: VoiceAsrCandidate) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: "partial",
    listenerFunc: (event: { text: string }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: "wake",
    listenerFunc: (event: { text: string }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: "state",
    listenerFunc: (event: { listening: boolean }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: "error",
    listenerFunc: (event: { message: string }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

const nativeVoiceAsr = registerPlugin<VoiceAsrPlugin>("VoiceAsr");

/** وضعیت فعلی موتور؛ روی وب/مرورگر unsupported برمی‌گردد و خطا نمی‌دهد. */
export async function getVoiceAsrStatus(): Promise<VoiceAsrStatus> {
  if (!isAndroidNativePlatform()) {
    return {
      supported: false,
      hasModel: false,
      modelBytes: 0,
      hasVad: false,
      listening: false,
      version: 0,
    };
  }
  try {
    return await nativeVoiceAsr.getStatus();
  } catch (error) {
    return {
      supported: false,
      hasModel: false,
      modelBytes: 0,
      hasVad: false,
      listening: false,
      version: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/** انتخاب و ورود فایل مدل `.tzf` با انتخاب‌گر سیستمی اندروید. */
export async function importVoiceModel(): Promise<{ bytes: number; sha256: string }> {
  return nativeVoiceAsr.importModel();
}

/** پیکربندی عبارت بیدارباش و حساسیت VAD به سرویس نیتیو. */
export async function setVoiceAsrConfig(options: {
  wakeWord: string;
  sensitivity: "quiet" | "balanced" | "noisy";
  feedbackEnabled: boolean;
}): Promise<void> {
  if (!isAndroidNativePlatform()) return;
  await nativeVoiceAsr.setConfig(options);
}

/** شروع سرویس شنود پس‌زمینه (مجوز میکروفون باید قبلاً گرفته شده باشد). */
export async function startVoiceListening(): Promise<void> {
  await nativeVoiceAsr.startListening();
}

/** توقف سرویس شنود پس‌زمینه. */
export async function stopVoiceListening(): Promise<void> {
  if (!isAndroidNativePlatform()) return;
  await nativeVoiceAsr.stopListening();
}

/** درخواست مجوز میکروفون؛ true یعنی کاربر اجازه داده است. */
export async function requestVoiceMicrophonePermission(): Promise<boolean> {
  if (!isAndroidNativePlatform()) return false;
  try {
    const current = await nativeVoiceAsr.checkPermissions();
    if (current.microphone === "granted") return true;
    const result = await nativeVoiceAsr.requestPermissions({ permissions: ["microphone"] });
    return result.microphone === "granted";
  } catch {
    return false;
  }
}

/** شنوندهٔ کاندید فرمان؛ روی وب تابع حذف خنثی برمی‌گردد. */
export function addVoiceAsrListener(
  eventName: "candidate",
  listener: (event: VoiceAsrCandidate) => void,
): Promise<() => void>;
/** شنوندهٔ متن زندهٔ جزئی. */
export function addVoiceAsrListener(
  eventName: "partial",
  listener: (event: { text: string }) => void,
): Promise<() => void>;
/** شنوندهٔ بیدارباش. */
export function addVoiceAsrListener(
  eventName: "wake",
  listener: (event: { text: string }) => void,
): Promise<() => void>;
/** شنوندهٔ تغییر وضعیت شنود. */
export function addVoiceAsrListener(
  eventName: "state",
  listener: (event: { listening: boolean }) => void,
): Promise<() => void>;
/** شنوندهٔ خطای موتور. */
export function addVoiceAsrListener(
  eventName: "error",
  listener: (event: { message: string }) => void,
): Promise<() => void>;
export async function addVoiceAsrListener(
  eventName: "candidate" | "partial" | "wake" | "state" | "error",
  listener: (event: never) => void,
): Promise<() => void> {
  if (!isAndroidNativePlatform()) return () => {};
  const addListener = nativeVoiceAsr.addListener as (
    name: string,
    fn: (event: never) => void,
  ) => Promise<{ remove: () => Promise<void> }>;
  const handle = await addListener(eventName, listener);
  return () => {
    void handle.remove();
  };
}
