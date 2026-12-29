import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Save } from "@/components/ui/hugeicons-groups/controls";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WifiPasswordInput } from "./WifiPasswordInput";
import { getUtf8ByteLength, type WifiCredentialErrors } from "./wifiValidation";

interface WifiNetworkEditorProps {
  title: string;
  headerAction?: ReactNode;
  tempSsid: string;
  setTempSsid: (val: string) => void;
  tempPassword: string;
  setTempPassword: (val: string) => void;
  errors: WifiCredentialErrors;
  isSaving: boolean;
  onSave: () => void;
  onCancel: () => void;
  ssidLabel?: string;
  ssidPlaceholder?: string;
  ssidHelpText?: string;
  passwordLabel?: string;
  passwordPlaceholder?: string;
  passwordHelpText?: string;
  passwordInputClassName?: string;
  saveLabel?: string;
}

export function WifiNetworkEditor({
  title,
  headerAction,
  tempSsid,
  setTempSsid,
  tempPassword,
  setTempPassword,
  errors,
  isSaving,
  onSave,
  onCancel,
  ssidLabel = "نام شبکه (SSID)",
  ssidPlaceholder = "نام شبکه",
  ssidHelpText = "حداکثر 32 بایت UTF-8.",
  passwordLabel = "رمز عبور شبکه",
  passwordPlaceholder,
  passwordHelpText = "برای شبکهٔ بدون رمز، این فیلد را خالی بگذار؛ در غیر این صورت، رمز باید 8 تا 63 بایت باشد.",
  passwordInputClassName = "min-h-11 bg-card-bg-solid pe-12 text-base sm:text-sm",
  saveLabel = "ذخیره شبکه",
}: WifiNetworkEditorProps) {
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
      {headerAction ? (
        <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="heading-group">{title}</h3>
          {headerAction}
        </div>
      ) : (
        <h3 className="heading-group">{title}</h3>
      )}

      <div className="grid grid-cols-1 gap-x-6 gap-y-3 @lg:grid-cols-2 @lg:gap-y-5">
        <div className="min-w-0 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor={ssidId} className="min-w-0 text-sm font-bold">
              {ssidLabel}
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
            placeholder={ssidPlaceholder}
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
                {ssidHelpText}
              </p>
            )}
          </div>
        </div>

        <div className="min-w-0 space-y-2">
          <div className="flex items-center">
            <Label htmlFor={passwordId} className="text-sm font-bold">
              {passwordLabel}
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
            {...(passwordPlaceholder !== undefined ? { placeholder: passwordPlaceholder } : {})}
            className={passwordInputClassName}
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
                {passwordHelpText}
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
          {isSaving ? "در حال ذخیره…" : saveLabel}
        </Button>
      </div>
    </div>
  );
}
