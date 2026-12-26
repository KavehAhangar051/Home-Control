"use client";

import { registerPlugin } from "@capacitor/core";
import { isAndroidNativePlatform } from "./runtime";

export const APP_ICON_OPTIONS = [
  { id: "default", name: "پیش‌فرض" },
  { id: "mandala", name: "ماندالا" },
  { id: "lion-compass", name: "شیر و خورشید" },
  { id: "lion-sun", name: "خورشید" },
  { id: "faravahar", name: "فروهر" },
] as const;

export type AppIconId = (typeof APP_ICON_OPTIONS)[number]["id"];

interface AppIconPlugin {
  getAppIcon(): Promise<{ iconId: string }>;
  setAppIcon(options: { iconId: AppIconId }): Promise<{ success: boolean }>;
}

const nativeAppIcon = registerPlugin<AppIconPlugin>("AppIcon");

function isAppIconId(value: string): value is AppIconId {
  return APP_ICON_OPTIONS.some((option) => option.id === value);
}

export async function getNativeAppIcon(): Promise<AppIconId> {
  if (!isAndroidNativePlatform()) {
    throw new Error("تغییر آیکون فقط در نسخه نصب‌شده Android در دسترس است.");
  }

  const result = await nativeAppIcon.getAppIcon();

  return isAppIconId(result.iconId) ? result.iconId : "default";
}

export async function setNativeAppIcon(iconId: AppIconId): Promise<void> {
  if (!isAndroidNativePlatform()) {
    throw new Error("تغییر آیکون فقط در نسخه نصب‌شده Android در دسترس است.");
  }

  const result = await nativeAppIcon.setAppIcon({ iconId });

  if (!result.success) {
    throw new Error("Android تغییر آیکون برنامه را تأیید نکرد.");
  }
}
