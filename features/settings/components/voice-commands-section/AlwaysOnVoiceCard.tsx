"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { Info, Radio, ShieldCheck, Waves } from "@/components/ui/hugeicons-groups/controls";
import { Smartphone, Volume2 } from "@/components/ui/hugeicons-groups/media";
import { Sliders, Zap } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { useIoTStore, usePreferencesStore } from "@/features/iot";
import { buildCurrentAlwaysOnConfig } from "@/features/iot/public/AlwaysOnVoiceBridge";
import { soundManager } from "@/lib/audio";
import {
  type AndroidAlwaysOnVoiceStatus,
  AndroidRuntimePermissions,
  checkAndroidPermissions,
  getAndroidAlwaysOnVoiceState,
  openAndroidAppSettings,
  openAndroidOemBackgroundSettings,
  requestAndroidBatteryOptimizationExemption,
  startAndroidAlwaysOnVoice,
  stopAndroidAlwaysOnVoice,
  updateAndroidAlwaysOnVoiceConfig,
} from "@/lib/capacitor/android-permissions";
import { prewarmKotlinVoiceGrammar } from "@/lib/capacitor/kotlin-voice";
import { triggerHaptic } from "@/lib/haptics";
import { PlatformIcon, secondaryAction } from "../PlatformSettingsUI";
import { listeningLabels, listeningState } from "./listeningState";
import { VoiceDisclosure } from "./VoiceDisclosure";

const DEFAULT_WAKE_WORD = "هی خانه";

interface AlwaysOnVoiceCardProps {
  hasActiveModel: boolean;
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
  const setVoicePreference = usePreferencesStore((s) => s.setVoicePreference);
  const desired = usePreferencesStore((s) => s.alwaysOnVoiceEnabled);
  const keepListening = usePreferencesStore((s) => s.alwaysOnContinueWhenAppClosed);
  const [supported, setSupported] = useState(false);
  const [needsPermission, setNeedsPermission] = useState(false);
  const voskGrammarBiasEnabled = usePreferencesStore((s) => s.voskGrammarBiasEnabled);
  const alwaysOnWakeWordEnabled = usePreferencesStore((s) => s.alwaysOnWakeWordEnabled);
  const alwaysOnWakeWord = usePreferencesStore((s) => s.alwaysOnWakeWord);

  const alwaysOnWakeFeedbackEnabled = usePreferencesStore(
    (s) => s.alwaysOnWakeFeedbackEnabled ?? true,
  );

  const alwaysOnSensitivity = usePreferencesStore((s) => s.alwaysOnSensitivity);
  const alwaysOnFeedbackNotification = usePreferencesStore((s) => s.alwaysOnFeedbackNotification);

  const alwaysOnConversationGuardEnabled = usePreferencesStore(
    (s) => s.alwaysOnConversationGuardEnabled,
  );

  const alwaysOnLowBatteryGuardEnabled = usePreferencesStore(
    (s) => s.alwaysOnLowBatteryGuardEnabled,
  );

  const [serviceRunning, setServiceRunning] = useState(false);
  const [serviceStatus, setServiceStatus] = useState<AndroidAlwaysOnVoiceStatus>("stopped");
  const [batteryExempt, setBatteryExempt] = useState(true);
  const [manufacturer, setManufacturer] = useState("");
  const [oemRecommended, setOemRecommended] = useState(false);
  const [panel, setPanel] = useState<"speech" | "system" | null>(null);
  const revision = useRef(0);

  const [toggling, setToggling] = useState(false);

  const refreshState = useCallback(async () => {
    const request = ++revision.current;

    const [nativeState, permissions] = await Promise.all([
      getAndroidAlwaysOnVoiceState(),
      checkAndroidPermissions(),
    ]);

    setSupported(nativeState.supportsClosedCommands === true);
    setNeedsPermission(permissions.microphone !== "granted");

    if (request === revision.current) {
      setServiceRunning(nativeState.running);
      setServiceStatus(nativeState.status);
    }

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

      revision.current++;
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

  // The Android start call acknowledges the request before capture begins. Recover
  // from a missed service event without replacing a newer event with a stale read.
  useEffect(() => {
    if (serviceStatus !== "starting") return;
    const timer = window.setTimeout(() => void refreshState(), 3000);

    return () => window.clearTimeout(timer);
  }, [refreshState, serviceStatus]);

  const handleToggleAlwaysOn = async (nextEnabled: boolean) => {
    if (toggling) return;

    if (!hasActiveModel && nextEnabled) {
      showToast("برای گوش دادن همیشگی، ابتدا یک مدل محلی نصب و فعال کن.", "error");

      return;
    }

    setToggling(true);
    const request = ++revision.current;

    try {
      if (nextEnabled) {
        const config = buildCurrentAlwaysOnConfig();

        const [result] = await Promise.all([
          startAndroidAlwaysOnVoice(config),
          prewarmKotlinVoiceGrammar({
            grammarBiasEnabled: config.grammarBiasEnabled,
            grammarPhrases: config.grammarPhrases,
            wakeFeedbackEnabled: config.wakeFeedbackEnabled,
          }),
        ]);

        if (request === revision.current) {
          setServiceRunning(result.running);
          setServiceStatus(result.status);
        }

        setNeedsPermission(false);
        setVoicePreference("alwaysOnVoiceEnabled", true);

        if (result.running && result.status === "listening" && request === revision.current) {
          soundManager.playToggleOn();
          triggerHaptic("toggleOn");
        }
      } else {
        setVoicePreference("alwaysOnVoiceEnabled", false);
        await stopAndroidAlwaysOnVoice();
        void refreshState();
        soundManager.playToggleOff();
        triggerHaptic("toggleOff");
      }
    } catch (error) {
      void refreshState();
      showToast(formatAlwaysOnError(error instanceof Error ? error.message : ""), "error");
    } finally {
      setToggling(false);
    }
  };

  const handleToggleGrammarBias = () => {
    const next = !voskGrammarBiasEnabled;
    setVoicePreference("voskGrammarBiasEnabled", next);
    triggerHaptic(next ? "toggleOn" : "toggleOff");
  };

  const handleSensitivityChange = (value: string) => {
    if (value !== "quiet" && value !== "balanced" && value !== "noisy") return;

    setVoicePreference("alwaysOnSensitivity", value);
  };

  const handleToggleWakeWord = () => {
    const next = !alwaysOnWakeWordEnabled;

    if (next && !alwaysOnWakeWord.trim()) {
      setVoicePreference("alwaysOnWakeWord", DEFAULT_WAKE_WORD);
    }

    setVoicePreference("alwaysOnWakeWordEnabled", next);
    triggerHaptic(next ? "toggleOn" : "toggleOff");
  };

  const handleToggleLowBatteryGuard = () => {
    const next = !alwaysOnLowBatteryGuardEnabled;
    setVoicePreference("alwaysOnLowBatteryGuardEnabled", next);
    triggerHaptic(next ? "toggleOn" : "toggleOff");
  };

  const handleRequestBatteryExemption = async () => {
    try {
      const result = await requestAndroidBatteryOptimizationExemption();

      if (result.ignored) {
        setBatteryExempt(true);
        showToast("معافیت باتری از قبل فعال است.", "success");
      }
    } catch (error) {
      void refreshState();
      showToast(formatAlwaysOnError(error instanceof Error ? error.message : ""), "error");
    }
  };

  const handleOpenOemSettings = async () => {
    const opened = await openAndroidOemBackgroundSettings();

    if (!opened) {
      showToast("باز کردن تنظیمات پس‌زمینه دستگاه ناموفق بود.", "error");
    }
  };

  const phase = listeningState({
    running: serviceRunning,
    status: serviceStatus,
    desired,
    hasActiveModel,
    needsPermission,
  });

  const listening = phase === "listening";
  const pending = !listening && (desired || serviceRunning || phase === "starting");
  const activeWakeDisplay = alwaysOnWakeWord.trim() || DEFAULT_WAKE_WORD;

  return (
    <div className="min-w-0 text-start">
      <div className="space-y-2 p-3">
        <Toggle
          variant="outline"
          pressed={listening}
          disabled={
            toggling || (!listening && (!hasActiveModel || serviceRunning || phase === "starting"))
          }
          onPressedChange={() => void handleToggleAlwaysOn(!listening)}
          aria-label="شنیدن در پس‌زمینه"
          className={`switch-toggle h-auto whitespace-normal min-h-16 min-w-0 flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-start transition-[background-color,border-color] duration-150 ${
            listening
              ? "border-accent3 bg-card-hover-bg"
              : "border-border-color bg-card-bg hover:bg-card-hover-bg"
          }`}
        >
          <div className="min-w-0 flex-1 space-y-0.5 text-start">
            <span
              className={`flex min-w-0 items-center gap-1.5 text-xs font-semibold ${
                listening ? "text-accent3" : "text-text-primary"
              }`}
            >
              <PlatformIcon icon={Radio} className="size-3.5 shrink-0" />
              <span className="min-w-0 break-words">شنیدن در پس‌زمینه</span>
            </span>
            <span role="status" className="block break-words text-xs leading-5 text-text-secondary">
              {toggling ? "در حال تغییر وضعیت…" : listeningLabels[phase]}
            </span>
          </div>
          <GrainToggleEffect
            value={listening}
            size="sm"
            onColor="var(--accent3)"
            offColor="var(--bg-main)"
            reducedMotion={!animationsEnabled}
            className="shrink-0"
          />
        </Toggle>

        {(pending || phase === "permission") && (
          <div className="grid gap-2 @md/settings-card:grid-cols-2">
            {pending && (
              <button
                type="button"
                disabled={toggling}
                className={secondaryAction}
                onClick={() => void handleToggleAlwaysOn(false)}
              >
                {serviceRunning ? "توقف سرویس" : "لغو درخواست شنیدن"}
              </button>
            )}
            {phase === "permission" && (
              <button
                type="button"
                className={secondaryAction}
                onClick={() => void openAndroidAppSettings()}
              >
                مجوزهای برنامه
              </button>
            )}
          </div>
        )}
      </div>
      <p className="px-3 pb-2 text-xs leading-5 text-text-secondary">
        شنیدن همیشگی با <bdi dir="ltr">Vosk</bdi> اجرا می‌شود؛ مدل‌های دیگر فقط روی تشخیص دستی اثر دارند.
      </p>
      {hasActiveModel && (
        <VoiceDisclosure
          title="تنظیمات شنیدن"
          icon={Sliders}
          open={panel === "speech"}
          onToggle={() => setPanel(panel === "speech" ? null : "speech")}
          detail={
            <>
              {alwaysOnWakeWordEnabled ? (
                <>
                  عبارت بیدارباش: «<bdi>{activeWakeDisplay}</bdi>»
                </>
              ) : (
                "بدون عبارت بیدارباش"
              )}
              {" · "}
              {alwaysOnConversationGuardEnabled ? "محافظ مکالمه روشن" : "محافظ مکالمه خاموش"}
            </>
          }
        >
          <div className="min-w-0 space-y-2.5">
            <div className="space-y-1.5">
              <label
                htmlFor="always-on-sensitivity"
                className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-text-primary"
              >
                <PlatformIcon icon={Volume2} className="size-4 shrink-0 text-text-secondary" />
                <span className="min-w-0 break-words">حساسیت تشخیص صدا</span>
              </label>
              <Select
                id="always-on-sensitivity"
                className="min-h-11 w-full min-w-0"
                contentClassName="[&_[data-morph-option]]:min-h-11"
                value={alwaysOnSensitivity}
                onChange={(e) => handleSensitivityChange(e.target.value)}
              >
                <option value="quiet">محیط آرام · حساسیت بیشتر</option>
                <option value="balanced">متعادل</option>
                <option value="noisy">محیط شلوغ · کاهش نویز</option>
              </Select>
            </div>
            <Toggle
              variant="outline"
              pressed={voskGrammarBiasEnabled}
              onPressedChange={handleToggleGrammarBias}
              aria-label="تقویت تشخیص فرمان"
              className={`switch-toggle h-auto whitespace-normal min-h-16 min-w-0 flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-start transition-[background-color,border-color] duration-150 ${
                voskGrammarBiasEnabled
                  ? "border-accent3/60 bg-card-bg"
                  : "border-border-color bg-card-bg hover:bg-card-hover-bg"
              }`}
            >
              <div className="min-w-0 flex-1 space-y-0.5 text-start">
                <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-text-primary">
                  <PlatformIcon icon={Waves} className="size-3.5 shrink-0 text-accent3" />
                  <span className="min-w-0 break-words">تقویت تشخیص فرمان</span>
                </span>
                <span className="block break-words text-xs leading-5 text-text-secondary">
                  مدل روی نام تجهیزات و فرمان‌هایی که استفاده می‌کنی تمرکز می‌کند.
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
              pressed={alwaysOnWakeWordEnabled}
              onPressedChange={handleToggleWakeWord}
              aria-label={
                alwaysOnWakeWordEnabled
                  ? `کلمه بیدارباش اختیاری (${activeWakeDisplay}) · روشن`
                  : `کلمه بیدارباش اختیاری (${activeWakeDisplay}) · خاموش`
              }
              className="switch-toggle h-auto whitespace-normal min-h-16 min-w-0 flex w-full items-center justify-between gap-3 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5 text-start"
            >
              <div className="min-w-0 flex-1 space-y-0.5 text-start">
                <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-text-primary">
                  <PlatformIcon
                    icon={ShieldCheck}
                    className="size-3.5 shrink-0 text-text-secondary"
                  />
                  <span className="min-w-0 break-words">کلمهٔ بیدارباش</span>
                </span>
                <span className="block break-words text-xs leading-5 text-text-secondary">
                  {alwaysOnWakeWordEnabled
                    ? `روشن · فرمان فقط پس از گفتن «${activeWakeDisplay}» اجرا می‌شود`
                    : "خاموش · اجرای فرمان بدون عبارت بیدارباش"}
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
                      onClick={() => setVoicePreference("alwaysOnWakeWord", DEFAULT_WAKE_WORD)}
                      className="min-h-11 w-full min-w-0 cursor-pointer sm:w-auto px-1.5 py-2 text-xs font-medium leading-5 text-accent3 hover:underline"
                    >
                      بازگردانی به «{DEFAULT_WAKE_WORD}»
                    </button>
                  )}
                </div>
                <Input
                  id="always-on-wake-word"
                  value={alwaysOnWakeWord}
                  onChange={(e) => setVoicePreference("alwaysOnWakeWord", e.target.value)}
                  placeholder={DEFAULT_WAKE_WORD}
                  maxLength={32}
                />
              </div>
            )}
            {alwaysOnWakeWordEnabled && (
              <Toggle
                variant="outline"
                pressed={alwaysOnWakeFeedbackEnabled}
                onPressedChange={() => {
                  const next = !alwaysOnWakeFeedbackEnabled;
                  setVoicePreference("alwaysOnWakeFeedbackEnabled", next);
                  triggerHaptic(next ? "toggleOn" : "toggleOff");
                  const config = buildCurrentAlwaysOnConfig();
                  void prewarmKotlinVoiceGrammar({
                    grammarBiasEnabled: config.grammarBiasEnabled,
                    grammarPhrases: config.grammarPhrases,
                    wakeFeedbackEnabled: next,
                  });
                }}
                aria-label="بازخورد بیدارباش"
                className="switch-toggle h-auto whitespace-normal min-h-16 min-w-0 flex w-full items-center justify-between gap-3 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5 text-start"
              >
                <div className="min-w-0 flex-1 space-y-0.5 text-start">
                  <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-text-primary">
                    <PlatformIcon
                      icon={Volume2}
                      className="size-3.5 shrink-0 text-text-secondary"
                    />
                    <span className="min-w-0 break-words">بازخورد بیدارباش</span>
                  </span>
                  <span className="block break-words text-xs leading-5 text-text-secondary">
                    پخش نغمهٔ ملایم و لرزش کوتاه هنگام آماده شدن برای شنیدن دستور.
                  </span>
                </div>
                <GrainToggleEffect
                  value={alwaysOnWakeFeedbackEnabled}
                  size="sm"
                  onColor="var(--accent3)"
                  offColor="var(--bg-main)"
                  reducedMotion={!animationsEnabled}
                  className="shrink-0"
                />
              </Toggle>
            )}
            <Toggle
              variant="outline"
              pressed={alwaysOnConversationGuardEnabled}
              onPressedChange={() => {
                const next = !alwaysOnConversationGuardEnabled;
                setVoicePreference("alwaysOnConversationGuardEnabled", next);
                triggerHaptic(next ? "toggleOn" : "toggleOff");
              }}
              aria-label={
                alwaysOnConversationGuardEnabled ? "محافظ مکالمه · روشن" : "محافظ مکالمه · خاموش"
              }
              className="switch-toggle h-auto whitespace-normal min-h-16 min-w-0 flex w-full items-center justify-between gap-3 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5 text-start"
            >
              <div className="min-w-0 flex-1 space-y-0.5 text-start">
                <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-text-primary">
                  <PlatformIcon
                    icon={ShieldCheck}
                    className="size-3.5 shrink-0 text-text-secondary"
                  />
                  <span className="min-w-0 break-words">محافظ مکالمه</span>
                </span>
                <span className="block break-words text-xs leading-5 text-text-secondary">
                  جمله‌های مکالمه، پرسش و فرمان منفی اجرا نمی‌شوند.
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
            <div className="flex items-start gap-2 rounded-xl bg-bg-primary p-3 text-xs leading-6 text-text-secondary">
              <PlatformIcon icon={Info} className="mt-1 text-accent3" />
              <p className="min-w-0 wrap-anywhere">
                نمونهٔ فرمان: «
                {alwaysOnWakeWordEnabled && (
                  <>
                    <bdi>{activeWakeDisplay}</bdi>،{" "}
                  </>
                )}
                لامپ آشپزخانه را روشن کن». با محافظ مکالمه، پرسش‌ها، نقل خاطره و جمله‌های منفی مثل
                «روشن نکن» نادیده گرفته می‌شوند.
              </p>
            </div>
          </div>
        </VoiceDisclosure>
      )}
      {hasActiveModel && (
        <VoiceDisclosure
          title="پس‌زمینه و باتری"
          icon={Zap}
          open={panel === "system"}
          onToggle={() => setPanel(panel === "system" ? null : "system")}
          detail={
            <>
              {supported && (keepListening ? "ادامه پس از بستن · " : "توقف پس از بستن · ")}
              {alwaysOnLowBatteryGuardEnabled ? "محافظ باتری روشن" : "محافظ باتری خاموش"}
            </>
          }
        >
          <div className="min-w-0 space-y-2.5">
            {supported && (
              <div className="space-y-1.5" dir="rtl">
                <label htmlFor="voice-on-close" className="text-xs font-medium text-text-primary">
                  بعد از بستن برنامه از فهرست برنامه‌های اخیر
                </label>
                <Select
                  id="voice-on-close"
                  className="min-h-11 w-full"
                  value={keepListening ? "continue" : "stop"}
                  onChange={(e) => {
                    setVoicePreference(
                      "alwaysOnContinueWhenAppClosed",
                      e.target.value === "continue",
                    );
                    void updateAndroidAlwaysOnVoiceConfig(buildCurrentAlwaysOnConfig());
                  }}
                >
                  <option value="stop">توقف میکروفون و شنیدن</option>
                  <option value="continue">ادامهٔ شنیدن و ارسال فوری در شبکهٔ محلی</option>
                </Select>
                {keepListening && (
                  <p className="text-xs leading-5 text-text-secondary">
                    قبل از بستن، به برد در شبکهٔ محلی وصل شو. فقط فرمان‌های دقیق روشن و خاموش و
                    ماکروهای ساده تا پایان نشست ارسال می‌شوند. فرمان ناموفق برای بعد ذخیره نمی‌شود.
                  </p>
                )}
              </div>
            )}
            <Toggle
              variant="outline"
              pressed={alwaysOnLowBatteryGuardEnabled}
              onPressedChange={handleToggleLowBatteryGuard}
              aria-label={
                alwaysOnLowBatteryGuardEnabled
                  ? "صرفه‌جویی خودکار باتری · روشن"
                  : "صرفه‌جویی خودکار باتری · خاموش"
              }
              className="switch-toggle h-auto whitespace-normal min-h-16 min-w-0 flex w-full items-center justify-between gap-3 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5 text-start"
            >
              <div className="min-w-0 flex-1 space-y-0.5 text-start">
                <span className="block break-words text-xs font-medium leading-5 text-text-primary">
                  صرفه‌جویی باتری
                </span>
                <span className="block break-words text-xs leading-5 text-text-secondary">
                  توقف زیر ۱۵٪ یا در حالت ذخیرهٔ باتری؛ ادامه پس از شارژ.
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
                setVoicePreference("alwaysOnFeedbackNotification", next);
                triggerHaptic(next ? "toggleOn" : "toggleOff");
              }}
              aria-label={
                alwaysOnFeedbackNotification
                  ? "اعلان تایید با صفحه خاموش · روشن"
                  : "اعلان تایید با صفحه خاموش · خاموش"
              }
              className="switch-toggle h-auto whitespace-normal min-h-16 min-w-0 flex w-full items-center justify-between gap-3 rounded-xl border border-border-color bg-card-bg-solid px-3 py-2.5 text-start"
            >
              <div className="min-w-0 flex-1 text-start">
                <span className="block break-words text-xs font-medium leading-5 text-text-primary">
                  اعلان فرمان با صفحهٔ خاموش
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
                className={secondaryAction}
              >
                <PlatformIcon icon={Zap} />
                معافیت از محدودیت باتری
              </button>
            )}
            {oemRecommended && (
              <div className="min-w-0 space-y-1">
                <button
                  type="button"
                  onClick={() => void handleOpenOemSettings()}
                  className={secondaryAction}
                >
                  <PlatformIcon icon={Smartphone} />
                  تنظیمات پس‌زمینهٔ گوشی
                </button>
                {manufacturer && (
                  <p className="wrap-anywhere text-xs text-text-secondary">
                    سازنده: <bdi>{manufacturer}</bdi>
                  </p>
                )}
              </div>
            )}
          </div>
        </VoiceDisclosure>
      )}
    </div>
  );
}
