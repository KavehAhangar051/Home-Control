"use client";

import { type FormEvent, useEffect, useState, useSyncExternalStore } from "react";
import { useToast } from "@/components/dissolve/toast";
import { Download, X } from "@/components/ui/dashboard-direct-icons";
import { CloudLightning, Save } from "@/components/ui/hugeicons-groups/controls";
import { Button } from "@/components/ui/button";
import {
  clearPendingLocalMigrationConfig,
  type PendingLocalMigrationConfig,
  readPendingLocalMigrationConfig,
  serializePendingMigrationBackup,
  summarizeLocalMigrationConfig,
  useAuthStore,
} from "@/features/auth";
import { Globe } from "@/components/ui/hugeicons-groups/media";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  buildCloudflareConfigUrl,
  getCloudflareWorkerUrl,
  isMixedContentWorkerUrl,
  normalizeCloudflareWorkerUrl,
  persistStoreConfigToCloudflare,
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
  const localOnlyAuth = useAuthStore(
    (s) => s.status?.localOnly === true && s.session?.backend === "local",
  );
  const cloudflareAuth = useAuthStore((s) => s.session?.backend === "cloudflare");
  const canEditHardwareConfig = useAuthStore(
    (s) => s.session?.user.permissions.canEditHardwareConfig === true,
  );
  const switchToCloudflareAuth = useAuthStore((s) => s.switchToCloudflareAuth);
  const [isRefreshingConfig, setIsRefreshingConfig] = useState(false);
  const [isSavingUrl, setIsSavingUrl] = useState(false);
  const [isPushingConfig, setIsPushingConfig] = useState(false);
  const [isUploadingMigration, setIsUploadingMigration] = useState(false);
  const [pendingMigration, setPendingMigration] = useState<PendingLocalMigrationConfig | null>(
    null,
  );

  useEffect(() => {
    if (!cloudflareAuth || !canEditHardwareConfig) {
      setPendingMigration(null);

      return;
    }

    setPendingMigration(readPendingLocalMigrationConfig());
  }, [cloudflareAuth, canEditHardwareConfig]);

  const handleManualSaveModeChange = (enabled: boolean) => {
    setManualSaveMode(enabled);
    triggerHaptic(enabled ? "toggleOn" : "toggleOff");
  };

  const handleSaveUrl = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();

    const normalizedUrl = normalizeCloudflareWorkerUrl(cfUrl);

    if (!normalizedUrl) {
      toast.show({
        title: "یک نشانی معتبر (شروع با https:// یا http://) وارد کن.",
        tone: "error",
      });
      triggerHaptic("error");

      return;
    }

    if (isMixedContentWorkerUrl(normalizedUrl)) {
      toast.show({
        title: "خطای Mixed Content در صفحه HTTPS",
        message:
          "داشبورد با HTTPS باز شده است و مرورگر درخواست به نشانی HTTP ناامن را مسدود می‌کند. نشانی ورکر را با https:// وارد کن.",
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
      if (!cloudflareAuth) {
        toast.show({
          title: "نشانی ذخیره شد؛ نشست فعلی محلی است.",
          message: "برای همگام‌سازی ابری، با حساب Cloudflare Worker وارد شو.",
          tone: "success",
        });

        return;
      }

      // A different Worker first needs its own authenticated session. Sign-in triggers /config.
      if (urlChanged) {
        toast.show({
          title: "نشانی Worker تغییر کرد؛ برای امنیت دوباره وارد حساب شو.",
          message: "پس از ورود، تنظیمات از Worker جدید دریافت می‌شود.",
          tone: "info",
        });

        return;
      }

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
    if (!cloudflareAuth) {
      toast.show({
        title: localOnlyAuth
          ? "حساب فعلی فقط روی این دستگاه فعال است."
          : "اتصال Worker احراز هویت نشده است.",
        message: "برای دریافت یا ذخیره تنظیمات در Worker، ابتدا با حساب Cloudflare وارد شو.",
        tone: "error",
      });

      return;
    }

    if (!activeWorkerUrl) {
      toast.show({ title: "ابتدا نشانی معتبر Cloudflare Worker را تنظیم کن.", tone: "error" });

      return;
    }

    if (isMixedContentWorkerUrl(activeWorkerUrl)) {
      toast.show({
        title: "خطای Mixed Content در صفحه HTTPS",
        message:
          "مرورگر در صفحه HTTPS اجازه ارسال درخواست به نشانی HTTP ناامن را نمی‌دهد. نشانی ورکر را به https:// تغییر بده.",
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

  const handlePushConfigToWorker = async () => {
    if (!cloudflareAuth) {
      toast.show({
        title: "برای ذخیره ابری، ابتدا با حساب Cloudflare Worker وارد شو.",
        tone: "error",
      });

      return;
    }

    if (!activeWorkerUrl || isMixedContentWorkerUrl(activeWorkerUrl)) {
      toast.show({ title: "ابتدا نشانی معتبر HTTPS برای Worker تنظیم کن.", tone: "error" });

      return;
    }

    setIsPushingConfig(true);

    try {
      const { result } = await persistStoreConfigToCloudflare({
        successToast: "پیکربندی فعلی به Cloudflare Worker همگام شد.",
        errorToast: "ذخیره پیکربندی در Worker ناموفق بود؛ تنظیمات محلی حفظ شدند.",
      });
      triggerHaptic(result.success ? "success" : "error");
    } finally {
      setIsPushingConfig(false);
    }
  };

  const handleUploadPendingMigration = async () => {
    if (!pendingMigration || !cloudflareAuth || !canEditHardwareConfig) return;

    if (!activeWorkerUrl || isMixedContentWorkerUrl(activeWorkerUrl)) {
      toast.show({ title: "ابتدا نشانی معتبر HTTPS برای Worker تنظیم کن.", tone: "error" });

      return;
    }

    const cfg = pendingMigration.config;
    const hasNetworks = Array.isArray(cfg.wifi?.networks);

    setIsUploadingMigration(true);

    try {
      const { result } = await persistStoreConfigToCloudflare({
        overrides: {
          segments: cfg.segments,
          ...(cfg.automations !== undefined ? { automations: cfg.automations } : {}),
          ...(cfg.macros !== undefined ? { macros: cfg.macros } : {}),
          ...(cfg.voiceCommands !== undefined ? { voiceCommands: cfg.voiceCommands } : {}),
          auxNodes: cfg.auxNodes ?? [],
          hwModules: cfg.hwModules ?? [],
          compositeDevices: cfg.compositeDevices ?? [],
          wifiNetworks: hasNetworks ? (cfg.wifi?.networks ?? []) : [],
          wifiNetworksConfigured: hasNetworks,
          wifiApConfig: cfg.wifi?.access_point ?? null,
          mqttConfig: cfg.mqtt ?? null,
        },
        successToast: "تنظیمات محلی با موفقیت روی سرور آپلود و اعمال شد.",
        errorToast: "آپلود تنظیمات محلی ناموفق بود؛ نسخهٔ موقت همچنان حفظ شده است.",
      });

      if (result.success) {
        useIoTStore.getState().applyEspConfig(cfg);
        await clearPendingLocalMigrationConfig();
        setPendingMigration(null);
      }

      triggerHaptic(result.success ? "success" : "error");
    } finally {
      setIsUploadingMigration(false);
    }
  };

  const handleDownloadPendingMigrationBackup = () => {
    if (!pendingMigration) return;

    const json = serializePendingMigrationBackup(pendingMigration);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `home-control-local-backup-${new Date(pendingMigration.stagedAt).toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    triggerHaptic("success");
  };

  const handleDismissPendingMigration = async () => {
    await clearPendingLocalMigrationConfig();
    setPendingMigration(null);
    toast.show({ title: "تنظیمات فعلی سرور حفظ شد و پیشنهاد مهاجرت بسته شد.", tone: "success" });
    triggerHaptic("toggleOff");
  };

  const activeConfigEndpoint = activeWorkerUrl ? buildCloudflareConfigUrl(activeWorkerUrl) : "";
  const migrationSummary = pendingMigration
    ? summarizeLocalMigrationConfig(pendingMigration.config)
    : null;
  const migrationParts: string[] = [];

  if (migrationSummary) {
    if (migrationSummary.segmentsCount > 0) {
      migrationParts.push(`${migrationSummary.segmentsCount} قطعه`);
    }

    if (migrationSummary.compositeDevicesCount > 0) {
      migrationParts.push(`${migrationSummary.compositeDevicesCount} تجهیز ترکیبی`);
    }

    if (migrationSummary.auxNodesCount > 0) {
      migrationParts.push(`${migrationSummary.auxNodesCount} برد کمکی`);
    }

    if (migrationSummary.automationsCount > 0) {
      migrationParts.push(`${migrationSummary.automationsCount} اتوماسیون`);
    }

    if (migrationSummary.macrosCount > 0) {
      migrationParts.push(`${migrationSummary.macrosCount} ماکرو`);
    }

    if (migrationSummary.voiceCommandsCount > 0) {
      migrationParts.push(`${migrationSummary.voiceCommandsCount} فرمان صوتی`);
    }

    if (migrationSummary.hasNetworkConfig) {
      migrationParts.push("تنظیمات شبکه");
    }
  }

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
            disabled={isSavingUrl || isRefreshingConfig || isPushingConfig}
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
      {cloudflareAuth && canEditHardwareConfig && pendingMigration && (
        <section
          aria-labelledby="pending-migration-heading"
          className="min-w-0 space-y-2.5 rounded-xl border border-accent3/35 bg-accent3-transparent p-3"
        >
          <div className="space-y-1">
            <h4 id="pending-migration-heading" className="heading-group text-text-primary">
              تنظیمات محلی آمادهٔ انتقال به سرور
            </h4>
            <p className="text-xs leading-5 text-text-primary/85">
              نسخهٔ محلی «{pendingMigration.sourceWorkspaceName}» پیش از ورود آنلاین به‌صورت امن نگه
              داشته شده است
              {migrationParts.length > 0 ? ` (${migrationParts.join("، ")})` : ""}. می‌توانی آن را
              روی سرور آپلود کنی، پشتیبان بگیری، یا تنظیمات فعلی سرور را نگه داری.
            </p>
          </div>
          <div className="flex flex-col gap-2 @xl/settings-card:flex-row @xl/settings-card:flex-wrap">
            <Button
              type="button"
              variant="accent"
              size="lg"
              disabled={
                !activeWorkerUrl ||
                isUploadingMigration ||
                isSavingUrl ||
                isRefreshingConfig ||
                isPushingConfig
              }
              aria-busy={isUploadingMigration}
              onClick={() => void handleUploadPendingMigration()}
              className="h-auto min-h-11 w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 @xl/settings-card:w-auto"
            >
              <PlatformIcon icon={CloudLightning} />
              {isUploadingMigration ? "در حال آپلود…" : "آپلود تنظیمات محلی روی سرور"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={isUploadingMigration}
              onClick={handleDownloadPendingMigrationBackup}
              className="h-auto min-h-11 w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 @xl/settings-card:w-auto"
            >
              <PlatformIcon icon={Download} />
              دریافت فایل پشتیبان
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="lg"
              disabled={isUploadingMigration}
              onClick={() => void handleDismissPendingMigration()}
              className="h-auto min-h-11 w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 @xl/settings-card:w-auto"
            >
              <PlatformIcon icon={X} />
              نگه‌داشتن تنظیمات سرور / بستن
            </Button>
          </div>
        </section>
      )}
      {localOnlyAuth && (
        <div className="space-y-2 rounded-xl border border-warning/30 bg-warning-soft p-3">
          <p className="text-xs leading-5 text-warning">
            تنظیمات محلی خانه پیش از تعویض حساب در حافظه مهاجرت جداگانه ذخیره می‌شوند و پس از ورود
            موفق Worker می‌توانی با یک دکمه آن‌ها را روی سرور آپلود کنی. در صورت تمایل پیش از ورود یک
            نسخهٔ پشتیبان هم ذخیره کن.
          </p>
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={!activeWorkerUrl || isSavingUrl || isRefreshingConfig}
            onClick={() => void switchToCloudflareAuth()}
            className="h-auto min-h-11 w-full"
          >
            <PlatformIcon icon={CloudLightning} />
            ورود با حساب Cloudflare Worker
          </Button>
        </div>
      )}
      <SettingsSwitchRow
        label="ذخیره دستی چیدمان"
        pressed={manualSaveMode}
        onPressedChange={handleManualSaveModeChange}
        description="وقتی روشن است، چیدمان فقط با «ذخیره تغییرات» ارسال می‌شود."
      />
      {cloudflareAuth && (
        <div className="space-y-1.5">
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => void handlePushConfigToWorker()}
            disabled={!activeWorkerUrl || isPushingConfig || isSavingUrl || isRefreshingConfig}
            aria-busy={isPushingConfig}
            className="h-auto min-h-11 w-full"
          >
            <PlatformIcon icon={CloudLightning} />
            {isPushingConfig ? "در حال همگام‌سازی…" : "همگام‌سازی پیکربندی فعلی با Worker"}
          </Button>
          <p className="text-xs leading-5 text-text-secondary">
            این دکمه نسخهٔ فعلی را به Worker می‌فرستد؛ درخواست فقط با نشست Cloudflare انجام می‌شود.
          </p>
        </div>
      )}
      <div className="space-y-1.5">
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={handleRefreshConfig}
          disabled={isRefreshingConfig || isSavingUrl || isPushingConfig || !activeWorkerUrl}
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
