"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Download,
  ExternalLink,
  FileArchive,
  LoaderCircle,
  RefreshCw,
  Smartphone,
} from "lucide-react";

const RELEASE_API =
  "https://api.github.com/repos/KavehAhangar051/Home-Control-Dashboard/releases/latest";
const APK_DOWNLOAD_URL =
  "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest/download/Home-Control-Dashboard.apk";
const ZIP_DOWNLOAD_URL =
  "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest/download/Home-Control-Dashboard-Android.zip";
const RELEASES_URL = "https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest";

interface DownloadAvailability {
  apk: boolean;
  zip: boolean;
}

function readAssetAvailability(value: unknown): DownloadAvailability {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("پاسخ انتشار GitHub معتبر نیست.");
  }

  const assets = (value as { assets?: unknown }).assets;
  if (!Array.isArray(assets)) {
    throw new Error("فهرست فایل‌های انتشار GitHub معتبر نیست.");
  }

  const names = new Set(
    assets
      .filter(
        (asset): asset is { name: string } =>
          Boolean(asset) &&
          typeof asset === "object" &&
          "name" in asset &&
          typeof asset.name === "string",
      )
      .map((asset) => asset.name),
  );

  return {
    apk: names.has("Home-Control-Dashboard.apk"),
    zip: names.has("Home-Control-Dashboard-Android.zip"),
  };
}

export default function AndroidDownloadCard() {
  const [availability, setAvailability] = useState<DownloadAvailability | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const checkAvailability = useCallback(async () => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 12000);
    setIsChecking(true);
    setError(null);

    try {
      const response = await fetch(RELEASE_API, {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        cache: "no-store",
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(
          response.status === 403
            ? "محدودیت درخواست GitHub اعمال شده است."
            : `بررسی فایل‌های انتشار GitHub ناموفق بود (HTTP ${response.status}).`,
        );
      }

      setAvailability(readAssetAvailability(await response.json()));
    } catch (reason) {
      setAvailability(null);
      setError(
        controller.signal.aborted
          ? "بررسی فایل‌ها بیش از ۱۲ ثانیه طول کشید."
          : reason instanceof Error
            ? reason.message
            : "بررسی فایل‌های انتشار ناموفق بود.",
      );
    } finally {
      window.clearTimeout(timeoutId);
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    void checkAvailability();
  }, [checkAvailability]);

  const hasDownload = Boolean(availability?.apk || availability?.zip);

  return (
    <section
      aria-labelledby="android-download-title"
      className="space-y-3 rounded-2xl border border-border-color bg-card-bg p-4"
      dir="rtl"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent3/10 text-accent3">
          <Smartphone className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-1">
          <h2 id="android-download-title" className="text-sm font-bold text-text-primary">
            دانلود اپلیکیشن اندروید
          </h2>
          <p className="text-xs leading-6 text-text-secondary">
            آخرین نسخه نصب‌شدنی داشبورد را مستقیم دریافت کنید. فایل ZIP نیز شامل همان APK است.
          </p>
        </div>
      </div>

      {isChecking ? (
        <div
          role="status"
          className="flex min-h-12 items-center justify-center gap-2 text-xs text-text-secondary"
        >
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          در حال بررسی فایل‌های آخرین انتشار...
        </div>
      ) : error ? (
        <div className="space-y-2">
          <p role="alert" className="flex items-start gap-2 text-xs leading-6 text-amber-600">
            <AlertCircle className="mt-1 size-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
          <button
            type="button"
            onClick={() => void checkAvailability()}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border-color px-3 text-xs font-semibold text-text-primary transition-colors hover:bg-card-hover-bg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            بررسی دوباره
          </button>
        </div>
      ) : hasDownload ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {availability?.apk && (
            <a
              href={APK_DOWNLOAD_URL}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accent3 px-4 text-sm font-semibold text-accent3-foreground transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
            >
              <Download className="size-4" aria-hidden="true" />
              دانلود مستقیم APK
            </a>
          )}
          {availability?.zip && (
            <a
              href={ZIP_DOWNLOAD_URL}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-border-color bg-card-hover-bg px-4 text-sm font-semibold text-text-primary transition-colors hover:bg-card-bg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
            >
              <FileArchive className="size-4" aria-hidden="true" />
              دریافت فایل ZIP
            </a>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 text-xs leading-6 text-text-secondary">
          فایل نصب اندروید هنوز به آخرین انتشار افزوده نشده است. به‌محض انتشار APK و ZIP، دکمه‌های
          دانلود در همین صفحه فعال می‌شوند.
        </div>
      )}

      <a
        href={RELEASES_URL}
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-9 items-center gap-1.5 text-xs text-text-secondary transition-colors hover:text-accent3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent3"
      >
        مشاهده تغییرات نسخه
        <ExternalLink className="size-3" aria-hidden="true" />
      </a>
    </section>
  );
}
