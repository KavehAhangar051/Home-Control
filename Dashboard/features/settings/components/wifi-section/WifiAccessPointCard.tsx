"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { Button } from "@/components/ui/button";
import { DeleteButton } from "@/components/ui/delete-button";
import { Edit2, Save } from "@/components/ui/hugeicons-groups/controls";
import { RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { persistStoreConfigToCloudflare } from "@/features/iot";
import type { WifiAccessPointConfig } from "@/features/iot";
import { useIoTStore } from "@/features/iot";
import { isCloudflareEnabled } from "@/features/iot";
import { soundManager } from "@/lib/audio";
import { EASE_OUT } from "@/lib/ease";
import { WifiPasswordInput } from "./WifiPasswordInput";
import {
  getUtf8ByteLength,
  validateWifiAccessPointCredentials,
  type WifiCredentialErrors,
} from "./wifiValidation";

interface WifiAccessPointEditorProps {
  tempSsid: string;
  setTempSsid: (val: string) => void;
  tempPassword: string;
  setTempPassword: (val: string) => void;
  errors: WifiCredentialErrors;
  isSaving: boolean;
  onResetDefault: () => void;
  onSave: () => void;
  onCancel: () => void;
}

function WifiAccessPointEditor({
  tempSsid,
  setTempSsid,
  tempPassword,
  setTempPassword,
  errors,
  isSaving,
  onResetDefault,
  onSave,
  onCancel,
}: WifiAccessPointEditorProps) {
  const baseId = useId();
  const ssidId = `${baseId}-ssid`;
  const passwordId = `${baseId}-password`;
  const [showPassword, setShowPassword] = useState(false);
  const ssidInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const ssidBytes = getUtf8ByteLength(tempSsid.trim());
  const passwordBytes = getUtf8ByteLength(tempPassword);

  useEffect(() => {
    if (errors.ssid) {
      ssidInputRef.current?.focus();
    } else if (errors.password) {
      passwordInputRef.current?.focus();
    }
  }, [errors.ssid, errors.password]);

  return (
    <div className="@container space-y-4">
      <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h3 className="heading-group">ویرایش اکسس‌پوینت</h3>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onResetDefault}
          disabled={isSaving}
          className="min-h-11 w-full gap-1.5 px-3 text-xs text-text-secondary hover:text-text-primary sm:w-auto"
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          بازنشانی به پیش‌فرض دستگاه
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-x-6 gap-y-3 @lg:grid-cols-2 @lg:gap-y-5">
        <div className="min-w-0 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor={ssidId} className="min-w-0 text-sm font-bold">
              نام شبکه (SSID) اکسس‌پوینت
            </Label>
            <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-text-secondary">
              {ssidBytes}/32 بایت
            </span>
          </div>
          <Input
            id={ssidId}
            ref={ssidInputRef}
            name={`${baseId}-ssid`}
            type="text"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={tempSsid}
            onChange={(event) => setTempSsid(event.target.value)}
            placeholder="خالی = نام پیش‌فرض دستگاه"
            className="min-h-11 bg-card-bg-solid text-base sm:text-sm"
            dir="auto"
            aria-invalid={Boolean(errors.ssid) || undefined}
            aria-describedby={errors.ssid ? `${ssidId}-error` : `${ssidId}-help`}
          />
          <div>
            {errors.ssid ? (
              <p id={`${ssidId}-error`} className="text-xs leading-5 text-destructive" role="alert">
                {errors.ssid}
              </p>
            ) : (
              <p id={`${ssidId}-help`} className="text-xs leading-5 text-text-secondary">
                در صورت خالی بودن هر دو فیلد، نام پیش‌فرض مبتنی بر MAC استفاده می‌شود.
              </p>
            )}
          </div>
        </div>

        <div className="min-w-0 space-y-2">
          <div className="flex items-center">
            <Label htmlFor={passwordId} className="text-sm font-bold">
              رمز عبور اکسس‌پوینت
            </Label>
          </div>
          <WifiPasswordInput
            id={passwordId}
            name={`${baseId}-password`}
            inputRef={passwordInputRef}
            value={tempPassword}
            onChange={(event) => setTempPassword(event.target.value)}
            showPassword={showPassword}
            onTogglePassword={() => setShowPassword((visible) => !visible)}
            maxLength={63}
            autoComplete="new-password"
            dir="ltr"
            placeholder="حداقل 8 کاراکتر"
            className="min-h-11 bg-card-bg-solid text-base sm:text-sm"
            {...(errors.password ? { "aria-invalid": true } : {})}
            aria-describedby={errors.password ? `${passwordId}-error` : `${passwordId}-help`}
          />
          <div>
            {errors.password ? (
              <p
                id={`${passwordId}-error`}
                className="text-xs leading-5 text-destructive"
                role="alert"
              >
                {errors.password}
              </p>
            ) : (
              <p id={`${passwordId}-help`} className="text-xs leading-5 text-text-secondary">
                برای نام سفارشی، رمز 8 تا 63 بایت الزامی است.
                <span className="ms-1 tabular-nums">({passwordBytes}/63)</span>
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isSaving}
          className="min-h-11 w-full sm:w-auto"
        >
          لغو
        </Button>
        <Button
          type="button"
          variant="accent"
          onClick={onSave}
          disabled={isSaving}
          className="min-h-11 w-full sm:w-auto"
        >
          <Save className="size-4" aria-hidden="true" />
          {isSaving ? "در حال ذخیره…" : "ذخیره اکسس‌پوینت"}
        </Button>
      </div>
    </div>
  );
}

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
              <WifiAccessPointEditor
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
                onResetDefault={() => {
                  setTempSsid("");
                  setTempPassword("");
                  setErrors({});
                }}
                onSave={handleSave}
                onCancel={closeEditor}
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
