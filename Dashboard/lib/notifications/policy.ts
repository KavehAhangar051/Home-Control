export type NotificationDisplayMode = "all" | "important" | "silent" | "none" | "foreground" | "always";

export function isNotificationVisible(_mode?: NotificationDisplayMode | string): boolean {
  return true;
}

export function shouldAnnounceHiddenNotification(_mode?: NotificationDisplayMode | string): boolean {
  return false;
}
