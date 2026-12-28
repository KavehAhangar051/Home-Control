/**
 * Android-only live bridge between the native TinyASR simulation engine and the real
 * dashboard command pipeline.
 *
 * Safety shape: the shared Persian matcher is first run against recording (no-op) handlers,
 * so matching never dispatches anything by itself. The resolved target is then evaluated by
 * the fail-closed voice safety gate with the current user's authorized targets. Only a
 * `live_dispatch_allowed` decision replays the recorded actions through the standard
 * dashboard actions. Live dispatch is a product decision, not a preference: it is locked
 * on (`hc_voice_live_dispatch_opt_in` is healed to true, and the setter ignores false) so
 * the settings switch is rendered disabled instead of interactive.
 *
 * On every non-Android platform this module is never mounted by the host, and the hook
 * itself returns before subscribing or calling the native plugin.
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  executeVoiceCommand,
  getSafeVoiceGroupNames,
  type VoiceCommandExecutionContext,
} from "../services/voiceCommand/utils";
import { useDashboardActions } from "@/features/dashboard";
import type { Macro } from "@/features/iot";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { readKvSync } from "@/lib/localDb/indexedKv";
import {
  canBridgeUserControlPin,
  canBridgeUserExecuteMacro,
  canBridgeUserUseVoice,
  filterVisibleBridgeGroups,
} from "@/lib/authSessionBridge";
import { isAndroidNativePlatform } from "@/lib/capacitor/runtime";
import {
  ackTinyAsrCommandProposal,
  getTinyAsrSimulationStatus,
  type SimulatedProposal,
  setTinyAsrBackgroundCommandRoutes,
  setTinyAsrContextBiasPhrases,
  setTinyAsrKeepAliveOnAppClosed,
  setTinyAsrKnownCommandPhrases,
  setTinyAsrWakeHapticEnabled,
  subscribeTinyAsrCommandProposal,
  subscribeTinyAsrSimulationStatus,
  subscribeTinyAsrWakeDetected,
  type TinyAsrSimulationStatus,
} from "@/lib/capacitor/tinyasr-simulation";
import {
  type AuthorizedVoiceTarget,
  createVoiceSafetyState,
  DEFAULT_VOICE_SAFETY_POLICY,
  evaluateVoiceCommandSafety,
  type VoiceCommandProposal as SafetyVoiceProposal,
  type VoiceSafetyState,
} from "../services/voiceSafetyGate";
import { getLocalWs } from "../services/localWs/client";
import {
  buildBackgroundActionSpec,
  buildBackgroundVoiceRoutes,
  normalizeBackgroundWsHost,
} from "../utils/backgroundVoiceRoutes";
import { buildHomeContextBiasPhrases } from "../utils/voiceBiasBuilder";
import { triggerVoiceFeedback } from "../utils/voiceFeedback";
import {
  recordVoiceAccuracySample,
  recordVoiceDiagnosticsStatus,
  recordVoiceOutcomeForDiagnostics,
} from "./useVoiceDiagnostics";
import { useBridgeAuthUser } from "./useBridgeAuthUser";
import { useIoTStore } from "./useIoTStore";
import { usePreferencesStore } from "./usePreferencesStore";

const FEEDBACK_ENABLED_KEY = "hc_voice_feedback_enabled";
const LIVE_DISPATCH_OPT_IN_KEY = "hc_voice_live_dispatch_opt_in";
const MAX_PROCESSED_KEYS = 1000;

/** Partial-transcript prediction freshness; older guesses are never reused. */
const VOICE_PREDICTION_TTL_MS = 15_000;

/** A cold MQTT transport costs seconds, so warm it at most this often. */
const VOICE_PREWARM_MIN_INTERVAL_MS = 10_000;

const MAX_BACKGROUND_SNAPSHOT_TTL_MS = 8 * 60 * 60 * 1000;
const BACKGROUND_ROUTE_SYNC_INTERVAL_MS = 5 * 60 * 1000;

function resolveBackgroundWsHost(): string | null {
  try {
    const socketUrl = getLocalWs()?.url;

    if (socketUrl) {
      const parsed = new URL(socketUrl);
      const host = normalizeBackgroundWsHost(parsed.hostname);

      if (host) {
        return host;
      }
    }
  } catch {
    // Invalid socket URL falls through to the last remembered LAN host.
  }

  try {
    return normalizeBackgroundWsHost(readKvSync(STORAGE_KEYS.LOCAL_WS_HOST));
  } catch {
    return null;
  }
}

export interface VoiceLivePrefsSnapshot {
  feedbackEnabled: boolean;
  liveDispatchOptIn: boolean;
}

export type VoiceLiveOutcomeKind = "executed" | "simulated" | "awaiting_confirmation" | "rejected";

export interface VoiceLiveOutcomeRecord {
  key: string;
  commandText: string;
  matchedLabel?: string;
  outcome: VoiceLiveOutcomeKind;
  reasonCode?: string;
  atMs: number;
}

const DEFAULT_PREFS_SNAPSHOT: VoiceLivePrefsSnapshot = {
  feedbackEnabled: true,
  // Live dispatch is a product decision, not a preference: it is always on and
  // the settings panel cannot switch it off. Keep every read path consistent.
  liveDispatchOptIn: true,
};

let prefsSnapshot: VoiceLivePrefsSnapshot | null = null;
const prefsListeners = new Set<() => void>();

let lastOutcomeSnapshot: VoiceLiveOutcomeRecord | null = null;
const outcomeListeners = new Set<() => void>();

function readStoredPref(key: string, fallback: boolean): boolean {
  if (typeof window === "undefined") {
    return fallback;
  }

  try {
    const stored = window.localStorage.getItem(key);

    return stored === null ? fallback : stored === "true";
  } catch {
    return fallback;
  }
}

function writeStoredPref(key: string, value: boolean): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Persistence is best-effort; the in-memory snapshot stays authoritative.
  }
}

function loadPrefsSnapshot(): VoiceLivePrefsSnapshot {
  if (!prefsSnapshot) {
    prefsSnapshot = {
      feedbackEnabled: readStoredPref(FEEDBACK_ENABLED_KEY, true),
      liveDispatchOptIn: true,
    };

    // Heal a legacy opt-out so an old `false` can never resurface after reload.
    writeStoredPref(LIVE_DISPATCH_OPT_IN_KEY, true);
  }

  return prefsSnapshot;
}

function writePrefsSnapshot(next: VoiceLivePrefsSnapshot): void {
  const current = loadPrefsSnapshot();

  if (
    current.feedbackEnabled === next.feedbackEnabled &&
    current.liveDispatchOptIn === next.liveDispatchOptIn
  ) {
    return;
  }

  prefsSnapshot = next;

  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(FEEDBACK_ENABLED_KEY, String(next.feedbackEnabled));
      window.localStorage.setItem(LIVE_DISPATCH_OPT_IN_KEY, String(next.liveDispatchOptIn));
    }
  } catch {
    // Persistence is best-effort; the in-memory snapshot stays authoritative.
  }

  for (const listener of prefsListeners) {
    listener();
  }
}

function subscribePrefs(listener: () => void): () => void {
  prefsListeners.add(listener);

  return () => {
    prefsListeners.delete(listener);
  };
}

/** Reactive read of the persisted voice feedback / live-dispatch preferences. */
export function useVoiceLivePrefs(): VoiceLivePrefsSnapshot {
  return useSyncExternalStore(subscribePrefs, loadPrefsSnapshot, () => DEFAULT_PREFS_SNAPSHOT);
}

export function setVoiceFeedbackEnabled(enabled: boolean): void {
  const current = loadPrefsSnapshot();
  writePrefsSnapshot({ ...current, feedbackEnabled: enabled });
}

/**
 * Live dispatch is locked on. `false` is ignored so no caller can switch it off;
 * the panel renders a disabled switch instead of an interactive one.
 */
export function setVoiceLiveDispatchOptIn(enabled: boolean): void {
  if (!enabled) {
    return;
  }

  writePrefsSnapshot({ ...loadPrefsSnapshot(), liveDispatchOptIn: true });
}

function subscribeOutcome(listener: () => void): () => void {
  outcomeListeners.add(listener);

  return () => {
    outcomeListeners.delete(listener);
  };
}

/** Latest bridge outcome only. Used by the transient quick-button status pill; no history is kept. */
export function useVoiceLiveOutcome(): VoiceLiveOutcomeRecord | null {
  return useSyncExternalStore(
    subscribeOutcome,
    () => lastOutcomeSnapshot,
    () => null,
  );
}

function recordOutcome(record: VoiceLiveOutcomeRecord): void {
  lastOutcomeSnapshot = record;

  if (record.outcome === "rejected") {
    recordVoiceAccuracySample(record.commandText, record.reasonCode ?? "rejected", "bridge");
  }

  recordVoiceOutcomeForDiagnostics(record.outcome);

  // Publish the record on a microtask: the command path never blocks on downstream
  // React listener scheduling, and the per-proposal callback returns immediately.
  queueMicrotask(() => {
    for (const listener of outcomeListeners) {
      listener();
    }
  });
}

const SAFETY_REASON_LABELS = new Map<string, string>([
  ["origin_not_allowed", "مبدأ فرمان مجاز نیست."],
  ["partial_result", "نتیجهٔ گفتار کامل نبود."],
  ["invalid_timestamp", "زمان فرمان نامعتبر است."],
  ["stale_proposal", "فرمان قدیمی است و اجرا نمی‌شود."],
  ["future_timestamp", "زمان فرمان نامعتبر است."],
  ["empty_payload", "متن فرمان خالی است."],
  ["payload_too_large", "متن فرمان بیش از حد طولانی است."],
  ["unsafe_characters", "فرمان شامل نویسه‌های ناامن است."],
  ["non_command_speech", "این عبارت فرمان کنترلی محسوب نمی‌شود."],
  ["target_not_authorized", "این تجهیز در فهرست مجاز شما نیست."],
  ["cooldown_active", "به‌دلیل فاصلهٔ زمانی ایمن، فرمان تکراری نادیده گرفته شد."],
  ["confirmation_replayed", "این فرمان قبلاً استفاده شده است."],
  ["confirmation_unknown", "تأیید فرمان یافت نشد."],
  ["confirmation_expired", "مهلت تأیید فرمان تمام شده است."],
  ["confirmation_digest_mismatch", "تأیید فرمان با متن آن مطابقت ندارد."],
  ["confirmation_timestamp_invalid", "زمان تأیید فرمان نامعتبر است."],
  ["no_match", "فرمان منطبقی با تجهیزات خانه یافت نشد."],
  ["voice_not_authorized", "دسترسی فرمان صوتی برای حساب شما فعال نیست."],
  ["matcher_error", "بررسی فرمان ناموفق بود."],
  ["dispatch_failed", "اجرای فرمان روی دستگاه ناموفق بود."],
  ["confirmation_required", "این فرمان برای اجرا نیازمند تأیید است."],
]);

export function voiceSafetyReasonLabel(reasonCode: string): string {
  return SAFETY_REASON_LABELS.get(reasonCode) ?? "فرمان صوتی رد شد.";
}

interface GroupPinSet {
  pins: Set<string>;
  count: number;
}

/** Hash index from group name to its authorized member pins, built once per segment change. */
function buildGroupPinIndex(
  segments: readonly { group?: string | null; pin: string }[],
): Map<string, GroupPinSet> {
  const index = new Map<string, GroupPinSet>();

  for (const segment of segments) {
    const name = segment.group?.trim();

    if (!name) {
      continue;
    }

    let entry = index.get(name);

    if (!entry) {
      entry = { pins: new Set<string>(), count: 0 };
      index.set(name, entry);
    }

    entry.pins.add(segment.pin.trim());
    entry.count += 1;
  }

  return index;
}

interface BridgeLatestState {
  actions: ReturnType<typeof useDashboardActions>;
  bridgeUser: ReturnType<typeof useBridgeAuthUser>;
  segments: ReturnType<typeof useIoTStore.getState>["segments"];
  compositeDevices: ReturnType<typeof useIoTStore.getState>["compositeDevices"];
  macros: Macro[];
  voiceCommands: ReturnType<typeof useIoTStore.getState>["voiceCommands"];
  authorizedSegments: ReturnType<typeof useIoTStore.getState>["segments"];
  authorizedTargets: AuthorizedVoiceTarget[];
  groupPinIndex: Map<string, GroupPinSet>;
  safeGroupNames: string[];
  canUseVoice: boolean;
  prefs: VoiceLivePrefsSnapshot;
  showToast: ReturnType<typeof useIoTStore.getState>["showToast"];
}

export function useTinyAsrLiveBridge(): void {
  const isAndroid = isAndroidNativePlatform();
  const actions = useDashboardActions();
  const bridgeUser = useBridgeAuthUser();
  const prefs = useVoiceLivePrefs();
  const segments = useIoTStore((s) => s.segments);
  const compositeDevices = useIoTStore((s) => s.compositeDevices);
  const macros = useIoTStore((s) => s.macros);
  const voiceCommands = useIoTStore((s) => s.voiceCommands);
  const continueWhenAppClosed = usePreferencesStore((s) => s.alwaysOnContinueWhenAppClosed);
  const groupsOrder = useIoTStore((s) => s.groupsOrder);
  const showToast = useIoTStore((s) => s.showToast);

  const canUseVoice = canBridgeUserUseVoice(bridgeUser);

  const authorizedSegments = useMemo(
    () =>
      canUseVoice
        ? segments.filter((segment) =>
            canBridgeUserControlPin(bridgeUser, segment.pin, segments, compositeDevices),
          )
        : [],
    [bridgeUser, canUseVoice, compositeDevices, segments],
  );

  const safeGroupNames = useMemo(
    () => getSafeVoiceGroupNames(segments, authorizedSegments),
    [authorizedSegments, segments],
  );

  const authorizedTargets = useMemo<AuthorizedVoiceTarget[]>(
    () => [
      ...authorizedSegments.map((segment) => ({
        targetId: segment.pin,
        targetKind: "device" as const,
      })),
      ...safeGroupNames.map((name) => ({ targetId: name, targetKind: "group" as const })),
      ...macros
        .filter((macro) => canBridgeUserExecuteMacro(bridgeUser, macro, segments, compositeDevices))
        .map((macro) => ({ targetId: macro.id, targetKind: "macro" as const })),
    ],
    [authorizedSegments, bridgeUser, compositeDevices, macros, safeGroupNames, segments],
  );

  const groupPinIndex = useMemo(() => buildGroupPinIndex(authorizedSegments), [authorizedSegments]);

  const visibleGroups = useMemo(
    () => filterVisibleBridgeGroups(bridgeUser, groupsOrder, segments, compositeDevices),
    [bridgeUser, compositeDevices, groupsOrder, segments],
  );

  const [wakePhrase, setWakePhrase] = useState("");

  const latestRef = useRef<BridgeLatestState | null>(null);
  const safetyStateRef = useRef<VoiceSafetyState | null>(null);
  const processedKeysRef = useRef<Set<string>>(new Set());
  const lastWakeEventIdRef = useRef<number | null>(null);
  const hasSentBiasRef = useRef(false);
  // Streaming prediction state: the last partial that already matched a command,
  // plus the transport warm-up throttle. Prediction never dispatches anything.
  const predictionRef = useRef<{ text: string; atMs: number } | null>(null);
  const prewarmInFlightRef = useRef(false);
  const lastPrewarmAtRef = useRef(0);

  if (safetyStateRef.current === null) {
    safetyStateRef.current = createVoiceSafetyState();
  }

  useEffect(() => {
    latestRef.current = {
      actions,
      bridgeUser,
      segments,
      compositeDevices,
      macros,
      voiceCommands,
      authorizedSegments,
      authorizedTargets,
      groupPinIndex,
      safeGroupNames,
      canUseVoice,
      prefs,
      showToast,
    };
  });

  const biasPhrases = useMemo(
    () =>
      buildHomeContextBiasPhrases({
        wakePhrase: wakePhrase || undefined,
        commands: voiceCommands.map((cmd) => cmd.phrase),
        devices: authorizedSegments.map((segment) => segment.title),
        groups: [
          ...new Set(
            authorizedSegments.flatMap((segment) => [
              segment.group,
              ...(segment.extraGroups ?? []),
            ]),
          ),
        ],
        rooms: visibleGroups,
      }),
    [authorizedSegments, visibleGroups, voiceCommands, wakePhrase],
  );

  useEffect(() => {
    if (!isAndroid || !canUseVoice) {
      return;
    }

    // Apply the first bias set immediately so a command right after launch already
    // benefits from home device names; debounce later edits to avoid native churn.
    const delay = hasSentBiasRef.current ? 600 : 0;

    const timer = setTimeout(() => {
      hasSentBiasRef.current = true;
      void setTinyAsrContextBiasPhrases(biasPhrases, 2.0).catch(() => undefined);
    }, delay);

    return () => clearTimeout(timer);
  }, [biasPhrases, canUseVoice, isAndroid]);

  // Keep the native wake buzz in step with the feedback preference so waking the
  // assistant still vibrates when the WebView is backgrounded or destroyed.
  useEffect(() => {
    if (!isAndroid || !canUseVoice) {
      return;
    }

    void setTinyAsrWakeHapticEnabled(prefs.feedbackEnabled).catch(() => undefined);
  }, [prefs.feedbackEnabled, canUseVoice, isAndroid]);

  // Mirror the keep-alive preference into native storage so the foreground service
  // knows whether to survive task removal even after the WebView is gone.
  useEffect(() => {
    if (!isAndroid || !canUseVoice) {
      return;
    }

    void setTinyAsrKeepAliveOnAppClosed(continueWhenAppClosed).catch(() => undefined);
  }, [continueWhenAppClosed, canUseVoice, isAndroid]);

  const backgroundRoutes = useMemo(
    () =>
      buildBackgroundVoiceRoutes({
        authorizedSegments,
        compositeDevices,
        safeGroupNames,
      }),
    [authorizedSegments, compositeDevices, safeGroupNames],
  );

  // Read-only streaming end-of-command hints: let native AlwaysOnOrchestrator recognize
  // when a partial matches a complete defined command even when continueWhenAppClosed is off.
  const knownCommandPhrases = useMemo(() => {
    const out = new Set<string>();

    for (const cmd of voiceCommands) {
      const cleaned = cmd.phrase?.trim();

      if (cleaned) out.add(cleaned);
    }

    for (const route of backgroundRoutes) {
      const cleaned = route.phrase?.trim();

      if (cleaned) out.add(cleaned);
    }

    return [...out].slice(0, 256);
  }, [backgroundRoutes, voiceCommands]);

  useEffect(() => {
    if (!isAndroid || !canUseVoice) {
      return;
    }

    const timer = setTimeout(() => {
      void setTinyAsrKnownCommandPhrases(knownCommandPhrases).catch(() => undefined);
    }, 300);

    return () => clearTimeout(timer);
  }, [knownCommandPhrases, canUseVoice, isAndroid]);

  // Bounded offline snapshot for simple digital commands after the WebView is destroyed.
  // Empty host/routes or a disabled opt-in clears it; the native side also caps expiry at 8h.
  useEffect(() => {
    if (!isAndroid) {
      return;
    }

    const sync = () => {
      const enabled = canUseVoice && continueWhenAppClosed && prefs.liveDispatchOptIn;
      const host = enabled ? resolveBackgroundWsHost() : null;
      const now = Date.now();
      const sessionExpiry = bridgeUser?.expiresAt;

      const hasSessionExpiry =
        sessionExpiry !== undefined && Number.isFinite(sessionExpiry) && sessionExpiry > 0;

      const expiresAtMs = hasSessionExpiry
        ? Math.min(now + MAX_BACKGROUND_SNAPSHOT_TTL_MS, sessionExpiry)
        : now + MAX_BACKGROUND_SNAPSHOT_TTL_MS;

      if (!host || backgroundRoutes.length === 0 || (hasSessionExpiry && expiresAtMs <= now)) {
        void setTinyAsrBackgroundCommandRoutes({
          host: "",
          expiresAtMs: 0,
          phrases: [],
          actions: [],
        }).catch(() => undefined);

        return;
      }

      void setTinyAsrBackgroundCommandRoutes({
        host,
        expiresAtMs,
        phrases: backgroundRoutes.map((route) => route.phrase),
        actions: backgroundRoutes.map((route) => buildBackgroundActionSpec(route.actions)),
      }).catch(() => undefined);
    };

    sync();
    const timer = setInterval(sync, BACKGROUND_ROUTE_SYNC_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [
    backgroundRoutes,
    bridgeUser,
    canUseVoice,
    continueWhenAppClosed,
    isAndroid,
    prefs.liveDispatchOptIn,
  ]);

  useEffect(() => {
    if (!isAndroid) {
      return;
    }

    let cancelled = false;
    let unsubscribe: (() => Promise<void>) | null = null;
    let unsubscribeWake: (() => Promise<void>) | null = null;

    const rememberKey = (key: string) => {
      const keys = processedKeysRef.current;

      while (keys.size >= MAX_PROCESSED_KEYS) {
        const oldest = keys.values().next().value;

        if (oldest === undefined) {
          break;
        }

        keys.delete(oldest);
      }

      keys.add(key);
    };

    const seedFromStatus = (status: TinyAsrSimulationStatus) => {
      if (status.wakeEventCount !== undefined) {
        lastWakeEventIdRef.current = Math.max(
          lastWakeEventIdRef.current ?? 0,
          status.wakeEventCount,
        );
      }

      const phrase = status.wakeWord?.phrase ?? "";
      setWakePhrase((prev) => (prev === phrase ? prev : phrase));
    };

    /**
     * Recording sink shared by the real match and by partial predictions: the shared
     * matcher runs against no-op handlers, so matching never dispatches by itself.
     */
    const createProbeSink = () => {
      const ctx = latestRef.current;
      const singleActions: Array<{ pin: string; state: boolean }> = [];
      const batchActions: Array<{ targetPin: string; actionOn: boolean }> = [];
      const recordedMacros: Macro[] = [];

      const probeContext: VoiceCommandExecutionContext = {
        voiceCommands: ctx?.voiceCommands ?? [],
        macros: ctx?.macros ?? [],
        segments: ctx?.authorizedSegments ?? [],
        safeGroupNames: ctx?.safeGroupNames ?? [],
        handleExecuteMacro: (macro) => {
          recordedMacros.push(macro);

          return Promise.resolve({ delivered: true });
        },
        handleSetPinState: (pin, state) => {
          singleActions.push({ pin, state });

          return true;
        },
        handleBatchPinState: (batch) => {
          batchActions.push(...batch);

          return true;
        },
        showToast: () => undefined,
      };

      return { singleActions, batchActions, recordedMacros, probeContext };
    };

    /**
     * Warms a command transport that is already in use so the final dispatch never pays
     * the MQTT connect wait (up to 5s) after the command lands. A missing client means
     * MQTT is not this device's transport, so nothing is opened.
     */
    const prewarmVoiceDispatchTransport = () => {
      if (prewarmInFlightRef.current) {
        return;
      }

      const nowMs = Date.now();

      if (nowMs - lastPrewarmAtRef.current < VOICE_PREWARM_MIN_INTERVAL_MS) {
        return;
      }

      prewarmInFlightRef.current = true;
      lastPrewarmAtRef.current = nowMs;

      void import("@/features/iot/services/mqtt/client")
        .then((mod) => {
          const client = mod.getMqttClient();

          if (!client || client.connected) {
            return;
          }

          return mod.waitForMqttConnection();
        })
        .catch(() => undefined)
        .finally(() => {
          prewarmInFlightRef.current = false;
        });
    };

    /**
     * Character/word-streaming prediction: every new partial is matched against the same
     * command surface, so the app already knows which segment/command the sentence is
     * heading for while the user is still talking. Prediction never dispatches - it only
     * arms the transport and records the guess, so the final turn fires immediately.
     */
    const primeVoicePrediction = (status: TinyAsrSimulationStatus) => {
      const ctx = latestRef.current;
      const partial = status.lastPartialTranscript?.trim() ?? "";

      if (
        predictionRef.current &&
        Date.now() - predictionRef.current.atMs > VOICE_PREDICTION_TTL_MS
      ) {
        predictionRef.current = null;
      }

      if (!ctx?.canUseVoice || status.state !== "CAPTURING" || partial.length < 4) {
        return;
      }

      // Skip running the heavy Persian matcher while the transport is already
      // warming or within its prewarm cooldown window.
      if (
        prewarmInFlightRef.current ||
        Date.now() - lastPrewarmAtRef.current < VOICE_PREWARM_MIN_INTERVAL_MS
      ) {
        return;
      }

      const key = partial.replace(/\s+/gu, " ");

      if (predictionRef.current?.text === key) {
        return;
      }

      let probe: ReturnType<typeof executeVoiceCommand>;

      try {
        probe = executeVoiceCommand(partial, createProbeSink().probeContext, {
          mode: "conversational",
          silentNoMatch: true,
          strictConversationGuard: true,
          wakeTriggered: true,
        });
      } catch {
        return;
      }

      if (!probe.matched || probe.dispatchedCount === 0) {
        return;
      }

      predictionRef.current = { text: key, atMs: Date.now() };
      prewarmVoiceDispatchTransport();
    };

    const processProposal = async (proposal: SimulatedProposal) => {
      const ctx = latestRef.current;

      if (!ctx) {
        return;
      }

      const key = `${proposal.timestampNs}:${proposal.commandText}`;
      const text = (proposal.commandText || proposal.finalTranscript || "").trim();

      if (!text) {
        return;
      }

      const origin = proposal.origin === "voice_ptt" ? "voice_ptt" : "voice_always_on";

      if (!ctx.canUseVoice) {
        recordOutcome({
          key,
          commandText: proposal.commandText,
          outcome: "rejected",
          reasonCode: "voice_not_authorized",
          atMs: Date.now(),
        });

        return;
      }

      // Matching uses the cached prepared index and the safety gate is lightweight,
      // so run it immediately in this callback turn instead of paying an extra
      // scheduler/timer hop (~4-10ms) before dispatch. Heavy work after dispatch
      // remains async so the native callback is not held for actuation I/O.
      const sink = createProbeSink();
      const singleActions = sink.singleActions;
      const batchActions = sink.batchActions;
      const recordedMacros = sink.recordedMacros;
      const probeContext = sink.probeContext;

      let probe: ReturnType<typeof executeVoiceCommand>;

      try {
        probe = executeVoiceCommand(text, probeContext, {
          mode: origin === "voice_always_on" ? "conversational" : "direct",
          silentNoMatch: true,
          strictConversationGuard: origin === "voice_always_on",
          wakeTriggered: origin === "voice_always_on",
        });
      } catch {
        recordOutcome({
          key,
          commandText: proposal.commandText,
          outcome: "rejected",
          reasonCode: "matcher_error",
          atMs: Date.now(),
        });

        return;
      }

      if (!probe.matched || probe.dispatchedCount === 0) {
        recordOutcome({
          key,
          commandText: proposal.commandText,
          outcome: "rejected",
          reasonCode: "no_match",
          atMs: Date.now(),
        });

        return;
      }

      const matchedLabel = probe.matchedLabel ?? text;

      let targetId = "";
      let targetKind: AuthorizedVoiceTarget["targetKind"] = "device";
      let action = "on";
      let riskClass: SafetyVoiceProposal["riskClass"] = "low";

      if (probe.kind === "group") {
        targetKind = "group";
        action = batchActions[0]?.actionOn ? "on" : "off";

        const batchPinSet = new Set(batchActions.map((item) => item.targetPin.trim()));

        const groupName = ctx.safeGroupNames.find((name) => {
          const entry = ctx.groupPinIndex.get(name);

          if (!entry || entry.count !== batchPinSet.size) {
            return false;
          }

          for (const pin of entry.pins) {
            if (!batchPinSet.has(pin)) {
              return false;
            }
          }

          return true;
        });

        targetId = groupName ?? batchActions[0]?.targetPin ?? "";
      } else if (probe.kind === "custom") {
        if (recordedMacros.length > 0) {
          targetKind = "macro";
          targetId = recordedMacros[0]?.id ?? "";
          action = "execute";
          riskClass = "high";
        } else {
          targetKind = "device";
          targetId = batchActions[0]?.targetPin ?? singleActions[0]?.pin ?? "";
          action = (batchActions[0]?.actionOn ?? singleActions[0]?.state) ? "on" : "off";
          riskClass = "medium";
        }
      } else {
        targetKind = "device";
        targetId = singleActions[0]?.pin ?? "";
        action = singleActions[0]?.state ? "on" : "off";
      }

      const authorizedTargets = ctx.authorizedTargets;

      const nowMs = Date.now();

      const safetyProposal: SafetyVoiceProposal = {
        text,
        isFinal: true,
        origin,
        proposedAtMs: nowMs,
        targetId,
        targetKind,
        action,
        riskClass,
      };

      // The safety state is created lazily during render above; the fallback keeps the
      // gate fail-closed even if that ref has not been initialized yet.
      const safetyState = safetyStateRef.current ?? createVoiceSafetyState();
      safetyStateRef.current = safetyState;

      const decision = evaluateVoiceCommandSafety(
        safetyProposal,
        {
          ...DEFAULT_VOICE_SAFETY_POLICY,
          authorizedTargets,
          // Voice commands run directly on hardware in both PTT and always-on modes,
          // including macro phrases. The remaining checks still reject unsafe or
          // unauthorized commands.
          requireConfirmationForClasses: [],
          liveDispatchUnlocked: ctx.prefs.liveDispatchOptIn,
        },
        safetyState,
        nowMs,
      );

      if (decision.status === "rejected") {
        recordOutcome({
          key,
          commandText: proposal.commandText,
          matchedLabel,
          outcome: "rejected",
          reasonCode: decision.reason,
          atMs: nowMs,
        });
        void triggerVoiceFeedback("rejected", ctx.prefs.feedbackEnabled).catch(() => undefined);
        ctx.showToast(`فرمان صوتی رد شد: ${voiceSafetyReasonLabel(decision.reason)}`, "error");

        return;
      }

      if (decision.status === "awaiting_confirmation") {
        recordOutcome({
          key,
          commandText: proposal.commandText,
          matchedLabel,
          outcome: "awaiting_confirmation",
          reasonCode: "confirmation_required",
          atMs: nowMs,
        });

        return;
      }

      if (decision.status === "simulated_only") {
        recordOutcome({
          key,
          commandText: proposal.commandText,
          matchedLabel,
          outcome: "simulated",
          atMs: nowMs,
        });

        return;
      }

      // The gate already accepted the command, so acknowledge the listener now: the
      // transport round-trip (MQTT/cloud persistence) can take seconds and used to
      // delay every haptic and tone until it finished.
      void triggerVoiceFeedback("accepted", ctx.prefs.feedbackEnabled).catch(() => undefined);

      try {
        for (const item of singleActions) {
          const ok = await ctx.actions.handleSetPinState(item.pin, item.state, "voice");

          if (ok === false) {
            throw new Error("pin dispatch rejected");
          }
        }

        if (batchActions.length > 0) {
          const ok = await ctx.actions.handleBatchPinState(batchActions, "voice");

          if (ok === false) {
            throw new Error("batch dispatch rejected");
          }
        }

        for (const macro of recordedMacros) {
          const result = await ctx.actions.handleExecuteMacro(macro, "voice");

          if (result && result.delivered === false) {
            throw new Error("macro dispatch rejected");
          }
        }
      } catch {
        recordOutcome({
          key,
          commandText: proposal.commandText,
          matchedLabel,
          outcome: "rejected",
          reasonCode: "dispatch_failed",
          atMs: nowMs,
        });
        void triggerVoiceFeedback("rejected", ctx.prefs.feedbackEnabled).catch(() => undefined);
        ctx.showToast("اجرای فرمان صوتی ناموفق بود.", "error");

        return;
      }

      recordOutcome({
        key,
        commandText: proposal.commandText,
        matchedLabel,
        outcome: "executed",
        atMs: Date.now(),
      });
      ctx.showToast(`فرمان صوتی اجرا شد: ${matchedLabel}`, "success");
    };

    void getTinyAsrSimulationStatus()
      .then((initial) => {
        if (!cancelled && initial) {
          seedFromStatus(initial);
          recordVoiceDiagnosticsStatus(initial);
        }
      })
      .catch(() => undefined);

    const handleIncomingProposal = (proposal: SimulatedProposal) => {
      if (cancelled) {
        return;
      }

      const key = `${proposal.timestampNs}:${proposal.commandText}`;

      if (processedKeysRef.current.has(key)) {
        return;
      }

      rememberKey(key);
      // Acknowledge receipt immediately so native cancels its frozen-WebView fallback watchdog.
      void ackTinyAsrCommandProposal(key).catch(() => undefined);
      void processProposal(proposal);
    };

    let unsubscribeProposal: (() => Promise<void>) | null = null;

    void subscribeTinyAsrSimulationStatus((status) => {
      if (cancelled) {
        return;
      }

      const phrase = status.wakeWord?.phrase ?? "";
      setWakePhrase((prev) => (prev === phrase ? prev : phrase));
      recordVoiceDiagnosticsStatus(status);
      primeVoicePrediction(status);
    })
      .then((remove) => {
        if (cancelled) {
          void remove?.();
        } else {
          unsubscribe = remove;
        }
      })
      .catch(() => undefined);

    void subscribeTinyAsrCommandProposal((proposal) => {
      handleIncomingProposal(proposal);
    })
      .then((remove) => {
        if (cancelled) {
          void remove?.();
        } else {
          unsubscribeProposal = remove;
        }
      })
      .catch(() => undefined);

    // Wake acknowledgment is driven by the dedicated native event: soft haptic fires
    // immediately when the wake phrase is detected, while the ASR session stays open
    // for the command. Nothing here waits on status serialization or command matching.
    void subscribeTinyAsrWakeDetected((event) => {
      if (cancelled || !event || !Number.isFinite(event.wakeEventId)) {
        return;
      }

      const lastId = lastWakeEventIdRef.current;

      // Only an exact replay is a duplicate. A lower id means the native
      // orchestrator restarted and its counter reset to zero; the previous
      // `<=` check dropped every wake after such a restart until the new
      // counter climbed past the old baseline, silencing wake haptics.
      if (lastId !== null && event.wakeEventId === lastId) {
        return;
      }

      lastWakeEventIdRef.current = event.wakeEventId;
      prewarmVoiceDispatchTransport();
      const feedbackEnabled = latestRef.current?.prefs.feedbackEnabled ?? true;
      // Native controller already buzzed; play the tone only (no double haptic).
      void triggerVoiceFeedback("wake", feedbackEnabled, { haptic: false }).catch(() => undefined);
    })
      .then((remove) => {
        if (cancelled) {
          void remove?.();
        } else {
          unsubscribeWake = remove;
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;

      if (unsubscribe) {
        void unsubscribe();
      }

      if (unsubscribeWake) {
        void unsubscribeWake();
      }

      if (unsubscribeProposal) {
        void unsubscribeProposal();
      }
    };
    // The subscription is installed once for the Android host; live values are read
    // through latestRef so handler identity changes never re-subscribe or reprocess.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAndroid]);
}
