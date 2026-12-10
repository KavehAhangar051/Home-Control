"use client";

import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";
import { Download, Share, Smartphone } from "@/components/ui/hugeicons-groups/media";
import { CheckCircle, WifiOff } from "@/components/ui/hugeicons-groups/shell";
import { soundManager } from "@/lib/audio";
import { triggerHaptic } from "@/lib/haptics";
import { useOnlineStatus, usePWAInstall } from "@/lib/hooks/use-pwa";

/**
 * In-app PWA install & offline readiness card inside Settings -> Stability.
 * Uses native `beforeinstallprompt` on Chromium/Android/Desktop, provides an iOS Safari
 * Home Screen guide when applicable, and hides install actions when already running standalone.
 */
export default function PwaInstallCard() {
  const { isStandalone, isInstallable, isIOS, install } = usePWAInstall();
  const isOnline = useOnlineStatus();
  const [isPrompting, setIsPrompting] = useState(false);
  const [runtimeReady, setRuntimeReady] = useState(false);
  const [isNative, setIsNative] = useState(false);

  useEffect(() => {
    setIsNative(Capacitor.isNativePlatform());
    setRuntimeReady(true);
  }, []);

  const handleInstall = async () => {
    soundManager.playClick();
    triggerHaptic("tap");
    setIsPrompting(true);

    try {
      await install();
    } finally {
      setIsPrompting(false);
    }
  };

  if (!runtimeReady || isNative) return null;

  return (
    <div className="w-full rounded-xl border border-border-color bg-card-bg p-3 sm:p-4 flex flex-col gap-3 text-right">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="font-sans text-[13px] sm:text-sm font-bold leading-snug flex items-center gap-1.5 text-text-primary">
            {isStandalone ? (
              <CheckCircle
                strokeWidth={1.6}
                aria-hidden="true"
                className="size-4 shrink-0 text-accent3"
              />
            ) : (
              <Smartphone
                strokeWidth={1.6}
                aria-hidden="true"
                className="size-4 shrink-0 text-text-secondary"
              />
            )}
            <span>
              {isStandalone ? "داشبورد در حالت مستقل اجرا می‌شود" : "نصب داشبورد به‌صورت اپلیکیشن"}
            </span>
          </h3>

          <p className="text-[11px] sm:text-xs leading-relaxed font-sans text-text-secondary">
            {isStandalone
              ? "داشبورد در پنجره‌ای مستقل از مرورگر اجرا می‌شود"
              : isInstallable
                ? "با نصب، داشبورد از صفحه اصلی و در پنجره‌ای مستقل اجرا می‌شود"
                : isIOS
                  ? "در Safari دکمه Share و سپس Add to Home Screen را بزنید"
                  : "از منوی مرورگر، گزینه نصب برنامه را انتخاب کنید"}
          </p>
        </div>

        {!isStandalone && isInstallable && (
          <button
            type="button"
            onClick={handleInstall}
            disabled={isPrompting}
            className="shrink-0 inline-flex min-h-10 items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-accent3 text-accent3-foreground hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
          >
            <Download strokeWidth={1.7} aria-hidden="true" className="size-3.5" />
            <span>{isPrompting ? "در حال نصب..." : "نصب برنامه"}</span>
          </button>
        )}
      </div>

      {!isStandalone && isIOS && !isInstallable && (
        <div className="flex items-center gap-2 rounded-lg border border-border-color/70 bg-bg-main/70 px-3 py-2 text-[11px] sm:text-xs text-text-secondary">
          <Share strokeWidth={1.6} aria-hidden="true" className="size-3.5 shrink-0 text-accent3" />
          <span>Safari ← Share ← Add to Home Screen</span>
        </div>
      )}

      {!isOnline && (
        <div className="flex items-center gap-2 rounded-lg border border-border-color/70 bg-bg-main/70 px-3 py-2 text-[11px] sm:text-xs text-text-secondary">
          <WifiOff
            strokeWidth={1.6}
            aria-hidden="true"
            className="size-3.5 shrink-0 text-destructive"
          />
          <span>اتصال اینترنت برقرار نیست؛ ممکن است بخش‌های وابسته به سرور در دسترس نباشند</span>
        </div>
      )}
    </div>
  );
}
