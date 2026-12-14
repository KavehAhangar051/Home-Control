import type { AndroidAlwaysOnVoiceStatus } from "@/lib/capacitor/android-permissions";

interface ListeningState {
  running: boolean;
  status: AndroidAlwaysOnVoiceStatus;
  desired: boolean;
  hasActiveModel: boolean;
  needsPermission: boolean;
}

/** A saved request is not evidence that Android is capturing audio. */
export function listeningState({
  running,
  status,
  desired,
  hasActiveModel,
  needsPermission,
}: ListeningState) {
  if (running && status === "listening") return "listening";

  if (running && (status === "paused" || status === "battery_paused")) return status;

  if (status === "starting") return "starting";

  if (!hasActiveModel) return "no_model";

  if (needsPermission) return "permission";

  if (status === "error") return "error";

  return desired ? "waiting" : "off";
}

export const listeningLabels = {
  listening: "روشن · شنیدن آفلاین با صفحهٔ خاموش",
  paused: "مکث موقت به‌دلیل تماس تلفنی یا ضبط دستی",
  battery_paused: "مکث برای صرفه‌جویی باتری (زیر ۱۵٪) · پس از شارژ ادامه می‌یابد",
  starting: "در حال آماده‌سازی میکروفون…",
  no_model: "خاموش · ابتدا یک مدل گفتار فعال کنید.",
  permission: "خاموش · برای درخواست مجوز میکروفون کلید را بزنید.",
  error: "خطا در سرویس شنیدن",
  waiting: "سرویس شروع نشده است. برای تلاش دوباره کلید را بزنید.",
  off: "خاموش · میکروفون فقط با دکمهٔ گفتار فعال می‌شود",
};
