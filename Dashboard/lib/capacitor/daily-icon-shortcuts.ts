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
