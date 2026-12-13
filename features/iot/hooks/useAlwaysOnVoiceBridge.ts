"use client";

import { useEffect } from "react";
import {
  executeVoiceCommandFromCandidates,
  getSafeVoiceGroupNames,
  matchWakeWord,
} from "@/components/MasterHeader/VoiceCommandButton/utils";
import { useDashboardActions } from "@/features/dashboard";
import { buildVoskGrammarHints, useIoTStore, usePreferencesStore } from "@/features/iot";
import {
  canBridgeUserControlPin,
  canBridgeUserExecuteMacro,
  canBridgeUserUseVoice,
  getActiveAuthUserSnapshot,
  isSegmentVisibleForBridgeUser,
  reportAuthAuditEvent,
  subscribeActiveAuthUserSnapshot,
} from "@/lib/authSessionBridge";
import {
  type AndroidAlwaysOnTranscriptEvent,
  AndroidRuntimePermissions,
  drainAndroidPendingAlwaysOnTranscripts,
  getAndroidAlwaysOnVoiceState,
  isAndroidNativeRuntime,
  showAndroidNotification,
  startAndroidAlwaysOnVoice,
  updateAndroidAlwaysOnVoiceConfig,
} from "@/lib/capacitor/android-permissions";
import { prewarmKotlinVoiceGrammar } from "@/lib/capacitor/kotlin-voice";
import { debugLog } from "@/lib/debug";
import { triggerHaptic } from "@/lib/haptics";

const COMMAND_COOLDOWN_MS = 2500;

function buildCurrentAlwaysOnConfig() {
  const bridgeUser = getActiveAuthUserSnapshot();
  const { segments, compositeDevices, voiceCommands } = useIoTStore.getState();

  const permittedSegments = canBridgeUserUseVoice(bridgeUser)
    ? segments.filter(
        (seg) =>
          isSegmentVisibleForBridgeUser(bridgeUser, seg.id, seg.group || "Test") &&
          canBridgeUserControlPin(bridgeUser, seg.pin, segments, compositeDevices),
      )
    : [];

  const {
    voskGrammarBiasEnabled,
    alwaysOnSensitivity,
    alwaysOnWakeWordEnabled,
    alwaysOnWakeWord,
    alwaysOnLowBatteryGuardEnabled,
    alwaysOnConversationGuardEnabled,
  } = usePreferencesStore.getState();

  const safeGroupNames = getSafeVoiceGroupNames(segments, permittedSegments);
  const wakeWordLabel = alwaysOnWakeWordEnabled ? alwaysOnWakeWord.trim() : "";

  const grammarPhrases = voskGrammarBiasEnabled
    ? buildVoskGrammarHints({
        segments: permittedSegments,
        groupNames: safeGroupNames,
        voiceCommands: canBridgeUserUseVoice(bridgeUser) ? voiceCommands : [],
        wakeWord: wakeWordLabel,
      })
    : [];

  return {
    grammarBiasEnabled: voskGrammarBiasEnabled,
    grammarPhrases,
    sensitivity: alwaysOnSensitivity,
    wakeWordLabel,
    lowBatteryGuardEnabled: alwaysOnLowBatteryGuardEnabled,
    conversationGuardEnabled: alwaysOnConversationGuardEnabled,
  };
}

function computeAlwaysOnConfigSignature(
  config: ReturnType<typeof buildCurrentAlwaysOnConfig>,
): string {
  return `${config.grammarBiasEnabled ? 1 : 0}|${config.sensitivity}|${config.wakeWordLabel}|${
    config.lowBatteryGuardEnabled ? 1 : 0
  }|${config.conversationGuardEnabled ? 1 : 0}|${config.grammarPhrases.join("\u001f")}`;
}

/**
 * Android-only runtime bridge connecting `AlwaysOnVoiceService` (foreground microphone Vosk service)
 * with the Dashboard's conversational Persian command extractor and ESP32/MQTT action dispatchers.
 * Completely inactive (zero timers/listeners) on web and iOS.
 */
export function useAlwaysOnVoiceBridge(): void {
  const { handleSetPinState, handleBatchPinState } = useDashboardActions();

  useEffect(() => {
    if (!isAndroidNativeRuntime()) return;

    let active = true;
    const recentDispatchTimestamps = new Map<string, number>();
    let syncTimer: ReturnType<typeof setTimeout> | null = null;
    let lastSyncedSignature = "";
    const listenerRemovers: Array<() => Promise<void>> = [];

    const isWithinCooldown = (signature: string): boolean => {
      const now = Date.now();
      const prev = recentDispatchTimestamps.get(signature);

      if (prev !== undefined && now - prev < COMMAND_COOLDOWN_MS) {
        return true;
      }

      recentDispatchTimestamps.set(signature, now);

      if (recentDispatchTimestamps.size > 32) {
        for (const [key, ts] of recentDispatchTimestamps) {
          if (now - ts >= COMMAND_COOLDOWN_MS) {
            recentDispatchTimestamps.delete(key);
          }
        }
      }

      return false;
    };

    const handleTranscriptEvent = (event: AndroidAlwaysOnTranscriptEvent) => {
      if (!active) return;

      const primary = event.transcript?.trim() ?? "";

      const rawCandidates = [
        primary,
        ...(Array.isArray(event.alternatives) ? event.alternatives : []),
      ].filter((text): text is string => typeof text === "string" && text.trim().length > 0);

      if (rawCandidates.length === 0) return;

      const {
        alwaysOnWakeWordEnabled,
        alwaysOnWakeWord,
        alwaysOnFeedbackNotification,
        alwaysOnConversationGuardEnabled,
      } = usePreferencesStore.getState();

      let candidatesToMatch = rawCandidates;

      if (alwaysOnWakeWordEnabled && alwaysOnWakeWord.trim()) {
        const wakeRemainderCandidates: string[] = [];

        for (let i = 0; i < rawCandidates.length; i++) {
          const wakeResult = matchWakeWord(rawCandidates[i], alwaysOnWakeWord);

          if (wakeResult.matched && wakeResult.remainder) {
            wakeRemainderCandidates.push(wakeResult.remainder);
          }
        }

        if (wakeRemainderCandidates.length === 0) return;

        candidatesToMatch = wakeRemainderCandidates;
      }

      const bridgeUser = getActiveAuthUserSnapshot();

      if (!canBridgeUserUseVoice(bridgeUser)) {
        reportAuthAuditEvent({
          action: "access.denied",
          target: "voice_always_on",
          allowed: false,
          detail: "رد فرمان صوتی پیوسته به دلیل نبود مجوز صوتی",
        });

        return;
      }

      const { voiceCommands, macros, segments, compositeDevices, showToast } =
        useIoTStore.getState();

      const permittedSegments = segments.filter(
        (seg) =>
          isSegmentVisibleForBridgeUser(bridgeUser, seg.id, seg.group || "Test") &&
          canBridgeUserControlPin(bridgeUser, seg.pin, segments, compositeDevices),
      );

      const permittedMacros = macros.filter((m) =>
        canBridgeUserExecuteMacro(bridgeUser, m, segments, compositeDevices),
      );

      const safeGroupNames = getSafeVoiceGroupNames(segments, permittedSegments);
      let suppressedByCooldown = false;

      const guardedSetPinState = (pin: string, state: boolean) => {
        if (isWithinCooldown(`pin:${pin}:${state ? "1" : "0"}`)) {
          suppressedByCooldown = true;

          return false;
        }

        return handleSetPinState(pin, state);
      };

      const guardedBatchPinState = (actions: Array<{ targetPin: string; actionOn: boolean }>) => {
        const signature = `batch:${actions.map((a) => `${a.targetPin}:${a.actionOn ? "1" : "0"}`).join(",")}`;

        if (isWithinCooldown(signature)) {
          suppressedByCooldown = true;

          return false;
        }

        return handleBatchPinState(actions);
      };

      const result = executeVoiceCommandFromCandidates(
        candidatesToMatch,
        {
          voiceCommands,
          macros: permittedMacros,
          segments: permittedSegments,
          safeGroupNames,
          handleSetPinState: guardedSetPinState,
          handleBatchPinState: guardedBatchPinState,
          showToast,
        },
        {
          mode: "conversational",
          silentNoMatch: true,
          strictConversationGuard: alwaysOnConversationGuardEnabled,
        },
      );

      if (result.matched && result.dispatchedCount > 0 && !suppressedByCooldown) {
        if (typeof document !== "undefined" && document.hidden) {
          if (alwaysOnFeedbackNotification) {
            void showAndroidNotification(
              "فرمان صوتی اجرا شد",
              result.matchedLabel ?? primary,
            ).catch(() => undefined);
          }
        } else {
          triggerHaptic("success");
        }
      }
    };

    const syncConfigIfChanged = async (config = buildCurrentAlwaysOnConfig()) => {
      const signature = computeAlwaysOnConfigSignature(config);

      if (signature === lastSyncedSignature) return;

      lastSyncedSignature = signature;
      await Promise.all([
        updateAndroidAlwaysOnVoiceConfig(config),
        prewarmKotlinVoiceGrammar({
          grammarBiasEnabled: config.grammarBiasEnabled,
          grammarPhrases: config.grammarPhrases,
        }),
      ]);
    };

    const scheduleConfigSync = () => {
      if (syncTimer) clearTimeout(syncTimer);

      syncTimer = setTimeout(() => {
        syncTimer = null;

        if (!active) return;

        void syncConfigIfChanged();
      }, 450);
    };

    const drainPending = () => {
      void drainAndroidPendingAlwaysOnTranscripts()
        .then((events) => {
          if (!active) return;

          for (let i = 0; i < events.length; i++) {
            handleTranscriptEvent(events[i]);
          }
        })
        .catch(() => undefined);
    };

    void Promise.all([
      AndroidRuntimePermissions.addListener("alwaysOnVoiceTranscript", handleTranscriptEvent),
      AndroidRuntimePermissions.addListener("alwaysOnVoiceStateChanged", (stateEvent) => {
        if (!active) return;

        if (!stateEvent.running && stateEvent.status === "stopped") {
          usePreferencesStore.getState().setVoicePreference("alwaysOnVoiceEnabled", false);
        }

        if (stateEvent.error) {
          useIoTStore.getState().showToast(stateEvent.error, "error");
        }
      }),
    ])
      .then((handles) => {
        if (!active) {
          for (const handle of handles) void handle.remove();

          return;
        }

        for (const handle of handles) listenerRemovers.push(handle.remove);
      })
      .catch((error) => {
        debugLog.warn("AlwaysOnVoice", "Failed to register AlwaysOnVoice listeners.", error);
      });

    // Initial config sync + optional auto-restore if user left Always-On enabled
    void getAndroidAlwaysOnVoiceState()
      .then(async (nativeState) => {
        if (!active) return;

        const config = buildCurrentAlwaysOnConfig();
        await syncConfigIfChanged(config);

        const wantAlwaysOn = usePreferencesStore.getState().alwaysOnVoiceEnabled;

        if (wantAlwaysOn && !nativeState.running && nativeState.hasActiveModel) {
          await startAndroidAlwaysOnVoice(config).catch(() => {
            if (active) {
              usePreferencesStore.getState().setVoicePreference("alwaysOnVoiceEnabled", false);
            }
          });
        } else if (!nativeState.hasActiveModel && wantAlwaysOn) {
          usePreferencesStore.getState().setVoicePreference("alwaysOnVoiceEnabled", false);
        }

        drainPending();
      })
      .catch(() => undefined);

    const handleVisibilityChange = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        drainPending();
      }
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    const unsubSegments = useIoTStore.subscribe((s) => s.segments, scheduleConfigSync);
    const unsubComposites = useIoTStore.subscribe((s) => s.compositeDevices, scheduleConfigSync);
    const unsubCommands = useIoTStore.subscribe((s) => s.voiceCommands, scheduleConfigSync);
    const unsubAuth = subscribeActiveAuthUserSnapshot(scheduleConfigSync);

    const unsubPrefs = usePreferencesStore.subscribe(
      (s) =>
        `${s.voskGrammarBiasEnabled}|${s.alwaysOnSensitivity}|${s.alwaysOnWakeWordEnabled}|${s.alwaysOnWakeWord}|${s.alwaysOnLowBatteryGuardEnabled}|${s.alwaysOnConversationGuardEnabled}`,
      scheduleConfigSync,
    );

    return () => {
      active = false;

      if (syncTimer) clearTimeout(syncTimer);

      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }

      unsubSegments();
      unsubComposites();
      unsubCommands();
      unsubAuth();
      unsubPrefs();

      for (const remove of listenerRemovers) {
        void remove();
      }
    };
  }, [handleBatchPinState, handleSetPinState]);
}
