"use client";

import { useCallback, useEffect, useState } from "react";
import { GrainToggleEffect } from "@/components/dissolve/toggle";
import { DeleteButton } from "@/components/ui/delete-button";
import { ShieldCheck } from "@/components/ui/hugeicons-groups/controls";
import { Download } from "@/components/ui/hugeicons-groups/media";
import { Mic, Plus, RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { useIoTStore, usePreferencesStore } from "@/features/iot";
import {
  createSpeakerProfile,
  deleteSpeakerProfile,
  deleteSpeakerVerificationModel,
  enrollSpeakerSample,
  getSpeakerVerificationState,
  pickSpeakerVerificationModel,
  resetSpeakerProfile,
  type SpeakerVerificationMode,
  type SpeakerVerificationState,
  setSpeakerVerificationConfig,
} from "@/lib/capacitor/speaker-verification";
import { triggerHaptic } from "@/lib/haptics";
import { PlatformIcon, secondaryAction } from "../PlatformSettingsUI";
import { VoiceDisclosure } from "./VoiceDisclosure";

const MODE_LABELS: Record<SpeakerVerificationMode, string> = {
  smart: "حالت هوشمند",
  low: "سخت‌گیری کم",
  balanced: "متعادل",
  high: "سخت‌گیری زیاد",
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";

  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} مگابایت`;

  return `${Math.round(bytes / 1024)} کیلوبایت`;
}

export function SpeakerVerificationDisclosure() {
  const showToast = useIoTStore((s) => s.showToast);
  const animationsEnabled = usePreferencesStore((s) => s.animationsEnabled);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<SpeakerVerificationState | null>(null);
  const [newProfileName, setNewProfileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [enrollingId, setEnrollingId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const next = await getSpeakerVerificationState();
    setState(next);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const enrolledCount = state?.profiles.filter((profile) => profile.ready).length ?? 0;
  const modelReady = state?.model.installed === true;
  const active = Boolean(state?.enabled && modelReady && enrolledCount > 0);

  const handleToggleEnabled = async () => {
    if (!state || busy) return;
    const nextEnabled = !state.enabled;
    setBusy(true);

    try {
      const updated = await setSpeakerVerificationConfig({ enabled: nextEnabled });
      setState(updated);
      triggerHaptic(nextEnabled ? "toggleOn" : "toggleOff");
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "تغییر وضعیت تأیید هویت گوینده ناموفق بود.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleModeChange = async (value: string) => {
    if (value !== "smart" && value !== "low" && value !== "balanced" && value !== "high") return;

    if (busy) return;
    setBusy(true);

    try {
      const updated = await setSpeakerVerificationConfig({ mode: value });
      setState(updated);
      triggerHaptic("toggleOn");
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "تغییر حالت تطبیق صدا ناموفق بود.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePickModel = async () => {
    if (busy) return;
    setBusy(true);

    try {
      const updated = await pickSpeakerVerificationModel();

      if (updated) {
        setState(updated);
        showToast("مدل تشخیص هویت گوینده نصب شد.", "success");
      }
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "نصب مدل تشخیص گوینده ناموفق بود.",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteModel = async () => {
    if (busy) return;
    setBusy(true);

    try {
      const updated = await deleteSpeakerVerificationModel();
      setState(updated);
      showToast("مدل تشخیص گوینده حذف شد.", "success");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateProfile = async () => {
    const trimmed = newProfileName.trim();

    if (!trimmed || busy) return;
    setBusy(true);

    try {
      const updated = await createSpeakerProfile(trimmed);
      setState(updated);
      setNewProfileName("");
      triggerHaptic("toggleOn");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "ساخت پروفایل ناموفق بود.", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleEnrollSample = async (profileId: string) => {
    if (busy || enrollingId) return;
    setEnrollingId(profileId);

    try {
      const result = await enrollSpeakerSample(profileId);
      setState(result);
      triggerHaptic("toggleOn");
      showToast(
        `نمونه صدا ثبت شد (${result.sampleCount.toLocaleString("fa-IR")} از ۵ نمونه).`,
        "success",
      );
    } catch (error) {
      showToast(error instanceof Error ? error.message : "ضبط نمونه صدا ناموفق بود.", "error");
    } finally {
      setEnrollingId(null);
    }
  };

  const handleResetProfile = async (profileId: string) => {
    if (busy || enrollingId) return;
    setBusy(true);

    try {
      const updated = await resetSpeakerProfile(profileId);
      setState(updated);
      showToast("نمونه‌های قبلی پروفایل پاک شدند؛ دوباره ضبط کن.", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "بازنشانی پروفایل ناموفق بود.", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProfile = async (profileId: string) => {
    if (busy || enrollingId) return;
    setBusy(true);

    try {
      const updated = await deleteSpeakerProfile(profileId);
      setState(updated);
      showToast("پروفایل صوتی حذف شد.", "success");
    } finally {
      setBusy(false);
    }
  };

  return (
    <VoiceDisclosure
      title="تأیید هویت گوینده · اختیاری"
      icon={ShieldCheck}
      open={open}
      onToggle={() => setOpen(!open)}
      detail={
        !state ? (
          "در حال بررسی…"
        ) : active ? (
          <>
            فعال · {MODE_LABELS[state.mode]} · {enrolledCount.toLocaleString("fa-IR")} پروفایل مجاز
          </>
        ) : state.enabled && !modelReady ? (
          "روشن · نیازمند نصب مدل ONNX گوینده"
        ) : state.enabled && enrolledCount === 0 ? (
          "روشن · نیازمند ضبط نمونه صدا"
        ) : (
          "خاموش · پذیرش فرمان از همه افراد"
        )
      }
    >
      <div className="min-w-0 space-y-3">
        <Toggle
          variant="outline"
          pressed={Boolean(state?.enabled)}
          disabled={busy || !state}
          onPressedChange={() => void handleToggleEnabled()}
          aria-label="تأیید هویت گوینده"
          className={`switch-toggle h-auto whitespace-normal min-h-16 min-w-0 flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-start transition-[background-color,border-color] duration-150 ${
            state?.enabled
              ? "border-accent3/60 bg-card-bg"
              : "border-border-color bg-card-bg hover:bg-card-hover-bg"
          }`}
        >
          <div className="min-w-0 flex-1 space-y-0.5 text-start">
            <span className="block break-words text-xs font-semibold text-text-primary">
              اجرای فرمان فقط برای صداهای مجاز
            </span>
            <span className="block break-words text-xs leading-5 text-text-secondary">
              در نبود مدل یا پروفایل ثبت‌شده، سیستم مثل حالت عادی کار می‌کند.
            </span>
          </div>
          <GrainToggleEffect
            value={Boolean(state?.enabled)}
            size="sm"
            onColor="var(--accent3)"
            offColor="var(--bg-main)"
            reducedMotion={!animationsEnabled}
            className="shrink-0"
          />
        </Toggle>

        <div className="space-y-1.5">
          <label
            htmlFor="speaker-verify-mode"
            className="block text-xs font-medium text-text-primary"
          >
            حالت سخت‌گیری تطبیق صدا
          </label>
          <Select
            id="speaker-verify-mode"
            className="min-h-11 w-full min-w-0"
            disabled={busy || !state}
            value={state?.mode ?? "smart"}
            onChange={(event) => void handleModeChange(event.target.value)}
          >
            <option value="smart">حالت هوشمند (پیشنهادی · تطبیق با فاصله و نویز محیط)</option>
            <option value="low">سخت‌گیری کم (راحت‌تر در فاصله دور)</option>
            <option value="balanced">متعادل</option>
            <option value="high">سخت‌گیری زیاد (امنیت سخت‌گیرانه)</option>
          </Select>
        </div>

        <div className="space-y-2 border-t border-border-color pt-3">
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-semibold text-text-primary">مدل تشخیص هویت گوینده</p>
            <p role="status" className="text-xs leading-5 text-text-secondary">
              {state?.model.installed ? (
                <>
                  <bdi>{state.model.modelName}</bdi>
                  {state.model.embeddingDim > 0 && ` · بُعد ${state.model.embeddingDim}`}
                  {state.model.sizeBytes > 0 && ` · ${formatBytes(state.model.sizeBytes)}`}
                </>
              ) : (
                <>
                  نصب‌نشده · فایل مدل <bdi dir="ltr">ONNX</bdi> (مانند <bdi dir="ltr">wespeaker</bdi>{" "}
                  یا <bdi dir="ltr">3dspeaker</bdi>) را وارد کن.
                </>
              )}
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || Boolean(enrollingId)}
              onClick={() => void handlePickModel()}
              className={`${secondaryAction} flex-1`}
            >
              <PlatformIcon icon={Download} />
              {state?.model.installed ? "تغییر فایل مدل ONNX" : "انتخاب فایل مدل ONNX"}
            </button>
            {state?.model.source === "user" && (
              <DeleteButton
                label="حذف مدل تشخیص هویت گوینده"
                disabled={busy || Boolean(enrollingId)}
                onConfirm={handleDeleteModel}
                onError={() => showToast("حذف مدل ناموفق بود.", "error")}
              />
            )}
          </div>
        </div>

        <div className="space-y-2.5 border-t border-border-color pt-3">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-text-primary">پروفایل‌های صوتی مجاز</p>
            <p className="text-xs leading-5 text-text-secondary">
              برای هر نفر ۲ تا ۳ نمونه (یک بار نزدیک و یک بار از فاصلهٔ معمول اتاق) ضبط کن.
            </p>
          </div>

          <div className="flex min-w-0 items-center gap-2">
            <Input
              aria-label="نام پروفایل صوتی"
              value={newProfileName}
              onChange={(event) => setNewProfileName(event.target.value)}
              placeholder="نام عضو خانواده (مثلاً: کاوه)"
              maxLength={40}
              disabled={busy || Boolean(enrollingId)}
              className="min-h-11 flex-1"
            />
            <button
              type="button"
              disabled={busy || Boolean(enrollingId) || newProfileName.trim().length < 2}
              onClick={() => void handleCreateProfile()}
              className={`${secondaryAction} w-auto shrink-0`}
            >
              <PlatformIcon icon={Plus} />
              افزودن
            </button>
          </div>

          {enrollingId && (
            <p role="status" className="text-xs font-medium text-accent3">
              در حال گوش دادن… یک جملهٔ کوتاه مثل «هی خانه چراغ را روشن کن» بگو.
            </p>
          )}

          {state?.profiles.map((profile) => {
            const isRecordingThis = enrollingId === profile.id;

            return (
              <div
                key={profile.id}
                className="space-y-2 rounded-xl border border-border-color bg-bg-primary p-3"
              >
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <bdi className="block truncate text-sm font-semibold text-text-primary">
                      {profile.name}
                    </bdi>
                    <span className="block text-xs text-text-secondary">
                      {profile.ready
                        ? `${profile.sampleCount.toLocaleString("fa-IR")} از ۵ نمونه صوتی ثبت شده`
                        : "بدون نمونهٔ صوتی · دکمهٔ ضبط را بزن"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy || Boolean(enrollingId) || !modelReady}
                      onClick={() => void handleEnrollSample(profile.id)}
                      className={`${secondaryAction} w-auto`}
                    >
                      <PlatformIcon icon={Mic} />
                      {isRecordingThis ? "در حال ضبط…" : "ضبط نمونه"}
                    </button>
                    {profile.ready && (
                      <button
                        type="button"
                        aria-label={`بازآموزی صدای ${profile.name}`}
                        disabled={busy || Boolean(enrollingId)}
                        onClick={() => void handleResetProfile(profile.id)}
                        className={`${secondaryAction} w-auto`}
                      >
                        <PlatformIcon icon={RefreshCw} />
                        بازآموزی
                      </button>
                    )}
                    <DeleteButton
                      label={`حذف پروفایل ${profile.name}`}
                      disabled={busy || Boolean(enrollingId)}
                      onConfirm={() => handleDeleteProfile(profile.id)}
                      onError={() => showToast("حذف پروفایل ناموفق بود.", "error")}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </VoiceDisclosure>
  );
}
