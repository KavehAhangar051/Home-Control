import { registerPlugin } from "@capacitor/core";
import type { DailyIconDay } from "@/features/iot/hooks/store/dailyIcons";
import { isAndroidNativePlatform } from "./runtime";

interface NativeDailyIcon {
  day: DailyIconDay;
  pngBase64: string;
}

interface DailyIconShortcutsPlugin {
  syncDailyIcons(options: {
    profileId: string;
    enabled: boolean;
    icons: NativeDailyIcon[];
  }): Promise<{ success: boolean; savedDays?: number }>;
  pinDailyIconShortcut(options: { profileId: string }): Promise<{ success: boolean }>;
}

const nativeDailyIconShortcuts = registerPlugin<DailyIconShortcutsPlugin>(
  "PersonalizedIconShortcuts",
);

export async function syncDailyIconShortcuts(
  profileId: string,
  enabled: boolean,
  icons: NativeDailyIcon[],
): Promise<void> {
  if (!isAndroidNativePlatform() || !profileId) return;
  await nativeDailyIconShortcuts.syncDailyIcons({ profileId, enabled, icons });
}

export async function pinDailyIconShortcut(profileId: string): Promise<void> {
  if (!isAndroidNativePlatform() || !profileId) {
    throw new Error("میانبر آیکون شخصی فقط در نسخه Android قابل ساخت است.");
  }

  const result = await nativeDailyIconShortcuts.pinDailyIconShortcut({ profileId });
  if (!result.success) throw new Error("ساخت میانبر توسط Android تأیید نشد.");
}
