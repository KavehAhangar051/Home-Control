"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requestAndroidPermission } from "@/lib/capacitor/android-permissions";
import {
  cancelTinyAsrPtt,
  clearTinyAsrSimulatedLog,
  getTinyAsrSimulationStatus,
  importTinyAsrModelFile,
  importTinyAsrVadFile,
  isAndroidTinyAsrAvailable,
  saveTinyAsrWakeWordConfig,
  startTinyAsrPtt,
  startTinyAsrSimulation,
  stopTinyAsrPtt,
  stopTinyAsrSimulation,
  subscribeTinyAsrSimulationStatus,
  type TinyAsrSimulationStatus,
} from "@/lib/capacitor/tinyasr-simulation";

const DEFAULT_PHRASE = "هی خانه";
const DEFAULT_SENSITIVITY = 0.65;
const BYTES_PER_MEGABYTE = 1024 * 1024;

const ERROR_MESSAGES: Record<string, string> = {
  record_audio_permission_denied: "مجوز میکروفون داده نشده است.",
  asr_model_not_installed: "مدل ASR نصب نشده است.",
  vad_model_not_installed: "مدل VAD نصب نشده است.",
  always_on_service_running: "سرویس قدیمی Always-on را خاموش کنید، سپس شبیه‌سازی را شروع کنید.",
  audio_record_open_failed: "میکروفون باز نشد.",
  model_import_cancelled: "انتخاب فایل لغو شد.",
  model_uri_missing: "فایلی انتخاب نشده است.",
  model_import_failed: "نصب مدل ناموفق بود.",
  model_size_mismatch: "حجم فایل با مقدار موردانتظار یکی نیست.",
  model_size_invalid: "حجم فایل نامعتبر است.",
  model_too_large: "حجم فایل بیشتر از حد مجاز است.",
  model_path_invalid: "نام فایل مدل نامعتبر است.",
  model_sha256_mismatch: "هش فایل مدل با مقدار موردانتظار یکی نیست.",
  sample_rate_mismatch: "نرخ نمونه‌برداری مدل با میکروفون سازگار نیست.",
  simulation_start_failed: "شروع شبیه‌سازی ناموفق بود.",
  simulation_load_failed: "بارگذاری مدل‌ها ناموفق بود.",
};

const MODE_LABELS: Record<string, string> = {
  DISABLED: "خاموش",
  DEDICATED_KWS: "کلمه کلیدی ثابت",
  CUSTOM_PHRASE_VAD_GATED_ASR: "عبارت دلخواه (ASR)",
};

function readErrorCode(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    // Capacitor rejects with code/message; call.reject(code) leaves code empty.
    const candidate = [
      "code" in error ? error.code : undefined,
      "message" in error ? error.message : undefined,
    ].find((value) => typeof value === "string" && value.length > 0);
    if (typeof candidate === "string") return candidate;
  }
  return "unknown_error";
}

function describeErrorCode(code: string): string {
  return ERROR_MESSAGES[code] ?? `خطا: ${code}`;
}

function formatMegabytes(sizeBytes: number): string {
  return `${(sizeBytes / BYTES_PER_MEGABYTE).toFixed(1)} MB`;
}

function modelLabel(installed: boolean, sizeBytes: number): string {
  return installed ? `نصب شده — ${formatMegabytes(sizeBytes)}` : "نصب نشده";
}

export default function TinyAsrSimulationPanel() {
  const available = isAndroidTinyAsrAvailable();

  const [status, setStatus] = useState<TinyAsrSimulationStatus | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [phrase, setPhrase] = useState(DEFAULT_PHRASE);
  const [sensitivity, setSensitivity] = useState(DEFAULT_SENSITIVITY);
  const [formSeeded, setFormSeeded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [phraseError, setPhraseError] = useState("");
  const [shortPhraseWarning, setShortPhraseWarning] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const next = await getTinyAsrSimulationStatus();
      if (next) setStatus(next);
    } catch (error) {
      setMessage(describeErrorCode(readErrorCode(error)));
    }
  }, []);

  useEffect(() => {
    if (!available) return;
    void refresh();
  }, [available, refresh]);

  useEffect(() => {
    if (!status || formSeeded) return;
    setEnabled(status.wakeWord.enabled);
    setPhrase(status.wakeWord.phrase);
    setSensitivity(status.wakeWord.sensitivity);
    setFormSeeded(true);
  }, [status, formSeeded]);

  const running = status?.running === true;
  const pttRecording = status?.ptt.recording === true;

  useEffect(() => {
    if (!available) return;
    let cancelled = false;
    let unsubscribe: (() => Promise<void>) | null = null;
    void subscribeTinyAsrSimulationStatus((next) => setStatus(next)).then((remove) => {
      if (cancelled) {
        void remove?.();
      } else {
        unsubscribe = remove;
      }
    });
    return () => {
      cancelled = true;
      void unsubscribe?.();
    };
  }, [available]);

  if (!available) return null;

  const asrInstalled = status?.asrModel.installed === true;
  const vadInstalled = status?.vadModel.installed === true;
  const bothModelsReady = asrInstalled && vadInstalled;
  const proposals = status ? [...status.simulatedProposals].reverse() : [];

  const runAction = async (
    action: () => Promise<TinyAsrSimulationStatus | null>,
    okMessage: string,
  ) => {
    setBusy(true);
    try {
      const next = await action();
      if (next) setStatus(next);
      setMessage(okMessage);
    } catch (error) {
      setMessage(describeErrorCode(readErrorCode(error)));
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const saveWakeWord = async () => {
    setBusy(true);
    try {
      const result = await saveTinyAsrWakeWordConfig({ enabled, phrase, sensitivity });
      if (result) {
        setStatus(result);
        setShortPhraseWarning(result.shortPhraseWarning);
        setPhraseError(
          result.valid ? "" : describeErrorCode(result.validationError || "unknown_error"),
        );
        setMessage(result.valid ? "تنظیمات Wake Word ذخیره شد." : "");
      }
    } catch (error) {
      setMessage(describeErrorCode(readErrorCode(error)));
    } finally {
      setBusy(false);
    }
  };

  const startPushToTalk = async () => {
    setBusy(true);
    try {
      const permission = await requestAndroidPermission("microphone");
      if (permission !== "granted") {
        setMessage(describeErrorCode("record_audio_permission_denied"));
        return;
      }
      const next = await startTinyAsrPtt();
      if (next) setStatus(next);
      setMessage("PTT فعال شد. وقتی تمام شد، دکمه ثبت را بزنید.");
    } catch (error) {
      setMessage(describeErrorCode(readErrorCode(error)));
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const startSimulation = async () => {
    setBusy(true);
    try {
      const permission = await requestAndroidPermission("microphone");
      if (permission !== "granted") {
        setMessage(describeErrorCode("record_audio_permission_denied"));
        return;
      }
      const next = await startTinyAsrSimulation();
      if (next) setStatus(next);
      setMessage("شبیه‌سازی شروع شد.");
    } catch (error) {
      setMessage(describeErrorCode(readErrorCode(error)));
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-labelledby="tinyasr-simulation-title"
      className="min-w-0 space-y-fluid-sm rounded-xl border border-border-color bg-card-bg-solid p-3 text-start"
      dir="rtl"
    >
      <p id="tinyasr-simulation-title" className="font-semibold">
        آزمایش آفلاین Wake Word و ASR (فقط شبیه‌سازی — هیچ فرمانی به سخت‌افزار ارسال نمی‌شود)
      </p>

      {message ? (
        <p role="status" className="text-xs leading-6 text-text-secondary">
          {message}
        </p>
      ) : null}

      <div className="space-y-2">
        <p className="font-medium">مدل‌ها</p>
        <p className="text-xs leading-6 text-text-secondary">
          مدل ASR (en-fa.tzf): {modelLabel(asrInstalled, status?.asrModel.sizeBytes ?? 0)}
        </p>
        <p className="text-xs leading-6 text-text-secondary">
          مدل VAD (silero_vad.onnx): {modelLabel(vadInstalled, status?.vadModel.sizeBytes ?? 0)}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={busy || running}
            onClick={() => void runAction(importTinyAsrModelFile, "مدل en-fa.tzf نصب شد.")}
          >
            انتخاب فایل en-fa.tzf
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy || running}
            onClick={() => void runAction(() => importTinyAsrVadFile(), "مدل VAD نصب شد.")}
          >
            انتخاب فایل silero_vad.onnx
          </Button>
        </div>
      </div>

      <div className="space-y-2 border-t border-border-color pt-2">
        <p className="font-medium">Wake Word</p>
        <div className="flex items-center gap-2">
          <Checkbox
            checked={enabled}
            onCheckedChange={setEnabled}
            aria-label="فعال‌سازی Wake Word"
          />
          <Label>فعال</Label>
        </div>
        <div className="space-y-1">
          <Label htmlFor="tinyasr-wake-phrase">عبارت فارسی</Label>
          <Input
            id="tinyasr-wake-phrase"
            dir="rtl"
            value={phrase}
            onChange={(event) => setPhrase(event.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="tinyasr-wake-sensitivity">حساسیت: {sensitivity.toFixed(2)}</Label>
          <input
            id="tinyasr-wake-sensitivity"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={sensitivity}
            onChange={(event) => setSensitivity(Number(event.target.value))}
            className="w-full accent-accent3"
          />
        </div>
        {phraseError ? (
          <p role="alert" className="text-xs leading-6 text-destructive">
            {phraseError}
          </p>
        ) : null}
        {shortPhraseWarning ? (
          <p className="text-xs leading-6 text-text-secondary">
            عبارت کوتاه است؛ احتمال تشخیص اشتباه بیشتر می‌شود.
          </p>
        ) : null}
        {status?.wakeWord.higherStandbyPowerExpected ? (
          <p className="text-xs leading-6 text-text-secondary">
            مصرف CPU و باتری در حالت عبارت دلخواه یا خاموش‌بودن Wake Word بالاتر است.
          </p>
        ) : null}
        <Button
          type="button"
          variant="outline"
          disabled={busy || running}
          onClick={() => void saveWakeWord()}
        >
          ذخیره Wake Word
        </Button>
      </div>

      <div className="space-y-2 border-t border-border-color pt-2">
        <p className="font-medium">کنترل شبیه‌سازی</p>
        <p className="text-xs leading-6 text-text-secondary">
          قبل از شروع، سرویس قدیمی Always-on را خاموش نگه دارید.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="accent"
            disabled={busy || running || !bothModelsReady}
            onClick={() => void startSimulation()}
          >
            شروع شبیه‌سازی
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy || !running}
            onClick={() => void runAction(stopTinyAsrSimulation, "شبیه‌سازی متوقف شد.")}
          >
            توقف
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy || running}
            onClick={() => void runAction(clearTinyAsrSimulatedLog, "لاگ پاک شد.")}
          >
            پاک‌کردن لاگ
          </Button>
        </div>
      </div>

      <div className="space-y-2 border-t border-border-color pt-2">
        <p className="font-medium">Push-to-Talk (فقط شبیه‌سازی)</p>
        <p className="text-xs leading-6 text-text-secondary">
          صدا فقط هنگام PTT ضبط می‌شود و همان میکروفون و همان مدل را استفاده می‌کند.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="accent"
            disabled={busy || pttRecording || !(running || bothModelsReady)}
            onClick={() => void startPushToTalk()}
          >
            شروع PTT
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy || !pttRecording}
            onClick={() => void runAction(stopTinyAsrPtt, "PTT ثبت شد.")}
          >
            پایان و ثبت
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy || !pttRecording}
            onClick={() => void runAction(cancelTinyAsrPtt, "PTT لغو شد.")}
          >
            لغو PTT
          </Button>
        </div>
        {status ? (
          <div className="space-y-1 text-xs leading-6 text-text-secondary">
            <p>وضعیت PTT: {status.ptt.state}</p>
            <p>متن موقت PTT (اجرا نمی‌شود): {status.ptt.lastPartialTranscript || "—"}</p>
            <p>متن نهایی PTT: {status.ptt.lastFinalTranscript || "—"}</p>
            <p>دلیل رد PTT: {status.ptt.lastRejectReason || "—"}</p>
          </div>
        ) : null}
      </div>

      {status ? (
        <div className="space-y-1 border-t border-border-color pt-2 text-xs leading-6 text-text-secondary">
          <p>وضعیت: {status.state}</p>
          <p>
            حالت Wake Word: {MODE_LABELS[status.wakeWord.activeMode] ?? status.wakeWord.activeMode}
          </p>
          <p>فریم‌های پردازش‌شده: {status.framesProcessed}</p>
          <p>تشخیص‌های بیدارباش: {status.wakeOnlyCount}</p>
          <p>بیدارباش‌های فیلترشده: {status.falseWakeFilteredCount}</p>
          <p>آخرین خطا: {status.lastErrorCode || "—"}</p>
          <p>دلیل رد آخرین فرمان: {status.lastRejectReason || "—"}</p>
          <p>متن موقت (اجرا نمی‌شود): {status.lastPartialTranscript || "—"}</p>
          <p>متن نهایی: {status.lastFinalTranscript || "—"}</p>
        </div>
      ) : null}

      <div className="space-y-1 border-t border-border-color pt-2">
        <p className="font-medium">فرمان‌های شبیه‌سازی‌شده (جدیدترین اول)</p>
        {proposals.length === 0 ? (
          <p className="text-xs leading-6 text-text-secondary">هنوز فرمانی ثبت نشده است.</p>
        ) : (
          <ul className="space-y-1 text-xs leading-6">
            {proposals.map((item) => (
              <li
                key={`${item.timestampNs}-${item.commandText}`}
                className="rounded-lg bg-card-bg p-2"
              >
                {item.commandText}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div
        aria-disabled="true"
        className="rounded-xl border border-dashed border-border-color p-3 text-xs leading-6 text-text-muted opacity-60"
      >
        <p className="font-medium">تشخیص گوینده</p>
        <p>به‌زودی</p>
      </div>
    </section>
  );
}
