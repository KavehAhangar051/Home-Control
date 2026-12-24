"use client";

import { Cpu, Upload } from "lucide-react";
import type React from "react";
import { useCallback, useId, useRef, useState } from "react";
import { Alert } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { getLocalWs } from "@/features/iot";
import {
  computeSha256Hex,
  fetchLatestFirmwareRelease,
  type FirmwareTargetEnv,
  type GitHubFirmwareReleaseInfo,
  streamFirmwareOverLocalWs,
} from "@/features/settings/services/ota/firmwareOtaService";

function toTargetEnv(raw: string): FirmwareTargetEnv {
  if (raw === "esp32s3") return "esp32s3";

  if (raw === "esp32dev_core3") return "esp32dev_core3";

  if (raw === "esp32dev") return "esp32dev";

  return "esp32s3_core3";
}

function defaultWsUrl(): string {
  const existing = getLocalWs()?.url;

  return existing && existing.startsWith("ws://") ? existing : "ws://192.168.1.100:81";
}

export default function FirmwareOtaCard() {
  const formId = useId();
  const abortRef = useRef<AbortController | null>(null);

  const [targetEnv, setTargetEnv] = useState<FirmwareTargetEnv>("esp32s3_core3");
  const [wsUrl, setWsUrl] = useState<string>(defaultWsUrl);
  const [release, setRelease] = useState<GitHubFirmwareReleaseInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleCheckGitHub = useCallback(async () => {
    setError(null);
    setSuccess(null);
    setBusy(true);
    setStage("در حال بررسی آخرین نسخه در گیت‌هاب…");

    try {
      const info = await fetchLatestFirmwareRelease(targetEnv);
      setRelease(info);
      setStage(null);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "دریافت اطلاعات از گیت‌هاب انجام نشد. دوباره تلاش کن.",
      );
      setStage(null);
    } finally {
      setBusy(false);
    }
  }, [targetEnv]);

  const runStream = useCallback(
    async (bytes: Uint8Array, expectedSha256Hex: string, label: string) => {
      const controller = new AbortController();
      abortRef.current = controller;
      setBusy(true);
      setError(null);
      setSuccess(null);
      setProgress(0);

      try {
        const computedSha = await computeSha256Hex(bytes);

        if (expectedSha256Hex && computedSha !== expectedSha256Hex.trim().toLowerCase()) {
          throw new Error("فایل دانلودشده کامل یا سالم نیست. دوباره دانلود کن.");
        }

        await streamFirmwareOverLocalWs({
          wsUrl: wsUrl.trim(),
          firmwareBytes: bytes,
          expectedSha256Hex: computedSha,
          signal: controller.signal,
          onProgress: (pct, sent, total, msg) => {
            setProgress(pct);
            setStage(`${msg} (${Math.round(sent / 1024)} / ${Math.round(total / 1024)} KB)`);
          },
        });

        setSuccess(
          `فریمور «${label}» فرستاده شد و آمادهٔ استفاده است. برد تا چند لحظه دیگر راه‌اندازی می‌شود.`,
        );
        setStage(null);
      } catch (cause) {
        setError(
          cause instanceof Error
            ? cause.message
            : "فرستادن فریمور به برد انجام نشد. دوباره تلاش کن.",
        );
        setStage(null);
      } finally {
        abortRef.current = null;
        setBusy(false);
      }
    },
    [wsUrl],
  );

  const handleInstallRelease = useCallback(async () => {
    if (!release) return;

    setBusy(true);
    setError(null);
    setStage("در حال دانلود فریمور…");

    try {
      const res = await fetch(release.downloadUrl);

      if (!res.ok) {
        throw new Error("دانلود فایل فریمور انجام نشد. اینترنت را بررسی کن و دوباره تلاش کن.");
      }

      const buf = new Uint8Array(await res.arrayBuffer());
      await runStream(buf, release.sha256, release.tagName);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "دانلود فریمور انجام نشد. دوباره تلاش کن.");
      setStage(null);
      setBusy(false);
    }
  }, [release, runStream]);

  const handleLocalFile = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";

      if (!file) return;

      const buf = new Uint8Array(await file.arrayBuffer());
      await runStream(buf, "", file.name);
    },
    [runStream],
  );

  return (
    <Card className="p-fluid-md space-y-fluid-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-text-primary">
            <Cpu className="size-4" aria-hidden="true" />
            به‌روزرسانی فریمور برد
          </h3>
          <p className="text-xs leading-5 text-text-secondary">
            فایل جدید از گیت‌هاب روی گوشی دانلود می‌شود و از طریق شبکهٔ خانه به برد می‌رسد. تنظیمات
            ذخیره‌شدهٔ برد پاک نمی‌شود.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-fluid-sm @xl/workspace:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`${formId}-env`} className="text-xs font-semibold">
            نوع برد
          </Label>
          <Select
            id={`${formId}-env`}
            dir="ltr"
            value={targetEnv}
            onChange={(e) => setTargetEnv(toTargetEnv(e.target.value))}
            className="h-10 w-full rounded-xl font-mono"
          >
            <option value="esp32s3_core3">esp32s3_core3 (ESP32-S3 Core 3)</option>
            <option value="esp32s3">esp32s3 (ESP32-S3 Core 2)</option>
            <option value="esp32dev_core3">esp32dev_core3 (ESP32 Classic Core 3)</option>
            <option value="esp32dev">esp32dev (ESP32 Classic Core 2)</option>
          </Select>
        </div>

        <div className="space-y-1">
          <Label htmlFor={`${formId}-ws`} className="text-xs font-semibold">
            نشانی برد در شبکهٔ محلی
          </Label>
          <Input
            id={`${formId}-ws`}
            dir="ltr"
            value={wsUrl}
            onChange={(e) => setWsUrl(e.target.value)}
            placeholder="ws://192.168.1.100:81"
            className="h-10 rounded-xl font-mono"
          />
        </div>
      </div>

      {release && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 p-3 text-xs">
          <div className="space-y-0.5">
            <div className="font-semibold text-text-primary">
              نسخهٔ موجود:{" "}
              <span dir="ltr" className="font-mono">
                {release.tagName}
              </span>
            </div>
            <div dir="ltr" className="font-mono text-[11px] text-text-secondary">
              {release.env} | {Math.round(release.size / 1024)} KB
            </div>
          </div>
          <Button type="button" size="sm" disabled={busy} onClick={handleInstallRelease}>
            نصب روی برد
          </Button>
        </div>
      )}

      {(busy || stage) && (
        <div className="space-y-1.5">
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary transition-all duration-150"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px] text-text-secondary">
            <span>{stage}</span>
            <span className="font-mono" dir="ltr">
              {progress}%
            </span>
          </div>
        </div>
      )}

      {error && (
        <Alert variant="destructive" className="text-xs leading-6">
          {error}
        </Alert>
      )}

      {success && <Alert className="text-xs leading-6">{success}</Alert>}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {busy && abortRef.current && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => abortRef.current?.abort()}
          >
            لغو نصب
          </Button>
        )}

        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-input bg-background px-3 py-1.5 text-xs font-medium hover:bg-accent">
          <Upload className="size-3.5" aria-hidden="true" />
          انتخاب فایل فریمور
          <input
            type="file"
            accept=".bin"
            disabled={busy}
            onChange={handleLocalFile}
            className="sr-only"
          />
        </label>

        <Button type="button" size="sm" disabled={busy} onClick={handleCheckGitHub}>
          بررسی نسخهٔ جدید فریمور
        </Button>
      </div>
    </Card>
  );
}
