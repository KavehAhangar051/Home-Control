"use client";

import { useState } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { Button } from "@/components/ui/button";
import { DeleteButton } from "@/components/ui/delete-button";
import { Edit2 } from "@/components/ui/hugeicons-groups/controls";
import { RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import {
  isCloudflareEnabled,
  persistStoreConfigToCloudflare,
  useIoTStore,
  type WifiAccessPointConfig,
} from "@/features/iot";
import { soundManager } from "@/lib/audio";
import { EASE_OUT } from "@/lib/ease";
import { WifiNetworkEditor } from "./WifiNetworkEditor";
import {
  validateWifiAccessPointCredentials,
  type WifiCredentialErrors,
} from "./wifiValidation";

export function WifiAccessPointCard() {
  const wifiApConfig = useIoTStore((state) => state.wifiApConfig);
  const setWifiApConfig = useIoTStore((state) => state.setWifiApConfig);
  const showToast = useIoTStore((state) => state.showToast);

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [tempSsid, setTempSsid] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [errors, setErrors] = useState<WifiCredentialErrors>({});

  const hasCustomAp = Boolean(wifiApConfig?.ssid?.trim());

  const openEditor = () => {
    setTempSsid(wifiApConfig?.ssid ?? "");
    setTempPassword(wifiApConfig?.password ?? "");
    setErrors({});
    setIsEditing(true);
  };

  const closeEditor = () => {
    setErrors({});
    setIsEditing(false);
  };

  const persistApChange = async (
    nextConfig: WifiAccessPointConfig | null,
    keepEditorOpenOnFailure: boolean,
  ) => {
    const previousConfig = wifiApConfig;
    setWifiApConfig(nextConfig);

    if (!isCloudflareEnabled()) {
      showToast(
        nextConfig?.ssid
          ? "تنظیمات اکسس‌پوینت ذخیره شد."
          : "اکسس‌پوینت به حالت پیش‌فرض دستگاه بازنشانی شد.",
        "success",
      );

      if (keepEditorOpenOnFailure) closeEditor();

      return;
    }

    setIsSaving(true);

    try {
      const { result } = await persistStoreConfigToCloudflare({
        overrides: { wifiApConfig: nextConfig },
      });

      if (result.success) {
        if (keepEditorOpenOnFailure) closeEditor();
      } else {
        setWifiApConfig(previousConfig);
        showToast(result.message || "خطا در ذخیره تنظیمات اکسس‌پوینت در کلودفلر.", "error");
      }
    } catch {
      setWifiApConfig(previousConfig);
      showToast("خطا در ارتباط با سرور کلودفلر؛ تغییرات بازگردانی شد.", "error");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = () => {
    if (isSaving) return;
    soundManager.playClick();

    const validationErrors = validateWifiAccessPointCredentials({
      ssid: tempSsid,
      password: tempPassword,
    });

    setErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) return;

    const trimmedSsid = tempSsid.trim();

    const nextConfig: WifiAccessPointConfig =
      !trimmedSsid && !tempPassword
        ? { ssid: "", password: "" }
        : { ssid: trimmedSsid, password: tempPassword };

    void persistApChange(nextConfig, true);
  };

  const handleClearToDefault = () => {
    if (isSaving) return;
    soundManager.playClick();
    void persistApChange({ ssid: "", password: "" }, false);
  };

  return (
    <section aria-labelledby="wifi-ap-heading" className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-1.5 lg:col-span-5 text-start">
        <h2 id="wifi-ap-heading" className="heading-panel">
          اکسس‌پوینت راه‌اندازی
        </h2>
        <p className="text-xs leading-5 text-text-secondary">
          هنگامی که ESP32 نتواند به شبکه‌های ذخیره‌شده متصل شود، با این مشخصات نقطه دسترسی محلی ایجاد
          می‌کند تا امکان تنظیم مجدد فراهم بماند.
        </p>
      </div>

      <div className="min-w-0 lg:col-span-7">
        <AutoHeight
          deps={[isEditing, Boolean(errors.ssid), Boolean(errors.password)]}
          className="py-0.5"
        >
          {isEditing ? (
            <Effect
              key="wifi-ap-editor"
              fade
              slide={{ direction: "up", offset: 6 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
            >
              <WifiNetworkEditor
                title="ویرایش اکسس‌پوینت"
                headerAction={
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setTempSsid("");
                      setTempPassword("");
                      setErrors({});
                    }}
                    disabled={isSaving}
                    className="min-h-11 w-full gap-1.5 px-3 text-xs text-text-secondary hover:text-text-primary sm:w-auto"
                  >
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    بازنشانی به پیش‌فرض دستگاه
                  </Button>
                }
                tempSsid={tempSsid}
                setTempSsid={(val) => {
                  setTempSsid(val);

                  if (errors.ssid)
                    setErrors((prev) => {
                      const { ssid: _ssid, ...rest } = prev;

                      return rest;
                    });
                }}
                tempPassword={tempPassword}
                setTempPassword={(val) => {
                  setTempPassword(val);

                  if (errors.password)
                    setErrors((prev) => {
                      const { password: _password, ...rest } = prev;

                      return rest;
                    });
                }}
                errors={errors}
                isSaving={isSaving}
                onSave={handleSave}
                onCancel={closeEditor}
                ssidLabel="نام شبکه (SSID) اکسس‌پوینت"
                ssidPlaceholder="خالی = نام پیش‌فرض دستگاه"
                ssidHelpText="در صورت خالی بودن هر دو فیلد، نام پیش‌فرض مبتنی بر MAC استفاده می‌شود."
                passwordLabel="رمز عبور اکسس‌پوینت"
                passwordPlaceholder="حداقل 8 کاراکتر"
                passwordHelpText="برای نام سفارشی، رمز 8 تا 63 بایت الزامی است."
                passwordInputClassName="min-h-11 bg-card-bg-solid text-base sm:text-sm"
                saveLabel="ذخیره اکسس‌پوینت"
              />
            </Effect>
          ) : (
            <Effect key="wifi-ap-summary" fade transition={{ duration: 0.18, ease: EASE_OUT }}>
              <div className="flex min-w-0 flex-col gap-2 py-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4 sm:gap-y-3">
                <div className="min-w-0 flex-1 space-y-1 text-start">
                  <p className="break-words text-sm font-semibold text-text-primary">
                    {hasCustomAp ? wifiApConfig?.ssid : "پیش‌فرض خودکار دستگاه (بر اساس آدرس MAC)"}
                  </p>
                  <p className="text-xs text-text-secondary">
                    {hasCustomAp && wifiApConfig?.password
                      ? "رمز عبور سفارشی ذخیره شده است"
                      : "در حالت پیش‌فرض از شناسه و رمز کارخانه‌ای دستگاه استفاده می‌شود"}
                  </p>
                </div>

                <div className="flex shrink-0 items-center justify-end gap-1 sm:ms-auto">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={openEditor}
                    disabled={isSaving}
                    className="min-h-11 gap-1.5 px-3 text-xs"
                    aria-label="ویرایش اکسس‌پوینت"
                  >
                    <Edit2 className="size-4" aria-hidden="true" />
                    ویرایش
                  </Button>

                  {hasCustomAp && (
                    <DeleteButton
                      size="default"
                      cornerRadius={11}
                      resetAfter={0}
                      onConfirm={handleClearToDefault}
                      label="بازنشانی اکسس‌پوینت به پیش‌فرض"
                      className="min-h-11 min-w-11 shrink-0"
                    />
                  )}
                </div>
              </div>
            </Effect>
          )}
        </AutoHeight>
      </div>
    </section>
  );
}
