"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
import { ShieldCheck } from "@/components/ui/hugeicons-groups/controls";
import { HardDrive, Monitor, Volume2 } from "@/components/ui/hugeicons-groups/media";
import { Bell, Mic, RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import { useIoTStore } from "@/features/iot";
import { soundManager } from "@/lib/audio";
import { triggerHaptic } from "@/lib/haptics";
import {
  clearDashboardConsent,
  type DashboardPermissionId,
  type DashboardPermissionSnapshot,
  openDashboardAppSettings,
  openPermissionsSetupModal,
  type PermissionStateStatus,
  probeAllDashboardPermissions,
  readDashboardConsent,
} from "@/lib/permissions";
import { PlatformIcon, primaryAction, secondaryAction } from "../PlatformSettingsUI";
import StatusList from "./StatusList";

const STATUS_ROWS: ReadonlyArray<{
  id: DashboardPermissionId;
  label: string;
  Icon: HugeIconComponent;
}> = [
  { id: "storage", label: "ذخیره‌سازی مرورگر", Icon: HardDrive },
  { id: "microphone", label: "میکروفون فرمان صوتی", Icon: Mic },
  { id: "audio", label: "صدای داشبورد", Icon: Volume2 },
  { id: "notifications", label: "اعلان‌های پس‌زمینه", Icon: Bell },
  { id: "wakeLock", label: "روشن‌ماندن نمایشگر", Icon: Monitor },
];

function getStatusReading(status?: PermissionStateStatus, detail?: string) {
  switch (status) {
    case "granted":
      return { value: detail ?? "مجاز", color: "text-success" };
    case "denied":
      return { value: detail ?? "ردشده", color: "text-destructive" };
    case "unsupported":
      return { value: detail ?? "پشتیبانی نمی‌شود", color: "text-text-muted" };
    case "prompt":
      return { value: detail ?? "درخواست‌نشده", color: "text-text-secondary" };
    default:
      return { value: "در حال بررسی…", color: "text-text-muted" };
  }
}

/**
 * Displays live dashboard permission & consent cookie state inside Settings -> Stability
 * and lets the user re-open the permissions onboarding flow or reset the consent cookie.
 */
export default function PermissionsStatusCard() {
  const showToast = useIoTStore((s) => s.showToast);

  const [statuses, setStatuses] = useState<
    Partial<Record<DashboardPermissionId, DashboardPermissionSnapshot>>
  >({});

  const [hasCookie, setHasCookie] = useState<boolean | null>(null);

  const refresh = useCallback(async () => {
    const nextStatuses = await probeAllDashboardPermissions();
    setStatuses(nextStatuses);
    setHasCookie(readDashboardConsent() !== null);
  }, []);

  useEffect(() => {
    void refresh();

    const handleResume = () => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    };

    window.addEventListener("focus", handleResume);
    document.addEventListener("visibilitychange", handleResume);

    return () => {
      window.removeEventListener("focus", handleResume);
      document.removeEventListener("visibilitychange", handleResume);
    };
  }, [refresh]);

  const handleOpenWizard = () => {
    soundManager.playClick();
    triggerHaptic("tap");
    openPermissionsSetupModal();
  };

  const handleOpenDeviceSettings = async () => {
    const opened = await openDashboardAppSettings();

    if (!opened) {
      showToast("برای تغییر مجوز میکروفون، تنظیمات سایت را در مرورگر باز کنید.", "error");
    }
  };

  const handleResetConsent = () => {
    soundManager.playClick();
    triggerHaptic("tap");
    clearDashboardConsent();
    setHasCookie(false);
    openPermissionsSetupModal();
    showToast("تنظیمات راه‌اندازی اولیه بازنشانی شد.", "success");
  };

  const rows = STATUS_ROWS.map(({ id, label, Icon }) => ({
    label,
    Icon,
    ...getStatusReading(statuses[id]?.status, statuses[id]?.detail),
  }));

  return (
    <section className="min-w-0 space-y-3" aria-labelledby="stability-permissions-heading">
      <div className="flex min-w-0 items-center justify-between gap-3 @max-[14rem]/settings-card:flex-wrap">
        <div className="min-w-0 space-y-1">
          <h3 id="stability-permissions-heading" className="heading-item">
            وضعیت دسترسی‌ها
          </h3>
          {hasCookie !== null && (
            <p className="text-xs leading-5 text-text-secondary">
              {hasCookie ? "راه‌اندازی اولیه تکمیل شده است." : "راه‌اندازی اولیه تکمیل نشده است."}
            </p>
          )}
        </div>
        <Button
          type="button"
          size="icon"
          variant="outline"
          onClick={() => void refresh()}
          aria-label="تازه‌سازی وضعیت دسترسی‌ها"
          className="size-11 shrink-0"
        >
          <PlatformIcon icon={RefreshCw} />
        </Button>
      </div>
      <StatusList rows={rows} />
      <div className="grid min-w-0 gap-2 @xl/settings-card:grid-flow-col @xl/settings-card:auto-cols-fr">
        <button type="button" onClick={handleOpenWizard} className={primaryAction}>
          <PlatformIcon icon={ShieldCheck} />
          بازبینی دسترسی‌ها
        </button>
        {statuses.microphone?.status === "denied" && (
          <button
            type="button"
            onClick={() => void handleOpenDeviceSettings()}
            className={secondaryAction}
          >
            <PlatformIcon icon={Mic} />
            تنظیمات مجوز دستگاه
          </button>
        )}
        {hasCookie && (
          <button type="button" onClick={handleResetConsent} className={secondaryAction}>
            <PlatformIcon icon={RefreshCw} />
            بازنشانی راه‌اندازی
          </button>
        )}
      </div>
    </section>
  );
}
