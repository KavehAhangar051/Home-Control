"use client";

import { Bell } from "@/components/ui/hugeicons-groups/shell";
import { usePreferencesStore } from "@/features/iot";
import { soundManager } from "@/lib/audio";
import { triggerHaptic } from "@/lib/haptics";
import { describeNotificationMode, type NotificationDisplayMode } from "@/lib/notifications/policy";
import { cn } from "@/lib/utils";
import { useBackgroundNotifications } from "@/features/auth/public/useBackgroundNotifications";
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
  const backgroundPush = useBackgroundNotifications();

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

      <div className="space-y-1.5 rounded-lg border border-border-color bg-card-bg-solid p-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-semibold text-text-primary">اعلان هنگام بسته بودن برنامه</p>
            <p className="text-micro leading-5 text-text-secondary">
              دریافت اعلان سیستمی حتی وقتی داشبورد باز نیست.
            </p>
          </div>
          <button
            type="button"
            disabled={backgroundPush.busy || !backgroundPush.available}
            onClick={() =>
              void (backgroundPush.enabled ? backgroundPush.disable() : backgroundPush.enable())
            }
            className={cn(
              "min-h-9 shrink-0 cursor-pointer rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:cursor-wait disabled:opacity-50",
              backgroundPush.enabled
                ? "border-accent3/40 bg-accent3/10 text-text-primary hover:bg-accent3/20"
                : "border-border-color bg-secondary/60 text-text-primary hover:bg-card-hover-bg",
            )}
          >
            {backgroundPush.busy
              ? "در حال انجام…"
              : backgroundPush.enabled
                ? "غیرفعال‌سازی"
                : "فعال‌سازی"}
          </button>
        </div>
        {backgroundPush.message ? (
          <p role="status" aria-live="polite" className="text-micro leading-5 text-text-secondary">
            {backgroundPush.message}
          </p>
        ) : null}
      </div>
    </div>
  );
}
