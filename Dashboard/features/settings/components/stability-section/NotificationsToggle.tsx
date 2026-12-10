"use client";

import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { Bell } from "@/components/ui/hugeicons-groups/shell";
import { Toggle } from "@/components/ui/toggle";
import { usePreferencesStore } from "@/features/iot";
import { soundManager } from "@/lib/audio";
import { triggerHaptic } from "@/lib/haptics";
import { describeNotificationMode, type NotificationDisplayMode } from "@/lib/notifications/policy";
import { cn } from "@/lib/utils";

interface NotificationsToggleProps {
  animationsEnabled: boolean;
}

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
export default function NotificationsToggle({ animationsEnabled }: NotificationsToggleProps) {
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
    <div
      className={cn(
        "space-y-2 rounded-xl border bg-card-bg p-3 text-right transition-[background-color,border-color] duration-150 sm:p-4",
        notificationsMuted ? "border-accent3/45 bg-card-hover-bg" : "border-border-color",
      )}
    >
      <Toggle
        variant="outline"
        pressed={!notificationsMuted}
        onPressedChange={handleToggle}
        aria-label={
          notificationsMuted
            ? "اعلان‌ها · خاموش"
            : `اعلان‌ها · ${describeNotificationMode(notificationsMode)}`
        }
        className="switch-toggle flex h-auto w-full items-center justify-between gap-3 whitespace-normal rounded-lg border-0 bg-transparent p-0 text-right hover:bg-transparent"
      >
        <div className="min-w-0 flex-1 space-y-1 text-right">
          <span
            className={cn(
              "flex w-full items-center justify-start gap-1.5 font-sans text-[13px] font-bold leading-snug transition-colors duration-150 sm:text-sm",
              notificationsMuted ? "text-accent3" : "text-text-primary",
            )}
          >
            <Bell
              strokeWidth={1.6}
              aria-hidden="true"
              className={cn(
                "size-4 shrink-0",
                notificationsMuted ? "text-accent3" : "text-text-secondary",
              )}
            />
            اعلان‌ها
          </span>
          <span className="block font-sans text-[11px] font-normal leading-relaxed text-text-secondary sm:text-xs">
            {describeNotificationMode(notificationsMode)}
          </span>
        </div>
        <GrainToggleEffect
          value={!notificationsMuted}
          size="sm"
          onColor="var(--accent3)"
          offColor="var(--bg-main)"
          reducedMotion={!animationsEnabled}
          className="shrink-0"
        />
      </Toggle>

      <fieldset className="grid grid-cols-3 gap-1 rounded-lg bg-card-bg-solid p-1">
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
                "min-h-8 cursor-pointer rounded-md px-2 text-[11px] font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 sm:text-xs",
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
