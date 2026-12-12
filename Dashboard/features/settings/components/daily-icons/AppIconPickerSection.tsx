"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { Smartphone } from "@/components/ui/hugeicons-groups/media";
import { Layers } from "@/components/ui/hugeicons-groups/navigation";
import { useIoTStore } from "@/features/iot";
import {
  APP_ICON_OPTIONS,
  type AppIconId,
  getNativeAppIcon,
  setNativeAppIcon,
} from "@/lib/capacitor/app-icon";
import { isAndroidNativePlatform } from "@/lib/capacitor/runtime";
import { PlatformHeading, PlatformIcon } from "../PlatformSettingsUI";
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
          showToast(
            "این نسخهٔ برنامه از تغییر آیکون پشتیبانی نمی‌کند؛ آن را به‌روزرسانی کن.",
            "error",
          );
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
    <section className="min-w-0 space-y-3 border-t border-border-color pt-fluid-md" dir="rtl">
      <PlatformHeading as="h3" icon={Layers}>
        آیکون برنامه
      </PlatformHeading>

      {!platformReady ? (
        <p className="text-xs text-text-muted">در حال آماده‌سازی...</p>
      ) : !isAndroid ? (
        <div className="flex items-center gap-2 text-xs leading-5 text-text-muted">
          <PlatformIcon icon={Layers} />
          تغییر آیکون در نسخهٔ نصب‌شدهٔ Android در دسترس است.
        </div>
      ) : !pluginAvailable ? (
        <div className="flex items-center gap-2 text-xs leading-5 text-text-muted">
          <PlatformIcon icon={Smartphone} />
          برای تغییر آیکون، نسخهٔ جدید برنامه را نصب کن.
        </div>
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-2 @md/settings-card:grid-cols-3 @2xl/settings-card:grid-cols-5">
          {APP_ICON_OPTIONS.map((option) => {
            const selected = selectedIcon === option.id;
            const preview = getAppIconPreviewUrl(option.id);

            return (
              <button
                key={option.id}
                type="button"
                disabled={isLoading || updatingIcon !== null}
                aria-pressed={selected}
                onClick={() => void handleSelect(option.id)}
                className={`relative flex min-h-11 w-full min-w-0 items-center gap-3 rounded-xl border px-2.5 py-1.5 text-start @md/settings-card:min-h-28 @md/settings-card:flex-col @md/settings-card:justify-center @md/settings-card:p-3 @md/settings-card:text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:cursor-wait disabled:opacity-60 ${
                  selected
                    ? "border-accent3 bg-accent3-transparent"
                    : "border-border-color bg-card-bg-solid hover:border-accent3/50 hover:bg-card-hover-bg"
                }`}
              >
                <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-invert-foreground/90 p-0.5 @md/settings-card:size-14">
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
                    <PlatformIcon icon={Layers} className="text-text-secondary sm:size-7" />
                  )}
                </span>
                <span className="text-xs font-semibold text-text-primary">{option.name}</span>
                {selected && (
                  <span className="ms-auto flex size-5 shrink-0 @md/settings-card:absolute @md/settings-card:end-2 @md/settings-card:top-2 items-center justify-center rounded-full bg-accent3 text-accent3-foreground">
                    <PlatformIcon icon={Check} className="size-3.5" />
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
