/**
 * @file lib/notifications/policy.ts
 * @description Decides which in-app notifications are allowed to reach the screen.
 *
 * The dashboard raises notifications from many places (store `toast`, Cloudflare
 * sync, MQTT, voice feedback). Rather than asking every caller to check a
 * preference, all of them funnel through the toast runtime, so the preference is
 * applied in exactly one place. Kept free of React so the policy is testable.
 */

/** `"all"` shows everything; `"important"` hides routine confirmations; `"none"` silences the stack. */
export type NotificationDisplayMode = "all" | "important" | "none";

export type NotificationTone = "default" | "neutral" | "info" | "success" | "warning" | "error";

export type NotificationDecisionInput = {
  mode: NotificationDisplayMode;
  tone: NotificationTone;
  /** Errors and notifications the user must answer (with an action) are never silently dropped. */
  hasAction: boolean;
};

/**
 * Tones that carry consequence rather than reassurance. `warning`/`error` stay
 * visible in `"important"` mode because they describe something the user has to
 * act on; `success`/`info` are usually echoes of an action they just took.
 */
const IMPORTANT_TONES: ReadonlySet<NotificationTone> = new Set<NotificationTone>([
  "warning",
  "error",
]);

export function isNotificationVisible({
  mode,
  tone,
  hasAction,
}: NotificationDecisionInput): boolean {
  if (mode === "none") return false;

  if (mode === "all") return true;

  return hasAction || IMPORTANT_TONES.has(tone);
}

/**
 * Screen readers keep receiving announcements for hidden notifications only when
 * they are urgent; suppressing a routine "saved" confirmation must also suppress
 * its `aria-live` announcement, otherwise the user still hears what they asked to
 * stop seeing.
 */
export function shouldAnnounceHiddenNotification({
  tone,
  hasAction,
}: Omit<NotificationDecisionInput, "mode">): boolean {
  return hasAction || tone === "error";
}

/** Guards persisted values: an unknown stored mode falls back to showing everything. */
export function isNotificationDisplayMode(value: unknown): value is NotificationDisplayMode {
  return value === "all" || value === "important" || value === "none";
}

/** User-facing label for the settings toggle, kept next to the policy it describes. */
export function describeNotificationMode(mode: NotificationDisplayMode): string {
  switch (mode) {
    case "none":
      return "خاموش · هیچ اعلانی نمایش داده نمی‌شود";
    case "important":
      return "فقط مهم · هشدارها و خطاها نمایش داده می‌شوند";
    default:
      return "روشن · همه اعلان‌ها نمایش داده می‌شوند";
  }
}
