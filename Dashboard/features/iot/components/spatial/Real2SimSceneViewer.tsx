"use client";

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import type { Segment } from "@/features/iot/hooks/store/types";
import { readKvSync, removeKv, writeKvSync } from "@/lib/localDb/indexedKv";

const STORAGE_KEY = "iot_aha3d_browser_scene_html_v1";
const MAX_SCENE_BYTES = 32 * 1024 * 1024;
const CSP_META =
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' data: blob:; style-src \'unsafe-inline\' data:; img-src data: blob:; font-src data: blob:; media-src data: blob:; worker-src data: blob:; connect-src \'none\'; frame-src \'none\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'">';

function prepareAha3dDocument(source: string): string {
  if (
    !/<html[\s>]/i.test(source) ||
    !/<canvas[\s>]/i.test(source) ||
    !source.includes("ROOMKIT_SCENE")
  ) {
    throw new Error("این فایل خروجی معتبر AHa-3D نیست. فایل مستقل demo.html را انتخاب کن.");
  }

  const headPattern = /<head(?:\s[^>]*)?>/i;

  if (!headPattern.test(source)) {
    throw new Error("ساختار HTML فایل معتبر نیست.");
  }

  return source.replace(headPattern, (head) => `${head}${CSP_META}`);
}

interface Real2SimSceneViewerProps {
  onClose: () => void;
  segments: Segment[];
}

export default function Real2SimSceneViewer({
  onClose,
  segments,
}: Real2SimSceneViewerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sceneHtml, setSceneHtml] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isDevicePanelOpen, setIsDevicePanelOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const saved = readKvSync(STORAGE_KEY);

    if (saved) {
      try {
        setSceneHtml(prepareAha3dDocument(saved));
      } catch {
        setError("مدل ذخیره‌شده قابل بارگذاری نیست؛ فایل خروجی را دوباره وارد کن.");
      }
    }

    setIsLoading(false);
  }, []);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";

    if (!file) return;

    if (file.size > MAX_SCENE_BYTES) {
      setError("حجم فایل باید کمتر از ۳۲ مگابایت باشد.");
      return;
    }

    try {
      const prepared = prepareAha3dDocument(await file.text());
      setSceneHtml(prepared);
      setError(null);

      const persisted = await writeKvSync(STORAGE_KEY, prepared);

      if (!persisted) {
        setError("مدل بارگذاری شد، اما ذخیره دائمی آن در حافظه محلی ناموفق بود.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "خواندن فایل سه‌بعدی ناموفق بود.");
    }
  };

  const handleRemoveScene = async () => {
    await removeKv(STORAGE_KEY);
    setSceneHtml(null);
    setError(null);
    setIsDevicePanelOpen(false);
  };

  return (
    <section
      dir="rtl"
      aria-label="مدل سه‌بعدی واقعی خانه"
      className="relative flex size-full min-h-0 flex-1 overflow-hidden bg-bg-main"
    >
      {sceneHtml ? (
        <iframe
          title="AHa-3D interactive indoor scene"
          srcDoc={sceneHtml}
          sandbox="allow-scripts allow-pointer-lock allow-presentation"
          allow="fullscreen"
          allowFullScreen
          referrerPolicy="no-referrer"
          className="absolute inset-0 size-full border-0 bg-white"
        />
      ) : (
        <div className="flex size-full items-center justify-center overflow-y-auto p-4 sm:p-8">
          <div className="w-full max-w-xl rounded-2xl border border-border-color bg-card-bg-solid p-5 text-start shadow-lg sm:p-7">
            <div className="mb-4 flex size-12 items-center justify-center rounded-xl border border-accent4/25 bg-accent4-transparent text-accent4">
              <span className="text-sm font-black tracking-tight">3D</span>
            </div>
            <h2 className="text-base font-bold text-text-primary sm:text-lg">
              واردکردن مدل واقعی خانه
            </h2>
            <p className="mt-2 text-xs leading-6 text-text-secondary sm:text-sm">
              خروجی مستقل <bdi dir="ltr">demo.html</bdi> را از AHa-3D انتخاب کن تا محیط
              بازسازی‌شده را داخل داشبورد، با کنترل لمسی و دسکتاپ مشاهده کنی.
            </p>
            <ul className="mt-4 list-inside list-disc space-y-1.5 text-xs leading-6 text-text-secondary">
              <li>فقط خروجی مستقل و تک‌فایلی مرورگر پشتیبانی می‌شود.</li>
              <li>حداکثر حجم فایل ۳۲ مگابایت است.</li>
              <li>مدل در حافظه محلی دستگاه ذخیره می‌شود و به سرور ارسال نمی‌شود.</li>
            </ul>
            {error && (
              <p role="alert" className="mt-4 rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {error}
              </p>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isLoading}
              className="mt-5 inline-flex h-10 cursor-pointer items-center justify-center rounded-xl bg-accent3 px-4 text-xs font-semibold text-accent3-foreground transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-50"
            >
              {isLoading ? "در حال بررسی حافظه..." : "انتخاب فایل demo.html"}
            </button>
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept=".html,.htm,text/html"
        aria-label="انتخاب خروجی مستقل AHa-3D"
        className="sr-only"
        onChange={(event) => void handleFileChange(event)}
      />

      <div className="pointer-events-none absolute inset-x-2 top-2 z-20 flex items-start justify-between gap-2 sm:inset-x-3 sm:top-3">
        <div className="pointer-events-auto flex min-w-0 flex-wrap items-center gap-1.5 rounded-2xl border border-border-color/80 bg-card-bg-solid/95 p-1.5 shadow-lg">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-9 items-center rounded-xl border border-border-color px-3 text-xs font-semibold text-text-primary transition-colors hover:bg-secondary"
          >
            بازگشت
          </button>
          {sceneHtml && (
            <>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-9 items-center rounded-xl px-3 text-xs font-semibold text-text-secondary transition-colors hover:bg-secondary hover:text-text-primary"
              >
                تغییر مدل
              </button>
              <button
                type="button"
                onClick={() => setIsDevicePanelOpen((open) => !open)}
                aria-pressed={isDevicePanelOpen}
                className="inline-flex min-h-9 items-center rounded-xl px-3 text-xs font-semibold text-text-secondary transition-colors hover:bg-secondary hover:text-text-primary"
              >
                تجهیزات زنده ({segments.length})
              </button>
              <button
                type="button"
                onClick={() => void handleRemoveScene()}
                className="inline-flex min-h-9 items-center rounded-xl px-3 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/10"
              >
                حذف مدل
              </button>
            </>
          )}
        </div>
        {error && sceneHtml && (
          <p role="alert" className="pointer-events-auto max-w-xs rounded-xl border border-warning/30 bg-card-bg-solid/95 px-3 py-2 text-xs text-warning shadow-lg">
            {error}
          </p>
        )}
      </div>

      {sceneHtml && isDevicePanelOpen && (
        <aside className="absolute inset-y-16 end-2 z-20 flex w-64 max-w-[calc(100%-1rem)] flex-col overflow-hidden rounded-2xl border border-border-color bg-card-bg-solid/95 shadow-xl backdrop-blur-sm sm:end-3">
          <div className="flex shrink-0 items-center justify-between border-b border-border-color px-3 py-2.5">
            <h3 className="text-xs font-bold text-text-primary">وضعیت زنده تجهیزات</h3>
            <span className="text-nano text-text-muted">{segments.length} قطعه</span>
          </div>
          <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-2">
            {segments.length === 0 ? (
              <p className="p-3 text-xs leading-6 text-text-secondary">
                هنوز قطعه‌ای برای نمایش ثبت نشده است.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {segments.map((segment) => {
                  const hasAnalogValue = typeof segment.analogValue === "number";
                  const value = hasAnalogValue
                    ? segment.analogValue?.toLocaleString("fa-IR")
                    : segment.state
                      ? (segment.stateLabels?.active ?? "فعال")
                      : (segment.stateLabels?.inactive ?? "غیرفعال");

                  return (
                    <li
                      key={segment.id}
                      className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-border-color/70 bg-secondary/45 px-2.5 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-text-primary">
                          {segment.title || segment.id}
                        </p>
                        <p className="mt-0.5 text-nano text-text-muted" dir="ltr">
                          {segment.pin} · {segment.type}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-lg bg-card-bg px-2 py-1 text-xs font-bold tabular-nums text-text-primary">
                        {value}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>
      )}
    </section>
  );
}
