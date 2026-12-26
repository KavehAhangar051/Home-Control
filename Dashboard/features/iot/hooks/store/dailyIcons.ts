export const DAILY_ICON_DAYS = [
  { key: "saturday", label: "شنبه" },
  { key: "sunday", label: "یکشنبه" },
  { key: "monday", label: "دوشنبه" },
  { key: "tuesday", label: "سه‌شنبه" },
  { key: "wednesday", label: "چهارشنبه" },
  { key: "thursday", label: "پنجشنبه" },
  { key: "friday", label: "جمعه" },
] as const;

export type DailyIconDay = (typeof DAILY_ICON_DAYS)[number]["key"];

/**
 * `"favicon"` is retained solely for backward compatibility with older persisted
 * user preference snapshots; browser favicons are no longer customized.
 */
export type DailyIconKind = "favicon" | "app";

export interface DailyIconAssignment {
  assetId: string;
  source: "preset" | "upload";
  mimeType: "image/png" | "image/jpeg" | "image/webp" | "image/gif";
  name: string;
}

export type DailyIconDayAssignments = Partial<Record<DailyIconKind, DailyIconAssignment>>;

export type DailyIconProfileAssignments = Partial<Record<DailyIconDay, DailyIconDayAssignments>>;
