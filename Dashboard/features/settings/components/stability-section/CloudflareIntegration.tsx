"use client";

import { type FormEvent, useState, useSyncExternalStore } from "react";
import { useToast } from "@/components/dissolve/toast";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Button } from "@/components/ui/button";
import { CloudLightning, Save, Server } from "@/components/ui/hugeicons-groups/controls";
import { Globe } from "@/components/ui/hugeicons-groups/media";
import { Toggle } from "@/components/ui/toggle";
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

interface CloudflareIntegrationProps {
  isDark?: boolean;
}

const getServerWorkerUrlSnapshot = () => "";

function requestRemoteConfigSync(clearCacheBeforeFetch: boolean): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    window.dispatchEvent(
      new CustomEvent(REFRESH_CLOUDFLARE_CONFIG_EVENT, {
        detail: { resolve, clearCacheBeforeFetch },
      }),
    );
  });
}

export default function CloudflareIntegration({
  isDark: _isDark = true,
}: CloudflareIntegrationProps) {
  const activeWorkerUrl = useSyncExternalStore(
    subscribeCloudflareWorkerUrl,
    getCloudflareWorkerUrl,
    getServerWorkerUrlSnapshot,
  );

  const [cfUrl, setCfUrl] = useState(() => activeWorkerUrl);
  const reduceMotion = useDashboardReducedMotion();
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
      const refreshed = await requestRemoteConfigSync(urlChanged);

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
      const refreshed = await requestRemoteConfigSync(false);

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

  const isCfConnected = activeWorkerUrl !== "";
  const activeConfigEndpoint = isCfConnected ? buildCloudflareConfigUrl(activeWorkerUrl) : "";

  return (
    <div className="space-y-3.5 border-t border-border-color pt-4 text-right">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h3 className="text-sm font-bold leading-snug text-text-primary">همگام‌سازی ابری</h3>
          <p className="text-xs leading-relaxed text-text-secondary">
            تنظیمات و چیدمان‌ها را با Cloudflare همگام کنید. پس از ذخیره، تنظیمات از مسیر{" "}
            <code dir="ltr" className="font-mono text-xs text-text-primary">
              /config
            </code>{" "}
            دریافت می‌شود.
          </p>
        </div>
        <span
          className={`inline-flex min-h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
            isCfConnected
              ? "border-success/40 bg-success-soft text-success"
              : "border-border-color bg-bg-main text-text-secondary"
          }`}
        >
          {isCfConnected ? (
            <CloudLightning aria-hidden="true" className="size-3.5" />
          ) : (
            <Server aria-hidden="true" className="size-3.5" />
          )}
          {isCfConnected ? "نشانی ثبت شده" : "تنظیم نشده"}
        </span>
      </div>

      <form onSubmit={handleSaveUrl} className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1 space-y-1.5">
          <Label
            htmlFor="cloudflare-worker-url"
            className="text-xs font-medium text-text-primary"
          >
            نشانی Cloudflare Worker
          </Label>
          <div className="relative min-w-0">
            <div className="pointer-events-none absolute inset-y-0 right-0 z-10 flex items-center pr-3">
              <Globe aria-hidden="true" className="size-4 text-text-secondary" />
            </div>
            <Input
              id="cloudflare-worker-url"
              type="url"
              dir="ltr"
              value={cfUrl}
              onChange={(e) => setCfUrl(e.target.value)}
              placeholder="https://my-worker.workers.dev"
              className="h-11 w-full rounded-xl border-border-color bg-bg-main pr-10 pl-3 font-mono text-base text-text-primary placeholder:text-text-muted focus:border-accent3 sm:text-sm"
            />
          </div>
        </div>
        <Button
          type="submit"
          variant="accent"
          size="lg"
          disabled={isSavingUrl || isRefreshingConfig}
          aria-busy={isSavingUrl}
          className="min-h-11 h-auto w-full whitespace-normal px-4 py-2 text-xs sm:w-auto"
        >
          <Save aria-hidden="true" className="size-4 shrink-0" />
          {isSavingUrl ? "در حال ذخیره و دریافت…" : "ذخیره و دریافت"}
        </Button>
      </form>

      <Toggle
        variant="outline"
        pressed={manualSaveMode}
        onPressedChange={handleManualSaveModeChange}
        aria-label="ذخیره دستی چیدمان"
        className={`switch-toggle flex h-auto min-h-[3.75rem] w-full items-center justify-between gap-3 whitespace-normal rounded-xl border p-3 text-right transition-[background-color,border-color] duration-150 sm:min-h-16 sm:p-4 ${
          manualSaveMode
            ? "border-accent3 bg-card-hover-bg"
            : "border-border-color bg-bg-main/60 hover:bg-card-hover-bg"
        }`}
      >
        <span className="min-w-0 flex-1 space-y-1 text-right">
          <span
            className={`block text-[13px] font-bold leading-snug transition-colors duration-150 sm:text-sm ${
              manualSaveMode ? "text-accent3" : "text-text-primary"
            }`}
          >
            ذخیره دستی چیدمان
          </span>
          <span className="block text-xs leading-relaxed text-text-secondary">
            تغییرات چیدمان فقط با انتخاب «ذخیره تغییرات» به Cloudflare فرستاده می‌شوند.
          </span>
        </span>
        <GrainToggleEffect
          value={manualSaveMode}
          size="sm"
          onColor="var(--accent3)"
          offColor="var(--bg-main)"
          reducedMotion={reduceMotion}
          className="shrink-0"
        />
      </Toggle>

      <div className="space-y-2">
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={handleRefreshConfig}
          disabled={isRefreshingConfig || isSavingUrl || !isCfConnected}
          aria-busy={isRefreshingConfig}
          className="min-h-11 h-auto w-full whitespace-normal px-4 py-2 text-xs"
        >
          <CloudLightning aria-hidden="true" className="size-4 shrink-0" />
          {isRefreshingConfig ? "در حال دریافت و اعمال تنظیمات…" : "دریافت تنظیمات سرور"}
        </Button>
        <p className="text-xs leading-relaxed text-text-secondary">
          تنظیمات دریافت‌شده جایگزین نسخهٔ ذخیره‌شدهٔ فعلی می‌شود.
        </p>
      </div>

      <div
        className={`flex min-w-0 items-start gap-2 rounded-xl border p-3 text-xs leading-relaxed ${
          isCfConnected
            ? "border-success/40 bg-success-soft text-success"
            : "border-border-color bg-bg-main/60 text-text-secondary"
        }`}
      >
        {isCfConnected ? (
          <CloudLightning aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        ) : (
          <Server aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        )}
        <div className="min-w-0 space-y-1">
          <p>
            {isCfConnected
              ? "تنظیمات و چیدمان‌ها از Worker همگام می‌شوند."
              : "Worker تنظیم نشده است؛ داده‌ها در حافظهٔ محلی مرورگر نگه‌داری می‌شوند."}
          </p>
          {isCfConnected ? (
            <code dir="ltr" className="block truncate font-mono text-[11px] opacity-90">
              {activeConfigEndpoint}
            </code>
          ) : null}
        </div>
      </div>
    </div>
  );
}
