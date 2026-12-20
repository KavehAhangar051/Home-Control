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
  subscribeActiveAuthUserSnapshot,
} from "@/lib/authSessionBridge";
import {
  type AndroidAlwaysOnTranscriptEvent,
  AndroidRuntimePermissions,
  checkAndroidPermissions,
  getAndroidAlwaysOnVoiceState,
  isAndroidNativeRuntime,
  showAndroidNotification,
  startAndroidAlwaysOnVoice,
  stopAndroidAlwaysOnVoice,
  updateAndroidAlwaysOnVoiceConfig,
} from "@/lib/capacitor/android-permissions";
import { prewarmKotlinVoiceGrammar } from "@/lib/capacitor/kotlin-voice";
import { debugLog } from "@/lib/debug";
import { triggerHaptic } from "@/lib/haptics";
import { getLocalWs } from "../services/localWs/client";
import { buildNativeVoiceRoutes } from "../services/nativeVoiceRoutes";

const COMMAND_COOLDOWN_MS = 2500;

export function buildCurrentAlwaysOnConfig() {
  const bridgeUser = getActiveAuthUserSnapshot();

  const { segments, compositeDevices, voiceCommands, macros, isLocalWebSocketConnected } =
    useIoTStore.getState();

  const permittedSegments =
    bridgeUser && canBridgeUserUseVoice(bridgeUser)
      ? segments.filter(
          (seg) =>
            isSegmentVisibleForBridgeUser(bridgeUser, seg.id, seg.group || "Test") &&
            canBridgeUserControlPin(bridgeUser, seg.pin, segments, compositeDevices),
        )
      : [];

  const {
    alwaysOnContinueWhenAppClosed,
    voskGrammarBiasEnabled,
    alwaysOnSensitivity,
    alwaysOnWakeWordEnabled,
    alwaysOnWakeWord,
    alwaysOnWakeFeedbackEnabled,
    alwaysOnLowBatteryGuardEnabled,
    alwaysOnConversationGuardEnabled,
  } = usePreferencesStore.getState();

  const safeGroupNames = getSafeVoiceGroupNames(segments, permittedSegments);
  const wakeWordLabel = alwaysOnWakeWordEnabled ? alwaysOnWakeWord.trim() || "هی خانه" : "";

  const permittedMacros = macros.filter(
    (m) =>
      bridgeUser &&
      canBridgeUserUseVoice(bridgeUser) &&
      canBridgeUserExecuteMacro(bridgeUser, m, segments, compositeDevices),
  );

  const enabled = Boolean(
    alwaysOnContinueWhenAppClosed && bridgeUser && canBridgeUserUseVoice(bridgeUser),
  );

  const host = isLocalWebSocketConnected
    ? (/^ws:\/\/([0-9.]+):81\/?$/.exec(getLocalWs()?.url ?? "")?.[1] ?? "")
    : "";

  const grammarPhrases = voskGrammarBiasEnabled
    ? buildVoskGrammarHints({
        segments: permittedSegments,
        macroNames: permittedMacros.map((m) => m.title),
        groupNames: safeGroupNames,
        voiceCommands: bridgeUser && canBridgeUserUseVoice(bridgeUser) ? voiceCommands : [],
        wakeWord: wakeWordLabel,
      })
    : [];

  return {
    continueWhenAppClosed: enabled,
    nativePlan: {
      host,
      expiresAt: bridgeUser?.expiresAt ?? 0,
      routes: enabled
        ? buildNativeVoiceRoutes(permittedSegments, safeGroupNames, permittedMacros, voiceCommands)
        : [],
    },
    grammarBiasEnabled: voskGrammarBiasEnabled,
    grammarPhrases,
    sensitivity: alwaysOnSensitivity,
    wakeWordLabel,
    wakeFeedbackEnabled: alwaysOnWakeFeedbackEnabled,
    lowBatteryGuardEnabled: alwaysOnLowBatteryGuardEnabled,
    conversationGuardEnabled: alwaysOnConversationGuardEnabled,
  };
}

/**
 * Android-only runtime bridge connecting `AlwaysOnVoiceService` (foreground microphone Vosk service)
 * with the Dashboard's conversational Persian command extractor and ESP32/MQTT action dispatchers.
 * Completely inactive (zero timers/listeners) on web and iOS.
 */
export function useAlwaysOnVoiceBridge(): void {
  const { handleSetPinState, handleBatchPinState, handleExecuteMacro } = useDashboardActions();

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
      const jsStartedAtMs = globalThis.performance?.now?.() ?? Date.now();

      if (
        !active ||
        !usePreferencesStore.getState().alwaysOnVoiceEnabled ||
        !getActiveAuthUserSnapshot() ||
        Date.now() - event.timestamp > 8000
      )
        return;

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
      let wakeTriggered = false;

      if (alwaysOnWakeWordEnabled) {
        const wakeRemainderCandidates: string[] = [];
        const extractionMisses: string[] = [];
        let wakeSeen = false;

        for (let i = 0; i < rawCandidates.length; i++) {
          const wakeResult = matchWakeWord(rawCandidates[i], alwaysOnWakeWord.trim() || "هی خانه");

          if (wakeResult.matched) {
            wakeSeen = true;

            if (wakeResult.remainder) {
              wakeRemainderCandidates.push(wakeResult.remainder);
            }
          } else {
            extractionMisses.push(rawCandidates[i]);
          }
        }

        if (wakeRemainderCandidates.length > 0 || extractionMisses.length > 0) {
          // The native service only forwards wake-verified candidates while the wake
          // filter is active, so an extraction miss must not drop the command — keep
          // the raw text as a last-resort candidate instead of forcing the user to
          // repeat the first utterance. Wake-only candidates contribute nothing.
          candidatesToMatch = [...wakeRemainderCandidates, ...extractionMisses];
        } else if (wakeSeen) {
          // Wake-only utterance: the command (if any) arrives as the next candidate.
          return;
        } else {
          // Defensive: native ran with an empty wake label while this side still has
          // the wake word enabled (settings race). Treat everything as wake-opened.
          candidatesToMatch = rawCandidates;
        }

        wakeTriggered = true;
      }

      const { voiceCommands, macros, segments, compositeDevices, showToast } =
        useIoTStore.getState();

      const bridgeUser = getActiveAuthUserSnapshot();

      if (!bridgeUser || !canBridgeUserUseVoice(bridgeUser)) return;

      const permittedSegments = segments.filter(
        (seg) =>
          isSegmentVisibleForBridgeUser(bridgeUser, seg.id, seg.group || "Test") &&
          canBridgeUserControlPin(bridgeUser, seg.pin, segments, compositeDevices),
      );

      const permittedMacros = macros.filter(
        (m) =>
          bridgeUser &&
          canBridgeUserUseVoice(bridgeUser) &&
          canBridgeUserExecuteMacro(bridgeUser, m, segments, compositeDevices),
      );

      const safeGroupNames = getSafeVoiceGroupNames(segments, permittedSegments);
      let suppressedByCooldown = false;

      const guardedSetPinState = (pin: string, state: boolean, origin: "voice") => {
        if (isWithinCooldown(`pin:${pin}:${state ? "1" : "0"}`)) {
          suppressedByCooldown = true;

          return false;
        }

        return handleSetPinState(pin, state, origin);
      };

      const guardedBatchPinState = (
        actions: Array<{ targetPin: string; actionOn: boolean }>,
        origin: "voice",
      ) => {
        const signature = `batch:${actions.map((a) => `${a.targetPin}:${a.actionOn ? "1" : "0"}`).join(",")}`;

        if (isWithinCooldown(signature)) {
          suppressedByCooldown = true;

          return false;
        }

        return handleBatchPinState(actions, origin);
      };

      const guardedExecuteMacro = async (
        macro: (typeof permittedMacros)[number],
        origin: "voice",
      ) => {
        if (isWithinCooldown(`macro:${macro.id}`)) {
          suppressedByCooldown = true;

          return { delivered: false };
        }

        return handleExecuteMacro(macro, origin);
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
          handleExecuteMacro: guardedExecuteMacro,
          showToast,
        },
        {
          mode: "conversational",
          silentNoMatch: true,
          strictConversationGuard: alwaysOnConversationGuardEnabled,
          wakeTriggered,
        },
      );

      if (result.matched && result.dispatchedCount > 0 && !suppressedByCooldown) {
        const jsFinishedAtMs = globalThis.performance?.now?.() ?? Date.now();
        const jsResolutionMs = Math.max(0, jsFinishedAtMs - jsStartedAtMs);
        const nativeToDispatchMs = Math.max(0, Date.now() - event.timestamp);
        debugLog.debug(
          "VoiceLatency",
          `native-result-to-action-dispatch=${nativeToDispatchMs.toFixed(1)}ms; js-handler=${jsResolutionMs.toFixed(1)}ms; actions=${result.dispatchedCount}`,
        );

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

    let lastGrammarSignature = "";

    const syncConfigIfChanged = async (config = buildCurrentAlwaysOnConfig()) => {
      const signature = JSON.stringify(config);

      if (signature === lastSyncedSignature) return;

      lastSyncedSignature = signature;

      const grammarSignature = JSON.stringify({
        grammarBiasEnabled: config.grammarBiasEnabled,
        grammarPhrases: config.grammarPhrases,
        wakeFeedbackEnabled: config.wakeFeedbackEnabled,
      });

      const tasks: Array<Promise<unknown>> = [updateAndroidAlwaysOnVoiceConfig(config)];

      if (grammarSignature !== lastGrammarSignature) {
        lastGrammarSignature = grammarSignature;
        tasks.push(
          prewarmKotlinVoiceGrammar({
            grammarBiasEnabled: config.grammarBiasEnabled,
            grammarPhrases: config.grammarPhrases,
            wakeFeedbackEnabled: config.wakeFeedbackEnabled,
          }),
        );
      }

      await Promise.all(tasks);
    };

    const scheduleConfigSync = () => {
      if (usePreferencesStore.getState().alwaysOnContinueWhenAppClosed) {
        void syncConfigIfChanged();

        return;
      }

      if (syncTimer) clearTimeout(syncTimer);

      syncTimer = setTimeout(() => {
        syncTimer = null;

        if (!active) return;

        void syncConfigIfChanged().catch(() => {
          lastSyncedSignature = "";
          lastGrammarSignature = "";
        });
      }, 800);
    };

    void Promise.all([
      AndroidRuntimePermissions.addListener("alwaysOnVoiceTranscript", handleTranscriptEvent),
      AndroidRuntimePermissions.addListener("speechModelStateChanged", (event) => {
        if (event.status === "ready") void restore();
      }),
      AndroidRuntimePermissions.addListener("alwaysOnVoiceStateChanged", (stateEvent) => {
        if (!active) return;

        if (stateEvent.userStopped) {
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

    let restoring = false;
    let permissionHintShown = false;

    const restore = async () => {
      if (restoring || document.hidden || !active) return;
      restoring = true;

      try {
        const [state, permissions] = await Promise.all([
          getAndroidAlwaysOnVoiceState(),
          checkAndroidPermissions(),
        ]);

        if (!active || document.hidden) return;
        const prefs = usePreferencesStore.getState();

        if (state.userStopped) prefs.setVoicePreference("alwaysOnVoiceEnabled", false);

        if (
          !usePreferencesStore.getState().alwaysOnVoiceEnabled ||
          !canBridgeUserUseVoice(getActiveAuthUserSnapshot()) ||
          !getActiveAuthUserSnapshot()
        ) {
          if (state.running) await stopAndroidAlwaysOnVoice();

          return;
        }

        const config = buildCurrentAlwaysOnConfig();
        await syncConfigIfChanged(config);

        if (
          !active ||
          document.hidden ||
          state.running ||
          !getActiveAuthUserSnapshot() ||
          !canBridgeUserUseVoice(getActiveAuthUserSnapshot()) ||
          !usePreferencesStore.getState().alwaysOnVoiceEnabled
        )
          return;

        if (permissions.microphone !== "granted") {
          if (!permissionHintShown && permissions.microphone !== "unsupported") {
            permissionHintShown = true;
            useIoTStore
              .getState()
              .showToast(
                "برای شنیدن در پس‌زمینه، از تنظیمات دستورات صوتی اجازهٔ میکروفون را بده.",
                "info",
              );
          }

          return;
        }

        if (!state.hasActiveModel) return;

        await startAndroidAlwaysOnVoice({ ...buildCurrentAlwaysOnConfig(), automatic: true });
      } catch (error) {
        debugLog.warn("AlwaysOnVoice", "Could not restore microphone service.", error);
      } finally {
        restoring = false;
      }
    };

    const handleVisibilityChange = () => {
      void restore();
    };

    void restore();

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    const unsubSegments = useIoTStore.subscribe((s) => s.segments, scheduleConfigSync);
    const unsubComposites = useIoTStore.subscribe((s) => s.compositeDevices, scheduleConfigSync);
    const unsubCommands = useIoTStore.subscribe((s) => s.voiceCommands, scheduleConfigSync);
    const unsubMacros = useIoTStore.subscribe((s) => s.macros, scheduleConfigSync);

    const unsubConnection = useIoTStore.subscribe(
      (s) => s.isLocalWebSocketConnected,
      scheduleConfigSync,
    );

    const unsubAuth = subscribeActiveAuthUserSnapshot(() => {
      const user = getActiveAuthUserSnapshot();

      if (!user || !canBridgeUserUseVoice(user)) {
        void updateAndroidAlwaysOnVoiceConfig({ continueWhenAppClosed: false });
        void stopAndroidAlwaysOnVoice();
      } else {
        void syncConfigIfChanged();
        void restore();
      }
    });

    const unsubPrefs = usePreferencesStore.subscribe(
      (s) =>
        `${s.alwaysOnContinueWhenAppClosed}|${s.voskGrammarBiasEnabled}|${s.alwaysOnSensitivity}|${s.alwaysOnWakeWordEnabled}|${s.alwaysOnWakeWord}|${s.alwaysOnWakeFeedbackEnabled}|${s.alwaysOnLowBatteryGuardEnabled}|${s.alwaysOnConversationGuardEnabled}`,
      () => void syncConfigIfChanged(),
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
      unsubMacros();
      unsubConnection();
      unsubAuth();
      unsubPrefs();

      for (const remove of listenerRemovers) {
        void remove();
      }
    };
  }, [handleBatchPinState, handleExecuteMacro, handleSetPinState]);
}
