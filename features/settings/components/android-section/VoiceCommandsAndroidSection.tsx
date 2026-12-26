"use client";

import { useCallback, useEffect, useState } from "react";
import { DashboardSlider } from "@/components/motion/dashboard-slider";
import { Button } from "@/components/ui/button";
import {
  Activity,
  Check,
  Cpu,
  Info,
  ShieldCheck,
  Square,
  Waves,
} from "@/components/ui/hugeicons-groups/controls";
import { Volume2 } from "@/components/ui/hugeicons-groups/media";
import {
  CheckCircle,
  ChevronDown,
  CloudUpload,
  Lock,
  Mic,
  Play,
  Trash2,
  X,
} from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  setVoiceFeedbackEnabled,
  setVoiceLiveDispatchOptIn,
  useVoiceLivePrefs,
  voiceSafetyReasonLabel,
} from "@/features/iot/public/useTinyAsrLiveBridge";
import {
  clearVoiceAccuracySamples,
  clearVoiceBaseline,
  formatVoiceDiagnosticsText,
  setVoiceDiagnosticsOptIn,
  startVoiceBaseline,
  stopVoiceBaseline,
  summarizeVoiceBaseline,
  useVoiceDiagnostics,
} from "@/features/iot/public/useVoiceDiagnostics";
import { usePreferencesStore } from "@/features/iot";
import {
  ensureAndroidMicrophonePermission,
  invalidateAndroidMicrophonePermission,
} from "@/lib/capacitor/android-permissions";
import {
  cancelTinyAsrPtt,
  deleteTinyAsrModel,
  getTinyAsrSimulationStatus,
  importTinyAsrModelFile,
  importTinyAsrVadFile,
  isAndroidTinyAsrAvailable,
  type RegisteredAsrModelInfo,
  saveTinyAsrWakeWordConfig,
  setActiveTinyAsrModel,
  setTinyAsrComputePreset,
  setTinyAsrKeepAliveOnAppClosed,
  startTinyAsrPtt,
  startTinyAsrSimulation,
  stopTinyAsrPtt,
  stopTinyAsrSimulation,
  subscribeTinyAsrSimulationStatus,
  type TinyAsrSimulationStatus,
} from "@/lib/capacitor/tinyasr-simulation";
import { cn } from "@/lib/utils";
import { PlatformHeading, PlatformIcon, UpdateNotice } from "../PlatformSettingsUI";
import { VoiceCommandList } from "./VoiceCommandList";
import SettingsSwitchRow from "../SettingsSwitchRow";
import { formatPersianNumber } from "@/lib/localeFormat";

type PresetId = "AUTO" | "FASTEST" | "BALANCED" | "LOW_POWER";

const QUICK_WAKE_PHRASES = ["هی خانه", "سلام خانه", "سلام دستیار"];

const PRESET_OPTIONS: Array<{ id: PresetId; label: string; description: string }> = [
  { id: "AUTO", label: "خودکار", description: "بر اساس گوشی تو انتخاب می‌شود" },
  { id: "FASTEST", label: "سریع‌ترین", description: "کمترین تأخیر، مصرف باتری بیشتر" },
  { id: "BALANCED", label: "متعادل", description: "تعادل بین سرعت و مصرف باتری" },
  { id: "LOW_POWER", label: "کم‌مصرف", description: "کمترین مصرف باتری، کمی کندتر" },
];

type StateId =
  | "STOPPED"
  | "STARTING"
  | "STANDBY"
  | "CAPTURING"
  | "FINALIZING"
  | "VALIDATING"
  | "SIMULATED_DISPATCH"
  | "PAUSED"
  | "ERROR";

interface StateMeta {
  label: string;
  badgeClass: string;
  active: boolean;
}

const STATE_META = {
  STOPPED: {
    label: "متوقف",
    badgeClass: "border-border-color bg-bg-main text-text-secondary",
    active: false,
  },
  STARTING: {
    label: "در حال روشن شدن…",
    badgeClass: "border-warning/35 bg-warning-soft text-warning",
    active: true,
  },
  STANDBY: {
    label: "گوش می‌دهد",
    badgeClass: "border-success/35 bg-success-soft text-success",
    active: true,
  },
  CAPTURING: {
    label: "در حال شنیدن…",
    badgeClass: "border-accent3/40 bg-accent3-transparent text-accent3",
    active: true,
  },
  FINALIZING: {
    label: "در حال آماده‌کردن متن…",
    badgeClass: "border-accent3/40 bg-accent3-transparent text-accent3",
    active: true,
  },
  VALIDATING: {
    label: "بررسی فرمان…",
    badgeClass: "border-info/35 bg-info-soft text-info",
    active: true,
  },
  SIMULATED_DISPATCH: {
    label: "ثبت شد (شبیه‌سازی)",
    badgeClass: "border-success/35 bg-success-soft text-success",
    active: true,
  },
  PAUSED: {
    label: "موقتاً متوقف",
    badgeClass: "border-warning/35 bg-warning-soft text-warning",
    active: false,
  },
  ERROR: {
    label: "نیازمند بررسی",
    badgeClass: "border-destructive/35 bg-destructive-soft text-destructive",
    active: false,
  },
} satisfies Record<StateId, StateMeta>;

const FRIENDLY_ERRORS = {
  native_library_missing: "بخش صوتی این نسخهٔ برنامه پیدا نشد. نسخهٔ جدید برنامه را نصب کن.",
  record_audio_permission_denied:
    "اجازهٔ میکروفون داده نشده است. در تنظیمات اندروید، دسترسی میکروفون برنامه را روشن کن.",
  asr_model_not_installed: "هنوز مدل صوتی را انتخاب نکرده‌ای. از بخش «مدل صوتی» فایلش را انتخاب کن.",
  vad_model_not_installed: "فایل تشخیص سکوت را انتخاب نکرده‌ای. از بخش «تشخیص سکوت» انتخابش کن.",
  fgs_start_not_allowed: "اجازهٔ کار در پس‌زمینه داده نشد. برنامه را باز نگه دار و دوباره امتحان کن.",
  native_library_incompatible: "بخش صوتی این نسخه با گوشی سازگار نیست. نسخهٔ جدید برنامه را نصب کن.",
  simulation_start_failed: "روشن‌کردن گوش‌دادن انجام نشد. دوباره امتحان کن.",
  simulation_loop_error: "پردازش صدا با خطا متوقف شد. دوباره امتحان کن.",
  ptt_start_failed: "شروع ضبط انجام نشد. دوباره امتحان کن.",
  ptt_finish_failed: "ثبت ضبط انجام نشد. دوباره امتحان کن.",
  asr_model_format_invalid: "این فایل، مدل صوتی معتبری نیست. فایل درست مدل را انتخاب کن.",
  model_sha256_mismatch: "سلامت فایل تأیید نشد. فایل سالم را دوباره انتخاب کن.",
  model_size_mismatch: "حجم فایل با نسخهٔ اصلی یکی نیست. فایل سالم را دوباره انتخاب کن.",
  model_too_large: "حجم فایل از حد مجاز بیشتر است. فایل کم‌حجم‌تر انتخاب کن.",
  model_import_cancelled: "انتخاب فایل لغو شد.",
  model_path_invalid: "مسیر فایل درست نیست. دوباره فایل را انتخاب کن.",
  empty: "یک عبارت برای بیدارباش بنویس.",
  too_short: "عبارت بیدارباش خیلی کوتاه است. دست‌کم 2 حرف بنویس.",
  too_long: "عبارت بیدارباش خیلی بلند است. حداکثر 64 حرف بنویس.",
  wake_timeout_cancelled: "زمان کافی برای گفتن فرمان نبود؛ لغو شد.",
  early_wake_empty_final: "متنی شنیده نشد و فرمانی ثبت نشد.",
  negation_rejected: "چون جمله منفی بود (مثل «نکن»)، اجرا نشد.",
  question_rejected: "چون جمله پرسشی بود، اجرا نشد.",
  conditional_rejected: "چون جمله شرطی بود، اجرا نشد.",
  narrative_rejected: "چون جمله دربارهٔ گذشته بود، اجرا نشد.",
  cooldown_active: "همین فرمان تازه اجرا شده است. کمی صبر کن و دوباره بگو.",
  ptt_cancelled: "ضبط دستی لغو شد.",
};

function isStateId(value: string): value is StateId {
  return Object.keys(STATE_META).includes(value);
}

function stateMetaFor(state: string): StateMeta {
  return isStateId(state) ? STATE_META[state] : STATE_META.STOPPED;
}

function isFriendlyErrorCode(code: string): code is keyof typeof FRIENDLY_ERRORS {
  return Object.keys(FRIENDLY_ERRORS).includes(code);
}

const MODEL_LABELS: Record<string, string> = {
  "persian-lombalo": "فارسی — پیشنهادی",
  "tinyasr-en-fa-upstream": "انگلیسی و فارسی",
  "shenava-rizeh-v1.6": "فارسی — سبک",
  "custom-tzf": "مدل دلخواه",
};

function modelLabel(model: RegisteredAsrModelInfo): string {
  const known = MODEL_LABELS[model.id];

  if (known) {
    return known;
  }

  return (
    model.displayName
      .replace(/\s*\([^)]*\)\s*/g, " ")
      .replace(/\b(TZF3|TZF2|ONNX|\.tzf|\.onnx)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim() || "مدل صوتی"
  );
}

function readErrorCode(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    // SAFETY: the object is only read through typeof checks on each field below.
    const rec = error as { code?: unknown; message?: unknown };

    if (typeof rec.code === "string" && rec.code.trim().length > 0) {
      return rec.code.trim();
    }

    if (typeof rec.message === "string" && rec.message.trim().length > 0) {
      return rec.message.trim();
    }
  }

  return "unknown_error";
}

function friendlyMessage(code: string): string {
  return isFriendlyErrorCode(code) ? FRIENDLY_ERRORS[code] : `خطا: ${code}`;
}

function formatPercent(value: number): string {
  return `${formatPersianNumber(Math.round(value * 100))}٪`;
}

export function VoiceCommandsAndroidSection() {
  const [status, setStatus] = useState<TinyAsrSimulationStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [wakeEnabled, setWakeEnabled] = useState(true);
  const [wakePhrase, setWakePhrase] = useState("هی خانه");
  const [sensitivity, setSensitivity] = useState(0.65);
  const [showDebug, setShowDebug] = useState(false);
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [shortPhraseWarning, setShortPhraseWarning] = useState(false);
  const [formInitialized, setFormInitialized] = useState(false);
  const [pendingLiveConfirm, setPendingLiveConfirm] = useState(false);
  const voiceLivePrefs = useVoiceLivePrefs();
  const diagnostics = useVoiceDiagnostics();
  const baselineSummary = summarizeVoiceBaseline(diagnostics.baseline);
  const baselineActive = diagnostics.baseline?.active === true;
  const continueWhenAppClosed = usePreferencesStore((s) => s.alwaysOnContinueWhenAppClosed);
  const setVoicePreference = usePreferencesStore((s) => s.setVoicePreference);

  const syncForm = useCallback(
    (next: TinyAsrSimulationStatus) => {
      if (!formInitialized) {
        setWakeEnabled(next.wakeWord.enabled);
        setWakePhrase(next.wakeWord.phrase);
        setSensitivity(next.wakeWord.sensitivity);
        setFormInitialized(true);
      }
    },
    [formInitialized],
  );

  useEffect(() => {
    if (!isAndroidTinyAsrAvailable()) {
      return;
    }

    let disposed = false;
    let unsubscribe: (() => Promise<void>) | null = null;

    void getTinyAsrSimulationStatus()
      .then((initial) => {
        if (!disposed && initial) {
          setStatus(initial);
          syncForm(initial);
        }
      })
      .catch((err) => {
        if (!disposed) {
          setErrorText(friendlyMessage(readErrorCode(err)));
        }
      });

    void subscribeTinyAsrSimulationStatus((next) => {
      if (!disposed) {
        setStatus(next);
      }
    }).then((remove) => {
      if (disposed && remove) {
        void remove();
      } else {
        unsubscribe = remove;
      }
    });

    return () => {
      disposed = true;

      if (unsubscribe) {
        void unsubscribe();
      }
    };
  }, [syncForm]);

  useEffect(() => {
    if (!isAndroidTinyAsrAvailable()) {
      return;
    }

    void setTinyAsrKeepAliveOnAppClosed(continueWhenAppClosed).catch(() => undefined);
  }, [continueWhenAppClosed]);

  if (!isAndroidTinyAsrAvailable()) {
    return null;
  }

  const running = status?.running === true;
  const pttRecording = status?.ptt?.recording === true;
  const lockedBusy = busy || running || pttRecording;
  const modelsReady = Boolean(status?.asrModel.installed && status?.vadModel.installed);
  const enginesLoaded = status?.modelsReady === true;
  const enginesLoading = status?.modelsLoading === true;
  const vadChunksSkipped = status?.vadChunksSkipped ?? 0;
  // A model error recorded before the user picked a model is stale once that model
  // is installed; never keep showing it (the native side clears it too).
  const lastErrorStale =
    (status?.lastErrorCode === "asr_model_not_installed" && status?.asrModel.installed === true) ||
    (status?.lastErrorCode === "vad_model_not_installed" && status?.vadModel.installed === true);
  const showLastError = !running && Boolean(status?.lastErrorCode) && !lastErrorStale;
  const pttErrorStale =
    (status?.ptt?.lastErrorCode === "asr_model_not_installed" &&
      status?.asrModel.installed === true) ||
    (status?.ptt?.lastErrorCode === "vad_model_not_installed" &&
      status?.vadModel.installed === true);
  const showPttError =
    !pttRecording && Boolean(status?.ptt?.lastErrorCode) && !pttErrorStale && !showLastError;
  const currentState = stateMetaFor(status?.state ?? "STOPPED");
  const modelList: RegisteredAsrModelInfo[] = status?.models ?? [];
  const activePreset: PresetId = status?.computeProfile?.preset ?? "AUTO";
  const selectedModel =
    modelList.find((model) => model.id === selectedModelId) ??
    modelList.find((model) => model.active) ??
    modelList[0] ??
    null;

  const runAction = async (
    fn: () => Promise<TinyAsrSimulationStatus | null>,
    okMessage?: string,
  ) => {
    setBusy(true);
    setErrorText(null);
    setNotice(null);

    try {
      const next = await fn();

      if (next) {
        setStatus(next);
      }

      if (okMessage) {
        setNotice(okMessage);
      }
    } catch (err) {
      if (readErrorCode(err) === "model_import_cancelled") {
        return;
      }

      if (readErrorCode(err) === "record_audio_permission_denied") {
        invalidateAndroidMicrophonePermission();
      }

      setErrorText(friendlyMessage(readErrorCode(err)));
    } finally {
      setBusy(false);
    }
  };

  const ensureMicPermission = async (): Promise<boolean> => {
    const result = await ensureAndroidMicrophonePermission();

    if (result !== "granted") {
      setErrorText(FRIENDLY_ERRORS.record_audio_permission_denied);

      return false;
    }

    return true;
  };

  const handleCopyDiagnostics = () => {
    try {
      const clipboard = navigator.clipboard;

      if (!clipboard) {
        return;
      }

      void clipboard
        .writeText(formatVoiceDiagnosticsText(diagnostics))
        .then(() => setNotice("خلاصهٔ اندازه‌گیری کپی شد."))
        .catch(() => undefined);
    } catch {
      // Clipboard is best-effort.
    }
  };

  const handleToggleLiveDispatch = (checked: boolean) => {
    if (checked) {
      setPendingLiveConfirm(true);

      return;
    }

    setVoiceLiveDispatchOptIn(false);
    setPendingLiveConfirm(false);
  };

  const handleToggleAlwaysOn = async () => {
    if (running) {
      await runAction(() => stopTinyAsrSimulation(), "شنود متوقف شد.");

      return;
    }

    if (!(await ensureMicPermission())) {
      return;
    }

    await runAction(() => startTinyAsrSimulation());
  };

  const handleSaveWakeWord = async () => {
    setBusy(true);
    setErrorText(null);
    setNotice(null);

    try {
      const res = await saveTinyAsrWakeWordConfig({
        enabled: wakeEnabled,
        phrase: wakePhrase,
        sensitivity,
      });

      if (res) {
        setStatus(res);
        setShortPhraseWarning(res.shortPhraseWarning);

        if (!res.valid) {
          setErrorText(friendlyMessage(res.validationError));
        } else {
          setNotice("تنظیمات بیدارباش ذخیره شد.");
        }
      }
    } catch (err) {
      setErrorText(friendlyMessage(readErrorCode(err)));
    } finally {
      setBusy(false);
    }
  };

  const handleImportModel = async (modelId: string) => {
    await runAction(async () => {
      const imported = await importTinyAsrModelFile(modelId);

      if (!imported) {
        return null;
      }

      const entry = imported.models?.find((model) => model.id === modelId);

      if (entry?.installed && !entry.active) {
        return (await setActiveTinyAsrModel(modelId)) ?? imported;
      }

      return imported;
    }, "مدل صوتی آماده شد.");
  };

  const handleStartPtt = async () => {
    if (!(await ensureMicPermission())) {
      return;
    }

    await runAction(() => startTinyAsrPtt());
  };

  return (
    <section
      dir="rtl"
      aria-labelledby="voice-settings-heading"
      className="min-w-0 space-y-fluid-md text-start"
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-fluid-sm">
        <div className="min-w-0 space-y-2">
          <PlatformHeading as="h2" id="voice-settings-heading" icon={Mic}>
            فرمان‌های صوتی آفلاین
          </PlatformHeading>
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-micro font-medium",
                currentState.badgeClass,
              )}
            >
              {currentState.active && (
                <span
                  aria-hidden="true"
                  className="size-1.5 animate-pulse rounded-full bg-current"
                />
              )}
              {currentState.label}
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-micro font-medium",
                voiceLivePrefs.liveDispatchOptIn
                  ? "border-warning/35 bg-warning-soft text-warning"
                  : "border-info/35 bg-info-soft text-info",
              )}
            >
              <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
              {voiceLivePrefs.liveDispatchOptIn
                ? "اجرای واقعی روشن است"
                : "فقط شبیه‌سازی (بدون ارسال به دستگاه‌ها)"}
            </span>
          </div>
        </div>

        <Button
          type="button"
          variant={running ? "outline" : "accent"}
          size="lg"
          disabled={busy || (!running && !modelsReady)}
          aria-pressed={running}
          onClick={() => void handleToggleAlwaysOn()}
          className="h-auto min-h-11 w-full @sm/settings-card:w-auto"
        >
          {running ? (
            <Square className="size-4 shrink-0" aria-hidden="true" />
          ) : (
            <Play className="size-4 shrink-0" aria-hidden="true" />
          )}
          {running ? "توقف شنود همیشگی" : "شروع شنود همیشگی"}
        </Button>
      </div>

      <SettingsSwitchRow
        label="ادامهٔ شنود پس از بستن برنامه"
        description="اگر روشن باشد، با بستن برنامه از برنامه‌های اخیر سرویس شنود قطع نمی‌شود و در پس‌زمینه ادامه می‌دهد."
        pressed={continueWhenAppClosed}
        onPressedChange={(next) => setVoicePreference("alwaysOnContinueWhenAppClosed", next)}
        icon={ShieldCheck}
      />

      {(status?.lastPartialTranscript || status?.lastFinalTranscript) && (
        <div className="space-y-2 rounded-xl border border-border-color bg-bg-main p-3 text-sm">
          {status.lastPartialTranscript && (
            <p className="flex items-start gap-2 text-text-secondary">
              <Activity className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 wrap-anywhere">
                <span className="font-medium text-text-muted">در حال شنیدن:</span>{" "}
                {status.lastPartialTranscript}
              </span>
            </p>
          )}
          {status.lastFinalTranscript && (
            <p className="flex items-start gap-2 text-text-primary">
              <CheckCircle className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
              <span className="min-w-0 wrap-anywhere">
                <span className="font-medium text-text-muted">فرمان شنیده‌شده:</span>{" "}
                {status.lastFinalTranscript}
              </span>
            </p>
          )}
        </div>
      )}

      {status && (enginesLoaded || enginesLoading || vadChunksSkipped > 0) && (
        <div className="space-y-1 rounded-xl border border-border-color bg-bg-main p-3 text-sm text-text-secondary">
          {enginesLoading && <p>مدل در حال بارگذاری در پس‌زمینه است…</p>}
          {enginesLoaded && <p>مدل در حافظه آماده است؛ ضبط با یک فشار آغاز می‌شود.</p>}
          {vadChunksSkipped > 0 && (
            <p>
              تکه‌های سکوت ردشده توسط VAD:{" "}
              <span dir="ltr">{vadChunksSkipped.toLocaleString("en-US")}</span> (صرفه‌جویی باتری در
              سکوت)
            </p>
          )}
        </div>
      )}

      {(errorText || notice || showLastError || showPttError) && (
        <div className="space-y-2">
          {errorText && <UpdateNotice tone="error">{errorText}</UpdateNotice>}
          {showLastError && status?.lastErrorCode && (
            <UpdateNotice tone="error">
              {friendlyMessage(status.lastErrorCode)}
              {status.lastErrorMessage && (
                <span className="mt-1 block text-micro text-text-secondary" dir="auto">
                  {status.lastErrorMessage}
                </span>
              )}
            </UpdateNotice>
          )}
          {showPttError && status?.ptt?.lastErrorCode && (
            <UpdateNotice tone="error">
              خطای ضبط دستی: {friendlyMessage(status.ptt.lastErrorCode)}
            </UpdateNotice>
          )}
          {notice && <UpdateNotice tone="success">{notice}</UpdateNotice>}
        </div>
      )}

      <section
        aria-labelledby="wake-word-heading"
        className="min-w-0 space-y-3 border-t border-border-color pt-fluid-md"
      >
        <PlatformHeading as="h3" id="wake-word-heading" icon={Waves}>
          عبارت بیدارباش
        </PlatformHeading>

        <SettingsSwitchRow
          label="گوش‌دادن به عبارت بیدارباش"
          description="اگر این گزینه روشن باشد، برنامه با شنیدن این عبارت منتظر فرمان تو می‌ماند."
          pressed={wakeEnabled}
          onPressedChange={setWakeEnabled}
          icon={Waves}
        />

        <div className="space-y-1.5">
          <Label htmlFor="wake-phrase-input" className="text-xs text-text-secondary">
            عبارت بیدارباش
          </Label>
          <Input
            id="wake-phrase-input"
            value={wakePhrase}
            onChange={(event) => setWakePhrase(event.target.value)}
            placeholder="مثلاً: هی خانه"
            className="h-11 sm:text-sm"
            disabled={!wakeEnabled}
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_WAKE_PHRASES.map((phrase) => (
            <Button
              key={phrase}
              type="button"
              size="sm"
              variant={wakePhrase === phrase ? "accent" : "outline"}
              aria-pressed={wakePhrase === phrase}
              disabled={!wakeEnabled}
              onClick={() => setWakePhrase(phrase)}
              className="min-h-10"
            >
              {phrase}
            </Button>
          ))}
        </div>

        <div className="space-y-1.5">
          <DashboardSlider
            defaultVariant="inline"
            min={0}
            max={1}
            step={0.05}
            value={sensitivity}
            onValueChange={setSensitivity}
            disabled={!wakeEnabled}
            label="حساسیت بیدارشدن"
            format={formatPercent}
            formatValueText={(value) => `${Math.round(value * 100)} درصد`}
            aria-label="حساسیت عبارت بیدارباش"
          />
          <div className="flex justify-between gap-2 text-micro text-text-muted">
            <span>سخت‌گیر (کمتر اشتباه می‌کند)</span>
            <span>حساس (راحت‌تر بیدار می‌شود)</span>
          </div>
        </div>

        {shortPhraseWarning && (
          <UpdateNotice tone="warning">
            این عبارت کوتاه است و ممکن است با حرف‌های معمولی هم فعال شود.
          </UpdateNotice>
        )}
        {status?.wakeWord.higherStandbyPowerExpected && (
          <UpdateNotice tone="warning">
            با عبارت دلخواه یا خاموش‌بودن بیدارباش، گوش‌دادن باتری بیشتری مصرف می‌کند.
          </UpdateNotice>
        )}

        <Button
          type="button"
          variant="accent"
          size="lg"
          disabled={busy}
          onClick={() => void handleSaveWakeWord()}
          className="h-auto min-h-11 w-full @sm/settings-card:w-auto"
        >
          ذخیرهٔ تنظیمات بیدارباش
        </Button>
      </section>

      <section
        aria-labelledby="voice-commands-heading"
        className="min-w-0 space-y-3 border-t border-border-color pt-fluid-md"
      >
        <div className="flex min-w-0 flex-col gap-1">
          <PlatformHeading as="h3" id="voice-commands-heading" icon={Mic}>
            فرمان‌های من
          </PlatformHeading>
          <p className="text-xs leading-5 text-text-secondary">
            جمله‌ای که می‌گویی و کاری که باید انجام شود را اینجا تعریف کن. این فرمان‌ها وقتی شنیده
            می‌شوند که شنود روشن باشد.
          </p>
        </div>

        <VoiceCommandList />
      </section>

      <section
        aria-labelledby="ptt-heading"
        className="min-w-0 space-y-3 border-t border-border-color pt-fluid-md"
      >
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-fluid-sm">
          <div className="min-w-0 space-y-1">
            <PlatformHeading as="h3" id="ptt-heading" icon={Mic}>
              ضبط دستی فرمان
            </PlatformHeading>
            <p className="text-xs leading-5 text-text-secondary">
              بدون گفتن عبارت بیدارباش، فرمانت را مستقیم بگو.
            </p>
          </div>
          <div className="flex w-full flex-wrap gap-2 @sm/settings-card:w-auto">
            <Button
              type="button"
              variant="accent"
              size="lg"
              disabled={busy || pttRecording || !modelsReady}
              onClick={() => void handleStartPtt()}
              className="h-auto min-h-11 flex-1 @sm/settings-card:flex-none"
            >
              <Mic className="size-4 shrink-0" aria-hidden="true" />
              شروع ضبط
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={busy || !pttRecording}
              onClick={() => void runAction(() => stopTinyAsrPtt())}
              className="h-auto min-h-11 flex-1 @sm/settings-card:flex-none"
            >
              <Square className="size-4 shrink-0" aria-hidden="true" />
              پایان و ثبت
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="lg"
              disabled={busy || !pttRecording}
              onClick={() => void runAction(() => cancelTinyAsrPtt())}
              className="h-auto min-h-11 flex-1 @sm/settings-card:flex-none"
            >
              <X className="size-4 shrink-0" aria-hidden="true" />
              لغو
            </Button>
          </div>
        </div>

        {(status?.ptt?.lastPartialTranscript || status?.ptt?.lastFinalTranscript) && (
          <p className="rounded-xl border border-border-color bg-bg-main px-3 py-2 text-xs leading-5 text-text-primary">
            {status.ptt.recording
              ? status.ptt.lastPartialTranscript
              : status.ptt.lastFinalTranscript}
          </p>
        )}
      </section>

      <section
        aria-labelledby="voice-models-heading"
        className="min-w-0 space-y-3 border-t border-border-color pt-fluid-md"
      >
        <PlatformHeading as="h3" id="voice-models-heading" icon={Cpu}>
          مدل صوتی و سرعت
        </PlatformHeading>

        {lockedBusy && (
          <UpdateNotice tone="warning">برای تغییر مدل یا سرعت، اول شنود را متوقف کن.</UpdateNotice>
        )}

        {selectedModel ? (
          <div className="min-w-0 space-y-3 rounded-xl border border-border-color bg-card-bg-solid p-3">
            <div className="space-y-1.5">
              <Label
                htmlFor="voice-model-select"
                className="text-xs font-semibold text-text-primary"
              >
                مدل تشخیص گفتار
              </Label>
              <Select
                id="voice-model-select"
                value={selectedModel.id}
                disabled={lockedBusy}
                onChange={(event) => setSelectedModelId(event.target.value)}
                className="min-h-11 rounded-xl"
                aria-label="انتخاب مدل تشخیص گفتار"
              >
                {modelList.map((model) => (
                  <option key={model.id} value={model.id}>
                    {modelLabel(model)}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex min-w-0 flex-col gap-2.5 @sm/settings-card:flex-row @sm/settings-card:items-center @sm/settings-card:justify-between">
              <p className="flex min-w-0 items-start gap-1.5 text-xs leading-5 text-text-secondary">
                {selectedModel.installed ? (
                  <>
                    <CheckCircle
                      className={cn(
                        "mt-0.5 size-3.5 shrink-0",
                        selectedModel.active ? "text-success" : "text-text-muted",
                      )}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 wrap-anywhere">
                      {selectedModel.active
                        ? "آماده و فعال است."
                        : "روی گوشی هست. برای استفاده فعالش کن."}
                    </span>
                  </>
                ) : (
                  <>
                    <Info className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden="true" />
                    <span className="min-w-0 wrap-anywhere">
                      فایل این مدل را از گوشی انتخاب کن.
                    </span>
                  </>
                )}
              </p>

              <div className="flex w-full flex-wrap items-center gap-2 @sm/settings-card:w-auto">
                {selectedModel.installed && !selectedModel.active && (
                  <Button
                    type="button"
                    size="sm"
                    variant="accent"
                    disabled={lockedBusy}
                    onClick={() =>
                      void runAction(() => setActiveTinyAsrModel(selectedModel.id), "مدل فعال شد.")
                    }
                    className="min-h-11 flex-1 @sm/settings-card:flex-none"
                  >
                    <Check className="size-3.5 shrink-0" aria-hidden="true" />
                    فعال کردن
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant={selectedModel.installed ? "outline" : "accent"}
                  disabled={lockedBusy}
                  onClick={() => void handleImportModel(selectedModel.id)}
                  className="min-h-11 flex-1 @sm/settings-card:flex-none"
                >
                  <CloudUpload className="size-3.5 shrink-0" aria-hidden="true" />
                  {selectedModel.installed ? "تغییر فایل" : "انتخاب فایل مدل"}
                </Button>
                {selectedModel.installed && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={lockedBusy}
                    onClick={() =>
                      void runAction(() => deleteTinyAsrModel(selectedModel.id), "فایل مدل حذف شد.")
                    }
                    aria-label={`حذف فایل ${modelLabel(selectedModel)}`}
                    className="min-h-11 min-w-11 shrink-0 text-destructive hover:bg-destructive-soft hover:text-destructive"
                  >
                    <Trash2 className="size-4 shrink-0" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <p className="rounded-xl border border-border-color bg-card-bg-solid p-3 text-xs leading-5 text-text-muted">
            در حال بررسی مدل صوتی…
          </p>
        )}

        <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-border-color bg-card-bg-solid p-3 @sm/settings-card:flex-row @sm/settings-card:items-center @sm/settings-card:justify-between">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-semibold text-text-primary">تشخیص سکوت</p>
            <p className="flex min-w-0 items-start gap-1.5 text-xs leading-5 text-text-secondary">
              {status?.vadModel.installed ? (
                <>
                  <CheckCircle
                    className="mt-0.5 size-3.5 shrink-0 text-success"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 wrap-anywhere">آماده است.</span>
                </>
              ) : (
                <>
                  <Info className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden="true" />
                  <span className="min-w-0 wrap-anywhere">
                    برای تشخیص پایان حرف‌زدن، فایلش را انتخاب کن.
                  </span>
                </>
              )}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant={status?.vadModel.installed ? "outline" : "accent"}
            disabled={lockedBusy}
            onClick={() => void runAction(() => importTinyAsrVadFile(), "تشخیص سکوت آماده شد.")}
            className="min-h-11 w-full @sm/settings-card:w-auto @sm/settings-card:shrink-0"
          >
            <CloudUpload className="size-3.5 shrink-0" aria-hidden="true" />
            {status?.vadModel.installed ? "تغییر فایل" : "انتخاب فایل"}
          </Button>
        </div>

        <div className="min-w-0 space-y-2 border-t border-border-color/60 pt-3">
          <h4 className="heading-subgroup">سرعت و مصرف باتری</h4>
          <ToggleGroup
            variant="outline"
            size="sm"
            value={[activePreset]}
            onValueChange={(values) => {
              const next = PRESET_OPTIONS.find((option) => option.id === values[0]);

              if (!next || lockedBusy) {
                return;
              }

              void runAction(
                () => setTinyAsrComputePreset(next.id),
                `حالت ${next.label} ذخیره شد.`,
              );
            }}
            disabled={lockedBusy}
            spacing={2}
            aria-label="انتخاب سرعت و مصرف باتری"
            className="grid w-full grid-cols-1 @sm/settings-card:grid-cols-2"
            dir="rtl"
          >
            {PRESET_OPTIONS.map((opt) => {
              const selected = activePreset === opt.id;

              return (
                <ToggleGroupItem
                  key={opt.id}
                  value={opt.id}
                  aria-label={`${opt.label}؛ ${opt.description}`}
                  className="group relative flex h-auto min-h-[68px] w-full min-w-0 items-start justify-between gap-2 whitespace-normal rounded-xl border border-border-color bg-card-bg-solid p-3 text-start text-xs transition-[border-color,background-color] duration-150 aria-pressed:border-accent3 aria-pressed:bg-card-hover-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:pointer-events-none disabled:opacity-50"
                >
                  <span className="min-w-0 space-y-0.5">
                    <span
                      className={cn(
                        "block font-semibold",
                        selected ? "text-accent3" : "text-text-primary",
                      )}
                    >
                      {opt.label}
                    </span>
                    <span className="block text-micro leading-5 text-text-secondary">
                      {opt.description}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border border-border-color text-transparent transition-colors group-aria-pressed:border-accent3 group-aria-pressed:bg-accent3 group-aria-pressed:text-accent3-foreground"
                  >
                    <Check className="size-3.5" />
                  </span>
                </ToggleGroupItem>
              );
            })}
          </ToggleGroup>
        </div>
      </section>

      <section
        aria-labelledby="voice-feedback-heading"
        className="min-w-0 space-y-3 border-t border-border-color pt-fluid-md"
      >
        <PlatformHeading as="h3" id="voice-feedback-heading" icon={Volume2}>
          بازخورد صوتی و اجرای فرمان
        </PlatformHeading>

        <SettingsSwitchRow
          label="پخش صدا و ویبره"
          description="بعد از بیدارشدن و بعد از هر فرمان، صدا و ویبرهٔ کوتاه می‌دهد."
          pressed={voiceLivePrefs.feedbackEnabled}
          onPressedChange={setVoiceFeedbackEnabled}
          icon={Volume2}
        />

        <SettingsSwitchRow
          label="اجرای واقعی فرمان‌ها روی دستگاه‌ها"
          description={
            voiceLivePrefs.liveDispatchOptIn
              ? "فرمان‌های مجاز بعد از بررسی، واقعاً روی دستگاه‌های خانه اجرا می‌شوند."
              : "فرمان‌ها فقط شبیه‌سازی می‌شوند و روی دستگاه‌ها اجرا نمی‌شوند."
          }
          pressed={voiceLivePrefs.liveDispatchOptIn}
          onPressedChange={handleToggleLiveDispatch}
          icon={ShieldCheck}
        />

        {voiceLivePrefs.liveDispatchOptIn && (
          <UpdateNotice tone="warning">
            فرمان‌های صوتی واقعاً روی دستگاه‌های خانه اجرا می‌شوند. فقط وقتی این گزینه را روشن کن که همهٔ
            ساکنان خانه بدانند برنامه در حال گوش‌دادن است.
          </UpdateNotice>
        )}

        {pendingLiveConfirm && !voiceLivePrefs.liveDispatchOptIn && (
          <div className="space-y-2">
            <UpdateNotice tone="warning">
              اجرای واقعی روشن شود؟ فرمان‌های مجاز بعد از بررسی ایمنی، روی دستگاه‌های خانه اجرا
              می‌شوند.
            </UpdateNotice>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="accent"
                size="sm"
                className="min-h-11 flex-1 @sm/settings-card:flex-none"
                onClick={() => {
                  setVoiceLiveDispatchOptIn(true);
                  setPendingLiveConfirm(false);
                }}
              >
                روشن‌کردن اجرای واقعی
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 flex-1 @sm/settings-card:flex-none"
                onClick={() => setPendingLiveConfirm(false)}
              >
                انصراف
              </Button>
            </div>
          </div>
        )}
      </section>

      <div
        aria-disabled="true"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border-color bg-bg-main/40 p-4"
      >
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-text-muted">
            <Lock className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-semibold text-text-secondary">تشخیص گوینده</p>
            <p className="text-xs leading-5 text-text-muted">
              برنامه فعلاً تشخیص نمی‌دهد چه کسی حرف می‌زند.
            </p>
          </div>
        </div>
        <div className="rounded-md border border-border-color bg-muted px-2.5 py-1 text-xs font-medium text-text-muted">
          <p>به‌زودی</p>
        </div>
      </div>

      <section
        aria-labelledby="voice-diagnostics-heading"
        className="min-w-0 space-y-3 border-t border-border-color pt-fluid-md"
      >
        <PlatformHeading as="h3" id="voice-diagnostics-heading" icon={Info}>
          اندازه‌گیری و بهبود دقت
        </PlatformHeading>

        <SettingsSwitchRow
          label="ثبت نمونه‌های اصلاح دقت"
          description="فقط متن کوتاه فرمان‌های ردشده را روی همین گوشی نگه می‌دارد تا نام دستگاه‌ها و واژه‌های واقعی بهتر شناخته شوند. حداکثر ۳۰ مورد؛ چیزی ارسال نمی‌شود."
          pressed={diagnostics.optIn}
          onPressedChange={setVoiceDiagnosticsOptIn}
          icon={Info}
        />

        {diagnostics.optIn && (
          <div className="min-w-0 space-y-2 rounded-xl border border-border-color bg-card-bg-solid p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-text-primary">
                نمونه‌های ثبت‌شده: {formatPersianNumber(diagnostics.samples.length)}
              </p>
              {diagnostics.samples.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  onClick={() => clearVoiceAccuracySamples()}
                >
                  پاک‌کردن نمونه‌ها
                </Button>
              )}
            </div>
            {diagnostics.samples.length === 0 ? (
              <p className="text-xs leading-5 text-text-muted">هنوز فرمان ردشده‌ای ثبت نشده است.</p>
            ) : (
              <ul className="space-y-1 text-xs leading-5 text-text-secondary">
                {diagnostics.samples.slice(0, 10).map((sample) => (
                  <li key={`${sample.atMs}:${sample.reasonCode}:${sample.text}`} className="wrap-anywhere">
                    «{sample.text}» — {voiceSafetyReasonLabel(sample.reasonCode)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="min-w-0 space-y-2 rounded-xl border border-border-color bg-card-bg-solid p-3">
          <p className="text-xs font-semibold text-text-primary">اندازه‌گیری سرعت و باتری</p>
          <p className="text-xs leading-5 text-text-secondary">
            شروع کن، ۳۰ تا ۶۰ دقیقه گوش‌دادن در حالت standby و ۳۰ فرمان بگو، بعد پایان را بزن. اعداد
            فقط روی همین گوشی ذخیره می‌شوند.
          </p>
          <div className="flex flex-wrap gap-2">
            {!baselineActive ? (
              <Button
                type="button"
                variant="accent"
                size="sm"
                className="min-h-11"
                onClick={() => startVoiceBaseline()}
              >
                <Play className="size-3.5 shrink-0" aria-hidden="true" />
                شروع اندازه‌گیری
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11"
                onClick={() => stopVoiceBaseline()}
              >
                <Square className="size-3.5 shrink-0" aria-hidden="true" />
                پایان اندازه‌گیری
              </Button>
            )}
            {diagnostics.baseline && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11"
                onClick={handleCopyDiagnostics}
              >
                کپی خلاصه
              </Button>
            )}
            {diagnostics.baseline && !baselineActive && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11"
                onClick={() => clearVoiceBaseline()}
              >
                پاک‌کردن اندازه‌گیری
              </Button>
            )}
          </div>
          {baselineSummary && (
            <dl className="grid min-w-0 grid-cols-1 gap-x-3 gap-y-1 text-micro leading-5 text-text-muted @sm/settings-card:grid-cols-2">
              <div>
                مدت: {formatPersianNumber(Math.round(baselineSummary.durationMs / 6000) / 10)} دقیقه
              </div>
              <div>
                بیدارشدن: {formatPersianNumber(baselineSummary.wakeCount)} نمونه، میانه{" "}
                {baselineSummary.wakeP50Ms === null
                  ? "—"
                  : `${formatPersianNumber(baselineSummary.wakeP50Ms)} ms`}
                ، ۹۵٪{" "}
                {baselineSummary.wakeP95Ms === null
                  ? "—"
                  : `${formatPersianNumber(baselineSummary.wakeP95Ms)} ms`}
              </div>
              <div>
                فرمان: {formatPersianNumber(baselineSummary.commandCount)} نمونه، میانه{" "}
                {baselineSummary.commandP50Ms === null
                  ? "—"
                  : `${formatPersianNumber(baselineSummary.commandP50Ms)} ms`}
                ، ۹۵٪{" "}
                {baselineSummary.commandP95Ms === null
                  ? "—"
                  : `${formatPersianNumber(baselineSummary.commandP95Ms)} ms`}
              </div>
              <div>بخش‌های حذف‌شده: {formatPersianNumber(baselineSummary.framesDropped)}</div>
              <div>بخش‌های ردشدهٔ VAD: {formatPersianNumber(baselineSummary.vadChunksSkipped)}</div>
              <div>
                اجراشده: {formatPersianNumber(baselineSummary.executedCount)}، ردشده:{" "}
                {formatPersianNumber(baselineSummary.rejectedCount)}
              </div>
            </dl>
          )}
        </div>
      </section>

      <section className="min-w-0 border-t border-border-color pt-fluid-sm">
        <h3 className="heading-item">
          <button
            type="button"
            aria-expanded={showDebug}
            aria-controls="voice-debug-panel"
            onClick={() => setShowDebug((prev) => !prev)}
            className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-xl px-2 text-start hover:bg-card-hover-bg focus-visible:outline-2 focus-visible:outline-accent3"
          >
            <PlatformIcon icon={Info} className="text-accent3" />
            <span className="min-w-0 flex-1 break-words">اطلاعات فنی</span>
            <PlatformIcon
              icon={ChevronDown}
              className={cn("ms-auto motion-safe:transition-transform", showDebug && "rotate-180")}
            />
          </button>
        </h3>
        {showDebug && status && (
          <dl
            id="voice-debug-panel"
            className="mt-2 grid min-w-0 grid-cols-1 gap-x-3 gap-y-2 rounded-xl border border-border-color bg-card-bg-solid p-3 text-micro leading-5 text-text-muted @sm/settings-card:grid-cols-2"
          >
            <div>نام‌های خانه برای دقت بیشتر: {status?.biasPhraseCount ?? 0}</div>
            <div>پردازنده: {status.computeProfile?.socTier ?? "—"}</div>
            <div>نخ‌های پردازش: {status.computeProfile?.alwaysOnThreads ?? "—"}</div>
            <div>beam: {status.computeProfile?.alwaysOnBeam ?? "—"}</div>
            <div>بخش‌های پردازش‌شده: {status.framesProcessed}</div>
            <div>بخش‌های حذف‌شده: {status.framesDropped ?? 0}</div>
            <div>تأخیر بیدارشدن: {status.lastWakeLatencyMs ?? "—"} ms</div>
            <div>تأخیر فرمان: {status.lastCommandLatencyMs ?? "—"} ms</div>
            <div>بیدارشدن زودهنگام: {status.earlyWakeCount ?? 0}</div>
            <div>فقط بیدارباش: {status.wakeOnlyCount}</div>
            <div>اشتباه‌های فیلترشده: {status.falseWakeFilteredCount}</div>
            <div>نویزهای حذف‌شده: {status.fastNoiseCancelCount ?? 0}</div>
            <div>هسته‌های بزرگ درگیر: {status.computeProfile?.pinnedBigCoresCount ?? 0}</div>
            <div>آخرین خطا: {status.lastErrorCode || "—"}</div>
            <div>
              نسخهٔ موتور:{" "}
              {status.engineVersion && status.engineVersion > 0 ? `v${status.engineVersion}` : "—"}
            </div>
            <div>دلیل رد فرمان: {status.lastRejectReason || "—"}</div>
            <div>
              آخرین فرمان ردشده: {status.recentRejections?.slice(-1)[0]?.finalTranscript || "—"}
            </div>
            <div>
              مدل فعال:{" "}
              {selectedModel ? modelLabel(selectedModel) : (status.activeModelId ?? status.modelId)}
            </div>
          </dl>
        )}
      </section>
    </section>
  );
}
