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
import {
  setVoiceFeedbackEnabled,
  setVoiceLiveDispatchOptIn,
  useVoiceLivePrefs,
} from "@/features/iot/public/useTinyAsrLiveBridge";
import { requestAndroidPermission } from "@/lib/capacitor/android-permissions";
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
  startTinyAsrPtt,
  startTinyAsrSimulation,
  stopTinyAsrPtt,
  stopTinyAsrSimulation,
  subscribeTinyAsrSimulationStatus,
  type TinyAsrSimulationStatus,
} from "@/lib/capacitor/tinyasr-simulation";
import { cn } from "@/lib/utils";
import { PlatformHeading, UpdateNotice } from "../PlatformSettingsUI";
import SettingsSwitchRow from "../SettingsSwitchRow";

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
  asr_model_not_installed:
    "هنوز مدل تشخیص گفتار را اضافه نکرده‌ای. از بخش «مدل تشخیص گفتار» یک مدل اضافه کن.",
  vad_model_not_installed: "فایل تشخیص سکوت را اضافه نکرده‌ای. از بخش «تشخیص سکوت» اضافه‌اش کن.",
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
  too_short: "عبارت بیدارباش خیلی کوتاه است. دست‌کم ۲ حرف بنویس.",
  too_long: "عبارت بیدارباش خیلی بلند است. حداکثر ۶۴ حرف بنویس.",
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

function formatMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "۰ MB";
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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
  return `${Math.round(value * 100).toLocaleString("fa-IR")}٪`;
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
  const [shortPhraseWarning, setShortPhraseWarning] = useState(false);
  const [formInitialized, setFormInitialized] = useState(false);
  const [pendingLiveConfirm, setPendingLiveConfirm] = useState(false);
  const voiceLivePrefs = useVoiceLivePrefs();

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

  if (!isAndroidTinyAsrAvailable()) {
    return null;
  }

  const running = status?.running === true;
  const pttRecording = status?.ptt?.recording === true;
  const lockedBusy = busy || running || pttRecording;
  const modelsReady = Boolean(status?.asrModel.installed && status?.vadModel.installed);
  const currentState = stateMetaFor(status?.state ?? "STOPPED");
  const modelList: RegisteredAsrModelInfo[] = status?.models ?? [];
  const activePreset: PresetId = status?.computeProfile?.preset ?? "AUTO";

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
      setErrorText(friendlyMessage(readErrorCode(err)));
    } finally {
      setBusy(false);
    }
  };

  const ensureMicPermission = async (): Promise<boolean> => {
    const result = await requestAndroidPermission("microphone");

    if (result !== "granted") {
      setErrorText(FRIENDLY_ERRORS.record_audio_permission_denied);

      return false;
    }

    return true;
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
                "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium",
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
                "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium",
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

      {(errorText ||
        notice ||
        (!running && status?.lastErrorCode) ||
        (!pttRecording && status?.ptt?.lastErrorCode && !(!running && status?.lastErrorCode))) && (
        <div className="space-y-2">
          {errorText && <UpdateNotice tone="error">{errorText}</UpdateNotice>}
          {!running && status?.lastErrorCode && (
            <UpdateNotice tone="error">
              {friendlyMessage(status.lastErrorCode)}
              {status.lastErrorMessage && (
                <span className="mt-1 block text-[11px] text-text-secondary" dir="auto">
                  {status.lastErrorMessage}
                </span>
              )}
            </UpdateNotice>
          )}
          {!pttRecording && status?.ptt?.lastErrorCode && !(!running && status?.lastErrorCode) && (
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
          <div className="flex justify-between gap-2 text-[11px] text-text-muted">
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
        className="min-w-0 space-y-4 border-t border-border-color pt-fluid-md"
      >
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <PlatformHeading as="h3" id="voice-models-heading" icon={Cpu}>
            مدل‌های صوتی و سرعت پردازش
          </PlatformHeading>
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium",
              !status
                ? "border-border-color bg-bg-main text-text-muted"
                : modelsReady
                  ? "border-success/35 bg-success-soft text-success"
                  : "border-warning/35 bg-warning-soft text-warning",
            )}
          >
            {modelsReady ? (
              <CheckCircle className="size-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Info className="size-3.5 shrink-0" aria-hidden="true" />
            )}
            {!status ? "در حال بررسی…" : modelsReady ? "آماده است" : "هنوز کامل نیست"}
          </span>
        </div>

        {lockedBusy && (
          <p className="rounded-xl border border-border-color bg-bg-main px-3 py-2 text-[11px] leading-5 text-text-secondary">
            برای تغییر مدل یا سرعت، اول شنود را متوقف کن.
          </p>
        )}

        <div className="min-w-0 space-y-2">
          <div className="space-y-0.5">
            <h4 className="heading-subgroup">مدل تشخیص گفتار</h4>
            <p className="text-[11px] leading-5 text-text-muted">
              یک مدل را انتخاب کن. اگر فایل مدل روی گوشی‌ات هست، اضافه‌اش کن.
            </p>
          </div>

          <ul className="space-y-2">
            {modelList.map((model) => (
              <li
                key={model.id}
                className={cn(
                  "min-w-0 space-y-2.5 rounded-xl border p-3",
                  model.active
                    ? "border-accent3/45 bg-accent3-transparent"
                    : "border-border-color bg-bg-main",
                )}
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-1 grid size-5 shrink-0 place-items-center rounded-full border",
                      model.active
                        ? "border-accent3 bg-accent3 text-accent3-foreground"
                        : "border-border-color text-text-muted",
                    )}
                  >
                    {model.active ? (
                      <Check className="size-3" />
                    ) : (
                      <span className="size-1.5 rounded-full bg-current" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p
                      className="min-w-0 text-sm font-semibold leading-6 text-text-primary wrap-anywhere"
                      dir="auto"
                    >
                      {model.displayName}
                    </p>
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] leading-5 text-text-muted">
                      <bdi dir="ltr" className="min-w-0 font-mono wrap-anywhere">
                        {model.fileName}
                      </bdi>
                      <span aria-hidden="true">·</span>
                      <span className="min-w-0 wrap-anywhere">{model.license}</span>
                    </div>
                    <p className="flex min-w-0 items-start gap-1.5 text-xs leading-5 text-text-secondary">
                      {model.installed ? (
                        <>
                          <CheckCircle
                            className="mt-0.5 size-3.5 shrink-0 text-success"
                            aria-hidden="true"
                          />
                          <span className="min-w-0 wrap-anywhere">
                            نصب شده، {formatMb(model.sizeBytes)}
                          </span>
                        </>
                      ) : (
                        <>
                          <Info
                            className="mt-0.5 size-3.5 shrink-0 text-warning"
                            aria-hidden="true"
                          />
                          <span className="min-w-0 wrap-anywhere">نصب نشده</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex w-full flex-wrap items-center gap-2 ps-[1.875rem]">
                  {model.installed && !model.active && (
                    <Button
                      type="button"
                      size="sm"
                      variant="accent"
                      disabled={lockedBusy}
                      onClick={() =>
                        void runAction(() => setActiveTinyAsrModel(model.id), "مدل فعال عوض شد.")
                      }
                      className="min-h-10 flex-1 @sm/settings-card:flex-none"
                    >
                      <Check className="size-3.5 shrink-0" aria-hidden="true" />
                      فعال کردن
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant={model.installed ? "outline" : "accent"}
                    disabled={lockedBusy}
                    onClick={() =>
                      void runAction(
                        () => importTinyAsrModelFile(model.id),
                        `فایل ${model.displayName} اضافه شد.`,
                      )
                    }
                    className="min-h-10 flex-1 @sm/settings-card:flex-none"
                  >
                    <CloudUpload className="size-3.5 shrink-0" aria-hidden="true" />
                    {model.installed ? "عوض‌کردن فایل" : "افزودن فایل"}
                  </Button>
                  {model.installed && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={lockedBusy}
                      onClick={() =>
                        void runAction(() => deleteTinyAsrModel(model.id), "فایل مدل حذف شد.")
                      }
                      aria-label={`حذف ${model.displayName}`}
                      className="min-h-10 min-w-10 shrink-0 text-destructive hover:bg-destructive-soft hover:text-destructive"
                    >
                      <Trash2 className="size-4 shrink-0" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="min-w-0 space-y-2 border-t border-border-color/60 pt-3">
          <h4 className="heading-subgroup">تشخیص سکوت</h4>

          <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-border-color bg-bg-main p-3 @sm/settings-card:flex-row @sm/settings-card:items-start @sm/settings-card:justify-between">
            <div className="flex min-w-0 items-start gap-2.5">
              <span
                aria-hidden="true"
                className={cn(
                  "mt-1 grid size-5 shrink-0 place-items-center rounded-full border",
                  status?.vadModel.installed
                    ? "border-success/50 text-success"
                    : "border-border-color text-warning",
                )}
              >
                <span className="size-1.5 rounded-full bg-current" />
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="min-w-0 text-sm font-semibold leading-6 text-text-primary wrap-anywhere">
                  مدل تشخیص سکوت{" "}
                  <bdi dir="ltr" className="font-mono text-[11px] font-normal text-text-muted">
                    (silero_vad.onnx)
                  </bdi>
                </p>
                <p className="flex min-w-0 items-start gap-1.5 text-xs leading-5 text-text-secondary">
                  {status?.vadModel.installed ? (
                    <>
                      <CheckCircle
                        className="mt-0.5 size-3.5 shrink-0 text-success"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 wrap-anywhere">
                        نصب شده، {formatMb(status.vadModel.sizeBytes)}
                      </span>
                    </>
                  ) : (
                    <>
                      <Info className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden="true" />
                      <span className="min-w-0 wrap-anywhere">
                        نصب نشده؛ برای تشخیص پایان حرف‌زدن لازم است
                      </span>
                    </>
                  )}
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant={status?.vadModel.installed ? "outline" : "accent"}
              disabled={lockedBusy}
              onClick={() =>
                void runAction(() => importTinyAsrVadFile(), "فایل تشخیص سکوت اضافه شد.")
              }
              className="min-h-10 w-full @sm/settings-card:w-auto @sm/settings-card:shrink-0"
            >
              <CloudUpload className="size-3.5 shrink-0" aria-hidden="true" />
              {status?.vadModel.installed ? "عوض‌کردن فایل" : "افزودن فایل"}
            </Button>
          </div>
        </div>

        <div className="min-w-0 space-y-2 border-t border-border-color/60 pt-3">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <h4 className="heading-subgroup">سرعت و مصرف باتری</h4>
            {status?.computeProfile && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] leading-5 text-text-muted">
                <span className="rounded-md border border-border-color px-1.5 py-0.5">
                  پردازنده:{" "}
                  <bdi dir="ltr" className="font-mono">
                    {status.computeProfile.socTier}
                  </bdi>
                </span>
                <span className="rounded-md border border-border-color px-1.5 py-0.5">
                  نخ‌های پردازش:{" "}
                  <bdi dir="ltr" className="font-mono">
                    {status.computeProfile.alwaysOnThreads}
                  </bdi>
                </span>
                <span className="rounded-md border border-border-color px-1.5 py-0.5">
                  beam:{" "}
                  <bdi dir="ltr" className="font-mono">
                    {status.computeProfile.alwaysOnBeam}
                  </bdi>
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 @sm/settings-card:grid-cols-2">
            {PRESET_OPTIONS.map((opt) => {
              const selected = activePreset === opt.id;

              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={lockedBusy}
                  aria-pressed={selected}
                  onClick={() =>
                    void runAction(
                      () => setTinyAsrComputePreset(opt.id),
                      `حالت ${opt.label} ذخیره شد.`,
                    )
                  }
                  className={cn(
                    "flex min-h-11 min-w-0 items-start justify-between gap-2 rounded-xl border p-3 text-start transition-colors duration-150 ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none",
                    selected
                      ? "border-accent3/45 bg-accent3-transparent"
                      : "border-border-color bg-bg-main hover:border-accent3/40 hover:bg-card-hover-bg",
                  )}
                >
                  <span className="min-w-0 space-y-0.5">
                    <span
                      className={cn(
                        "block text-xs font-semibold",
                        selected ? "text-accent3" : "text-text-primary",
                      )}
                    >
                      {opt.label}
                    </span>
                    <span className="block text-[11px] leading-5 text-text-secondary">
                      {opt.description}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border",
                      selected
                        ? "border-accent3 bg-accent3 text-accent3-foreground"
                        : "border-border-color text-transparent",
                    )}
                  >
                    <Check className="size-3.5" />
                  </span>
                </button>
              );
            })}
          </div>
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

        <p className="text-xs text-text-muted">
          تعداد نام‌های خانه که برای دقیق‌تر شنیدن استفاده می‌شوند: {status?.biasPhraseCount ?? 0}
        </p>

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
          <div className="space-y-2 rounded-xl border border-warning/35 bg-warning-soft p-3">
            <p className="text-xs leading-5 text-warning">
              اجرای واقعی روشن شود؟ فرمان‌های مجاز بعد از بررسی ایمنی، روی دستگاه‌های خانه اجرا
              می‌شوند.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="accent"
                size="sm"
                className="min-h-10"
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
                className="min-h-10"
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

      <section className="rounded-xl border border-border-color bg-bg-main/40">
        <button
          type="button"
          aria-expanded={showDebug}
          aria-controls="voice-debug-panel"
          onClick={() => setShowDebug((prev) => !prev)}
          className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium text-text-secondary transition-colors duration-150 hover:bg-card-hover-bg hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 motion-reduce:transition-none"
        >
          <span>اطلاعات فنی</span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0 transition-transform duration-150 motion-reduce:transition-none",
              showDebug && "rotate-180",
            )}
          />
        </button>
        {showDebug && status && (
          <dl
            id="voice-debug-panel"
            className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-border-color p-3 text-[11px] text-text-muted @sm/settings-card:grid-cols-3"
          >
            <div>بخش‌های پردازش‌شده: {status.framesProcessed}</div>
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
            <div>مدل فعال: {status.activeModelId ?? status.modelId}</div>
          </dl>
        )}
      </section>
    </section>
  );
}
