"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
import { ShieldCheck } from "@/components/ui/hugeicons-groups/controls";
import { HardDrive, Monitor, Volume2 } from "@/components/ui/hugeicons-groups/media";
import { Bell, RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import { useIoTStore } from "@/features/iot";
import { soundManager } from "@/lib/audio";
import { triggerHaptic } from "@/lib/haptics";
import {
  clearDashboardConsent,
  type DashboardPermissionId,
  type DashboardPermissionSnapshot,
  openPermissionsSetupModal,
  type PermissionStateStatus,
  probeAllDashboardPermissions,
  readDashboardConsent,
} from "@/lib/permissions";
import { cn } from "@/lib/utils";
import {
  PlatformHeading,
  PlatformIcon,
  primaryAction,
  secondaryAction,
} from "../PlatformSettingsUI";
import StatusList, { type StatusTone } from "./StatusList";

const STATUS_ROWS: ReadonlyArray<{
  id: DashboardPermissionId;
  label: string;
  Icon: HugeIconComponent;
}> = [
  { id: "storage", label: "ذخیره‌سازی", Icon: HardDrive },
  { id: "audio", label: "صدا", Icon: Volume2 },
  { id: "notifications", label: "اعلان‌ها", Icon: Bell },
  { id: "wakeLock", label: "روشن ماندن صفحه", Icon: Monitor },
];

function getStatusReading(status?: PermissionStateStatus, detail?: string) {
  switch (status) {
    case "granted":
      return { value: "فعال", tone: "success" as StatusTone, detail };
    case "denied":
      return { value: "بسته", tone: "destructive" as StatusTone, detail };
    case "unsupported":
      return { value: "پشتیبانی نمی‌شود", tone: "muted" as StatusTone, detail };
    case "prompt":
      return { value: "هنوز فعال نشده", tone: "warning" as StatusTone, detail };
    default:
      return { value: "در حال بررسی…", tone: "muted" as StatusTone, detail };
  }
}

/**
 * Displays live dashboard permission & consent cookie state inside Settings -> Android
 * and lets the user re-open the permissions onboarding flow or reset the consent cookie.
 */
export default function PermissionsStatusCard() {
  const showToast = useIoTStore((s) => s.showToast);

  const [statuses, setStatuses] = useState<
    Partial<Record<DashboardPermissionId, DashboardPermissionSnapshot>>
  >({});

  const [hasCookie, setHasCookie] = useState<boolean | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);

    try {
      const nextStatuses = await probeAllDashboardPermissions();
      setStatuses(nextStatuses);
      setHasCookie(readDashboardConsent() !== null);
    } finally {
      setRefreshing(false);
    }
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

  const handleResetConsent = () => {
    soundManager.playClick();
    triggerHaptic("tap");
    clearDashboardConsent();
    setHasCookie(false);
    openPermissionsSetupModal();
    showToast("راه‌اندازی اولیه از نو شروع شد.", "success");
  };

  const rows = STATUS_ROWS.map(({ id, label, Icon }) => {
    const reading = getStatusReading(statuses[id]?.status, statuses[id]?.detail);
    return {
      label,
      Icon,
      value: reading.value,
      tone: reading.tone,
      ...(reading.detail !== undefined ? { detail: reading.detail } : {}),
    };
  });

  return (
    <section className="min-w-0 space-y-3" aria-labelledby="android-permissions-heading">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <PlatformHeading as="h3" id="android-permissions-heading" icon={ShieldCheck}>
          دسترسی‌های موردنیاز
        </PlatformHeading>
        <Button
          type="button"
          size="icon"
          variant="outline"
          onClick={() => void refresh()}
          disabled={refreshing}
          aria-label="بررسی دوبارهٔ دسترسی‌ها"
          className="size-11 shrink-0"
        >
          <PlatformIcon icon={RefreshCw} className={cn(refreshing && "motion-safe:animate-spin")} />
        </Button>
      </div>

      {hasCookie !== null && (
        <p
          className={cn(
            "inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-micro font-medium leading-4",
            hasCookie
              ? "border-success/40 bg-success-soft text-success"
              : "border-warning/40 bg-warning-soft text-warning",
          )}
        >
          <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
          {hasCookie ? "راه‌اندازی اولیه انجام شده است." : "راه‌اندازی اولیه هنوز انجام نشده است."}
        </p>
      )}

      <StatusList rows={rows} />

      <div className="grid min-w-0 gap-2 @xl/settings-card:grid-flow-col @xl/settings-card:auto-cols-fr">
        <button type="button" onClick={handleOpenWizard} className={primaryAction}>
          <PlatformIcon icon={ShieldCheck} />
          بررسی دسترسی‌ها
        </button>
        {hasCookie && (
          <button type="button" onClick={handleResetConsent} className={secondaryAction}>
            <PlatformIcon icon={RefreshCw} />
            راه‌اندازی از نو
          </button>
        )}
      </div>
    </section>
  );
}
