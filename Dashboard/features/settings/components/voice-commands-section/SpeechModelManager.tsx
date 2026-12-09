"use client";

import { Check, Download, FolderOpen, Mic, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useIoTStore } from "@/features/iot";
import {
  AndroidRuntimePermissions,
  type AndroidSpeechEngineStatus,
  type AndroidSpeechModel,
  type AndroidSpeechModelsState,
  deleteAndroidSpeechModel,
  getAndroidSpeechModels,
  isAndroidNativeRuntime,
  pickAndroidSpeechModel,
  pickAndroidSpeechModelFolder,
  setAndroidActiveSpeechModel,
  warmupAndroidSpeechModel,
} from "@/lib/capacitor/android-permissions";
import { AlwaysOnVoiceCard } from "./AlwaysOnVoiceCard";

function formatModelLanguage(language: string): string {
  if (language === "fa-IR") return "فارسی";

  if (language === "en-US") return "انگلیسی";

  if (language === "und") return "نامشخص";

  return language;
}

function formatActiveEngineBadge(language: string, status?: AndroidSpeechEngineStatus): string {
  const base = `آفلاین · ${formatModelLanguage(language)}`;

  if (status === "ready") return `${base} · آماده`;

  if (status === "loading") return `${base} · در حال آماده‌سازی…`;

  return base;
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

function formatSpeechModelErrorMessage(rawMessage: string, fallback: string): string {
  const message = rawMessage.trim();

  if (!message) return fallback;

  const lower = message.toLowerCase();

  if (lower.includes("not implemented") || lower.includes("unimplemented")) {
    return "این قابلیت نیازمند نصب نسخه جدید اپ اندروید (APK) است.";
  }

  if (lower.includes("not a valid vosk model")) {
    return "نسخه فعلی اپ اندروید (APK) مدل‌های جدید Vosk بدون words.txt را نمی‌شناسد؛ لطفاً نسخه جدید APK را نصب کنید.";
  }

  return message;
}

export function SpeechModelManager() {
  const showToast = useIoTStore((state) => state.showToast);
  const isListening = useIoTStore((state) => state.isListening);
  const [state, setState] = useState<AndroidSpeechModelsState>({ models: [], activeModelId: "" });
  const [loading, setLoading] = useState(true);
  const [busyMode, setBusyMode] = useState<"idle" | "import" | "update">("idle");
  const isAndroid = isAndroidNativeRuntime();
  const busy = busyMode !== "idle";

  const refresh = useCallback(async () => {
    const nextState = await getAndroidSpeechModels();

    setState(nextState);

    return nextState;
  }, []);

  useEffect(() => {
    if (!isAndroid) return;
    let active = true;
    let removeStateListener: (() => Promise<void>) | null = null;

    void AndroidRuntimePermissions.addListener("speechModelStateChanged", (event) => {
      if (!active) return;

      setState((prev) => {
        if (event.activeModelId && event.activeModelId !== prev.activeModelId) {
          return prev;
        }

        return {
          ...prev,
          engineStatus: event.status,
          loadDurationMs: event.loadDurationMs,
        };
      });
    })
      .then((handle) => {
        if (!active) {
          void handle.remove();

          return;
        }

        removeStateListener = handle.remove;
      })
      .catch(() => undefined);

    void getAndroidSpeechModels()
      .then((result) => {
        if (!active) return;

        setState(result);

        if (result.activeModelId && result.engineStatus === "unloaded") {
          void warmupAndroidSpeechModel();
        }
      })
      .catch(() => {
        if (active) showToast("دریافت فهرست مدل‌های هوش مصنوعی شنیداری ناموفق بود.", "error");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;

      if (removeStateListener) {
        void removeStateListener();
      }
    };
  }, [isAndroid, showToast]);

  if (!isAndroid) return null;

  const activeModel = state.models.find((model) => model.id === state.activeModelId) ?? null;

  const handleImport = async (source: "zip" | "folder") => {
    if (busy || isListening) return;
    setBusyMode("import");

    const shouldAutoActivate = !state.activeModelId;

    try {
      const result =
        source === "zip"
          ? await pickAndroidSpeechModel({ activate: shouldAutoActivate })
          : await pickAndroidSpeechModelFolder({ activate: shouldAutoActivate });

      if (!result.cancelled) {
        let nextState = await refresh();

        if (shouldAutoActivate && result.id && nextState.activeModelId !== result.id) {
          await setAndroidActiveSpeechModel(result.id);
          nextState = await refresh();
        }

        const installedName = result.name?.trim();
        const activatedNow = Boolean(result.id && nextState.activeModelId === result.id);

        if (activatedNow) {
          showToast(
            installedName
              ? `مدل «${installedName}» نصب و به‌عنوان هوش مصنوعی شنیداری فعال شد.`
              : "مدل نصب و به‌عنوان هوش مصنوعی شنیداری فعال شد.",
            "success",
          );
        } else {
          showToast(
            installedName ? `مدل «${installedName}» به برنامه معرفی شد.` : "مدل گفتار نصب شد.",
            "success",
          );
        }
      }
    } catch (error) {
      showToast(
        formatSpeechModelErrorMessage(
          error instanceof Error ? error.message : "",
          "نصب مدل گفتار ناموفق بود.",
        ),
        "error",
      );
    } finally {
      setBusyMode("idle");
    }
  };

  const handleActivate = async (model: AndroidSpeechModel | null) => {
    if (busy || isListening) return;
    setBusyMode("update");

    try {
      await setAndroidActiveSpeechModel(model?.id ?? null);
      await refresh();
      showToast(
        model
          ? `مدل «${model.name}» به‌عنوان هوش مصنوعی شنیداری فعال شد.`
          : "سرویس تشخیص گفتار پیش‌فرض اندروید فعال شد.",
        "success",
      );
    } catch (error) {
      showToast(
        formatSpeechModelErrorMessage(
          error instanceof Error ? error.message : "",
          "تغییر موتور تشخیص گفتار ناموفق بود.",
        ),
        "error",
      );
    } finally {
      setBusyMode("idle");
    }
  };

  const handleDelete = async (model: AndroidSpeechModel) => {
    if (busy || isListening) return;
    setBusyMode("update");

    try {
      setState(await deleteAndroidSpeechModel(model.id));
      showToast("مدل از حافظه برنامه حذف شد.", "success");
    } catch (error) {
      showToast(
        formatSpeechModelErrorMessage(
          error instanceof Error ? error.message : "",
          "حذف مدل ناموفق بود.",
        ),
        "error",
      );
    } finally {
      setBusyMode("idle");
    }
  };

  return (
    <section className="space-y-3 rounded-2xl border border-border-color bg-card-bg-solid p-4 text-right">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-border-color bg-card-bg">
            <Mic className="size-4 text-text-secondary" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-text-primary">
              هوش مصنوعی شنیداری (مدل محلی)
            </h3>
            <p className="text-[11px] text-text-muted">
              تشخیص گفتار آفلاین با موتور Vosk در اپ اندروید
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleImport("zip")}
            disabled={busy || isListening}
            className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-accent3 px-3 text-xs font-semibold text-accent3-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="size-3.5" aria-hidden="true" /> معرفی فایل ZIP
          </button>
          <button
            type="button"
            onClick={() => void handleImport("folder")}
            disabled={busy || isListening}
            className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-border-color px-3 text-xs font-medium text-text-primary transition-colors hover:bg-card-bg disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FolderOpen className="size-3.5" aria-hidden="true" /> انتخاب پوشه مدل
          </button>
        </div>
      </div>

      <p className="text-xs leading-5 text-text-muted">
        فایل ZIP یا پوشه مدل Vosk (مانند{" "}
        <span className="font-mono text-[11px]" dir="ltr">
          vosk-model-small-fa-0.42.zip
        </span>
        ) را از حافظه گوشی معرفی کن تا به‌عنوان مدل هوش مصنوعی شنیداری آفلاین روی دستگاه استفاده شود.
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-color bg-card-bg px-3 py-2.5">
        <div className="min-w-0">
          <p className="text-[11px] text-text-muted">موتور فعال هوش مصنوعی شنیداری</p>
          <p className="mt-0.5 truncate text-xs font-semibold text-text-primary">
            {activeModel ? activeModel.name : "سرویس پیش‌فرض اندروید"}
          </p>
        </div>
        <span
          className={
            activeModel
              ? "shrink-0 rounded-md bg-accent3/10 px-2 py-0.5 text-[10px] font-medium text-accent3"
              : "shrink-0 rounded-md border border-border-color px-2 py-0.5 text-[10px] text-text-muted"
          }
        >
          {activeModel
            ? formatActiveEngineBadge(activeModel.language, state.engineStatus)
            : "سیستمی"}
        </span>
      </div>

      {busyMode === "import" && (
        <p className="rounded-xl border border-border-color bg-card-bg px-3 py-2.5 text-xs text-text-secondary">
          در حال استخراج و اعتبارسنجی مدل Vosk… لطفاً چند لحظه صبر کنید.
        </p>
      )}

      {loading ? (
        <p className="rounded-xl bg-card-bg px-3 py-3 text-xs text-text-muted">
          در حال خواندن مدل‌ها…
        </p>
      ) : state.models.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border-color px-3 py-4 text-center">
          <p className="text-xs font-medium text-text-secondary">هنوز مدل شنیداری معرفی نشده است</p>
          <p className="mt-1 text-[11px] leading-5 text-text-muted">
            فایل <span dir="ltr">vosk-model-small-fa-0.42.zip</span> یا پوشه استخراج‌شده آن را روی
            گوشی بریز و از دکمه‌های بالا معرفی کن.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {state.models.map((model) => {
            const active = model.id === state.activeModelId;

            return (
              <div
                key={model.id}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-border-color px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-xs font-semibold text-text-primary">
                      {model.name}
                    </span>
                    {active && (
                      <span className="rounded-md bg-accent3/10 px-1.5 py-0.5 text-[10px] font-medium text-accent3">
                        مدل شنیداری فعال
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[10px] text-text-muted" dir="ltr">
                    {formatModelLanguage(model.language)} · {formatModelSize(model.sizeBytes)}
                  </p>
                </div>
                {!active && (
                  <button
                    type="button"
                    onClick={() => void handleActivate(model)}
                    disabled={busy || isListening}
                    className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border-color px-2.5 text-[11px] font-medium text-text-primary transition-colors hover:bg-card-bg disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Check className="size-3.5" aria-hidden="true" />
                    انتخاب به‌عنوان مدل شنیداری
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleDelete(model)}
                  disabled={busy || isListening}
                  aria-label={`حذف مدل ${model.name}`}
                  className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg border border-border-color text-text-muted transition-colors hover:bg-card-bg hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {activeModel && (
        <button
          type="button"
          onClick={() => void handleActivate(null)}
          disabled={busy || isListening}
          className="w-full min-h-11 cursor-pointer rounded-xl border border-border-color px-3 py-2 text-xs text-text-secondary transition-colors hover:bg-card-bg disabled:cursor-not-allowed disabled:opacity-50"
        >
          استفاده از سرویس پیش‌فرض اندروید
        </button>
      )}

      <AlwaysOnVoiceCard hasActiveModel={Boolean(activeModel)} />
    </section>
  );
}
