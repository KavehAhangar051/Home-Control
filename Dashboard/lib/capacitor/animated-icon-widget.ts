import { registerPlugin } from "@capacitor/core";
import type { DailyIconDay } from "@/features/iot/hooks/store/dailyIcons";
import { isAndroidNativePlatform } from "./runtime";

interface AnimatedIconWidgetPlugin {
  getAvailability(): Promise<{ available: boolean }>;
  setEnabled(options: { profileId: string; enabled: boolean }): Promise<{ success: boolean }>;
  syncDay(options: {
    profileId: string;
    day: DailyIconDay;
    pngBase64: string;
    gifBase64: string;
  }): Promise<{ success: boolean; frames?: number }>;
  refresh(): Promise<{ success: boolean }>;
  pin(): Promise<{ success: boolean; requestAccepted?: boolean }>;
}

const animatedIconWidget = registerPlugin<AnimatedIconWidgetPlugin>("AnimatedIconWidget");
let availabilityPromise: Promise<boolean> | null = null;

export function hasAnimatedIconWidgetSupport(): Promise<boolean> {
  if (!isAndroidNativePlatform()) return Promise.resolve(false);
  availabilityPromise ??= animatedIconWidget
    .getAvailability()
    .then((result) => result.available === true)
    .catch(() => false);
  return availabilityPromise;
}

export async function setAnimatedIconWidgetEnabled(
  profileId: string,
  enabled: boolean,
): Promise<void> {
  if (!isAndroidNativePlatform() || !profileId) return;
  const result = await animatedIconWidget.setEnabled({ profileId, enabled });
  if (!result.success) throw new Error("ذخیره وضعیت ویجت متحرک ناموفق بود.");
}

export async function syncAnimatedIconWidgetDay(
  profileId: string,
  day: DailyIconDay,
  pngBase64: string,
  gifBase64 = "",
): Promise<void> {
  if (!isAndroidNativePlatform() || !profileId) return;
  const result = await animatedIconWidget.syncDay({ profileId, day, pngBase64, gifBase64 });
  if (!result.success) throw new Error("به‌روزرسانی تصویر ویجت ناموفق بود.");
}

export async function refreshAnimatedIconWidget(): Promise<void> {
  if (!isAndroidNativePlatform()) return;
  const result = await animatedIconWidget.refresh();
  if (!result.success) throw new Error("بازآوری ویجت متحرک ناموفق بود.");
}

export async function pinAnimatedIconWidget(): Promise<void> {
  if (!isAndroidNativePlatform()) {
    throw new Error("افزودن ویجت متحرک فقط در نسخه Android پشتیبانی می‌شود.");
  }
  const result = await animatedIconWidget.pin();
  if (!result.success || !result.requestAccepted) {
    throw new Error("لانچر درخواست افزودن ویجت را نپذیرفت.");
  }
}
