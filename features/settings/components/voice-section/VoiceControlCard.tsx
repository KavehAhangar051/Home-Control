"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Mic, RefreshCw, Zap } from "@/components/ui/hugeicons-groups/shell";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { importVoiceModelAndMaybeStart, useVoiceControlStatus } from "@/features/voice/controller";
import { VOICE_WAKE_WORD } from "@/features/voice/matcher";
import { cn } from "@/lib/utils";
import { PlatformIcon, UpdateNotice } from "../PlatformSettingsUI";
import SettingsSwitchRow from "../SettingsSwitchRow";

/** فرمت خوانای حجم فایل مدل. */
function formatModelSize(bytes: number): string {
  if (bytes <= 0) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * کارت وضعیت و کنترل موتور صوتی آفلاین در تب «دستیار هوش مصنوعی».
 */
export default function VoiceControlCard() {
  const enabled = usePreferencesStore((s) => s.alwaysOnVoiceEnabled);
  const setVoicePreference = usePreferencesStore((s) => s.setVoicePreference);
  const status = useVoiceControlStatus();
  const [importing, setImporting] = useState(false);

  const handleToggle = (pressed: boolean) => {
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

  const statusBadge = !status.supported
    ? {
        label: "پیش‌نمایش وب",
        className: "border-border-color bg-bg-primary text-text-secondary",
        dotClassName: "bg-text-muted",
      }
    : !status.hasModel
      ? {
          label: "نیاز به مدل",
          className: "border-warning/40 bg-warning-soft text-warning",
          dotClassName: "bg-warning",
        }
      : enabled && status.listening
        ? {
            label: "در حال شنود",
            className: "border-emerald-500/40 bg-emerald-500/12 text-emerald-400",
            dotClassName: "bg-emerald-400 animate-pulse",
          }
        : enabled
          ? {
              label: "در انتظار شروع",
              className: "border-accent3/40 bg-accent3/12 text-accent3",
              dotClassName: "bg-accent3",
            }
          : {
              label: "آماده",
              className: "border-border-color bg-bg-primary text-text-secondary",
              dotClassName: "bg-text-secondary",
            };

  const switchDescription = !status.supported
    ? "شنود زنده فقط در اپ اندروید فعال است؛ ثبت دستورها و تست متنی اینجا در دسترس است."
    : !status.hasModel
      ? "ابتدا فایل مدل فارسی (.tzf) را از حافظهٔ گوشی وارد کنید."
      : enabled
        ? "موتور آفلاین فعال است و پس از «هی خانه» دستور را اجرا می‌کند."
        : "با روشن کردن، دستیار به‌صورت آفلاین منتظر شنیدن «هی خانه» می‌ماند.";

  const modelSize = formatModelSize(status.modelBytes);

  return (
    <div className="min-w-0 space-y-3 rounded-2xl border border-border-color bg-card-bg-solid p-3 sm:p-4">
      <div className="flex min-w-0 flex-col gap-2 @min-[24rem]/settings-card:flex-row @min-[24rem]/settings-card:items-center @min-[24rem]/settings-card:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
          <span
            className={cn(
              "inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold",
              statusBadge.className,
            )}
          >
            <span className={cn("size-1.5 rounded-full", statusBadge.dotClassName)} />
            {statusBadge.label}
          </span>
          <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full border border-border-color bg-bg-primary px-2.5 py-1 text-text-secondary">
            <PlatformIcon icon={Zap} className="size-3.5 text-accent3" />
            <span>بیدارباش:</span>
            <strong className="font-semibold text-text-primary">«{VOICE_WAKE_WORD}»</strong>
          </span>
        </div>

        {status.supported ? (
          <Button
            type="button"
            variant={status.hasModel ? "outline" : "accent"}
            size="sm"
            onClick={handleImport}
            disabled={importing}
            className="min-h-9 w-full text-xs font-semibold @min-[24rem]/settings-card:w-auto"
          >
            <PlatformIcon
              icon={RefreshCw}
              className={cn("size-3.5", importing && "animate-spin")}
            />
            <span>
              {importing
                ? "در حال ورود…"
                : status.hasModel
                  ? `تعویض مدل${modelSize ? ` (${modelSize})` : ""}`
                  : "وارد کردن مدل (.tzf)"}
            </span>
          </Button>
        ) : null}
      </div>

      <SettingsSwitchRow
        label="شنود آفلاین دستیار"
        icon={Mic}
        pressed={enabled}
        onPressedChange={handleToggle}
        description={switchDescription}
        disabled={!status.supported}
      />

      {status.error ? <UpdateNotice tone="error">{status.error}</UpdateNotice> : null}

      {status.lastHeard || status.lastResult ? (
        <div className="space-y-1 rounded-xl border border-border-color/80 bg-bg-primary/70 px-3 py-2 text-xs leading-5">
          {status.lastHeard ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-text-secondary">
              <span>
                آخرین گفتار:{" "}
                <strong className="font-semibold text-text-primary">{status.lastHeard}</strong>
              </span>
              {status.lastDecodeMs !== null ? (
                <span className="rounded-md border border-border-color bg-bg-main px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-text-secondary">
                  {status.lastDecodeMs} ms
                </span>
              ) : null}
            </div>
          ) : null}
          {status.lastResult ? <p className="text-text-secondary">{status.lastResult}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
