"use client";

import { useCallback, useEffect, useState } from "react";
import { DeleteButton } from "@/components/ui/delete-button";
import { Check, Waves } from "@/components/ui/hugeicons-groups/controls";
import { Download, HardDrive } from "@/components/ui/hugeicons-groups/media";
import { Mic } from "@/components/ui/hugeicons-groups/shell";
import { Select } from "@/components/ui/select";
import { useIoTStore } from "@/features/iot";
import {
  AndroidRuntimePermissions,
  type AndroidSherpaModelsState,
  type AndroidSileroVadState,
  type AndroidSpeechEngine,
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
  needsSherpaEngineSwitch,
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
import { PlatformIcon, primaryAction, secondaryAction } from "../PlatformSettingsUI";
import { AlwaysOnVoiceCard } from "./AlwaysOnVoiceCard";
import { VoiceDisclosure } from "./VoiceDisclosure";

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
  const [library, setLibrary] = useState<AndroidSpeechEngine | null>(null);
  const [modelsOpen, setModelsOpen] = useState<boolean | null>(null);
  const [vadOpen, setVadOpen] = useState(false);
  const [voskError, setVoskError] = useState(false);
  const [loading, setLoading] = useState(true);

  const [busyMode, setBusyMode] = useState<"idle" | "import" | "sherpa" | "silero" | "update">(
    "idle",
  );

  const isAndroid = isAndroidNativeRuntime();
  const busy = busyMode !== "idle";

  const refresh = useCallback(async () => {
    const nextState = await getAndroidSpeechModels();

    setState(nextState);
    setVoskError(false);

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
        if (active) setVoskError(true);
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
  }, [isAndroid]);

  if (!isAndroid) return null;

  const activeModel = state.models.find((model) => model.id === state.activeModelId) ?? null;

  const selectedSherpa = sherpa?.models.find((model) => model.active);

  const usingSherpa = Boolean(
    sherpa?.supportsRecognition && sherpa.activeEngine === "sherpa" && selectedSherpa,
  );

  const ready = hasAndroidLocalSpeechModel(Boolean(activeModel), sherpa);
  const engine = usingSherpa ? "sherpa" : "vosk";
  const current = usingSherpa ? selectedSherpa : activeModel;
  const loadingModels = loading || (!sherpa && !sherpaError);
  const canSwitch = Boolean(sherpa?.supportsRecognition && selectedSherpa);
  const showModels = modelsOpen ?? (!loadingModels && !ready && !canSwitch);

  const showSherpa =
    Boolean(sherpa) &&
    (library ?? (activeModel || !sherpa?.supportsRecognition ? engine : "sherpa")) === "sherpa";

  const modelBusy = busy || isListening || loadingModels;
  const models = showSherpa ? (sherpa?.models ?? []) : state.models;

  const updateSherpa = async (
    action: () => Promise<AndroidSherpaModelsState | null>,
    activating = false,
  ) => {
    if (modelBusy) return;
    setBusyMode("sherpa");

    try {
      const next = await action();

      if (!next) return;
      setSherpa(next);

      if (activating && !voskError && needsSherpaEngineSwitch(next, Boolean(activeModel))) {
        setSherpa(await setAndroidSpeechEngine("sherpa"));
      }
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
    const activate = !selectedSherpa;
    void updateSherpa(() => pick({ activate }), activate).catch(reportSherpaError);
  };

  const handleSileroImport = async () => {
    if (busy) return;
    setBusyMode("silero");

    try {
      const result = await pickAndroidSileroVadModel();

      if (!result) return;
      setSilero(result);
      showToast("فیلتر تشخیص صدای انسان نصب شد.", "success");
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

    const shouldAutoActivate = !activeModel;

    try {
      const result =
        source === "zip"
          ? await pickAndroidSpeechModel({ activate: shouldAutoActivate })
          : await pickAndroidSpeechModelFolder({ activate: shouldAutoActivate });

      if (!result.cancelled) {
        const nextState = await refresh();

        if (shouldAutoActivate && result.id && nextState.activeModelId !== result.id) {
          await setAndroidActiveSpeechModel(result.id);
          await refresh();
        }

        showToast("مدل Vosk نصب شد.", "success");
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
        model ? `مدل «${model.name}» برای Vosk انتخاب شد.` : "انتخاب مدل Vosk لغو شد.",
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
    } finally {
      setBusyMode("idle");
    }
  };

  const importModel = (source: "zip" | "folder") => {
    if (showSherpa) importSherpa(source);
    else void handleImport(source);
  };

  return (
    <section
      aria-label="تنظیمات صوتی"
      className="min-w-0 divide-y divide-border-color rounded-2xl border border-border-color bg-card-bg-solid text-start"
    >
      <div className="min-w-0">
        <VoiceDisclosure
          title={
            <>
              تبدیل گفتار به متن{" "}
              {current && (
                <bdi
                  dir="ltr"
                  className="ms-1 rounded-md bg-accent3/10 px-2 py-1 text-xs text-accent3"
                >
                  {usingSherpa ? "Sherpa-ONNX" : "Vosk"}
                </bdi>
              )}
            </>
          }
          detail={
            loadingModels ? (
              "در حال بررسی مدل‌ها…"
            ) : current ? (
              <>
                <bdi>{current.name}</bdi>
                {!usingSherpa && activeModel && (
                  <> · {formatActiveEngineBadge(activeModel.language, state.engineStatus)}</>
                )}
              </>
            ) : canSwitch ? (
              <>
                گفتار دستی اندروید · مدل «<bdi>{selectedSherpa?.name}</bdi>» آمادهٔ انتخاب است.
              </>
            ) : silero?.installed ? (
              <>
                <bdi dir="ltr">Silero VAD</bdi> فقط صدای انسان را تشخیص می‌دهد. برای تبدیل گفتار به
                متن، مدل <bdi dir="ltr">Sherpa-ONNX</bdi> یا <bdi dir="ltr">Vosk</bdi> را انتخاب
                کنید.
              </>
            ) : (
              "برای شنیدن در پس‌زمینه، یک مدل محلی انتخاب کنید."
            )
          }
          icon={Mic}
          open={showModels}
          onToggle={() => setModelsOpen(!showModels)}
        >
          {sherpa && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-text-secondary">مدیریت مدل‌های هر موتور</p>
              <fieldset
                aria-label="فهرست مدل‌ها"
                className="grid grid-cols-2 gap-1 rounded-xl bg-bg-primary p-1"
              >
                {(["sherpa", "vosk"] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={showSherpa === (kind === "sherpa")}
                    disabled={busy}
                    onClick={() => setLibrary(kind)}
                    className="min-h-11 min-w-0 cursor-pointer rounded-lg px-1 text-xs font-semibold text-text-secondary aria-pressed:bg-card-bg-solid aria-pressed:text-accent3 aria-pressed:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                  >
                    <bdi dir="ltr">{kind === "sherpa" ? "Sherpa-ONNX" : "Vosk"}</bdi>
                  </button>
                ))}
              </fieldset>
            </div>
          )}
          {isListening && (
            <p role="status" className="text-xs text-text-secondary">
              برای تغییر مدل، ضبط دستی را متوقف کنید.
            </p>
          )}
          {sherpaError && (
            <p role="status" className="text-xs leading-5 text-text-secondary">
              <bdi dir="ltr">Sherpa-ONNX</bdi>: {sherpaError}
            </p>
          )}
          {voskError && (
            <p role="alert" className="text-xs text-destructive">
              فهرست مدل‌های <bdi dir="ltr">Vosk</bdi> در دسترس نیست.
            </p>
          )}
          {showSherpa && !sherpa?.supportsRecognition && (
            <p role="status" className="text-xs leading-5 text-text-secondary">
              برای استفاده از <bdi dir="ltr">Sherpa-ONNX</bdi> نسخهٔ جدید برنامهٔ اندروید را نصب کنید.
            </p>
          )}
          <p className="text-xs leading-5 text-text-secondary">
            {showSherpa ? (
              <>
                برای فارسی، فایل یا پوشهٔ مدل <bdi dir="ltr">Shenava</bdi> را وارد کنید. نیازی به{" "}
                <bdi dir="ltr">Vosk</bdi> نیست.
              </>
            ) : (
              <>
                برای تشخیص تدریجی گفتار، مدل سبک <bdi dir="ltr">Vosk</bdi> را وارد کنید.
              </>
            )}
          </p>
          <div className="grid min-w-0 gap-2 @md/settings-card:grid-cols-2">
            <button
              type="button"
              disabled={modelBusy}
              className={models.length ? secondaryAction : primaryAction}
              onClick={() => importModel("zip")}
            >
              <PlatformIcon icon={Download} /> افزودن فایل <bdi dir="ltr">ZIP</bdi>
            </button>
            <button
              type="button"
              disabled={modelBusy}
              className={secondaryAction}
              onClick={() => importModel("folder")}
            >
              <PlatformIcon icon={HardDrive} /> انتخاب پوشهٔ مدل
            </button>
          </div>
          {(busyMode === "sherpa" || busyMode === "import") && (
            <p role="status" className="text-xs text-text-secondary">
              در حال بررسی مدل…
            </p>
          )}
          {models.map((model) => {
            const selected = "kind" in model ? model.active : activeModel?.id === model.id;
            const inUse = selected && usingSherpa === showSherpa;

            const kind =
              "kind" in model
                ? model.kind === "nemo_ctc"
                  ? "CTC"
                  : "RNNT"
                : formatModelLanguage(model.language);

            return (
              <div
                key={model.id}
                className="flex min-w-0 flex-wrap items-center gap-2 border-t border-border-color pt-3"
              >
                <div className="min-w-0 flex-1 basis-36 space-y-1">
                  <bdi className="wrap-anywhere text-sm font-semibold text-text-primary">
                    {model.name}
                  </bdi>
                  <p className="text-xs leading-5 text-text-secondary">
                    <bdi>{kind}</bdi> · {formatModelSize(model.sizeBytes)}
                    {selected && (
                      <span className={inUse ? "ms-2 font-semibold text-accent3" : "ms-2"}>
                        {inUse ? "در حال استفاده" : "منتخب این موتور"}
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex max-w-full flex-wrap items-center gap-2">
                  {!selected && (
                    <button
                      type="button"
                      className={`${secondaryAction} w-auto`}
                      disabled={modelBusy}
                      aria-label={`انتخاب مدل ${model.name}`}
                      onClick={() => {
                        if ("kind" in model)
                          void updateSherpa(
                            () => setAndroidActiveSherpaModel(model.id),
                            true,
                          ).catch(reportSherpaError);
                        else void handleActivate(model);
                      }}
                    >
                      <PlatformIcon icon={Check} />
                      انتخاب مدل
                    </button>
                  )}
                  <DeleteButton
                    label={`حذف مدل ${model.name}`}
                    disabled={modelBusy}
                    onConfirm={() =>
                      "kind" in model
                        ? updateSherpa(() => deleteAndroidSherpaModel(model.id))
                        : handleDelete(model)
                    }
                    onError={() => showToast("حذف مدل گفتار ناموفق بود.", "error")}
                  />
                </div>
              </div>
            );
          })}
          {!showSherpa && activeModel && (
            <button
              type="button"
              className={secondaryAction}
              disabled={modelBusy}
              onClick={() => void handleActivate(null)}
            >
              {usingSherpa ? "لغو انتخاب مدل Vosk" : "بازگشت به گفتار دستی اندروید"}
            </button>
          )}
        </VoiceDisclosure>
        {canSwitch && !loadingModels && (
          <div className="grid min-w-0 items-center gap-2 px-3 pb-3 @xl/settings-card:grid-cols-[auto_minmax(0,1fr)]">
            {!ready ? (
              <button
                type="button"
                disabled={modelBusy}
                className={primaryAction}
                onClick={() =>
                  void updateSherpa(() => setAndroidSpeechEngine("sherpa")).catch(reportSherpaError)
                }
              >
                استفاده از <bdi dir="ltr">Sherpa-ONNX</bdi>
              </button>
            ) : (
              <>
                <label
                  htmlFor="offline-speech-engine"
                  className="text-xs font-medium text-text-secondary"
                >
                  موتور فعال
                </label>
                <Select
                  id="offline-speech-engine"
                  className="min-h-11 w-full min-w-0"
                  disabled={modelBusy}
                  value={engine}
                  onChange={(event) => {
                    const next = event.target.value;

                    if (next === "sherpa" || next === "vosk")
                      void updateSherpa(() => setAndroidSpeechEngine(next)).catch(
                        reportSherpaError,
                      );
                  }}
                >
                  <option value="sherpa">Sherpa-ONNX (فارسی)</option>
                  <option value="vosk">{activeModel ? "Vosk (سبک)" : "اندروید (فقط دستی)"}</option>
                </Select>
              </>
            )}
          </div>
        )}
      </div>
      <AlwaysOnVoiceCard hasActiveModel={ready} usingSherpa={usingSherpa} />
      <VoiceDisclosure
        title="تشخیص صدای انسان · اختیاری"
        icon={Waves}
        open={vadOpen}
        onToggle={() => setVadOpen(!vadOpen)}
        detail={
          busyMode === "silero" ? (
            "در حال بررسی فایل…"
          ) : !silero ? (
            sileroError || "در حال بررسی…"
          ) : silero.installed ? (
            <>
              <bdi dir="ltr">Silero VAD {silero.version}</bdi> ·{" "}
              {silero.source === "user" ? "از حافظهٔ گوشی" : "داخلی برنامه"} ·{" "}
              {formatModelSize(silero.sizeBytes)}
            </>
          ) : (
            <>
              فیلتر پیش‌فرض · بدون <bdi dir="ltr">Silero</bdi>
            </>
          )
        }
      >
        <p className="text-xs leading-5 text-text-secondary">
          <bdi dir="ltr">Silero VAD</bdi> گفتار را از سکوت جدا می‌کند و جای مدل تبدیل گفتار به متن را
          نمی‌گیرد.
          {silero?.recommendedVersion && silero.version !== silero.recommendedVersion && (
            <>
              {" "}
              نسخهٔ پیشنهادی: <bdi dir="ltr">{silero.recommendedVersion}</bdi>
            </>
          )}
        </p>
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
                label="حذف مدل تشخیص صدای انسان"
                disabled={busy}
                onConfirm={handleSileroDelete}
                onError={() => showToast("حذف مدل ناموفق بود.", "error")}
              />
            )}
          </div>
        )}
      </VoiceDisclosure>
    </section>
  );
}
