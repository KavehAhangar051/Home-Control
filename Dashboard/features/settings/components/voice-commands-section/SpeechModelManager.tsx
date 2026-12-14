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
  const [importEngine, setImportEngine] = useState<AndroidSpeechEngine | null>(null);
  const [modelsOpen, setModelsOpen] = useState<boolean | null>(null);
  const [vadOpen, setVadOpen] = useState(false);
  const [voskError, setVoskError] = useState(false);
  const [loading, setLoading] = useState(true);

  const [busyMode, setBusyMode] = useState<"idle" | "import" | "silero" | "update">("idle");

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
  const current = usingSherpa ? selectedSherpa : activeModel;
  const loadingModels = loading || (!sherpa && !sherpaError);
  const stranded = sherpa && needsSherpaEngineSwitch(sherpa, Boolean(activeModel));
  const showModels = modelsOpen ?? (!loadingModels && !ready);
  const modelBusy = busy || isListening || loadingModels;
  const models = [...(sherpa?.models ?? []), ...state.models];

  const importingSherpa =
    (importEngine ?? (sherpa?.supportsRecognition ? "sherpa" : "vosk")) === "sherpa";

  // Explicit activation is different from restoring preferences: the chosen model wins
  // even when the other engine already has a usable model. Keep each native result
  // visible so a failed engine switch leaves the imported model available for retry.
  const activateSherpa = async (next: AndroidSherpaModelsState) => {
    setSherpa(next);

    if (!next.supportsRecognition || !next.models.some((model) => model.active)) {
      throw new Error("مدل آمادهٔ استفاده نیست. نسخهٔ برنامه و فایل مدل را بررسی کنید.");
    }

    if (next.activeEngine !== "sherpa") setSherpa(await setAndroidSpeechEngine("sherpa"));
  };

  const activateVosk = async (id: string, selectedId = state.activeModelId) => {
    if (id !== selectedId) {
      await setAndroidActiveSpeechModel(id);
      await refresh();
    }

    if (usingSherpa) setSherpa(await setAndroidSpeechEngine("vosk"));
  };

  const changeModel = async (
    operation: () => Promise<void>,
    mode: "import" | "update" = "update",
  ) => {
    if (modelBusy) return;
    setBusyMode(mode);

    try {
      await operation();
    } catch (error) {
      showToast(
        formatSpeechModelErrorMessage(
          error instanceof Error ? error.message : "",
          "تغییر مدل گفتار ناموفق بود.",
        ),
        "error",
      );
    } finally {
      setBusyMode("idle");
    }
  };

  const importModel = (source: "zip" | "folder") =>
    changeModel(async () => {
      if (importingSherpa) {
        const pick = source === "zip" ? pickAndroidSherpaModel : pickAndroidSherpaModelFolder;
        const next = await pick({ activate: true });

        if (!next) return;
        await activateSherpa(next);
      } else {
        const pick = source === "zip" ? pickAndroidSpeechModel : pickAndroidSpeechModelFolder;
        const result = await pick({ activate: true });

        if (result.cancelled) return;
        const next = await refresh();
        const id = result.id || next.activeModelId;

        if (!id) throw new Error("مدل نصب شد. برای استفاده، آن را فعال کنید.");
        await activateVosk(id, next.activeModelId);
      }

      showToast("مدل جدید نصب و فعال شد.", "success");
    }, "import");

  const returnToManual = () =>
    changeModel(async () => {
      // Android manual speech is the Vosk fallback with no selected Vosk model.
      if (usingSherpa) setSherpa(await setAndroidSpeechEngine("vosk"));
      await setAndroidActiveSpeechModel(null);
      await refresh();
    });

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

  const removeModel = async (
    model: AndroidSpeechModel | AndroidSherpaModelsState["models"][number],
  ) => {
    if (modelBusy) return;
    setBusyMode("update");

    try {
      if ("kind" in model) setSherpa(await deleteAndroidSherpaModel(model.id));
      else setState(await deleteAndroidSpeechModel(model.id));
    } finally {
      setBusyMode("idle");
    }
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
            ) : stranded ? (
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
              "گفتار دستی اندروید · برای شنیدن در پس‌زمینه یک مدل فعال کنید."
            )
          }
          icon={Mic}
          open={showModels}
          onToggle={() => setModelsOpen(!showModels)}
        >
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
          {sherpa && !sherpa.supportsRecognition && (
            <p role="status" className="text-xs leading-5 text-text-secondary">
              برای استفاده از <bdi dir="ltr">Sherpa-ONNX</bdi> نسخهٔ جدید برنامهٔ اندروید را نصب کنید.
            </p>
          )}
          {models.map((model) => {
            const selected = "kind" in model ? model.active : activeModel?.id === model.id;
            const isSherpa = "kind" in model;
            const inUse = selected && usingSherpa === isSherpa;
            const engineLabel = isSherpa ? "Sherpa-ONNX" : "Vosk";

            const kind =
              "kind" in model
                ? model.kind === "nemo_ctc"
                  ? "CTC"
                  : "RNNT"
                : formatModelLanguage(model.language);

            return (
              <div
                key={`${engineLabel}:${model.id}`}
                className="flex min-w-0 flex-wrap items-center gap-2 border-t border-border-color pt-3"
              >
                <div className="min-w-0 flex-1 basis-36 space-y-1">
                  <bdi className="wrap-anywhere text-sm font-semibold text-text-primary">
                    {model.name}
                  </bdi>
                  <p className="text-xs leading-5 text-text-secondary">
                    <bdi dir="ltr">{engineLabel}</bdi> · <bdi>{kind}</bdi> ·{" "}
                    {formatModelSize(model.sizeBytes)}
                    {inUse && <span className="ms-2 font-semibold text-accent3">فعال</span>}
                    {selected && !isSherpa && usingSherpa && <span className="ms-2">پشتیبان</span>}
                  </p>
                </div>
                <div className="flex max-w-full flex-wrap items-center gap-2">
                  {!inUse && (!isSherpa || sherpa?.supportsRecognition) && (
                    <button
                      type="button"
                      className={`${secondaryAction} w-auto`}
                      disabled={modelBusy}
                      aria-label={`فعال‌سازی ${model.name} با ${engineLabel}`}
                      onClick={() =>
                        void changeModel(async () => {
                          if (isSherpa)
                            await activateSherpa(await setAndroidActiveSherpaModel(model.id));
                          else await activateVosk(model.id);
                        })
                      }
                    >
                      <PlatformIcon icon={Check} />
                      فعال‌سازی
                    </button>
                  )}
                  {selected && !isSherpa && usingSherpa && (
                    <button
                      type="button"
                      disabled={modelBusy}
                      className={secondaryAction}
                      onClick={() =>
                        void changeModel(async () => {
                          await setAndroidActiveSpeechModel(null);
                          await refresh();
                        })
                      }
                    >
                      لغو پشتیبان
                    </button>
                  )}
                  <DeleteButton
                    label={`حذف مدل ${model.name}`}
                    disabled={modelBusy}
                    onConfirm={() => removeModel(model)}
                    onError={() => showToast("حذف مدل گفتار ناموفق بود.", "error")}
                  />
                </div>
              </div>
            );
          })}
          {ready && (
            <div className="space-y-1.5">
              <button
                type="button"
                className={secondaryAction}
                disabled={modelBusy}
                onClick={() => void returnToManual()}
              >
                بازگشت به گفتار دستی اندروید
              </button>
              <p className="text-xs leading-5 text-text-secondary">
                شنیدن در پس‌زمینه متوقف می‌شود. مدل‌های نصب‌شده حذف نمی‌شوند.
              </p>
            </div>
          )}
          <div className="min-w-0 space-y-2 border-t border-border-color pt-3">
            <label
              htmlFor="voice-import-engine"
              className="block text-sm font-semibold text-text-primary"
            >
              نصب و فعال‌سازی مدل جدید
            </label>
            <Select
              id="voice-import-engine"
              disabled={modelBusy || !sherpa?.supportsRecognition}
              className="min-h-11 w-full min-w-0"
              value={importingSherpa ? "sherpa" : "vosk"}
              onChange={(event) =>
                setImportEngine(event.target.value === "sherpa" ? "sherpa" : "vosk")
              }
            >
              <option value="sherpa" disabled={!sherpa?.supportsRecognition}>
                Sherpa-ONNX (Shenava)
              </option>
              <option value="vosk">Vosk</option>
            </Select>
            <p className="text-xs leading-5 text-text-secondary">
              {importingSherpa ? (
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
                disabled={modelBusy || (importingSherpa && !sherpa?.supportsRecognition)}
                className={models.length ? secondaryAction : primaryAction}
                onClick={() => void importModel("zip")}
              >
                <PlatformIcon icon={Download} /> نصب از فایل <bdi dir="ltr">ZIP</bdi>
              </button>
              <button
                type="button"
                disabled={modelBusy || (importingSherpa && !sherpa?.supportsRecognition)}
                className={secondaryAction}
                onClick={() => void importModel("folder")}
              >
                <PlatformIcon icon={HardDrive} /> نصب از پوشه
              </button>
            </div>
            {busyMode === "import" && (
              <p role="status" className="text-xs text-text-secondary">
                در حال بررسی مدل…
              </p>
            )}
          </div>
        </VoiceDisclosure>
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
