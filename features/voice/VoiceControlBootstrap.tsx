"use client";

import { useEffect } from "react";
import { initVoiceControl } from "./controller";

/**
 * راه‌اندازی کنترل صوتی در ریشهٔ اپ.
 *
 * خروجی نمایشی ندارد؛ شنونده‌های رویداد نیتیو و همگام‌سازی تنظیمات را برای عمر اپ فعال می‌کند.
 */
export default function VoiceControlBootstrap() {
  useEffect(() => initVoiceControl(), []);
  return null;
}
