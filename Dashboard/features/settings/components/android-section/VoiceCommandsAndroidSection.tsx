"use client";

import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Cpu,
  FolderOpen,
  Lock,
  Mic,
  MicOff,
  Play,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  setVoiceFeedbackEnabled,
  setVoiceLiveDispatchOptIn,
  useVoiceLiveOutcomes,
  useVoiceLivePrefs,
  voiceSafetyReasonLabel,
} from "@/features/iot/public/useTinyAsrLiveBridge";
import { requestAndroidPermission } from "@/lib/capacitor/android-permissions";
import {
  cancelTinyAsrPtt,
  clearTinyAsrSimulatedLog,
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

type PresetId = "AUTO" | "FASTEST" | "BALANCED" | "LOW_POWER";

const QUICK_WAKE_PHRASES = ["هی خانه", "سلام خانه", "سلام دستیار"];

const PRESET_OPTIONS: Array<{ id: PresetId; label: string }> = [
  { id: "AUTO", label: "خودکار" },
  { id: "FASTEST", label: "سریع‌ترین" },
  { id: "BALANCED", label: "متعادل" },
  { id: "LOW_POWER", label: "کم‌مصرف" },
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
    badgeClass: "bg-muted text-muted-foreground",
    active: false,
  },
  STARTING: {
    label: "در حال راه‌اندازی…",
    badgeClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
    active: true,
  },
  STANDBY: {
    label: "در حال گوش‌دادن (آماده)",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    active: true,
  },
  CAPTURING: {
    label: "در حال شنیدن گفتار…",
    badgeClass: "bg-sky-500/15 text-sky-700 dark:text-sky-400",
    active: true,
  },
  FINALIZING: {
    label: "در حال نهایی‌سازی متن…",
    badgeClass: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-400",
    active: true,
  },
  VALIDATING: {
    label: "بررسی ایمنی فرمان…",
    badgeClass: "bg-violet-500/15 text-violet-700 dark:text-violet-400",
    active: true,
  },
  SIMULATED_DISPATCH: {
    label: "ثبت‌شده (شبیه‌سازی)",
    badgeClass: "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300",
    active: true,
  },
  PAUSED: {
    label: "مکث موقت",
    badgeClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
    active: false,
  },
  ERROR: {
    label: "نیازمند بررسی",
    badgeClass: "bg-destructive/15 text-destructive",
    active: false,
  },
} satisfies Record<StateId, StateMeta>;

const FRIENDLY_ERRORS = {
  native_library_missing: "کتابخانهٔ بومی صوت (libtinyasr_bridge.so) در این APK موجود نیست.",
  record_audio_permission_denied:
    "دسترسی میکروفون داده نشده است. از تنظیمات اندروید مجوز را فعال کنید.",
  asr_model_not_installed: "ابتدا یک مدل صوتی فارسی (.tzf) را وارد کنید.",
  vad_model_not_installed: "ابتدا فایل silero_vad.onnx را وارد کنید.",
  fgs_start_not_allowed:
    "اجازهٔ شروع سرویس میکروفون در پس‌زمینه داده نشد؛ اپ را باز نگه دارید و دوباره بزنید.",
  native_library_incompatible:
    "نسخهٔ کتابخانهٔ بومی (libtinyasr_bridge.so) قدیمی یا ناسازگار است؛ APK را دوباره بیلد بگیرید.",
  simulation_start_failed: "راه‌اندازی موتور صوتی ناموفق بود.",
  simulation_loop_error: "حلقهٔ پردازش صوت با خطا متوقف شد.",
  ptt_start_failed: "شروع ضبط دستی (PTT) ناموفق بود.",
  ptt_finish_failed: "پایان ضبط دستی ناموفق بود.",
  asr_model_format_invalid: "فایل انتخاب‌شده یک مدل معتبر TZF3 نیست.",
  model_sha256_mismatch: "بررسی امنیتی فایل (SHA-256) ناموفق بود؛ فایل سالم را دوباره انتخاب کنید.",
  model_size_mismatch: "حجم فایل انتخاب‌شده با نسخهٔ تأییدشده مطابقت ندارد.",
  model_too_large: "حجم فایل بیشتر از سقف مجاز است.",
  model_import_cancelled: "انتخاب فایل لغو شد.",
  model_path_invalid: "نام یا مسیر فایل معتبر نیست.",
  empty: "عبارت بیدارباش نمی‌تواند خالی باشد.",
  too_short: "عبارت بیدارباش خیلی کوتاه است (حداقل ۲ حرف).",
  too_long: "عبارت بیدارباش طولانی‌تر از حد مجاز است (حداکثر ۶۴ کاراکتر).",
  wake_timeout_cancelled: "گفتار بدون عبارت بیدارباش لغو شد.",
  early_wake_empty_final: "متن نهایی خالی بود و فرمان ثبت نشد.",
  negation_rejected: "به‌دلیل وجود نفی (مثل «نکن») اجرا نشد.",
  question_rejected: "به‌دلیل سؤالی بودن جمله اجرا نشد.",
  conditional_rejected: "به‌دلیل شرطی بودن جمله اجرا نشد.",
  narrative_rejected: "به‌دلیل روایی بودن جمله اجرا نشد.",
  cooldown_active: "به‌دلیل فاصلهٔ زمانی ایمن (cooldown) تکرار فرمان نادیده گرفته شد.",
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
  const liveOutcomes = useVoiceLiveOutcomes();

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
  const outcomeByKey = new Map(liveOutcomes.map((record) => [record.key, record]));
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
          setNotice("تنظیمات کلمهٔ بیدارباش ذخیره شد.");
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
    <div dir="rtl" className="space-y-4">
      <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-2xl ${
                running || pttRecording
                  ? "bg-emerald-500/15 text-emerald-600 ring-4 ring-emerald-500/10 dark:text-emerald-400"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {running || pttRecording ? (
                <Mic className="h-5 w-5" />
              ) : (
                <MicOff className="h-5 w-5" />
              )}
            </div>
            <div>
              <p className="text-base font-semibold text-foreground">دستورات صوتی آفلاین</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${currentState.badgeClass}`}
                >
                  {currentState.label}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs text-amber-700 dark:text-amber-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  فقط شبیه‌سازی (بدون ارسال به سخت‌افزار)
                </span>
              </div>
            </div>
          </div>

          <Button
            type="button"
            disabled={busy || (!running && !modelsReady)}
            onClick={() => void handleToggleAlwaysOn()}
            className="gap-2 rounded-xl"
          >
            {running ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {running ? "توقف Always-on" : "شروع Always-on"}
          </Button>
        </div>

        {(status?.lastPartialTranscript || status?.lastFinalTranscript) && (
          <div className="mt-4 space-y-2 rounded-xl bg-muted/50 p-3 text-sm">
            {status.lastPartialTranscript && (
              <div className="flex items-start gap-2 text-muted-foreground">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <span className="font-medium">موقت:</span> {status.lastPartialTranscript}
                </span>
              </div>
            )}
            {status.lastFinalTranscript && (
              <div className="flex items-start gap-2 text-foreground">
                <Activity className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  <span className="font-medium">متن نهایی:</span> {status.lastFinalTranscript}
                </span>
              </div>
            )}
          </div>
        )}

        {errorText && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorText}</span>
          </div>
        )}
        {!running && status?.lastErrorCode && (
          <div className="mt-3 flex flex-col gap-1 rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <span>{friendlyMessage(status.lastErrorCode)}</span>
            {status.lastErrorMessage && (
              <span className="text-[11px] opacity-80">{status.lastErrorMessage}</span>
            )}
          </div>
        )}
        {!pttRecording && status?.ptt?.lastErrorCode && !(!running && status?.lastErrorCode) && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>خطای ضبط دستی: {friendlyMessage(status.ptt.lastErrorCode)}</span>
          </div>
        )}
        {notice && (
          <div className="mt-3 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
            {notice}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-foreground">کلمهٔ بیدارباش (Wake Word)</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              می‌توانی هر عبارت فارسی دلخواهت را انتخاب کنی.
            </p>
          </div>
          <Checkbox
            checked={wakeEnabled}
            onCheckedChange={(checked) => setWakeEnabled(checked === true)}
            aria-label="فعال‌سازی کلمهٔ بیدارباش"
          />
        </div>

        <div className="mt-4 space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="wake-phrase-input" className="text-xs text-muted-foreground">
              عبارت بیدارباش
            </Label>
            <Input
              id="wake-phrase-input"
              value={wakePhrase}
              onChange={(event) => setWakePhrase(event.target.value)}
              placeholder="مثلاً: هی خانه"
              className="rounded-xl"
              disabled={!wakeEnabled}
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {QUICK_WAKE_PHRASES.map((phrase) => (
              <button
                key={phrase}
                type="button"
                disabled={!wakeEnabled}
                onClick={() => setWakePhrase(phrase)}
                className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground transition hover:bg-muted disabled:opacity-50"
              >
                {phrase}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>حساسیت تطبیق</span>
              <span>{Math.round(sensitivity * 100)}٪</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={sensitivity}
              onChange={(event) => setSensitivity(Number(event.target.value))}
              className="w-full accent-primary"
              disabled={!wakeEnabled}
              aria-label="حساسیت کلمهٔ بیدارباش"
            />
            <div className="flex justify-between text-[11px] text-muted-foreground">
              <span>سخت‌گیر (خطای کمتر)</span>
              <span>حساس (بیدارشدن راحت‌تر)</span>
            </div>
          </div>

          {shortPhraseWarning && (
            <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
              این عبارت کوتاه است و ممکن است روی صحبت‌های معمولی بیشتر بیدار شود.
            </p>
          )}
          {status?.wakeWord.higherStandbyPowerExpected && (
            <p className="rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
              در حالت عبارت دلخواه یا خاموش‌بودن Wake Word، مصرف CPU و باتری در زمان شنود بالاتر است.
            </p>
          )}

          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void handleSaveWakeWord()}
            className="w-full rounded-xl sm:w-auto"
          >
            ذخیره تنظیمات Wake Word
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-foreground">ضبط دستی (Push-to-Talk)</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              بدون نیاز به کلمهٔ بیدارباش، از همان مدل و میکروفون مشترک استفاده می‌کند.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy || pttRecording || !modelsReady}
              onClick={() => void handleStartPtt()}
              className="gap-1.5 rounded-xl"
            >
              <Mic className="h-4 w-4" />
              شروع PTT
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || !pttRecording}
              onClick={() => void runAction(() => stopTinyAsrPtt())}
              className="gap-1.5 rounded-xl"
            >
              <Square className="h-3.5 w-3.5" />
              پایان و ثبت
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || !pttRecording}
              onClick={() => void runAction(() => cancelTinyAsrPtt())}
              className="gap-1 rounded-xl"
            >
              <X className="h-4 w-4" />
              لغو
            </Button>
          </div>
        </div>
        {(status?.ptt?.lastPartialTranscript || status?.ptt?.lastFinalTranscript) && (
          <div className="mt-3 rounded-xl bg-muted/50 px-3 py-2 text-xs text-foreground">
            {status.ptt.recording
              ? status.ptt.lastPartialTranscript
              : status.ptt.lastFinalTranscript}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-primary" />
          <p className="text-sm font-semibold text-foreground">مدل‌های صوتی و سرعت پردازش</p>
        </div>

        <div className="mt-3 space-y-2.5">
          {modelList.map((model) => (
            <div
              key={model.id}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 ${
                model.active ? "border-primary/50 bg-primary/5" : "border-border/70"
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-foreground">{model.displayName}</span>
                  {model.active && (
                    <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
                      فعال
                    </span>
                  )}
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                    {model.license}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {model.installed ? `نصب شده • ${formatMb(model.sizeBytes)}` : "نصب نشده"}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {model.installed && !model.active && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={lockedBusy}
                    onClick={() =>
                      void runAction(() => setActiveTinyAsrModel(model.id), "مدل فعال تغییر کرد.")
                    }
                    className="rounded-xl text-xs"
                  >
                    انتخاب
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={lockedBusy}
                  onClick={() =>
                    void runAction(
                      () => importTinyAsrModelFile(model.id),
                      `فایل ${model.displayName} وارد شد.`,
                    )
                  }
                  className="gap-1 rounded-xl text-xs"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  وارد کردن
                </Button>
                {model.installed && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={lockedBusy}
                    onClick={() =>
                      void runAction(() => deleteTinyAsrModel(model.id), "فایل مدل حذف شد.")
                    }
                    aria-label={`حذف ${model.displayName}`}
                    className="rounded-xl px-2 text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 p-3">
            <div>
              <p className="text-sm font-medium text-foreground">Silero VAD (silero_vad.onnx)</p>
              <p className="text-xs text-muted-foreground">
                {status?.vadModel.installed
                  ? `نصب شده • ${formatMb(status.vadModel.sizeBytes)}`
                  : "نصب نشده — برای تشخیص سکوت و گفتار ضروری است"}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={lockedBusy}
              onClick={() =>
                void runAction(() => importTinyAsrVadFile(), "فایل silero_vad.onnx وارد شد.")
              }
              className="gap-1 rounded-xl text-xs"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              وارد کردن
            </Button>
          </div>
        </div>

        <div className="mt-4 space-y-2 border-t border-border/60 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-foreground">پروفایل سرعت و مصرف CPU</span>
            {status?.computeProfile && (
              <span className="text-[11px] text-muted-foreground">
                {status.computeProfile.socTier} • {status.computeProfile.alwaysOnThreads} thread •
                beam=
                {status.computeProfile.alwaysOnBeam}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PRESET_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={lockedBusy}
                onClick={() =>
                  void runAction(
                    () => setTinyAsrComputePreset(opt.id),
                    `پروفایل ${opt.label} ذخیره شد.`,
                  )
                }
                className={`rounded-xl border px-3 py-2 text-xs font-medium transition ${
                  activePreset === opt.id
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:bg-muted"
                } disabled:opacity-50`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-foreground">بازخورد صوتی و ویبره</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              بوق کوتاه و ویبرهٔ ملایم هنگام بیدارباش و نتیجهٔ فرمان.
            </p>
          </div>
          <Checkbox
            checked={voiceLivePrefs.feedbackEnabled}
            onCheckedChange={(checked) => setVoiceFeedbackEnabled(checked === true)}
            aria-label="بازخورد صوتی و ویبره"
          />
        </div>

        <p className="mt-3 text-xs text-muted-foreground">
          نام‌های واقعی خانه در context biasing: {status?.biasPhraseCount ?? 0}
        </p>

        <div className="mt-4 border-t border-border/60 pt-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-foreground">
                اجرای واقعی فرمان‌ها روی دستگاه‌ها
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {voiceLivePrefs.liveDispatchOptIn
                  ? "فرمان‌های مجاز پس از بررسی ایمنی روی دستگاه‌های خانه اجرا می‌شوند."
                  : "حالت شبیه‌سازی ایمن؛ فرمان‌ها فقط شبیه‌سازی و گزارش می‌شوند."}
              </p>
            </div>
            <Checkbox
              checked={voiceLivePrefs.liveDispatchOptIn}
              onCheckedChange={(checked) => handleToggleLiveDispatch(checked === true)}
              aria-label="اجرای واقعی فرمان‌ها روی دستگاه‌ها"
            />
          </div>

          {voiceLivePrefs.liveDispatchOptIn && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                هشدار ایمنی: فرمان‌های صوتی مجاز مستقیم روی دستگاه‌های خانه اجرا می‌شوند. فقط وقتی
                روشنش کن که افراد حاضر در خانه از شنود آفلاین و اجرای صوتی باخبرند.
              </span>
            </div>
          )}

          {pendingLiveConfirm && !voiceLivePrefs.liveDispatchOptIn && (
            <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2">
              <p className="text-xs text-amber-700 dark:text-amber-300">
                از روشن‌کردن اجرای واقعی فرمان‌ها مطمئن هستی؟ فرمان‌های صوتی مجاز پس از بررسی ایمنی
                مستقیم روی دستگاه‌ها اجرا خواهند شد.
              </p>
              <div className="mt-2 flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="rounded-lg text-xs"
                  onClick={() => {
                    setVoiceLiveDispatchOptIn(true);
                    setPendingLiveConfirm(false);
                  }}
                >
                  روشن‌کردن
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="rounded-lg text-xs"
                  onClick={() => setPendingLiveConfirm(false)}
                >
                  انصراف
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-foreground">تاریخچهٔ فرمان‌های شبیه‌سازی‌شده</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || (status?.simulatedProposals.length ?? 0) === 0}
            onClick={() => void runAction(() => clearTinyAsrSimulatedLog())}
            className="rounded-xl text-xs"
          >
            پاک‌کردن
          </Button>
        </div>
        {(status?.simulatedProposals.length ?? 0) === 0 ? (
          <p className="mt-3 text-xs text-muted-foreground">هنوز فرمانی ثبت نشده است.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {[...(status?.simulatedProposals ?? [])].reverse().map((item) => {
              const outcome = outcomeByKey.get(`${item.timestampNs}:${item.commandText}`);

              return (
                <div
                  key={`${item.timestampNs}-${item.commandText}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/50 px-3 py-2 text-xs"
                >
                  <span className="font-medium text-foreground">{item.commandText}</span>
                  <span className="flex flex-wrap items-center gap-2">
                    {outcome?.matchedLabel &&
                      (outcome.outcome === "executed" || outcome.outcome === "simulated") && (
                        <span className="font-medium text-emerald-600 dark:text-emerald-400">
                          → {outcome.matchedLabel}
                        </span>
                      )}
                    {outcome?.outcome === "awaiting_confirmation" && (
                      <span className="font-medium text-amber-600 dark:text-amber-400">
                        در انتظار تأیید
                      </span>
                    )}
                    {outcome?.outcome === "rejected" && outcome.reasonCode && (
                      <span className="font-medium text-destructive">
                        {voiceSafetyReasonLabel(outcome.reasonCode)}
                      </span>
                    )}
                    <span className="text-muted-foreground">{item.wakeMode}</span>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div
        aria-disabled="true"
        className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-border bg-muted/30 p-4 opacity-80"
      >
        <div className="flex items-center gap-3">
          <Lock className="h-4 w-4 text-muted-foreground" />
          <div>
            <p className="text-sm font-medium text-foreground">
              تشخیص گوینده (Speaker Verification)
            </p>
            <p className="text-xs text-muted-foreground">احراز هویت صوتی فعلاً غیرفعال است.</p>
          </div>
        </div>
        <div className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
          <p>به‌زودی</p>
        </div>
      </div>

      <div className="rounded-2xl border border-border/70 bg-card">
        <button
          type="button"
          onClick={() => setShowDebug((prev) => !prev)}
          className="flex w-full items-center justify-between px-4 py-3 text-xs font-medium text-muted-foreground"
        >
          <span>اطلاعات فنی و دیباگ</span>
          {showDebug ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        {showDebug && status && (
          <div className="grid grid-cols-2 gap-2 border-t border-border/60 p-4 text-xs text-muted-foreground sm:grid-cols-3">
            <div>فریم‌های پردازش‌شده: {status.framesProcessed}</div>
            <div>بیدارشدن زودهنگام: {status.earlyWakeCount ?? 0}</div>
            <div>Wake تنها: {status.wakeOnlyCount}</div>
            <div>فیلترشده: {status.falseWakeFilteredCount}</div>
            <div>لغو سریع نویز: {status.fastNoiseCancelCount ?? 0}</div>
            <div>big cores پین‌شده: {status.computeProfile?.pinnedBigCoresCount ?? 0}</div>
            <div>آخرین خطا: {status.lastErrorCode || "—"}</div>
            <div>
              نسخهٔ موتور:{" "}
              {status.engineVersion && status.engineVersion > 0 ? `v${status.engineVersion}` : "—"}
            </div>
            <div>دلیل رد: {status.lastRejectReason || "—"}</div>
            <div>مدل فعال: {status.activeModelId ?? status.modelId}</div>
          </div>
        )}
      </div>
    </div>
  );
}
