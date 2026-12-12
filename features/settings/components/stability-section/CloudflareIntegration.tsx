"use client";

import { type FormEvent, useState, useSyncExternalStore } from "react";
import { useToast } from "@/components/dissolve/toast";
import { Button } from "@/components/ui/button";
import { CloudLightning, Save } from "@/components/ui/hugeicons-groups/controls";
import { Globe } from "@/components/ui/hugeicons-groups/media";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  buildCloudflareConfigUrl,
  getCloudflareWorkerUrl,
  isMixedContentWorkerUrl,
  normalizeCloudflareWorkerUrl,
  REFRESH_CLOUDFLARE_CONFIG_EVENT,
  setCloudflareWorkerUrl,
  subscribeCloudflareWorkerUrl,
  useIoTStore,
} from "@/features/iot";
import { triggerHaptic } from "@/lib/haptics";
import { PlatformIcon } from "../PlatformSettingsUI";
import SettingsSwitchRow from "../SettingsSwitchRow";

const getServerWorkerUrlSnapshot = () => "";

function requestRemoteConfigSync(): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    window.dispatchEvent(
      new CustomEvent(REFRESH_CLOUDFLARE_CONFIG_EVENT, {
        detail: { resolve },
      }),
    );
  });
}

export default function CloudflareIntegration() {
  const activeWorkerUrl = useSyncExternalStore(
    subscribeCloudflareWorkerUrl,
    getCloudflareWorkerUrl,
    getServerWorkerUrlSnapshot,
  );

  const [cfUrl, setCfUrl] = useState(() => activeWorkerUrl);
  const toast = useToast();
  const manualSaveMode = useIoTStore((s) => s.manualSaveMode);
  const setManualSaveMode = useIoTStore((s) => s.setManualSaveMode);
  const [isRefreshingConfig, setIsRefreshingConfig] = useState(false);
  const [isSavingUrl, setIsSavingUrl] = useState(false);

  const handleManualSaveModeChange = (enabled: boolean) => {
    setManualSaveMode(enabled);
    triggerHaptic(enabled ? "toggleOn" : "toggleOff");
  };

  const handleSaveUrl = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();

    const normalizedUrl = normalizeCloudflareWorkerUrl(cfUrl);

    if (!normalizedUrl) {
      toast.show({
        title: "لطفاً یک نشانی معتبر (شروع با https:// یا http://) وارد کنید.",
        tone: "error",
      });
      triggerHaptic("error");

      return;
    }

    if (isMixedContentWorkerUrl(normalizedUrl)) {
      toast.show({
        title: "خطای Mixed Content در صفحه HTTPS",
        message:
          "داشبورد با HTTPS باز شده است و مرورگر درخواست به نشانی HTTP ناامن را مسدود می‌کند. لطفاً نشانی ورکر را با https:// وارد کنید.",
        tone: "error",
      });
      triggerHaptic("error");

      return;
    }

    const previousUrl = getCloudflareWorkerUrl();
    const urlChanged = previousUrl !== normalizedUrl;

    setIsSavingUrl(true);
    const savedUrl = setCloudflareWorkerUrl(normalizedUrl);
    setCfUrl(savedUrl);

    try {
      // A different Worker first needs its own authenticated session. Sign-in triggers /config.
      if (urlChanged) return;

      const refreshed = await requestRemoteConfigSync();

      if (!refreshed) {
        toast.show({
          title: "نشانی ذخیره شد، اما دریافت اطلاعات از مسیر /config انجام نشد.",
          tone: "error",
        });
        triggerHaptic("error");

        return;
      }

      toast.show({
        title: "نشانی ذخیره شد و اطلاعات از مسیر /config دریافت و اعمال شد.",
        tone: "success",
      });
      triggerHaptic("success");
    } finally {
      setIsSavingUrl(false);
    }
  };

  const handleRefreshConfig = async () => {
    if (!activeWorkerUrl) {
      toast.show({ title: "ابتدا نشانی معتبر Cloudflare Worker را تنظیم کنید.", tone: "error" });

      return;
    }

    if (isMixedContentWorkerUrl(activeWorkerUrl)) {
      toast.show({
        title: "خطای Mixed Content در صفحه HTTPS",
        message:
          "مرورگر در صفحه HTTPS اجازه ارسال درخواست به نشانی HTTP ناامن را نمی‌دهد. لطفاً نشانی ورکر را به https:// تغییر دهید.",
        tone: "error",
      });
      triggerHaptic("error");

      return;
    }

    setIsRefreshingConfig(true);

    try {
      const refreshed = await requestRemoteConfigSync();

      if (!refreshed) {
        toast.show({ title: "دریافت تنظیمات از سرور انجام نشد؛ نسخه فعلی حفظ شد.", tone: "error" });
        triggerHaptic("error");

        return;
      }

      toast.show({ title: "آخرین تنظیمات سرور اعمال و کش قبلی جایگزین شد.", tone: "success" });
      triggerHaptic("success");
    } finally {
      setIsRefreshingConfig(false);
    }
  };

  const activeConfigEndpoint = activeWorkerUrl ? buildCloudflareConfigUrl(activeWorkerUrl) : "";

  return (
    <section
      className="min-w-0 space-y-3 border-t border-border-color pt-fluid-sm"
      aria-labelledby="cloud-sync-heading"
    >
      <h3 id="cloud-sync-heading" className="heading-item">
        همگام‌سازی ابری
      </h3>
      <form onSubmit={handleSaveUrl} className="min-w-0 space-y-2">
        <Label htmlFor="cloudflare-worker-url" className="text-sm leading-5">
          نشانی <bdi dir="ltr">Cloudflare Worker</bdi>
        </Label>
        <div className="grid min-w-0 grid-cols-1 items-center gap-2 @xl/settings-card:grid-cols-[minmax(0,1fr)_auto]">
          <div dir="ltr" className="relative min-w-0">
            <span className="pointer-events-none absolute inset-y-0 start-3 z-10 flex items-center text-text-secondary">
              <PlatformIcon icon={Globe} />
            </span>
            <Input
              id="cloudflare-worker-url"
              type="url"
              dir="ltr"
              inputMode="url"
              autoCapitalize="none"
              spellCheck={false}
              aria-describedby="cloudflare-saved-endpoint"
              value={cfUrl}
              onChange={(e) => setCfUrl(e.target.value)}
              placeholder="https://my-worker.workers.dev"
              className="h-11 min-w-0 ps-10 pe-3 text-start font-mono text-base sm:text-sm"
            />
          </div>
          <Button
            type="submit"
            variant="accent"
            size="lg"
            disabled={isSavingUrl || isRefreshingConfig}
            aria-busy={isSavingUrl}
            className="h-auto min-h-11 w-full @xl/settings-card:w-auto"
          >
            <PlatformIcon icon={Save} />
            {isSavingUrl ? "در حال ذخیره و دریافت…" : "ذخیره و دریافت"}
          </Button>
        </div>
        <p
          id="cloudflare-saved-endpoint"
          role="status"
          className="min-w-0 text-xs leading-5 text-text-secondary"
        >
          {activeConfigEndpoint ? (
            <>
              مسیر ثبت‌شده:
              <bdi dir="ltr" className="block wrap-anywhere text-start font-mono select-all">
                {activeConfigEndpoint}
              </bdi>
            </>
          ) : (
            "نشانی تنظیم نشده است؛ داده‌ها در این دستگاه نگه‌داری می‌شوند."
          )}
        </p>
      </form>
      <SettingsSwitchRow
        label="ذخیره دستی چیدمان"
        pressed={manualSaveMode}
        onPressedChange={handleManualSaveModeChange}
        description="وقتی روشن است، چیدمان فقط با «ذخیره تغییرات» ارسال می‌شود."
      />
      <div className="space-y-1.5">
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={handleRefreshConfig}
          disabled={isRefreshingConfig || isSavingUrl || !activeWorkerUrl}
          aria-busy={isRefreshingConfig}
          aria-describedby="cloudflare-refresh-note"
          className="h-auto min-h-11 w-full"
        >
          <PlatformIcon icon={CloudLightning} />
          {isRefreshingConfig ? "در حال دریافت…" : "دریافت تنظیمات سرور"}
        </Button>
        <p id="cloudflare-refresh-note" className="text-xs leading-5 text-text-secondary">
          تنظیمات دریافتی جایگزین نسخهٔ ذخیره‌شدهٔ فعلی می‌شود.
        </p>
      </div>
    </section>
  );
}
