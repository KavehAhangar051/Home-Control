"use client";

import { Bell } from "@/components/ui/hugeicons-groups/shell";
import { usePreferencesStore } from "@/features/iot";
import { soundManager } from "@/lib/audio";
import { triggerHaptic } from "@/lib/haptics";
import { describeNotificationMode, type NotificationDisplayMode } from "@/lib/notifications/policy";
import { cn } from "@/lib/utils";
import SettingsSwitchRow from "../SettingsSwitchRow";

/** Pressing the card toggles muting; the pill chooses what "muted enough" means. */
const MODE_CHOICES: ReadonlyArray<{ id: NotificationDisplayMode; label: string }> = [
  { id: "all", label: "همه" },
  { id: "important", label: "فقط مهم" },
  { id: "none", label: "هیچ‌کدام" },
];

/**
 * Browser-local notification visibility. Off means the toast stack is hidden
 * entirely and nothing is queued; the runtime still speaks urgent errors to
 * assistive technology so muting visuals never hides a failure outright.
 */
export default function NotificationsToggle() {
  const notificationsMode = usePreferencesStore((s) => s.notificationsMode);
  const setNotificationsMode = usePreferencesStore((s) => s.setNotificationsMode);
  const notificationsMuted = notificationsMode === "none";

  const applyMode = (mode: NotificationDisplayMode) => {
    if (mode === notificationsMode) return;

    setNotificationsMode(mode);
    soundManager.playToggleOn();
    triggerHaptic("toggleOn", { force: true });
  };

  const handleToggle = () => applyMode(notificationsMuted ? "all" : "none");

  return (
    <div className="min-w-0 space-y-2">
      <SettingsSwitchRow
        label="اعلان‌ها"
        icon={Bell}
        pressed={!notificationsMuted}
        onPressedChange={handleToggle}
        description={describeNotificationMode(notificationsMode)}
      />

      <fieldset className="grid min-w-0 grid-cols-1 gap-1 @min-[20rem]/settings-card:grid-cols-3 rounded-lg bg-card-bg-solid p-1">
        <legend className="sr-only">سطح نمایش اعلان‌ها</legend>
        {MODE_CHOICES.map((choice) => {
          const isActive = notificationsMode === choice.id;

          return (
            <button
              key={choice.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => applyMode(choice.id)}
              className={cn(
                "min-h-11 min-w-0 cursor-pointer rounded-md px-2 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                isActive
                  ? "bg-accent3 text-accent3-foreground"
                  : "text-text-secondary hover:bg-card-hover-bg hover:text-text-primary",
              )}
            >
              {choice.label}
            </button>
          );
        })}
      </fieldset>
    </div>
  );
}
