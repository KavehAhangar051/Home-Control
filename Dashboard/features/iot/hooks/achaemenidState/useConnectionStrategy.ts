"use client";

import { useEffect } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  dispatchLocalState,
  type MinimalLocalSocket,
  setLocalWs,
} from "@/features/iot/services/localWs/client";
import { notifyPinCommandAck } from "@/features/iot/services/pinAckBus";
import { getMqttClient } from "@/features/iot/services/mqtt/client";
import { debugLog } from "@/lib/debug";
import { computeFullJitterDelayMs } from "@/lib/resilience";
import { isJsonNumber, isJsonObject, isJsonString, type JsonValue } from "@/lib/json";

const LOCAL_WS_RECONNECT_BASE_MS = 1000;
const LOCAL_WS_RECONNECT_MAX_MS = 30_000;
const LOCAL_WS_HANDSHAKE_TIMEOUT_MS = 5_000;
const LOCAL_WS_DISCOVERY_RETRY_MS = 400;
const LOCAL_WS_HOST_STORAGE_KEY = "home-control:local-ws-host";

// Probe the deterministic SoftAP address before mDNS: Android may not resolve .local
// consistently on a Wi-Fi network that intentionally has no internet access.
const DEFAULT_LOCAL_WS_HOSTS = ["192.168.4.1", "achaemenid.local"] as const;

type LocalWsHostStorage = Pick<Storage, "getItem" | "setItem">;

function normalizeLocalWsHost(value: string | null | undefined): string | null {
  if (!value) return null;
  let host = value.trim();

  if (host.toLowerCase().startsWith("ws://")) host = host.slice(5);
  else if (host.toLowerCase().startsWith("wss://")) host = host.slice(6);
  host = host.split("/")[0].replace(/:81$/, "");

  return /^[a-z0-9.-]+$/i.test(host) ? host : null;
}

export function resolveLocalWebSocketCandidates(
  localIp?: string | null,
  storage?: Pick<Storage, "getItem"> | null,
): string[] {
  let rememberedHost: string | null = null;

  try {
    const activeStorage =
      storage !== undefined ? storage : (globalThis.window?.localStorage ?? null);

    rememberedHost = activeStorage?.getItem(LOCAL_WS_HOST_STORAGE_KEY) ?? null;
  } catch (error) {
    debugLog.warn(
      "LocalWS",
      "Could not read the remembered host; using discovery defaults.",
      error,
    );
  }

  const seen = new Set<string>();
  const candidates: string[] = [];

  // Prefer the current STA address, then try the fixed SoftAP address before mDNS.
  // This keeps direct AP discovery independent of stale remembered addresses and .local resolution.
  for (const rawHost of [
    localIp,
    DEFAULT_LOCAL_WS_HOSTS[0],
    rememberedHost,
    DEFAULT_LOCAL_WS_HOSTS[1],
  ]) {
    const host = normalizeLocalWsHost(rawHost);

    if (host && !seen.has(host)) {
      seen.add(host);
      candidates.push(host);
    }
  }

  return candidates;
}

interface CapacitorRuntime {
  isNativePlatform?: () => boolean;
  isNative?: boolean;
  getPlatform?: () => string;
}

function isCapacitorRuntime(value: unknown): value is CapacitorRuntime {
  if (value === null || typeof value !== "object") return false;

  return (
    (!("isNativePlatform" in value) || typeof value.isNativePlatform === "function") &&
    (!("isNative" in value) || typeof value.isNative === "boolean") &&
    (!("getPlatform" in value) || typeof value.getPlatform === "function")
  );
}

function getCapacitorRuntime(): CapacitorRuntime | undefined {
  const browserWindow = globalThis.window;

  if (!browserWindow || !("Capacitor" in browserWindow)) return undefined;

  const capacitor: unknown = browserWindow.Capacitor;

  return isCapacitorRuntime(capacitor) ? capacitor : undefined;
}

function isCapacitorNativeRuntime(): boolean {
  const capacitor = getCapacitorRuntime();

  if (!capacitor) return false;

  if (capacitor.isNativePlatform) return capacitor.isNativePlatform();

  if (capacitor.isNative !== undefined) return capacitor.isNative;

  return capacitor.getPlatform ? capacitor.getPlatform() !== "web" : false;
}

/**
 * Accept only the dashboard's unified managed-pin identifiers (GPIO 0..39,
 * virtual pins 40..127). WebSocket payload keys are untrusted and must never
 * become arbitrary object property names.
 */
function normalizeManagedPinIdentifier(value: JsonValue | undefined): string | null {
  let pin: number;

  if (isJsonNumber(value)) {
    pin = value;
  } else if (isJsonString(value) && /^(0|[1-9]\d{0,2})$/.test(value)) {
    pin = Number(value);
  } else {
    return null;
  }

  return Number.isInteger(pin) && pin >= 0 && pin <= 127 ? String(pin) : null;
}

function parsePinStateMap(value: JsonValue | undefined): Record<string, boolean> | null {
  if (!isJsonObject(value)) return null;

  const entries: Array<[string, boolean]> = [];

  for (const [rawPin, state] of Object.entries(value)) {
    const pin = normalizeManagedPinIdentifier(rawPin);

    if (pin === null) continue;

    entries.push([pin, state === true || state === 1 || state === "1" || state === "true"]);
  }

  return Object.fromEntries(entries);
}

export interface LocalWebSocketLike {
  readyState: number;
  onopen: ((ev: Event) => void) | (() => void) | null;
  onmessage: ((event: { data: string }) => void) | null;
  onclose: ((ev: CloseEvent) => void) | (() => void) | null;
  onerror: ((err: Event) => void) | null;
  send: (data: string) => void;
  close: () => void;
}

export interface LocalWebSocketControllerDeps {
  localIp?: string | null;
  setIsLocal: (val: boolean) => void;
  setPinsState: (
    updater: Record<string, boolean> | ((prev: Record<string, boolean>) => Record<string, boolean>),
  ) => void;
  setAutoOffRemaining?: (timers: Record<string, number>) => void;
  setPinsAnalogValue?: (
    updater: Record<string, number> | ((prev: Record<string, number>) => Record<string, number>),
  ) => void;
  setPinsLastNonZeroValue?: (
    updater: Record<string, number> | ((prev: Record<string, number>) => Record<string, number>),
  ) => void;
  setPinsPwmResolution?: (
    updater: Record<string, number> | ((prev: Record<string, number>) => Record<string, number>),
  ) => void;
  updateAuxNodesOnlineStatus?: (nodes: Array<{ id: number; online: boolean }>) => void;
  showToast?: (message: string, type: "error" | "success") => void;
  isNativeRuntime?: () => boolean;
  createWebSocket?: (url: string) => LocalWebSocketLike;
  setLocalWs?: (ws: MinimalLocalSocket | null) => void;
  dispatchLocalState?: (pin: string, state: boolean) => void;
  onCommandAck?: (pinId: string) => void;
  scheduleTimeout?: (fn: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: (id: ReturnType<typeof setTimeout>) => void;
  randomFn?: () => number;
  setIsLocalWebSocketConnected?: (connected: boolean) => void;
  getIsMqttDeviceOnline?: () => boolean;
  requestMqttFallbackSync?: () => void;
  storage?: LocalWsHostStorage | null;
  handshakeTimeoutMs?: number;
  discoveryRetryMs?: number;
}

/**
 * Dependency-injected Local WebSocket transport controller for Capacitor native builds.
 * Handles handshake (`get_state`), incoming `state_sync` / pin updates, fallback to MQTT,
 * and bounded exponential backoff + full jitter reconnects.
 */
export function createLocalWebSocketController(deps: LocalWebSocketControllerDeps): () => void {
  const isNativeRuntime = deps.isNativeRuntime ?? isCapacitorNativeRuntime;

  // SAFETY: Native browser WebSocket implements LocalWebSocketLike handler slots and send/close
  const createWebSocket =
    deps.createWebSocket ?? ((url: string) => new WebSocket(url) as LocalWebSocketLike);

  const setLocalWsFn = deps.setLocalWs ?? setLocalWs;
  const dispatchLocalStateFn = deps.dispatchLocalState ?? dispatchLocalState;
  const scheduleTimeout = deps.scheduleTimeout ?? ((fn, delayMs) => setTimeout(fn, delayMs));
  const clearTimeoutFn = deps.clearTimeoutFn ?? ((id) => clearTimeout(id));
  const randomFn = deps.randomFn ?? Math.random;

  const candidates = resolveLocalWebSocketCandidates(deps.localIp, deps.storage);
  let ws: LocalWebSocketLike | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let handshakeTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectAttempt = 0;
  let candidateIndex = 0;
  let candidateFailures = 0;
  const synchronizedTimers = new Map<string, number>();
  let isConnected = false;
  let isMounted = true;

  let isPageVisible =
    typeof document === "undefined" || document.documentElement.dataset.pageHidden !== "true";

  const WS_CONNECTING = 0;
  const WS_OPEN = 1;

  const clearHandshakeTimer = () => {
    if (handshakeTimer !== null) {
      clearTimeoutFn(handshakeTimer);
      handshakeTimer = null;
    }
  };

  const scheduleReconnect = () => {
    if (!isMounted || !isPageVisible) return;

    if (reconnectTimer !== null) clearTimeoutFn(reconnectTimer);
    candidateFailures += 1;

    const delayMs =
      candidateFailures < candidates.length
        ? (deps.discoveryRetryMs ?? LOCAL_WS_DISCOVERY_RETRY_MS)
        : computeFullJitterDelayMs(
            reconnectAttempt++,
            LOCAL_WS_RECONNECT_BASE_MS,
            LOCAL_WS_RECONNECT_MAX_MS,
            randomFn,
          );

    if (candidateFailures >= candidates.length) candidateFailures = 0;
    reconnectTimer = scheduleTimeout(connect, delayMs);
  };

  const connect = () => {
    if (!isMounted || !isPageVisible) return;

    if (!isNativeRuntime()) {
      console.log("[LocalWS] Skipped: not running inside a native Capacitor app.");
      deps.setIsLocalWebSocketConnected?.(false);

      return;
    }

    if (ws?.readyState === WS_OPEN || ws?.readyState === WS_CONNECTING) return;

    const hostIndex = candidateIndex % candidates.length;
    const host = candidates[hostIndex];
    candidateIndex = (hostIndex + 1) % candidates.length;
    console.log(`[LocalWS] Probing ESP32 at ws://${host}:81`);

    let socket: LocalWebSocketLike;

    try {
      socket = createWebSocket(`ws://${host}:81`);
    } catch (error) {
      console.warn(`[LocalWS] Could not create socket for ${host}:`, error);
      scheduleReconnect();

      return;
    }

    ws = socket;
    isConnected = false;
    setLocalWsFn(socket);
    handshakeTimer = scheduleTimeout(() => {
      if (!isMounted || ws !== socket || isConnected) return;
      console.warn(`[LocalWS] No valid ESP32 state handshake from ${host}; trying another host.`);
      socket.close();
    }, deps.handshakeTimeoutMs ?? LOCAL_WS_HANDSHAKE_TIMEOUT_MS);

    socket.onopen = () => {
      if (!isMounted || ws !== socket || !isPageVisible) return;

      try {
        socket.send(JSON.stringify({ command: "client_hello", client: "capacitor-dashboard" }));
        socket.send(JSON.stringify({ command: "get_state" }));
      } catch (error) {
        console.warn("[LocalWS] Failed to start the local handshake:", error);
        socket.close();
      }
    };

    socket.onmessage = (event) => {
      if (!isMounted || ws !== socket) return;

      try {
        const parsed: unknown = JSON.parse(event.data);

        if (!isJsonObject(parsed)) return;

        const data = parsed;
        const pinStates = parsePinStateMap(data.states);

        if (data.type === "state_sync" && pinStates && !isConnected) {
          isConnected = true;
          reconnectAttempt = 0;
          candidateFailures = 0;
          candidateIndex = hostIndex;

          if (handshakeTimer !== null) {
            clearTimeoutFn(handshakeTimer);
            handshakeTimer = null;
          }

          deps.setIsLocalWebSocketConnected?.(true);
          deps.setIsLocal(true);

          try {
            const activeStorage =
              deps.storage !== undefined ? deps.storage : (globalThis.window?.localStorage ?? null);

            activeStorage?.setItem(LOCAL_WS_HOST_STORAGE_KEY, host);
          } catch (error) {
            debugLog.warn(
              "LocalWS",
              "Could not remember the connected host; discovery remains available.",
              error,
            );
          }

          console.info("[LocalWS] ESP32 state handshake confirmed; local transport is active.");
        }

        if (data.type === "state_sync" && pinStates) {
          deps.setPinsState(pinStates);
          // Missing timer metadata in a full snapshot must clear any previous
          // countdown instead of falling back to the configured full duration.
          synchronizedTimers.clear();

          for (const pin of Object.keys(pinStates)) {
            synchronizedTimers.set(pin, 0);
          }

          if (isJsonObject(data.timers)) {
            for (const [rawPin, value] of Object.entries(data.timers)) {
              const pin = normalizeManagedPinIdentifier(rawPin);

              if (pin === null) continue;

              const seconds = Number(value);
              const pinState = pinStates[pin];

              const isPinOn = pinState;

              synchronizedTimers.set(
                pin,
                isPinOn && Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 0,
              );
            }
          }

          deps.setAutoOffRemaining?.(Object.fromEntries(synchronizedTimers));

          if (isJsonObject(data.values)) {
            const syncedValues: Record<string, number> = {};

            for (const [rawPin, val] of Object.entries(data.values)) {
              const pin = normalizeManagedPinIdentifier(rawPin);

              if (pin === null) continue;

              const num = Number(val);

              if (Number.isFinite(num)) {
                syncedValues[pin] = Math.min(4095, Math.max(0, Math.round(num)));
              }
            }

            deps.setPinsAnalogValue?.(syncedValues);
            deps.setPinsLastNonZeroValue?.((prev) => {
              const next = { ...prev };
              let changed = false;

              for (const [pin, val] of Object.entries(syncedValues)) {
                if (val > 0 && next[pin] !== val) {
                  next[pin] = val;
                  changed = true;
                }
              }

              return changed ? next : prev;
            });
          }

          if (isJsonObject(data.resolutions)) {
            const syncedResolutions: Record<string, number> = {};

            for (const [rawPin, res] of Object.entries(data.resolutions)) {
              const pin = normalizeManagedPinIdentifier(rawPin);

              if (pin === null) continue;

              const num = Number(res);

              if (Number.isFinite(num) && num >= 8 && num <= 12) {
                syncedResolutions[pin] = Math.round(num);
              }
            }

            deps.setPinsPwmResolution?.(syncedResolutions);
          }

          if (Array.isArray(data.nodes)) {
            const parsedNodes: Array<{ id: number; online: boolean }> = [];

            for (const entry of data.nodes) {
              if (!isJsonObject(entry)) continue;
              const id = Number(entry.id);

              if (!Number.isInteger(id) || id < 1 || id > 16) continue;
              parsedNodes.push({ id, online: Boolean(entry.online) });
            }

            if (parsedNodes.length > 0) {
              deps.updateAuxNodesOnlineStatus?.(parsedNodes);
            }
          }

          console.log(
            "[LocalWS] Received full state sync:",
            data.states,
            Object.fromEntries(synchronizedTimers),
          );
        } else if (data.type === "aux_node_ack") {
          const actionText =
            data.action === "delete"
              ? `برد کمکی #${data.id ?? ""} از ESP32 مرکزی حذف شد.`
              : `برد کمکی #${data.id ?? ""} در حافظه ESP32 مرکزی ذخیره شد.`;

          deps.showToast?.(actionText, "success");
        } else if (data.type === "command_ack") {
          // Command receipt confirmations NEVER mutate pin state, analog value, or timers.
          const pinKey = normalizeManagedPinIdentifier(data.pin);

          if (pinKey !== null) (deps.onCommandAck ?? notifyPinCommandAck)(pinKey);
        } else if (data.state !== undefined || data.value !== undefined) {
          const pinKey = normalizeManagedPinIdentifier(data.pin);

          if (pinKey === null) return;
          const numericValue = isJsonNumber(data.value) ? data.value : undefined;

          const analogVal =
            numericValue === undefined
              ? undefined
              : Math.min(4095, Math.max(0, Math.round(numericValue)));

          const pinBool =
            data.state !== undefined
              ? data.state === 1 || data.state === true
              : analogVal !== undefined
                ? analogVal > 0
                : false;

          deps.setPinsState((prev) => ({ ...prev, [pinKey]: pinBool }));

          if (analogVal !== undefined) {
            deps.setPinsAnalogValue?.((prev) => ({ ...prev, [pinKey]: analogVal }));

            if (analogVal > 0) {
              deps.setPinsLastNonZeroValue?.((prev) => ({ ...prev, [pinKey]: analogVal }));
            }
          } else if (!pinBool) {
            deps.setPinsAnalogValue?.((prev) =>
              Object.hasOwn(prev, pinKey) ? { ...prev, [pinKey]: 0 } : prev,
            );
          }

          if (isJsonNumber(data.resolution) && data.resolution >= 8 && data.resolution <= 12) {
            const res = Math.round(data.resolution);
            deps.setPinsPwmResolution?.((prev) => ({ ...prev, [pinKey]: res }));
          }

          synchronizedTimers.set(pinKey, 0);
          deps.setAutoOffRemaining?.(Object.fromEntries(synchronizedTimers));
          dispatchLocalStateFn(pinKey, pinBool);
        }
      } catch (e) {
        console.error("[LocalWS] Message parsing error:", e);
      }
    };

    socket.onclose = () => {
      if (!isMounted || ws !== socket) return;
      const wasConnected = isConnected;
      clearHandshakeTimer();
      ws = null;
      isConnected = false;

      if (wasConnected) candidateIndex = (hostIndex + 1) % candidates.length;
      deps.setIsLocalWebSocketConnected?.(false);
      deps.setIsLocal(deps.getIsMqttDeviceOnline?.() ?? false);
      setLocalWsFn(null);

      if (wasConnected && isPageVisible) {
        deps.requestMqttFallbackSync?.();
      }

      console.warn("[LocalWS] Local connection closed; trying the next discovery target.");
      scheduleReconnect();
    };

    socket.onerror = () => {
      if (ws === socket) socket.close();
    };
  };

  const handlePageVisibilityChange = (event: Event) => {
    if (!(event instanceof CustomEvent)) return;

    if (event.detail !== true && event.detail !== false) return;

    const isVisible = event.detail;

    isPageVisible = isVisible;

    if (!isVisible) {
      if (reconnectTimer !== null) {
        clearTimeoutFn(reconnectTimer);
        reconnectTimer = null;
      }

      return;
    }

    if (ws?.readyState === WS_OPEN) {
      try {
        if (!isConnected) {
          ws.send(JSON.stringify({ command: "client_hello", client: "capacitor-dashboard" }));
        }

        // Repair any state updates missed while Android paused the WebView.
        ws.send(JSON.stringify({ command: "get_state" }));
      } catch (error) {
        console.warn("[LocalWS] Failed to resynchronize after foreground resume:", error);
        ws.close();
      }

      return;
    }

    if (ws?.readyState === WS_CONNECTING) {
      // A connection attempt started before backgrounding may no longer be viable.
      ws.close();

      return;
    }

    connect();
  };

  if (typeof document !== "undefined") {
    document.addEventListener("dashboard:pagevisibilitychange", handlePageVisibilityChange);
  }

  connect();

  return () => {
    if (typeof document !== "undefined") {
      document.removeEventListener("dashboard:pagevisibilitychange", handlePageVisibilityChange);
    }

    isMounted = false;

    if (reconnectTimer !== null) {
      clearTimeoutFn(reconnectTimer);
      reconnectTimer = null;
    }

    clearHandshakeTimer();

    if (ws) {
      const activeSocket = ws;
      ws = null;
      activeSocket.onopen = null;
      activeSocket.onmessage = null;
      activeSocket.onclose = null;
      activeSocket.onerror = null;
      activeSocket.close();
      setLocalWsFn(null);
    }

    isConnected = false;
    deps.setIsLocalWebSocketConnected?.(false);
    deps.setIsLocal(deps.getIsMqttDeviceOnline?.() ?? false);
  };
}

export function useConnectionStrategy() {
  const localIp = useIoTStore((state) => state.localIp);
  const setIsLocal = useIoTStore((state) => state.setIsLocal);
  const setIsLocalWebSocketConnected = useIoTStore((state) => state.setIsLocalWebSocketConnected);
  const setPinsState = useIoTStore((state) => state.setPinsState);
  const setAutoOffRemaining = useIoTStore((state) => state.setAutoOffRemaining);
  const setPinsAnalogValue = useIoTStore((state) => state.setPinsAnalogValue);
  const setPinsLastNonZeroValue = useIoTStore((state) => state.setPinsLastNonZeroValue);
  const setPinsPwmResolution = useIoTStore((state) => state.setPinsPwmResolution);
  const updateAuxNodesOnlineStatus = useIoTStore((state) => state.updateAuxNodesOnlineStatus);
  const showToast = useIoTStore((state) => state.showToast);

  useEffect(() => {
    return createLocalWebSocketController({
      localIp,
      setIsLocal,
      setIsLocalWebSocketConnected,
      getIsMqttDeviceOnline: () => useIoTStore.getState().isMqttDeviceOnline,
      requestMqttFallbackSync: () => {
        if (!getMqttClient()) return;

        void import("@/features/iot/services/mqtt/init").then(({ notifyMqttResume }) => {
          notifyMqttResume(true);
        });
      },
      setPinsState,
      setAutoOffRemaining,
      setPinsAnalogValue,
      setPinsLastNonZeroValue,
      setPinsPwmResolution,
      updateAuxNodesOnlineStatus,
      showToast,
    });
  }, [
    localIp,
    setIsLocal,
    setIsLocalWebSocketConnected,
    setPinsState,
    setAutoOffRemaining,
    setPinsAnalogValue,
    setPinsLastNonZeroValue,
    setPinsPwmResolution,
    updateAuxNodesOnlineStatus,
    showToast,
  ]);
}
