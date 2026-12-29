import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Save } from "@/components/ui/hugeicons-groups/controls";
import { WifiPasswordInput } from "./WifiPasswordInput";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getUtf8ByteLength, type WifiCredentialErrors } from "./wifiValidation";

interface Props {
  title: string;
  tempSsid: string;
  setTempSsid: (val: string) => void;
  tempPassword: string;
  setTempPassword: (val: string) => void;
  errors: WifiCredentialErrors;
  isSaving: boolean;
  onSave: () => void;
  onCancel: () => void;
}

export function WifiNetworkEditor({
  title,
  tempSsid,
  setTempSsid,
  tempPassword,
  setTempPassword,
  errors,
  isSaving,
  onSave,
  onCancel,
}: Props) {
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
      <h3 className="heading-group">{title}</h3>

      <div className="grid grid-cols-1 gap-x-6 gap-y-3 @lg:grid-cols-2 @lg:gap-y-5">
        <div className="min-w-0 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor={ssidId} className="min-w-0 text-sm font-bold">
              نام شبکه (SSID)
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
            placeholder="نام شبکه"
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
                حداکثر 32 بایت UTF-8.
              </p>
            )}
          </div>
        </div>

        <div className="min-w-0 space-y-2">
          <div className="flex items-center">
            <Label htmlFor={passwordId} className="text-sm font-bold">
              رمز عبور شبکه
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
            className="min-h-11 bg-card-bg-solid pe-12 text-base sm:text-sm"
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
                برای شبکهٔ بدون رمز، این فیلد را خالی بگذار؛ در غیر این صورت، رمز باید 8 تا 63 بایت
                باشد.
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
          {isSaving ? "در حال ذخیره…" : "ذخیره شبکه"}
        </Button>
      </div>
    </div>
  );
}
