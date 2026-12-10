"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Check, ImagePlus, Smartphone } from "lucide-react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  APP_ICON_OPTIONS,
  getNativeAppIcon,
  setNativeAppIcon,
  type AppIconId,
} from "@/lib/capacitor/app-icon";
import { isAndroidNativePlatform } from "@/lib/capacitor/runtime";
import { getAppIconPreviewUrl } from "./dailyIconAssets";

export default function AppIconPickerSection() {
  const showToast = useIoTStore((state) => state.showToast);
  const [isAndroid, setIsAndroid] = useState(false);
  const [platformReady, setPlatformReady] = useState(false);
  const [selectedIcon, setSelectedIcon] = useState<AppIconId>("default");
  const [pluginAvailable, setPluginAvailable] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [updatingIcon, setUpdatingIcon] = useState<AppIconId | null>(null);

  useEffect(() => {
    const android = isAndroidNativePlatform();
    setIsAndroid(android);

    if (!android) {
      setPlatformReady(true);
      return;
    }

    let cancelled = false;
    setIsLoading(true);

    void getNativeAppIcon()
      .then((iconId) => {
        if (!cancelled) {
          setSelectedIcon(iconId);
          setPluginAvailable(true);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          console.warn("[AppIcon] Native launcher icon support is unavailable.", error);
          showToast("این نسخهٔ برنامه از تغییر آیکون پشتیبانی نمی‌کند؛ آن را به‌روزرسانی کن.", "error");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
          setPlatformReady(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [showToast]);

  const handleSelect = async (iconId: AppIconId) => {
    if (!isAndroid || updatingIcon !== null || isLoading) return;

    setUpdatingIcon(iconId);
    try {
      await setNativeAppIcon(iconId);
      setSelectedIcon(iconId);
      showToast(
        "آیکون برنامه تغییر کرد؛ برای مشاهدهٔ آن، برنامه را ببند و صفحهٔ اصلی گوشی را باز کن.",
        "success",
      );
    } catch (error) {
      console.warn("[AppIcon] Could not change the launcher icon.", error);
      showToast("تغییر آیکون برنامه انجام نشد؛ دوباره تلاش کن.", "error");
    } finally {
      setUpdatingIcon(null);
    }
  };

  return (
    <section className="space-y-3 border-b border-border-color pb-5" dir="rtl">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Smartphone className="size-4 text-accent3" aria-hidden="true" />
          <h3 className="heading-group">آیکون برنامه</h3>
        </div>
        <p className="text-xs leading-5 text-text-secondary">
          طرح دلخواهت را انتخاب کن تا آیکون برنامه روی صفحهٔ اصلی گوشی تغییر کند.
        </p>
      </div>

      {!platformReady ? (
        <p className="rounded-xl border border-border-color bg-card-bg-solid p-3 text-xs text-text-muted">
          در حال آماده‌سازی...
        </p>
      ) : !isAndroid ? (
        <div className="flex items-center gap-2 rounded-xl border border-border-color bg-card-bg-solid p-3 text-xs leading-5 text-text-muted">
          <ImagePlus className="size-4 shrink-0" aria-hidden="true" />
          تغییر آیکون در نسخهٔ نصب‌شدهٔ Android در دسترس است.
        </div>
      ) : !pluginAvailable ? (
        <div className="flex items-center gap-2 rounded-xl border border-border-color bg-card-bg-solid p-3 text-xs leading-5 text-text-muted">
          <Smartphone className="size-4 shrink-0" aria-hidden="true" />
          برای تغییر آیکون، نسخهٔ جدید برنامه را نصب کن.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {APP_ICON_OPTIONS.map((option) => {
            const selected = selectedIcon === option.id;
            const preview = getAppIconPreviewUrl(option.id);

            return (
              <button
                key={option.id}
                type="button"
                disabled={isLoading || updatingIcon !== null}
                aria-pressed={selected}
                aria-label={option.name + (selected ? "؛ انتخاب‌شده" : "")}
                onClick={() => void handleSelect(option.id)}
                className={`relative flex min-h-32 min-w-0 flex-col items-center justify-center gap-2 rounded-xl border p-3 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:cursor-wait disabled:opacity-60 ${
                  selected
                    ? "border-accent3 bg-accent3-transparent"
                    : "border-border-color bg-card-bg-solid hover:border-accent3/50 hover:bg-card-hover-bg"
                }`}
              >
                <span className="flex size-16 items-center justify-center overflow-hidden rounded-xl border border-border-color bg-background p-1">
                  {preview ? (
                    <Image
                      src={preview}
                      alt=""
                      width={64}
                      height={64}
                      unoptimized
                      className="size-full object-contain"
                    />
                  ) : (
                    <ImagePlus className="size-7 text-text-muted" aria-hidden="true" />
                  )}
                </span>
                <span className="text-xs font-semibold text-text-primary">{option.name}</span>
                {selected && (
                  <span className="absolute end-2 top-2 flex size-5 items-center justify-center rounded-full bg-accent3 text-accent3-foreground">
                    <Check className="size-3.5" aria-hidden="true" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
