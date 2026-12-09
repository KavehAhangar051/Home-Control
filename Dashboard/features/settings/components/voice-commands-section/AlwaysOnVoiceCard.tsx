"use client";

import { BatteryCharging, Radio, ShieldCheck, Sparkles, Volume2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { buildVoskGrammarHints, useIoTStore, usePreferencesStore } from "@/features/iot";
import { soundManager } from "@/lib/audio";
import {
  type AndroidAlwaysOnVoiceSensitivity,
  type AndroidAlwaysOnVoiceStatus,
  AndroidRuntimePermissions,
  getAndroidAlwaysOnVoiceState,
  requestAndroidBatteryOptimizationExemption,
  startAndroidAlwaysOnVoice,
  stopAndroidAlwaysOnVoice,
  updateAndroidAlwaysOnVoiceConfig,
} from "@/lib/capacitor/android-permissions";
import { triggerHaptic } from "@/lib/haptics";

interface AlwaysOnVoiceCardProps {
  hasActiveModel: boolean;
}

function formatServiceStatus(running: boolean, status: AndroidAlwaysOnVoiceStatus): string {
  if (!running) return "خاموش · میکروفون فقط هنگام فشردن دکمه فعال می‌شود";
  if (status === "starting") return "در حال آماده‌سازی سرویس میکروفون…";
  if (status === "paused") return "موقتاً متوقف (تماس تلفنی یا ضبط دستی)";
  if (status === "error") return "متوقف‌شده به‌دلیل خطا";

  return "روشن · گوش دادن آفلاین در پس‌زمینه و حالت صفحه خاموش";
}

function formatAlwaysOnError(error: unknown): string {
  const message = error instanceof Error ? error.message.trim() : "";

  if (!message) return "تغییر وضعیت گوش دادن همیشگی ناموفق بود.";

  const lower = message.toLowerCase();

  if (lower.includes("not implemented") || lower.includes("unimplemented")) {
    return "گوش دادن همیشگی نیازمند نصب نسخه جدید اپ اندروید (APK) است.";
  }

  return message;
}

export function AlwaysOnVoiceCard({ hasActiveModel }: AlwaysOnVoiceCardProps) {
  const showToast = useIoTStore((s) => s.showToast);
  const animationsEnabled = usePreferencesStore((s) => s.animationsEnabled);
  const alwaysOnVoiceEnabled = usePreferencesStore((s) => s.alwaysOnVoiceEnabled);
  const setAlwaysOnVoiceEnabled = usePreferencesStore((s) => s.setAlwaysOnVoiceEnabled);
  const voskGrammarBiasEnabled = usePreferencesStore((s) => s.voskGrammarBiasEnabled);
  const setVoskGrammarBiasEnabled = usePreferencesStore((s) => s.setVoskGrammarBiasEnabled);
  const alwaysOnWakeWordEnabled = usePreferencesStore((s) => s.alwaysOnWakeWordEnabled);
  const setAlwaysOnWakeWordEnabled = usePreferencesStore((s) => s.setAlwaysOnWakeWordEnabled);
  const alwaysOnWakeWord = usePreferencesStore((s) => s.alwaysOnWakeWord);
  const setAlwaysOnWakeWord = usePreferencesStore((s) => s.setAlwaysOnWakeWord);
  const alwaysOnSensitivity = usePreferencesStore((s) => s.alwaysOnSensitivity);
  const setAlwaysOnSensitivity = usePreferencesStore((s) => s.setAlwaysOnSensitivity);
  const alwaysOnFeedbackNotification = usePreferencesStore((s) => s.alwaysOnFeedbackNotification);
  const setAlwaysOnFeedbackNotification = usePreferencesStore(
    (s) => s.setAlwaysOnFeedbackNotification,
  );

  const [serviceRunning, setServiceRunning] = useState(false);
  const [serviceStatus, setServiceStatus] = useState<AndroidAlwaysOnVoiceStatus>("stopped");
  const [batteryExempt, setBatteryExempt] = useState(true);
  const [toggling, setToggling] = useState(false);

  const refreshState = useCallback(async () => {
    const nativeState = await getAndroidAlwaysOnVoiceState();
    setServiceRunning(nativeState.running);
    setServiceStatus(nativeState.status);
    setBatteryExempt(nativeState.batteryOptimizationIgnored);
  }, []);

  useEffect(() => {
    let active = true;
    let removeListener: (() => Promise<void>) | null = null;

    void refreshState();

    void AndroidRuntimePermissions.addListener("alwaysOnVoiceStateChanged", (event) => {
      if (!active) return;

      setServiceRunning(event.running);
      setServiceStatus(event.status);
    })
      .then((handle) => {
        if (!active) {
          void handle.remove();

          return;
        }

        removeListener = handle.remove;
      })
      .catch(() => undefined);

    const onVisibility = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        void refreshState();
      }
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }

    return () => {
      active = false;

      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibility);
      }

      if (removeListener) void removeListener();
    };
  }, [refreshState]);

  const buildPayload = useCallback(
    (overrides?: {
      grammarBiasEnabled?: boolean;
      sensitivity?: AndroidAlwaysOnVoiceSensitivity;
      wakeWordLabel?: string;
    }) => {
      const { segments, voiceCommands } = useIoTStore.getState();
      const grammarEnabled = overrides?.grammarBiasEnabled ?? voskGrammarBiasEnabled;
      const wakeLabel =
        overrides?.wakeWordLabel ?? (alwaysOnWakeWordEnabled ? alwaysOnWakeWord.trim() : "");

      return {
        grammarBiasEnabled: grammarEnabled,
        grammarPhrases: grammarEnabled
          ? buildVoskGrammarHints({ segments, voiceCommands, wakeWord: wakeLabel })
          : [],
        sensitivity: overrides?.sensitivity ?? alwaysOnSensitivity,
        wakeWordLabel: wakeLabel,
      };
    },
    [alwaysOnSensitivity, alwaysOnWakeWord, alwaysOnWakeWordEnabled, voskGrammarBiasEnabled],
  );

  const handleToggleAlwaysOn = async () => {
    if (toggling) return;

    if (!hasActiveModel && !serviceRunning) {
      showToast("برای گوش دادن همیشگی، ابتدا یک مدل محلی Vosk نصب و فعال کنید.", "error");

      return;
    }

    setToggling(true);
    const nextEnabled = !serviceRunning;

    try {
      if (nextEnabled) {
        const result = await startAndroidAlwaysOnVoice(buildPayload());
        setServiceRunning(result.running);
        setServiceStatus(result.status);
        setAlwaysOnVoiceEnabled(true);
        soundManager.playToggleOn();
        triggerHaptic("toggleOn");
        showToast("گوش دادن همیشگی فعال شد؛ از نوار اعلان هم قابل توقف است.", "success");
      } else {
        await stopAndroidAlwaysOnVoice();
        setServiceRunning(false);
        setServiceStatus("stopped");
        setAlwaysOnVoiceEnabled(false);
        soundManager.playToggleOff();
        triggerHaptic("toggleOff");
      }
    } catch (error) {
      setAlwaysOnVoiceEnabled(false);
      showToast(formatAlwaysOnError(error), "error");
    } finally {
      setToggling(false);
    }
  };

  const handleToggleGrammarBias = () => {
    const next = !voskGrammarBiasEnabled;
    setVoskGrammarBiasEnabled(next);
    triggerHaptic(next ? "toggleOn" : "toggleOff");
    void updateAndroidAlwaysOnVoiceConfig(buildPayload({ grammarBiasEnabled: next }));
  };

  const handleSensitivityChange = (value: string) => {
    if (value !== "quiet" && value !== "balanced" && value !== "noisy") return;

    setAlwaysOnSensitivity(value);
    void updateAndroidAlwaysOnVoiceConfig(buildPayload({ sensitivity: value }));
  };

  const handleToggleWakeWord = () => {
    const next = !alwaysOnWakeWordEnabled;
    setAlwaysOnWakeWordEnabled(next);
    triggerHaptic(next ? "toggleOn" : "toggleOff");
    void updateAndroidAlwaysOnVoiceConfig(
      buildPayload({ wakeWordLabel: next ? alwaysOnWakeWord.trim() : "" }),
    );
  };

  const handleRequestBatteryExemption = async () => {
    try {
      const result = await requestAndroidBatteryOptimizationExemption();

      if (result.ignored) {
        setBatteryExempt(true);
        showToast("معافیت باتری از قبل فعال است.", "success");
      }
    } catch (error) {
      showToast(formatAlwaysOnError(error), "error");
    }
  };

  const isEnabled = serviceRunning || alwaysOnVoiceEnabled;

  return (
    <div className="space-y-2.5 border-t border-border-color pt-3.5 text-right">
      <Toggle
        variant="outline"
        pressed={voskGrammarBiasEnabled}
        onPressedChange={handleToggleGrammarBias}
        aria-label={
          voskGrammarBiasEnabled
            ? "تقویت دقت و سرعت Vosk با گرامر هوشمند · روشن"
            : "تقویت دقت و سرعت Vosk با گرامر هوشمند · خاموش"
        }
        className={`switch-toggle h-auto min-h-14 flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-right transition-[background-color,border-color] duration-150 ${
          voskGrammarBiasEnabled
            ? "border-accent3/60 bg-card-bg"
            : "border-border-color bg-card-bg hover:bg-card-hover-bg"
        }`}
      >
        <div className="min-w-0 flex-1 space-y-0.5 text-right">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-text-primary">
            <Sparkles className="size-3.5 shrink-0 text-accent3" aria-hidden="true" />
            تقویت دقت و سرعت Vosk (گرامر هوشمند)
          </span>
          <span className="block text-[11px] leading-5 text-text-muted">
            تمرکز مدل روی نام تجهیزات و فرمان‌های تعریف‌شده؛ کاهش خطا در گفتار محاوره‌ای
          </span>
        </div>
        <GrainToggleEffect
          value={voskGrammarBiasEnabled}
          size="sm"
          onColor="var(--accent3)"
          offColor="var(--bg-main)"
          reducedMotion={!animationsEnabled}
          className="shrink-0"
        />
      </Toggle>

      <Toggle
        variant="outline"
        pressed={serviceRunning}
        disabled={toggling || (!hasActiveModel && !serviceRunning)}
        onPressedChange={() => void handleToggleAlwaysOn()}
        aria-label={
          serviceRunning
            ? "گوش دادن همیشگی در پس‌زمینه و صفحه خاموش · روشن"
            : "گوش دادن همیشگی در پس‌زمینه و صفحه خاموش · خاموش"
        }
        className={`switch-toggle h-auto min-h-16 flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-right transition-[background-color,border-color] duration-150 ${
          serviceRunning
            ? "border-accent3 bg-card-hover-bg"
            : "border-border-color bg-card-bg hover:bg-card-hover-bg"
        }`}
      >
        <div className="min-w-0 flex-1 space-y-0.5 text-right">
          <span
            className={`flex items-center gap-1.5 text-xs font-semibold ${
              serviceRunning ? "text-accent3" : "text-text-primary"
            }`}
          >
            <Radio className="size-3.5 shrink-0" aria-hidden="true" />
            گوش دادن همیشگی (پس‌زمینه و صفحه خاموش)
          </span>
          <span className="block text-[11px] leading-5 text-text-muted">
            {hasActiveModel
              ? formatServiceStatus(serviceRunning, serviceStatus)
              : "برای فعال‌سازی، ابتدا یک مدل محلی Vosk معرفی و انتخاب کنید"}
          </span>
        </div>
        <GrainToggleEffect
          value={serviceRunning}
          size="sm"
          onColor="var(--accent3)"
          offColor="var(--bg-main)"
          reducedMotion={!animationsEnabled}
          className="shrink-0"
        />
      </Toggle>

      <AutoHeight deps={[isEnabled, alwaysOnWakeWordEnabled, batteryExempt]}>
        {hasActiveModel && (
          <div className="space-y-2.5 rounded-xl border border-border-color bg-card-bg p-3">
            <div className="space-y-1.5">
              <label
                htmlFor="always-on-sensitivity"
                className="flex items-center gap-1.5 text-xs font-medium text-text-primary"
              >
                <Volume2 className="size-3.5 text-text-secondary" aria-hidden="true" />
                حساسیت فیلتر سکوت و نویز محیط
              </label>
              <Select
                id="always-on-sensitivity"
                value={alwaysOnSensitivity}
                onChange={(e) => handleSensitivityChange(e.target.value)}
              >
                <option value="quiet">محیط آرام · حساسیت بالا برای فاصله بیشتر</option>
                <option value="balanced">متعادل · پیشنهادی برای استفاده روزمره در خانه</option>
                <option value="noisy">محیط شلوغ · فیلتر قوی صدای تلویزیون و رفت‌وآمد</option>
              </Select>
            </div>

            <Toggle
              variant="outline"
              pressed={alwaysOnWakeWordEnabled}
              onPressedChange={handleToggleWakeWord}
              aria-label={
                alwaysOnWakeWordEnabled
                  ? "نیاز به کلمه بیدارباش · روشن"
                  : "نیاز به کلمه بیدارباش · خاموش"
              }
              className="switch-toggle h-auto min-h-12 flex w-full items-center justify-between gap-3 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5 text-right"
            >
              <div className="min-w-0 flex-1 space-y-0.5 text-right">
                <span className="flex items-center gap-1.5 text-xs font-medium text-text-primary">
                  <ShieldCheck
                    className="size-3.5 shrink-0 text-text-secondary"
                    aria-hidden="true"
                  />
                  کلمه بیدارباش اختیاری
                </span>
                <span className="block text-[11px] leading-5 text-text-muted">
                  {alwaysOnWakeWordEnabled
                    ? "فرمان فقط پس از گفتن عبارت بیدارباش اجرا می‌شود"
                    : "خاموش · استخراج مستقیم فرمان از گفتار طبیعی روزمره"}
                </span>
              </div>
              <GrainToggleEffect
                value={alwaysOnWakeWordEnabled}
                size="sm"
                onColor="var(--accent3)"
                offColor="var(--bg-main)"
                reducedMotion={!animationsEnabled}
                className="shrink-0"
              />
            </Toggle>

            {alwaysOnWakeWordEnabled && (
              <div className="space-y-1">
                <label
                  htmlFor="always-on-wake-word"
                  className="block text-[11px] font-medium text-text-secondary"
                >
                  عبارت بیدارباش
                </label>
                <Input
                  id="always-on-wake-word"
                  value={alwaysOnWakeWord}
                  onChange={(e) => setAlwaysOnWakeWord(e.target.value)}
                  placeholder="مثلاً: هی خانه"
                  maxLength={32}
                />
              </div>
            )}

            <Toggle
              variant="outline"
              pressed={alwaysOnFeedbackNotification}
              onPressedChange={() => {
                const next = !alwaysOnFeedbackNotification;
                setAlwaysOnFeedbackNotification(next);
                triggerHaptic(next ? "toggleOn" : "toggleOff");
              }}
              aria-label={
                alwaysOnFeedbackNotification
                  ? "اعلان تایید با صفحه خاموش · روشن"
                  : "اعلان تایید با صفحه خاموش · خاموش"
              }
              className="switch-toggle h-auto min-h-12 flex w-full items-center justify-between gap-3 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5 text-right"
            >
              <div className="min-w-0 flex-1 text-right">
                <span className="block text-xs font-medium text-text-primary">
                  اعلان تایید هنگام اجرای فرمان با صفحه خاموش
                </span>
              </div>
              <GrainToggleEffect
                value={alwaysOnFeedbackNotification}
                size="sm"
                onColor="var(--accent3)"
                offColor="var(--bg-main)"
                reducedMotion={!animationsEnabled}
                className="shrink-0"
              />
            </Toggle>

            {!batteryExempt && (
              <button
                type="button"
                onClick={() => void handleRequestBatteryExemption()}
                className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5 text-right text-xs font-medium text-text-primary transition-colors hover:bg-card-hover-bg"
              >
                <span className="flex items-center gap-2">
                  <BatteryCharging className="size-4 shrink-0 text-accent3" aria-hidden="true" />
                  معافیت از محدودیت باتری اندروید (برای پایداری با صفحه خاموش)
                </span>
              </button>
            )}
          </div>
        )}
      </AutoHeight>
    </div>
  );
}
