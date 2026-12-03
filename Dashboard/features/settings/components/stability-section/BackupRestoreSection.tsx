"use client";

import { useState } from "react";
import { TEXT_SWAP_HOST_CLASSES, TextSwapLabel } from "@/components/microinteractions";
import { Download, Share } from "@/components/ui/hugeicons-groups/media";
import { CloudUpload } from "@/components/ui/hugeicons-groups/shell";
import { cn } from "@/lib/utils";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  buildDashboardBackupBundle,
  restoreDashboardBackup,
} from "@/features/iot/services/configBackupService";
import {
  openJsonWithFilePicker,
  saveJsonWithFilePicker,
  shareJsonPayload,
} from "@/lib/fileTransfer";
import { triggerHaptic } from "@/lib/haptics";
import { isJsonValue } from "@/lib/json";

function buildBackupFilename(): string {
  const datePart = new Date().toISOString().slice(0, 10);

  return `home-control-backup-${datePart}.json`;
}

export default function BackupRestoreSection() {
  const showToast = useIoTStore((s) => s.showToast);
  const [busyAction, setBusyAction] = useState<"export" | "share" | "import" | null>(null);

  const handleExportBackup = async () => {
    setBusyAction("export");

    try {
      const bundle = buildDashboardBackupBundle();

      const result = await saveJsonWithFilePicker({
        filename: buildBackupFilename(),
        description: "پشتیبان کامل داشبورد کنترل خانه",
        data: bundle,
      });

      if (result.saved) {
        triggerHaptic("success");
        showToast(
          result.method === "fs-access"
            ? "فایل پشتیبان با File System Access ذخیره شد."
            : "فایل پشتیبان داشبورد دانلود شد.",
          "success",
        );
      }
    } catch {
      triggerHaptic("error");
      showToast("خطا در تولید فایل پشتیبان.", "error");
    } finally {
      setBusyAction(null);
    }
  };

  const handleShareBackup = async () => {
    setBusyAction("share");

    try {
      const bundle = buildDashboardBackupBundle();

      const result = await shareJsonPayload({
        title: "پشتیبان داشبورد کنترل خانه",
        text: "فایل پیکربندی کامل داشبورد هوشمند (EspConfig + Trellis + Workflows)",
        filename: buildBackupFilename(),
        data: bundle,
      });

      if (result.shared) {
        triggerHaptic("success");
        showToast(
          result.method === "clipboard"
            ? "پیکربندی کامل در کلیپ‌بورد کپی شد."
            : "پشتیبان داشبورد به اشتراک گذاشته شد.",
          "success",
        );
      }
    } catch {
      triggerHaptic("error");
      showToast("خطا در اشتراک‌گذاری پشتیبان.", "error");
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportBackup = async () => {
    setBusyAction("import");

    try {
      const picked = await openJsonWithFilePicker({
        description: "فایل پشتیبان داشبورد (JSON)",
      });

      if (!picked) {
        setBusyAction(null);

        return;
      }

      if (!isJsonValue(picked.data)) throw new Error("ساختار فایل پشتیبان معتبر نیست.");

      const summary = await restoreDashboardBackup(picked.data);
      triggerHaptic("success");
      showToast(
        `پشتیبان بازیابی شد (${summary.segmentsCount} قطعه، ${summary.workflowsCount} گردش کار، ${summary.layoutsCount} چیدمان).`,
        "success",
      );
    } catch (error) {
      triggerHaptic("error");

      const message =
        error instanceof Error ? error.message : "فایل انتخاب‌شده معتبر یا قابل بازیابی نیست.";

      showToast(message, "error");
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-border-color bg-card-hover-bg p-3 sm:p-3.5 text-right">
      <div className="space-y-0.5">
        <div className="text-xs font-bold text-text-primary">پشتیبان‌گیری و بازیابی</div>
        <p className="text-[11px] leading-5 text-text-tertiary">
          تنظیمات داشبورد، قطعات، قوانین، اتصال‌ها، چیدمان‌ها و گردش‌های کاری را در یک فایل JSON ذخیره
          یا بازیابی کنید.
        </p>
      </div>

      {/* Source: https://microinteractions.dev/text-swap/ */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button
          type="button"
          disabled={busyAction !== null}
          aria-label={busyAction === "export" ? "در حال ذخیره پشتیبان" : "ذخیره پشتیبان JSON"}
          onClick={handleExportBackup}
          className={cn(
            TEXT_SWAP_HOST_CLASSES,
            "inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-accent3/35 bg-accent3/15 px-3 py-2 text-xs font-bold text-accent3 transition-[color,background-color,transform] hover:bg-accent3 hover:text-accent3-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 disabled:opacity-50",
          )}
        >
          <Download className="size-3.5 shrink-0" aria-hidden="true" />
          {busyAction === "export" ? (
            <span>در حال ذخیره...</span>
          ) : (
            <TextSwapLabel label="ذخیره پشتیبان" nextLabel="فایل JSON" />
          )}
        </button>

        <button
          type="button"
          disabled={busyAction !== null}
          aria-label={busyAction === "share" ? "در حال ارسال پشتیبان" : "اشتراک‌گذاری پشتیبان"}
          onClick={handleShareBackup}
          className={cn(
            TEXT_SWAP_HOST_CLASSES,
            "inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-border-color bg-bg-main px-3 py-2 text-xs font-semibold text-text-primary transition-[color,border-color,transform] hover:border-accent3 hover:text-accent3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 disabled:opacity-50",
          )}
        >
          <Share className="size-3.5 shrink-0" aria-hidden="true" />
          {busyAction === "share" ? (
            <span>در حال ارسال...</span>
          ) : (
            <TextSwapLabel label="اشتراک‌گذاری" nextLabel="کپی یا ارسال" />
          )}
        </button>

        <button
          type="button"
          disabled={busyAction !== null}
          aria-label={busyAction === "import" ? "در حال بازیابی پشتیبان" : "بازیابی از فایل JSON"}
          onClick={handleImportBackup}
          className={cn(
            TEXT_SWAP_HOST_CLASSES,
            "inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-border-color bg-bg-main px-3 py-2 text-xs font-semibold text-text-primary transition-[color,border-color,transform] hover:border-accent3 hover:text-accent3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3 disabled:opacity-50",
          )}
        >
          <CloudUpload className="size-3.5 shrink-0" aria-hidden="true" />
          {busyAction === "import" ? (
            <span>در حال بازیابی...</span>
          ) : (
            <TextSwapLabel label="بازیابی از فایل" nextLabel="انتخاب JSON" />
          )}
        </button>
      </div>
    </div>
  );
}
