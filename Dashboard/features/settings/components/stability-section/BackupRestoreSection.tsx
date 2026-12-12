"use client";

import { useState } from "react";
import { Download, Share } from "@/components/ui/hugeicons-groups/media";
import { CloudUpload } from "@/components/ui/hugeicons-groups/shell";
import { buildDashboardBackupBundle, restoreDashboardBackup, useIoTStore } from "@/features/iot";
import {
  openJsonWithFilePicker,
  saveJsonWithFilePicker,
  shareJsonPayload,
} from "@/lib/fileTransfer";
import { triggerHaptic } from "@/lib/haptics";
import { isJsonValue } from "@/lib/json";
import { PlatformIcon, primaryAction, secondaryAction } from "../PlatformSettingsUI";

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
    <div className="min-w-0 space-y-3 text-start">
      <div className="space-y-1">
        <h3 className="heading-item">پشتیبان‌گیری و بازیابی</h3>
        <p className="text-xs leading-relaxed text-text-secondary">
          تنظیمات، قطعات، قوانین، چیدمان‌ها و گردش‌های کاری را در یک فایل JSON نگه دارید.
        </p>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-2 @xl/settings-card:grid-cols-3">
        <button
          type="button"
          disabled={busyAction !== null}
          aria-busy={busyAction === "export"}
          onClick={handleExportBackup}
          className={primaryAction}
        >
          <PlatformIcon icon={Download} />
          {busyAction === "export" ? "در حال ذخیره…" : "ذخیره نسخهٔ پشتیبان"}
        </button>

        <button
          type="button"
          disabled={busyAction !== null}
          aria-busy={busyAction === "import"}
          onClick={handleImportBackup}
          className={secondaryAction}
        >
          <PlatformIcon icon={CloudUpload} />
          {busyAction === "import" ? "در حال بازیابی…" : "بازیابی از فایل"}
        </button>

        <button
          type="button"
          disabled={busyAction !== null}
          aria-busy={busyAction === "share"}
          onClick={handleShareBackup}
          className={secondaryAction}
        >
          <PlatformIcon icon={Share} />
          {busyAction === "share" ? "در حال اشتراک‌گذاری…" : "اشتراک‌گذاری"}
        </button>
      </div>
    </div>
  );
}
