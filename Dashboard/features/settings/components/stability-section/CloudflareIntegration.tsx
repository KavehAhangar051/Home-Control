"use client";

import { type FormEvent, useState, useSyncExternalStore } from "react";
import { useToast } from "@/components/dissolve/toast";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { CloudLightning, Server } from "@/components/ui/hugeicons-groups/controls";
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
    <div className="rounded-xl border border-border-color bg-card-bg p-3 sm:p-4 space-y-3.5 sm:space-y-4 text-right">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-[13px] sm:text-sm font-bold leading-snug text-text-primary">
          نشانی Cloudflare Worker
        </h3>
        <span className="text-[11px] sm:text-xs text-text-secondary">
          همگام‌سازی تنظیمات و چیدمان‌ها
        </span>
      </div>
      <p className="text-[11px] sm:text-xs leading-relaxed text-text-secondary">
        نشانی پایه Cloudflare Worker را وارد کنید. پس از ذخیره، داشبورد مستقیماً به مسیر{" "}
        <code dir="ltr" className="font-mono text-[11px] sm:text-xs text-text-primary">
          /config
        </code>{" "}
        درخواست می‌زند و اطلاعات دیتابیس را همگام‌سازی می‌کند.
      </p>
      <form onSubmit={handleSaveUrl} className="flex flex-col-reverse sm:flex-row gap-2">
        <button
          type="submit"
          disabled={isSavingUrl || isRefreshingConfig}
          className="min-h-11 px-4 py-2.5 bg-accent3/20 text-accent3 hover:bg-accent3 hover:text-accent3-foreground border border-accent3/30 rounded-xl text-xs font-bold transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-card-bg disabled:opacity-50 shrink-0 cursor-pointer"
        >
          {isSavingUrl ? "در حال دریافت..." : "ذخیره آدرس"}
        </button>
        <div className="relative flex-1 min-w-0">
          <Label htmlFor="cloudflare-worker-url" className="sr-only">
            نشانی Cloudflare Worker
          </Label>
          <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none z-10">
            <Globe aria-hidden="true" className="size-4 text-accent3 opacity-70" />
          </div>
          <Input
            id="cloudflare-worker-url"
            type="url"
            dir="ltr"
            value={cfUrl}
            onChange={(e) => setCfUrl(e.target.value)}
            placeholder="https://my-worker.workers.dev"
            className="h-11 w-full pr-10 pl-3 border-border-color rounded-xl bg-bg-main text-base sm:text-sm text-text-primary placeholder:text-text-muted focus:border-accent3 font-mono"
          />
        </div>
      </form>
      <div
        className={`p-3 rounded-xl border flex items-center justify-between transition-colors focus-within:ring-2 focus-within:ring-accent3 focus-within:ring-offset-2 focus-within:ring-offset-card-bg ${
          manualSaveMode ? "border-accent3 bg-card-hover-bg" : "border-border-color bg-bg-main/60"
        }`}
      >
        <label htmlFor="manual-save-mode" className="flex items-center cursor-pointer gap-3 w-full">
          <span className="flex flex-col flex-1 min-w-0 text-right">
            <span
              className={`text-[13px] sm:text-sm font-bold leading-snug ${
                manualSaveMode ? "text-accent3" : "text-text-primary"
              }`}
            >
              ذخیره دستی چیدمان
            </span>
            <span className="text-[11px] sm:text-xs text-text-secondary mt-1 leading-relaxed">
              در این حالت، تغییرات چیدمان فقط با انتخاب «ذخیره تغییرات» به Cloudflare ارسال می‌شوند.
            </span>
          </span>
          <span className="relative shrink-0">
            <input
              id="manual-save-mode"
              type="checkbox"
              className="peer sr-only"
              checked={manualSaveMode}
              onChange={(e) => handleManualSaveModeChange(e.target.checked)}
            />
            <GrainToggleEffect
              value={manualSaveMode}
              size="sm"
              onColor="var(--accent3)"
              offColor="var(--bg-main)"
              reducedMotion={reduceMotion}
            />
          </span>
        </label>
      </div>
      <div className="space-y-2">
        <button
          type="button"
          onClick={handleRefreshConfig}
          disabled={isRefreshingConfig || isSavingUrl || !isCfConnected}
          className="w-full min-h-11 rounded-xl border border-accent3/35 bg-accent3/15 px-4 py-2.5 text-xs font-bold text-accent3 transition-colors hover:bg-accent3 hover:text-accent3-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 focus-visible:ring-offset-2 focus-visible:ring-offset-card-bg disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        >
          {isRefreshingConfig
            ? "در حال دریافت و اعمال تنظیمات..."
            : "دریافت و اعمال آخرین تنظیمات از سرور"}
        </button>
        <p className="text-[11px] sm:text-xs leading-relaxed text-text-secondary">
          تنظیمات فعلی سرور دریافت می‌شود، جایگزین کش قبلی خواهد شد و بدون استفاده از نسخه قدیمی
          دوباره روی داشبورد اعمال می‌شود.
        </p>
      </div>
      <div
        className={`p-3 rounded-xl border flex items-center justify-between text-right text-[11px] sm:text-xs ${isCfConnected ? "bg-success-soft border-success/40 text-success" : "bg-bg-main/60 border-border-color text-text-secondary"}`}
      >
        <div className="flex items-center gap-2 justify-start w-full min-w-0">
          {isCfConnected ? (
            <CloudLightning aria-hidden="true" className="size-4 text-success shrink-0" />
          ) : (
            <Server aria-hidden="true" className="size-4 text-text-secondary shrink-0" />
          )}
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="font-medium leading-relaxed">
              {isCfConnected
                ? "نشانی Cloudflare Worker ثبت شده است"
                : "نشانی Worker تنظیم نشده است؛ داده‌ها در حافظه محلی مرورگر ذخیره می‌شوند."}
            </span>
            {isCfConnected ? (
              <span
                dir="ltr"
                className="font-mono text-[11px] sm:text-xs opacity-90 truncate text-right"
              >
                {activeConfigEndpoint}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
