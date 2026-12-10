"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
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
    <div className="space-y-3 text-right">
      <div className="space-y-1">
        <h3 className="text-sm font-bold leading-snug text-text-primary">
          پشتیبان‌گیری و بازیابی
        </h3>
        <p className="text-xs leading-relaxed text-text-secondary">
          تنظیمات، قطعات، قوانین، چیدمان‌ها و گردش‌های کاری را در یک فایل JSON نگه دارید.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Button
          type="button"
          variant="accent"
          size="lg"
          disabled={busyAction !== null}
          aria-busy={busyAction === "export"}
          onClick={handleExportBackup}
          className="col-span-2 min-h-11 h-auto w-full whitespace-normal px-3 py-2 text-xs sm:col-span-1"
        >
          <Download className="size-4 shrink-0" aria-hidden="true" />
          {busyAction === "export" ? "در حال ذخیره…" : "ذخیره نسخهٔ پشتیبان"}
        </Button>

        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={busyAction !== null}
          aria-busy={busyAction === "import"}
          onClick={handleImportBackup}
          className="min-h-11 h-auto w-full whitespace-normal px-2 py-2 text-xs sm:px-3"
        >
          <CloudUpload className="size-4 shrink-0" aria-hidden="true" />
          {busyAction === "import" ? "در حال بازیابی…" : "بازیابی از فایل"}
        </Button>

        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={busyAction !== null}
          aria-busy={busyAction === "share"}
          onClick={handleShareBackup}
          className="min-h-11 h-auto w-full whitespace-normal px-2 py-2 text-xs sm:px-3"
        >
          <Share className="size-4 shrink-0" aria-hidden="true" />
          {busyAction === "share" ? "در حال اشتراک‌گذاری…" : "اشتراک‌گذاری"}
        </Button>
      </div>
    </div>
  );
}
