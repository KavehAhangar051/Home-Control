"use client";

import { Cpu } from "@/components/ui/dashboard-direct-icons";
import { CloudUpload as Upload } from "@/components/ui/hugeicons-groups/shell";
import type React from "react";
import { useCallback, useId, useRef, useState } from "react";
import { Alert } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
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
import { cn } from "@/lib/utils";

function toTargetEnv(raw: string): FirmwareTargetEnv {
  if (raw === "esp32s3") return "esp32s3";

  if (raw === "esp32dev_core3") return "esp32dev_core3";

  if (raw === "esp32dev") return "esp32dev";

  return "esp32s3_core3";
}

function defaultWsUrl(): string {
  const existing = getLocalWs()?.url;

  return existing?.startsWith("ws://") ? existing : "ws://192.168.1.100:81";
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
    setStage("در حال بررسی نسخهٔ جدید…");

    try {
      const info = await fetchLatestFirmwareRelease(targetEnv);
      setRelease(info);
      setStage(null);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "بررسی نسخهٔ جدید انجام نشد. دوباره تلاش کن.",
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
      setStage("در حال آماده‌سازی…");

      try {
        const computedSha = await computeSha256Hex(bytes);

        if (expectedSha256Hex && computedSha !== expectedSha256Hex.trim().toLowerCase()) {
          throw new Error("فایل دانلودشده کامل یا سالم نیست. دوباره دریافتش کن.");
        }

        await streamFirmwareOverLocalWs({
          wsUrl: wsUrl.trim(),
          firmwareBytes: bytes,
          expectedSha256Hex: computedSha,
          signal: controller.signal,
          onProgress: (pct, _sent, _total, msg) => {
            setProgress(pct);
            setStage(msg);
          },
        });

        setSuccess(`نسخهٔ «${label}» به برد فرستاده شد. برد تا چند لحظه دیگر راه‌اندازی می‌شود.`);
        setStage(null);
      } catch (cause) {
        setError(
          cause instanceof Error
            ? cause.message
            : "فرستادن نسخهٔ جدید به برد انجام نشد. دوباره تلاش کن.",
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
    setSuccess(null);
    setStage("در حال دریافت فایل…");

    try {
      const res = await fetch(release.downloadUrl);

      if (!res.ok) {
        throw new Error("دریافت فایل انجام نشد. اینترنت را بررسی کن و دوباره تلاش کن.");
      }

      const buf = new Uint8Array(await res.arrayBuffer());
      await runStream(buf, release.sha256, release.tagName);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "دریافت فایل انجام نشد. دوباره تلاش کن.");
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
    <Card className="min-w-0 space-y-4 p-(--surface-padding)">
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent3/10 text-accent3">
          <Cpu className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-0.5">
          <h3 className="heading-item">به‌روزرسانی فریمور برد</h3>
          <p className="text-xs leading-5 text-text-secondary">
            نسخهٔ جدید را به برد بفرست. تنظیمات برد پاک نمی‌شود.
          </p>
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-3 min-[420px]:grid-cols-2">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor={`${formId}-env`} className="text-xs font-semibold">
            مدل برد
          </Label>
          <Select
            id={`${formId}-env`}
            dir="ltr"
            value={targetEnv}
            onChange={(e) => setTargetEnv(toTargetEnv(e.target.value))}
            className="h-11 w-full min-w-0 rounded-xl bg-card-bg-solid text-base sm:text-sm"
          >
            <option value="esp32s3_core3">ESP32-S3 · Core 3</option>
            <option value="esp32s3">ESP32-S3 · Core 2</option>
            <option value="esp32dev_core3">ESP32 · Core 3</option>
            <option value="esp32dev">ESP32 · Core 2</option>
          </Select>
        </div>

        <div className="min-w-0 space-y-1.5">
          <Label htmlFor={`${formId}-ws`} className="text-xs font-semibold">
            نشانی برد در شبکهٔ خانه
          </Label>
          <Input
            id={`${formId}-ws`}
            dir="ltr"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={wsUrl}
            onChange={(e) => setWsUrl(e.target.value)}
            placeholder="ws://192.168.1.100:81"
            className="h-11 w-full min-w-0 rounded-xl font-mono text-base sm:text-sm"
          />
        </div>
      </div>

      {release && (
        <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-border-color bg-bg-main/50 p-3 min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between">
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs text-text-secondary">نسخهٔ آماده</p>
            <p className="min-w-0 wrap-anywhere font-semibold text-text-primary" dir="auto">
              {release.tagName}
            </p>
          </div>
          <Button
            type="button"
            size="lg"
            disabled={busy}
            onClick={handleInstallRelease}
            className="h-auto min-h-11 w-full min-[420px]:w-auto"
          >
            نصب روی برد
          </Button>
        </div>
      )}

      {(busy || stage) && (
        <div className="space-y-2" role="status" aria-live="polite">
          <div className="flex min-w-0 items-center justify-between gap-2 text-xs text-text-secondary">
            <span className="min-w-0 wrap-anywhere">{stage ?? "در حال انجام…"}</span>
            <span className="shrink-0 font-mono tabular-nums" dir="ltr">
              {progress}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="پیشرفت به‌روزرسانی برد"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="h-2 w-full overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-accent3 transition-[width] duration-150"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <Alert variant="destructive" className="min-w-0 text-xs leading-6 wrap-anywhere">
          {error}
        </Alert>
      )}

      {success && <Alert className="min-w-0 text-xs leading-6 wrap-anywhere">{success}</Alert>}

      <div className="grid min-w-0 grid-cols-1 gap-2 min-[420px]:grid-cols-2">
        <Button
          type="button"
          size="lg"
          disabled={busy}
          onClick={handleCheckGitHub}
          className="h-auto min-h-11 w-full whitespace-normal"
        >
          بررسی نسخهٔ جدید
        </Button>

        <label
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "h-auto min-h-11 w-full cursor-pointer whitespace-normal",
            busy && "pointer-events-none opacity-50",
          )}
        >
          <Upload className="size-4 shrink-0" aria-hidden="true" />
          انتخاب فایل از گوشی
          <input
            type="file"
            accept=".bin"
            disabled={busy}
            onChange={handleLocalFile}
            className="sr-only"
          />
        </label>

        {busy && abortRef.current && (
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => abortRef.current?.abort()}
            className="h-auto min-h-11 w-full min-[420px]:col-span-2"
          >
            لغو
          </Button>
        )}
      </div>
    </Card>
  );
}
