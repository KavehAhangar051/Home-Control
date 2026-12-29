"use client";

import { useState } from "react";
import { Mic } from "@/components/ui/hugeicons-groups/shell";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { importVoiceModelAndMaybeStart, useVoiceControlStatus } from "@/features/voice/controller";
import SettingsSwitchRow from "../SettingsSwitchRow";

/** فرمت خوانای حجم فایل مدل. */
function formatModelSize(bytes: number): string {
  if (bytes <= 0) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1)} مگابایت`;
}

/**
 * کارت کنترل صوتی آفلاین در تنظیمات: کلید روشن/خاموش، ورود فایل مدل و وضعیت شنود.
 *
 * خروجی: بخش کنترل صوتی که مستقیم روی سرویس نیتیو شنود کار می‌کند.
 */
export default function VoiceControlCard() {
  const enabled = usePreferencesStore((s) => s.alwaysOnVoiceEnabled);
  const setVoicePreference = usePreferencesStore((s) => s.setVoicePreference);
  const wakeWord = usePreferencesStore((s) => s.alwaysOnWakeWord);
  const status = useVoiceControlStatus();
  const [importing, setImporting] = useState(false);

  const handleToggle = (pressed: boolean) => {
    // روشن‌شدن از مسیر اشتراک controller انجام می‌شود؛ اینجا فقط ترجیح ذخیره می‌شود.
    setVoicePreference("alwaysOnVoiceEnabled", pressed);
  };

  const handleImport = async () => {
    setImporting(true);
    try {
      await importVoiceModelAndMaybeStart();
    } finally {
      setImporting(false);
    }
  };

  const toggleDescription = !status.supported
    ? "کنترل صوتی فقط در اپ اندروید فعال است."
    : enabled
      ? status.listening
        ? `روشن · در حال شنیدن · بیدارباش: «${wakeWord}»`
        : `روشن · منتظر شروع شنود · بیدارباش: «${wakeWord}»`
      : "خاموش · با صدا «هی خانه» را بگویید تا خانه بیدار شود.";

  return (
    <div className="min-w-0 space-y-3">
      <SettingsSwitchRow
        label="کنترل صوتی آفلاین"
        icon={Mic}
        pressed={enabled}
        onPressedChange={handleToggle}
        description={toggleDescription}
        disabled={!status.supported}
      />

      {status.supported ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleImport}
            disabled={importing}
            className="min-h-11 rounded-xl border border-border-color bg-card-bg px-4 text-sm font-semibold text-text-primary transition-colors hover:bg-card-hover-bg disabled:opacity-60"
          >
            {importing
              ? "در حال ورود مدل…"
              : status.hasModel
                ? `تعویض فایل مدل${formatModelSize(status.modelBytes) ? ` (${formatModelSize(status.modelBytes)})` : ""}`
                : "وارد کردن فایل مدل صوتی (.tzf)"}
          </button>
          <span className="text-xs leading-5 text-text-secondary">
            {status.hasModel
              ? "مدل وارد شده و آمادهٔ شنیدن است."
              : "مدل شنوا v1.6 را از گوشی انتخاب کنید."}
          </span>
        </div>
      ) : null}

      {status.lastHeard ? (
        <p className="text-xs leading-5 text-text-secondary">
          آخرین متن شنیده‌شده:{" "}
          <span className="font-semibold text-text-primary">{status.lastHeard}</span>
        </p>
      ) : null}
      {status.lastResult ? (
        <p className="text-xs leading-5 text-text-secondary">{status.lastResult}</p>
      ) : null}
      {status.error ? (
        <p className="rounded-md border border-warning/40 bg-warning-soft px-2 py-1.5 text-xs leading-5 text-warning">
          {status.error}
        </p>
      ) : null}
    </div>
  );
}
