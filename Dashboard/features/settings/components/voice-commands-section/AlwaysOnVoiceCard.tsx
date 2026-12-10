"use client";

import {
  BatteryCharging,
  ChevronDown,
  HelpCircle,
  MessageSquareOff,
  Radio,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Volume2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AutoHeight } from "@/components/animate-ui/primitives/effects";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { buildVoskGrammarHints, useIoTStore, usePreferencesStore } from "@/features/iot";
import { getSafeVoiceGroupNames } from "@/components/MasterHeader/VoiceCommandButton/utils";
import { soundManager } from "@/lib/audio";
import {
  type AndroidAlwaysOnVoiceSensitivity,
  type AndroidAlwaysOnVoiceStatus,
  AndroidRuntimePermissions,
  getAndroidAlwaysOnVoiceState,
  openAndroidOemBackgroundSettings,
  requestAndroidBatteryOptimizationExemption,
  startAndroidAlwaysOnVoice,
  stopAndroidAlwaysOnVoice,
  updateAndroidAlwaysOnVoiceConfig,
} from "@/lib/capacitor/android-permissions";
import { triggerHaptic } from "@/lib/haptics";

const DEFAULT_WAKE_WORD = "هی خانه";

interface AlwaysOnVoiceCardProps {
  hasActiveModel: boolean;
}

function formatServiceStatus(running: boolean, status: AndroidAlwaysOnVoiceStatus): string {
  if (!running) return "خاموش · میکروفون فقط هنگام فشردن دکمه فعال می‌شود";

  if (status === "starting") return "در حال آماده‌سازی سرویس میکروفون…";

  if (status === "battery_paused") {
    return "موقتاً متوقف برای صرفه‌جویی باتری (زیر ۱۵٪) · پس از شارژ ادامه می‌یابد";
  }

  if (status === "paused") return "موقتاً متوقف (تماس تلفنی یا ضبط دستی)";

  if (status === "error") return "متوقف‌شده به‌دلیل خطا";

  return "روشن · گوش دادن آفلاین در پس‌زمینه و حالت صفحه خاموش";
}

function formatAlwaysOnError(rawMessage: string): string {
  const message = rawMessage.trim();

  if (!message) return "تغییر وضعیت گوش دادن همیشگی ناموفق بود.";

  const lower = message.toLowerCase();

  if (lower.includes("not implemented") || lower.includes("unimplemented")) {
    return "این قابلیت نیازمند نصب نسخه جدید اپ اندروید (APK) است.";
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

  const alwaysOnConversationGuardEnabled = usePreferencesStore(
    (s) => s.alwaysOnConversationGuardEnabled,
  );

  const setAlwaysOnConversationGuardEnabled = usePreferencesStore(
    (s) => s.setAlwaysOnConversationGuardEnabled,
  );

  const alwaysOnLowBatteryGuardEnabled = usePreferencesStore(
    (s) => s.alwaysOnLowBatteryGuardEnabled,
  );

  const setAlwaysOnLowBatteryGuardEnabled = usePreferencesStore(
    (s) => s.setAlwaysOnLowBatteryGuardEnabled,
  );

  const [serviceRunning, setServiceRunning] = useState(false);
  const [serviceStatus, setServiceStatus] = useState<AndroidAlwaysOnVoiceStatus>("stopped");
  const [batteryExempt, setBatteryExempt] = useState(true);
  const [manufacturer, setManufacturer] = useState("");
  const [oemRecommended, setOemRecommended] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [toggling, setToggling] = useState(false);

  const refreshState = useCallback(async () => {
    const nativeState = await getAndroidAlwaysOnVoiceState();
    setServiceRunning(nativeState.running);
    setServiceStatus(nativeState.status);
    setBatteryExempt(nativeState.batteryOptimizationIgnored);
    setManufacturer(nativeState.manufacturer ?? "");
    setOemRecommended(Boolean(nativeState.oemOptimizationRecommended));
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
      lowBatteryGuardEnabled?: boolean;
      conversationGuardEnabled?: boolean;
    }) => {
      const { segments, voiceCommands } = useIoTStore.getState();
      const safeGroupNames = getSafeVoiceGroupNames(segments, segments);
      const grammarEnabled = overrides?.grammarBiasEnabled ?? voskGrammarBiasEnabled;

      const resolvedWake =
        overrides?.wakeWordLabel ??
        (alwaysOnWakeWordEnabled ? alwaysOnWakeWord.trim() || DEFAULT_WAKE_WORD : "");

      return {
        grammarBiasEnabled: grammarEnabled,
        grammarPhrases: grammarEnabled
          ? buildVoskGrammarHints({
              segments,
              groupNames: safeGroupNames,
              voiceCommands,
              wakeWord: resolvedWake,
            })
          : [],
        sensitivity: overrides?.sensitivity ?? alwaysOnSensitivity,
        wakeWordLabel: resolvedWake,
        lowBatteryGuardEnabled: overrides?.lowBatteryGuardEnabled ?? alwaysOnLowBatteryGuardEnabled,
        conversationGuardEnabled:
          overrides?.conversationGuardEnabled ?? alwaysOnConversationGuardEnabled,
      };
    },
    [
      alwaysOnConversationGuardEnabled,
      alwaysOnLowBatteryGuardEnabled,
      alwaysOnSensitivity,
      alwaysOnWakeWord,
      alwaysOnWakeWordEnabled,
      voskGrammarBiasEnabled,
    ],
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
      showToast(formatAlwaysOnError(error instanceof Error ? error.message : ""), "error");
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
    const effectiveWake = alwaysOnWakeWord.trim() || DEFAULT_WAKE_WORD;

    if (next && !alwaysOnWakeWord.trim()) {
      setAlwaysOnWakeWord(DEFAULT_WAKE_WORD);
    }

    setAlwaysOnWakeWordEnabled(next);
    triggerHaptic(next ? "toggleOn" : "toggleOff");
    void updateAndroidAlwaysOnVoiceConfig(
      buildPayload({ wakeWordLabel: next ? effectiveWake : "" }),
    );
  };

  const handleToggleLowBatteryGuard = () => {
    const next = !alwaysOnLowBatteryGuardEnabled;
    setAlwaysOnLowBatteryGuardEnabled(next);
    triggerHaptic(next ? "toggleOn" : "toggleOff");
    void updateAndroidAlwaysOnVoiceConfig(buildPayload({ lowBatteryGuardEnabled: next }));
  };

  const handleRequestBatteryExemption = async () => {
    try {
      const result = await requestAndroidBatteryOptimizationExemption();

      if (result.ignored) {
        setBatteryExempt(true);
        showToast("معافیت باتری از قبل فعال است.", "success");
      }
    } catch (error) {
      showToast(formatAlwaysOnError(error instanceof Error ? error.message : ""), "error");
    }
  };

  const handleOpenOemSettings = async () => {
    const opened = await openAndroidOemBackgroundSettings();

    if (!opened) {
      showToast("باز کردن تنظیمات پس‌زمینه دستگاه ناموفق بود.", "error");
    }
  };

  const isEnabled = serviceRunning || alwaysOnVoiceEnabled;
  const activeWakeDisplay = alwaysOnWakeWord.trim() || DEFAULT_WAKE_WORD;

  return (
    <div className="min-w-0 space-y-3 border-t border-border-color pt-4 text-right">
      <Toggle
        variant="outline"
        pressed={voskGrammarBiasEnabled}
        onPressedChange={handleToggleGrammarBias}
        aria-label={
          voskGrammarBiasEnabled
            ? "تقویت دقت و سرعت Vosk با گرامر هوشمند · روشن"
            : "تقویت دقت و سرعت Vosk با گرامر هوشمند · خاموش"
        }
        className={`switch-toggle h-auto min-h-14 min-w-0 flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-right transition-[background-color,border-color] duration-150 ${
          voskGrammarBiasEnabled
            ? "border-accent3/60 bg-card-bg"
            : "border-border-color bg-card-bg hover:bg-card-hover-bg"
        }`}
      >
        <div className="min-w-0 flex-1 space-y-0.5 text-right">
          <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-text-primary">
            <Sparkles className="size-3.5 shrink-0 text-accent3" aria-hidden="true" />
            <span className="min-w-0 break-words">تقویت دقت و سرعت Vosk (گرامر هوشمند)</span>
          </span>
          <span className="block break-words text-xs leading-5 text-text-muted">
            تمرکز مدل روی نام تجهیزات و فرمان‌های شما؛ حذف کلمات نامربوط با پردازش سریع‌تر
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
        className={`switch-toggle h-auto min-h-16 min-w-0 flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-right transition-[background-color,border-color] duration-150 ${
          serviceRunning
            ? "border-accent3 bg-card-hover-bg"
            : "border-border-color bg-card-bg hover:bg-card-hover-bg"
        }`}
      >
        <div className="min-w-0 flex-1 space-y-0.5 text-right">
          <span
            className={`flex min-w-0 items-center gap-1.5 text-xs font-semibold ${
              serviceRunning ? "text-accent3" : "text-text-primary"
            }`}
          >
            <Radio className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">گوش دادن همیشگی (پس‌زمینه و صفحه خاموش)</span>
          </span>
          <span className="block break-words text-xs leading-5 text-text-muted">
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

      <AutoHeight
        deps={[isEnabled, alwaysOnWakeWordEnabled, batteryExempt, oemRecommended, guideOpen]}
      >
        {hasActiveModel && (
          <div className="space-y-2.5 rounded-xl border border-border-color bg-card-bg p-3">
            <div className="space-y-1.5">
              <label
                htmlFor="always-on-sensitivity"
                className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-text-primary"
              >
                <Volume2 className="size-4 shrink-0 text-text-secondary" aria-hidden="true" />
                <span className="min-w-0 break-words">حساسیت فیلتر سکوت و نویز محیط</span>
              </label>
              <Select
                id="always-on-sensitivity"
                value={alwaysOnSensitivity}
                onChange={(e) => handleSensitivityChange(e.target.value)}
              >
                <option value="quiet">محیط آرام · تشخیص صدا از فاصله بیشتر</option>
                <option value="balanced">متعادل · پیشنهادی برای استفاده روزمره در خانه</option>
                <option value="noisy">محیط شلوغ · رد صدای پنکه، یخچال و تلویزیون</option>
              </Select>
            </div>

            <Toggle
              variant="outline"
              pressed={alwaysOnWakeWordEnabled}
              onPressedChange={handleToggleWakeWord}
              aria-label={
                alwaysOnWakeWordEnabled
                  ? `کلمه بیدارباش اختیاری (${activeWakeDisplay}) · روشن`
                  : `کلمه بیدارباش اختیاری (${activeWakeDisplay}) · خاموش`
              }
              className="switch-toggle h-auto min-h-12 min-w-0 flex w-full items-center justify-between gap-3 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5 text-right"
            >
              <div className="min-w-0 flex-1 space-y-0.5 text-right">
                <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-text-primary">
                  <ShieldCheck
                    className="size-3.5 shrink-0 text-text-secondary"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 break-words">
                    کلمه بیدارباش اختیاری («{activeWakeDisplay}»)
                  </span>
                </span>
                <span className="block break-words text-xs leading-5 text-text-muted">
                  {alwaysOnWakeWordEnabled
                    ? `روشن · فرمان فقط پس از گفتن «${activeWakeDisplay}» اجرا می‌شود`
                    : "خاموش · اجرای مستقیم فرمان‌ها بدون نیاز به گفتن کلمه بیدارباش"}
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
              <div className="space-y-1.5">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="always-on-wake-word"
                    className="text-xs font-medium text-text-secondary"
                  >
                    عبارت بیدارباش
                  </label>
                  {alwaysOnWakeWord.trim() !== DEFAULT_WAKE_WORD && (
                    <button
                      type="button"
                      onClick={() => setAlwaysOnWakeWord(DEFAULT_WAKE_WORD)}
                      className="min-h-11 min-w-0 cursor-pointer px-1.5 py-2 text-xs font-medium leading-5 text-accent3 hover:underline"
                    >
                      بازگردانی به «{DEFAULT_WAKE_WORD}»
                    </button>
                  )}
                </div>
                <Input
                  id="always-on-wake-word"
                  value={alwaysOnWakeWord}
                  onChange={(e) => setAlwaysOnWakeWord(e.target.value)}
                  placeholder={DEFAULT_WAKE_WORD}
                  maxLength={32}
                />
              </div>
            )}

            <Toggle
              variant="outline"
              pressed={alwaysOnConversationGuardEnabled}
              onPressedChange={() => {
                const next = !alwaysOnConversationGuardEnabled;
                setAlwaysOnConversationGuardEnabled(next);
                triggerHaptic(next ? "toggleOn" : "toggleOff");
                void updateAndroidAlwaysOnVoiceConfig(
                  buildPayload({ conversationGuardEnabled: next }),
                );
              }}
              aria-label={
                alwaysOnConversationGuardEnabled
                  ? "محافظ مکالمه عادی خانه · روشن"
                  : "محافظ مکالمه عادی خانه · خاموش"
              }
              className="switch-toggle h-auto min-h-14 min-w-0 flex w-full items-center justify-between gap-3 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5 text-right"
            >
              <div className="min-w-0 flex-1 space-y-0.5 text-right">
                <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-text-primary">
                  <MessageSquareOff
                    className="size-3.5 shrink-0 text-text-secondary"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 break-words">محافظ مکالمه عادی خانه</span>
                </span>
                <span className="block break-words text-xs leading-5 text-text-muted">
                  نادیده‌گرفتن جملات احساسی/خطاب به افراد، خاطرات گذشته، جملات شرطی، منفی و پرسشی
                </span>
              </div>
              <GrainToggleEffect
                value={alwaysOnConversationGuardEnabled}
                size="sm"
                onColor="var(--accent3)"
                offColor="var(--bg-main)"
                reducedMotion={!animationsEnabled}
                className="shrink-0"
              />
            </Toggle>

            <Toggle
              variant="outline"
              pressed={alwaysOnLowBatteryGuardEnabled}
              onPressedChange={handleToggleLowBatteryGuard}
              aria-label={
                alwaysOnLowBatteryGuardEnabled
                  ? "صرفه‌جویی خودکار باتری · روشن"
                  : "صرفه‌جویی خودکار باتری · خاموش"
              }
              className="switch-toggle h-auto min-h-12 min-w-0 flex w-full items-center justify-between gap-3 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5 text-right"
            >
              <div className="min-w-0 flex-1 space-y-0.5 text-right">
                <span className="block break-words text-xs font-medium leading-5 text-text-primary">
                  صرفه‌جویی خودکار باتری (توقف زیر ۱۵٪)
                </span>
                <span className="block break-words text-xs leading-5 text-text-muted">
                  توقف موقت سرویس هنگام شارژ کم یا حالت ذخیره باتری و ادامه خودکار با شارژ مجدد
                </span>
              </div>
              <GrainToggleEffect
                value={alwaysOnLowBatteryGuardEnabled}
                size="sm"
                onColor="var(--accent3)"
                offColor="var(--bg-main)"
                reducedMotion={!animationsEnabled}
                className="shrink-0"
              />
            </Toggle>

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
              className="switch-toggle h-auto min-h-12 min-w-0 flex w-full items-center justify-between gap-3 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5 text-right"
            >
              <div className="min-w-0 flex-1 text-right">
                <span className="block break-words text-xs font-medium leading-5 text-text-primary">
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
                className="flex min-h-11 min-w-0 w-full cursor-pointer items-start justify-start gap-2 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5 text-right text-text-primary transition-colors hover:bg-card-hover-bg"
              >
                <BatteryCharging
                  className="mt-0.5 size-4 shrink-0 text-accent3"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="block break-words text-xs font-medium leading-5">
                    معافیت از محدودیت باتری اندروید
                  </span>
                  <span className="block break-words text-xs leading-5 text-text-muted">
                    برای پایداری سرویس هنگام خاموش بودن صفحه
                  </span>
                </span>
              </button>
            )}

            {oemRecommended && (
              <button
                type="button"
                onClick={() => void handleOpenOemSettings()}
                className="flex min-h-11 min-w-0 w-full cursor-pointer items-start justify-start gap-2 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5 text-right text-text-primary transition-colors hover:bg-card-hover-bg"
              >
                <Smartphone
                  className="mt-0.5 size-4 shrink-0 text-text-secondary"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="block min-w-0 break-words text-xs font-medium leading-5">
                    تنظیمات اجرای پس‌زمینه {manufacturer ? `(${manufacturer})` : "سازنده گوشی"}
                  </span>
                  <span className="block break-words text-xs leading-5 text-text-muted">
                    تنظیم بهینه‌سازی متناسب با برند گوشی
                  </span>
                </span>
              </button>
            )}

            <div className="border-t border-border-color pt-2">
              <button
                type="button"
                onClick={() => setGuideOpen((prev) => !prev)}
                aria-expanded={guideOpen}
                className="flex min-h-11 min-w-0 w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2 py-2 text-right text-xs font-medium leading-5 text-text-secondary transition-colors hover:bg-card-hover-bg hover:text-text-primary"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <HelpCircle className="size-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 break-words">راهنمای سریع هوش مصنوعی صوتی</span>
                </span>
                <ChevronDown
                  className={`size-4 shrink-0 transition-transform duration-150 ${
                    guideOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>

              {guideOpen && (
                <div className="mt-1.5 min-w-0 space-y-2 rounded-xl bg-card-bg-solid p-3 text-xs leading-5 text-text-muted">
                  <p>
                    <span className="font-semibold text-text-primary">فیلتر سکوت تطبیقی:</span> تا
                    وقتی صدای گفتار انسان در محیط نباشد، موتور هوش مصنوعی خاموش می‌ماند؛ صدای پنکه،
                    یخچال و ضربه‌های کوتاه نادیده گرفته می‌شوند تا باتری حفظ شود.
                  </p>
                  <p>
                    <span className="font-semibold text-text-primary">
                      چه فرمان‌هایی اجرا می‌شوند:
                    </span>{" "}
                    جملات دستوری مستقیم یا محاوره‌ای مانند «لامپ آشپزخونه رو روشن کن»، «لامپ آشپزخونه
                    روشن بشه» یا «کولر پذیرایی خاموش شود».
                  </p>
                  <p>
                    <span className="font-semibold text-text-primary">
                      چه جملاتی نادیده گرفته می‌شوند:
                    </span>{" "}
                    جملات خطاب به افراد یا احساسی («عزیزم/مامان لامپ رو روشن کن»)، نقل خاطره («دیروز
                    روشن کردم»)، شرطی («اگه روشن شه»)، منفی («روشن نکن») و پرسشی («چرا لامپ
                    روشنه؟»).
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </AutoHeight>
    </div>
  );
}
