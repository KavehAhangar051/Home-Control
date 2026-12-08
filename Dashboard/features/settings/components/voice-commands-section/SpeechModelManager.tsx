"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Download, Mic, Trash2 } from "lucide-react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  deleteAndroidSpeechModel,
  getAndroidSpeechModels,
  isAndroidNativeRuntime,
  pickAndroidSpeechModel,
  setAndroidActiveSpeechModel,
  type AndroidSpeechModel,
  type AndroidSpeechModelsState,
} from "@/lib/capacitor/android-permissions";

function formatModelLanguage(language: string): string {
  if (language === "fa-IR") return "فارسی";

  if (language === "und") return "نامشخص";

  return language;
}

function formatModelSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";

  const units = ["بایت", "کیلوبایت", "مگابایت", "گیگابایت"];
  let size = bytes;

  let unit = 0;

  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }

  return `${size.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

export function SpeechModelManager() {
  const showToast = useIoTStore((state) => state.showToast);
  const isListening = useIoTStore((state) => state.isListening);
  const [state, setState] = useState<AndroidSpeechModelsState>({ models: [], activeModelId: "" });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const isAndroid = isAndroidNativeRuntime();

  const refresh = useCallback(async () => {
    setState(await getAndroidSpeechModels());
  }, []);

  useEffect(() => {
    if (!isAndroid) return;
    let active = true;
    void getAndroidSpeechModels()
      .then((result) => {
        if (active) setState(result);
      })
      .catch(() => {
        if (active) showToast("دریافت فهرست مدل‌های گفتار ناموفق بود.", "error");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isAndroid, showToast]);

  if (!isAndroid) return null;

  const handleImport = async () => {
    if (busy || isListening) return;
    setBusy(true);

    try {
      const result = await pickAndroidSpeechModel();

      if (!result.cancelled) {
        await refresh();
        showToast("مدل تشخیص گفتار به‌صورت محلی نصب شد.", "success");
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : "نصب مدل گفتار ناموفق بود.", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleActivate = async (model: AndroidSpeechModel | null) => {
    if (busy || isListening) return;
    setBusy(true);

    try {
      await setAndroidActiveSpeechModel(model?.id ?? null);
      await refresh();
      showToast(
        model ? "مدل محلی برای تشخیص گفتار فعال شد." : "سرویس تشخیص گفتار اندروید فعال شد.",
        "success",
      );
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "تغییر موتور تشخیص گفتار ناموفق بود.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (model: AndroidSpeechModel) => {
    if (busy || isListening) return;
    setBusy(true);

    try {
      setState(await deleteAndroidSpeechModel(model.id));
      showToast("مدل از حافظه برنامه حذف شد.", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "حذف مدل ناموفق بود.", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3 rounded-2xl border border-border-color bg-card-bg-solid p-4 text-right">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-border-color bg-card-bg">
            <Mic className="size-4 text-text-secondary" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-text-primary">مدل تشخیص گفتار</h3>
            <p className="text-[11px] text-text-muted">پردازش محلی و آفلاین با Vosk</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleImport}
          disabled={busy || isListening}
          className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border border-border-color px-3 text-xs font-medium text-text-primary transition-colors hover:bg-card-bg disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Download className="size-3.5" aria-hidden="true" /> افزودن ZIP
        </button>
      </div>
      <p className="text-xs leading-5 text-text-muted">
        فایل ZIP مدل Vosk را از حافظه دستگاه انتخاب کن. مدل پس از اعتبارسنجی در فضای خصوصی برنامه
        نصب می‌شود و برای تشخیص گفتار نیازی به اینترنت ندارد.
      </p>
      {loading ? (
        <p className="rounded-xl bg-card-bg px-3 py-3 text-xs text-text-muted">
          در حال خواندن مدل‌ها…
        </p>
      ) : state.models.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border-color px-3 py-4 text-center">
          <p className="text-xs font-medium text-text-secondary">هنوز مدلی نصب نشده است</p>
          <p className="mt-1 text-[11px] leading-5 text-text-muted">
            برای شروع می‌توانی مدل Vosk Small Persian 0.42 را وارد کنی.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {state.models.map((model) => {
            const active = model.id === state.activeModelId;

            return (
              <div
                key={model.id}
                className="flex items-center gap-2 rounded-xl border border-border-color px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-xs font-semibold text-text-primary">
                      {model.name}
                    </span>
                    {active && (
                      <span className="rounded-md bg-accent3/10 px-1.5 py-0.5 text-[10px] text-accent3">
                        فعال
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[10px] text-text-muted" dir="ltr">
                    {formatModelLanguage(model.language)} · {formatModelSize(model.sizeBytes)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleActivate(model)}
                  disabled={busy || isListening || active}
                  aria-label={active ? "مدل فعال" : "فعال‌سازی مدل"}
                  className="grid size-8 shrink-0 place-items-center rounded-lg border border-border-color text-text-secondary transition-colors hover:bg-card-bg disabled:opacity-50"
                >
                  <Check className="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(model)}
                  disabled={busy || isListening}
                  aria-label="حذف مدل"
                  className="grid size-8 shrink-0 place-items-center rounded-lg border border-border-color text-text-muted transition-colors hover:bg-card-bg hover:text-text-primary disabled:opacity-50"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}
      <button
        type="button"
        onClick={() => void handleActivate(null)}
        disabled={busy || isListening || !state.activeModelId}
        className="w-full rounded-xl border border-border-color px-3 py-2 text-xs text-text-secondary transition-colors hover:bg-card-bg disabled:cursor-not-allowed disabled:opacity-50"
      >
        استفاده از سرویس پیش‌فرض اندروید
      </button>
    </section>
  );
}
