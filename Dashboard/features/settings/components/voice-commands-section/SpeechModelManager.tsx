"use client";

import { useCallback, useEffect, useState } from "react";
import { DeleteButton } from "@/components/ui/delete-button";
import { Check } from "@/components/ui/hugeicons-groups/controls";
import { Download, HardDrive } from "@/components/ui/hugeicons-groups/media";
import { Mic, Trash2 } from "@/components/ui/hugeicons-groups/shell";
import { Select } from "@/components/ui/select";
import { useIoTStore } from "@/features/iot";
import {
  AndroidRuntimePermissions,
  type AndroidSherpaModelsState,
  type AndroidSileroVadState,
  type AndroidSpeechEngineStatus,
  type AndroidSpeechModel,
  type AndroidSpeechModelsState,
  deleteAndroidSherpaModel,
  deleteAndroidSileroVadModel,
  deleteAndroidSpeechModel,
  getAndroidSherpaModelsState,
  getAndroidSileroVadState,
  getAndroidSpeechModels,
  hasAndroidLocalSpeechModel,
  isAndroidNativeRuntime,
  pickAndroidSherpaModel,
  pickAndroidSherpaModelFolder,
  pickAndroidSileroVadModel,
  pickAndroidSpeechModel,
  pickAndroidSpeechModelFolder,
  setAndroidActiveSherpaModel,
  setAndroidActiveSpeechModel,
  setAndroidSpeechEngine,
  warmupAndroidSpeechModel,
} from "@/lib/capacitor/android-permissions";
import {
  PlatformHeading,
  PlatformIcon,
  primaryAction,
  secondaryAction,
} from "../PlatformSettingsUI";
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
  const [sherpa, setSherpa] = useState<AndroidSherpaModelsState | null>(null);
  const [sherpaError, setSherpaError] = useState("");
  const [silero, setSilero] = useState<AndroidSileroVadState | null>(null);
  const [sileroError, setSileroError] = useState("");
  const [loading, setLoading] = useState(true);

  const [busyMode, setBusyMode] = useState<"idle" | "import" | "sherpa" | "silero" | "update">(
    "idle",
  );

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

    void getAndroidSherpaModelsState()
      .then((result) => {
        if (active) setSherpa(result);
      })
      .catch((error) => {
        if (active)
          setSherpaError(
            formatSpeechModelErrorMessage(
              error instanceof Error ? error.message : "",
              "خواندن فهرست مدل‌های فارسی ناموفق بود.",
            ),
          );
      });

    // Older APKs can still manage Vosk even when the OTA exposes newer Silero controls.
    void getAndroidSileroVadState()
      .then((result) => {
        if (active) setSilero(result);
      })
      .catch((error) => {
        if (active)
          setSileroError(
            formatSpeechModelErrorMessage(
              error instanceof Error ? error.message : "",
              "بررسی مدل تشخیص گفتار عصبی ناموفق بود.",
            ),
          );
      });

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

  const hasSherpaModel = sherpa?.models.some((model) => model.active) ?? false;
  const sherpaBusy = busy || isListening;

  const updateSherpa = async (action: () => Promise<AndroidSherpaModelsState | null>) => {
    if (sherpaBusy) return;
    setBusyMode("sherpa");

    try {
      const next = await action();

      if (next) setSherpa(next);
    } finally {
      setBusyMode("idle");
    }
  };

  const reportSherpaError = (error: Error) => {
    showToast(
      formatSpeechModelErrorMessage(error.message, "تغییر تنظیمات مدل فارسی ناموفق بود."),
      "error",
    );
  };

  const importSherpa = (source: "zip" | "folder") => {
    const pick = source === "zip" ? pickAndroidSherpaModel : pickAndroidSherpaModelFolder;
    void updateSherpa(() => pick({ activate: !hasSherpaModel })).catch(reportSherpaError);
  };

  const handleSileroImport = async () => {
    if (busy) return;
    setBusyMode("silero");

    try {
      const result = await pickAndroidSileroVadModel();

      if (!result) return;
      setSilero(result);
      showToast("مدل تشخیص گفتار عصبی نصب شد.", "success");
    } catch (error) {
      showToast(
        formatSpeechModelErrorMessage(
          error instanceof Error ? error.message : "",
          "نصب مدل تشخیص گفتار عصبی ناموفق بود.",
        ),
        "error",
      );
    } finally {
      setBusyMode("idle");
    }
  };

  const handleSileroDelete = async () => {
    if (busy || silero?.source !== "user") return;
    setBusyMode("update");

    try {
      setSilero(await deleteAndroidSileroVadModel());
      showToast("نسخهٔ واردشده از حافظهٔ برنامه حذف شد.", "success");
    } finally {
      setBusyMode("idle");
    }
  };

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
    <section className="min-w-0 space-y-3 border-t border-border-color pt-fluid-md text-start">
      <PlatformHeading as="h3" icon={Mic}>
        مدل صوتی آفلاین
      </PlatformHeading>
      {sherpa ? (
        <div className="grid min-w-0 gap-2">
          <label
            htmlFor="offline-speech-engine"
            className="text-sm font-semibold text-text-primary"
          >
            موتور تشخیص گفتار فعال
          </label>
          <Select
            id="offline-speech-engine"
            className="min-h-11 w-full min-w-0"
            value={sherpa.activeEngine}
            disabled={sherpaBusy}
            onChange={(event) => {
              const engine = event.target.value;

              if (engine === "vosk" || engine === "sherpa") {
                void updateSherpa(() => setAndroidSpeechEngine(engine)).catch(reportSherpaError);
              }
            }}
          >
            <option value="vosk">Vosk (سبک و استریمینگ)</option>
            <option value="sherpa" disabled={!hasSherpaModel}>
              Sherpa-ONNX (دقیق · فارسی)
            </option>
          </Select>
          {!hasSherpaModel && (
            <p className="text-xs leading-5 text-text-secondary">
              برای انتخاب <bdi dir="ltr">Sherpa-ONNX</bdi> ابتدا یک مدل آن را فعال کنید.
            </p>
          )}
          {sherpa.activeEngine === "sherpa" && !sherpa.supportsRecognition && (
            <p role="status" className="text-xs leading-5 text-text-secondary">
              انتخاب شما ذخیره شد. شنود همیشگی در این نسخه همچنان از <bdi dir="ltr">Vosk</bdi>{" "}
              استفاده می‌کند.
            </p>
          )}
        </div>
      ) : sherpaError ? (
        <p role="status" className="text-xs leading-5 text-text-secondary">
          {sherpaError}
        </p>
      ) : null}
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-text-secondary">
        <span>
          مدل <bdi dir="ltr">Vosk</bdi>:
        </span>
        <strong className="min-w-0 wrap-anywhere font-semibold text-text-primary">
          {activeModel ? activeModel.name : "سرویس پیش‌فرض اندروید"}
        </strong>
        {activeModel && (
          <span className="min-w-0 wrap-anywhere">
            {formatActiveEngineBadge(activeModel.language, state.engineStatus)}
          </span>
        )}
      </div>
      <div className="grid min-w-0 gap-2 @md/settings-card:grid-cols-2">
        <button
          type="button"
          onClick={() => void handleImport("zip")}
          disabled={busy || isListening}
          className={primaryAction}
        >
          <PlatformIcon icon={Download} />
          افزودن فایل ZIP
        </button>
        <button
          type="button"
          onClick={() => void handleImport("folder")}
          disabled={busy || isListening}
          className={secondaryAction}
        >
          <PlatformIcon icon={HardDrive} />
          انتخاب پوشهٔ مدل
        </button>
      </div>

      {busyMode === "import" && (
        <p role="status" className="text-xs leading-5 text-text-secondary">
          در حال استخراج و بررسی مدل Vosk…
        </p>
      )}

      {loading ? (
        <p role="status" className="text-xs leading-5 text-text-secondary">
          در حال خواندن مدل‌ها…
        </p>
      ) : state.models.length === 0 ? (
        <p className="text-xs leading-5 text-text-secondary">
          هنوز مدل Vosk روی گوشی نصب نشده است.
        </p>
      ) : (
        <div className="min-w-0 space-y-2">
          {state.models.map((model) => {
            const active = model.id === state.activeModelId;

            return (
              <div
                key={model.id}
                className="grid min-w-0 gap-2 border-t border-border-color pt-3 @xl/settings-card:grid-cols-[minmax(0,1fr)_auto] @xl/settings-card:items-center"
              >
                <div className="min-w-0">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="min-w-0 wrap-anywhere text-sm font-semibold leading-5 text-text-primary">
                      {model.name}
                    </span>
                    {active && (
                      <span className="rounded-md bg-accent3/10 px-2 py-1 text-xs font-medium leading-5 text-accent3">
                        مدل فعال
                      </span>
                    )}
                  </div>
                  <p
                    className="mt-1 wrap-anywhere text-xs leading-5 text-text-secondary"
                    dir="auto"
                  >
                    {formatModelLanguage(model.language)} · {formatModelSize(model.sizeBytes)}
                  </p>
                </div>
                <div className="grid min-w-0 gap-2 @xl/settings-card:flex">
                  {!active && (
                    <button
                      type="button"
                      onClick={() => void handleActivate(model)}
                      disabled={busy || isListening}
                      className={`${secondaryAction} @xl/settings-card:w-auto`}
                    >
                      <PlatformIcon icon={Check} />
                      <span className="min-w-0 break-words">فعال‌کردن مدل</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDelete(model)}
                    disabled={busy || isListening}
                    aria-label={`حذف مدل ${model.name}`}
                    className={`${secondaryAction} @xl/settings-card:w-auto`}
                  >
                    <PlatformIcon icon={Trash2} className="text-destructive" />
                    حذف مدل
                  </button>
                </div>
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
          className="min-h-11 w-full min-w-0 cursor-pointer rounded-xl border border-border-color px-3 py-2 text-xs leading-5 text-text-secondary transition-colors hover:bg-card-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:cursor-not-allowed disabled:opacity-50"
        >
          بازگشت به موتور اندروید
        </button>
      )}

      {sherpa && (
        <div className="min-w-0 space-y-3 border-t border-border-color pt-3">
          <p className="text-sm font-semibold text-text-primary">
            مدل‌های <bdi dir="ltr">Sherpa-ONNX</bdi> (مانند <bdi dir="ltr">Shenava</bdi>)
          </p>
          <div className="grid min-w-0 gap-2 @md/settings-card:grid-cols-2">
            <button
              type="button"
              disabled={sherpaBusy}
              className={primaryAction}
              onClick={() => importSherpa("zip")}
              aria-label="افزودن فایل ZIP مدل Sherpa-ONNX"
            >
              <PlatformIcon icon={Download} /> افزودن فایل <bdi dir="ltr">ZIP</bdi>
            </button>
            <button
              type="button"
              disabled={sherpaBusy}
              className={secondaryAction}
              onClick={() => importSherpa("folder")}
              aria-label="انتخاب پوشهٔ مدل Sherpa-ONNX"
            >
              <PlatformIcon icon={HardDrive} /> انتخاب پوشهٔ مدل
            </button>
          </div>
          {busyMode === "sherpa" && (
            <p role="status" className="text-xs text-text-secondary">
              در حال بررسی مدل…
            </p>
          )}
          {sherpa.models.map((model) => (
            <div
              key={model.id}
              className="grid min-w-0 gap-2 border-t border-border-color pt-3 @xl/settings-card:grid-cols-[minmax(0,1fr)_auto] @xl/settings-card:items-center"
            >
              <div className="min-w-0">
                <bdi className="wrap-anywhere text-sm font-semibold text-text-primary">
                  {model.name}
                </bdi>
                <p className="mt-1 text-xs leading-5 text-text-secondary">
                  <bdi dir="ltr">
                    {model.kind === "nemo_ctc" ? "CTC" : "RNNT"} ·{" "}
                    {formatModelSize(model.sizeBytes)}
                  </bdi>
                  {model.active && (
                    <span className="ms-2 font-semibold text-accent3">مدل فعال</span>
                  )}
                </p>
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {!model.active && (
                  <button
                    type="button"
                    className={`${secondaryAction} flex-1`}
                    disabled={sherpaBusy}
                    aria-label={`فعال‌کردن مدل ${model.name}`}
                    onClick={() =>
                      void updateSherpa(() => setAndroidActiveSherpaModel(model.id)).catch(
                        reportSherpaError,
                      )
                    }
                  >
                    <PlatformIcon icon={Check} /> فعال‌کردن مدل
                  </button>
                )}
                <DeleteButton
                  label={`حذف مدل ${model.name}`}
                  disabled={sherpaBusy}
                  onConfirm={() => updateSherpa(() => deleteAndroidSherpaModel(model.id))}
                  onError={reportSherpaError}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid min-w-0 gap-2 border-t border-border-color pt-3 @xl/settings-card:grid-cols-[minmax(0,1fr)_auto] @xl/settings-card:items-center">
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-5 text-text-primary">
            تشخیص گفتار عصبی (<bdi dir="ltr">Silero VAD</bdi>)
            {silero?.version && (
              <bdi dir="ltr" className="ms-2 text-xs text-text-secondary">
                {silero.version}
              </bdi>
            )}
          </p>
          <p role="status" className="mt-1 text-xs leading-5 text-text-secondary">
            {busyMode === "silero" ? (
              "در حال انتخاب و بررسی فایل…"
            ) : !silero ? (
              sileroError || "در حال بررسی مدل…"
            ) : silero.source === "user" ? (
              "فعال از حافظهٔ گوشی"
            ) : silero.source === "asset" ? (
              "فعال از فایل داخلی برنامه"
            ) : (
              <>
                نصب‌نشده · استفاده از <bdi dir="ltr">VAD</bdi> ریاضی
              </>
            )}
            {busyMode !== "silero" &&
              silero?.recommendedVersion &&
              silero.version !== silero.recommendedVersion && (
                <>
                  {" "}
                  · نسخهٔ پیشنهادی: <bdi dir="ltr">{silero.recommendedVersion}</bdi>
                </>
              )}
          </p>
        </div>
        {silero && (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSileroImport()}
              className={`${secondaryAction} flex-1 flex-wrap`}
            >
              انتخاب فایل <bdi dir="ltr">silero_vad.onnx</bdi>
            </button>
            {silero.source === "user" && (
              <DeleteButton
                label="حذف مدل تشخیص گفتار عصبی از حافظهٔ برنامه"
                disabled={busy}
                onConfirm={handleSileroDelete}
                onError={() => showToast("حذف مدل تشخیص گفتار عصبی ناموفق بود.", "error")}
              />
            )}
          </div>
        )}
      </div>

      <AlwaysOnVoiceCard
        hasActiveModel={hasAndroidLocalSpeechModel(Boolean(activeModel), sherpa)}
      />
    </section>
  );
}
