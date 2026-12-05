"use client";

import { useEffect } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  dispatchLocalState,
  type MinimalLocalSocket,
  setLocalWs,
} from "@/features/iot/services/localWs/client";
import {
  notifyPinCommandAck,
  notifyPinStateUpdate,
  type PinCommandAckPayload,
} from "@/features/iot/services/pinAckBus";
import { getMqttClient } from "@/features/iot/services/mqtt/client";
import {
  type AndroidDiscoveredEspHost,
  type AndroidLocalNetworkInfo,
  discoverAndroidLocalEspHosts,
  getAndroidLocalNetworkInfo,
  subscribeAndroidNetworkChanges,
} from "@/lib/capacitor/local-network-discovery";
import { debugLog } from "@/lib/debug";
import { computeFullJitterDelayMs } from "@/lib/resilience";
import { isJsonBoolean, isJsonNumber, isJsonObject, isJsonString, type JsonValue } from "@/lib/json";

const LOCAL_WS_RECONNECT_BASE_MS = 1000;
const LOCAL_WS_RECONNECT_MAX_MS = 30_000;
const LOCAL_WS_HANDSHAKE_TIMEOUT_MS = 5_000;
const LOCAL_WS_DISCOVERY_RETRY_MS = 400;
const LOCAL_WS_KEEPALIVE_INTERVAL_MS = 15_000;
const LOCAL_WS_KEEPALIVE_TIMEOUT_MS = 5_000;
const LOCAL_WS_HOST_STORAGE_KEY = "home-control:local-ws-host";

// Probe the deterministic SoftAP address before mDNS: Android may not resolve .local
// consistently on a Wi-Fi network that intentionally has no internet access.
const DEFAULT_LOCAL_WS_HOSTS = ["192.168.4.1", "achaemenid.local"] as const;

type LocalWsHostStorage = Pick<Storage, "getItem" | "setItem">;

function parseIpv4Int(host: string): number | null {
  const parts = host.split(".");

  if (parts.length !== 4) return null;

  let value = 0;

  for (let i = 0; i < 4; i++) {
    const part = parts[i];

    if (!/^(0|[1-9]\d{0,2})$/.test(part)) return null;
    const octet = Number(part);

    if (octet < 0 || octet > 255) return null;
    value = ((value << 8) | octet) >>> 0;
  }

  return value;
}

function isSameIpv4Subnet(ipA: string, ipB: string, prefixLength = 24): boolean {
  const intA = parseIpv4Int(ipA);
  const intB = parseIpv4Int(ipB);

  if (intA === null || intB === null) return false;

  const clampedPrefix = Math.max(1, Math.min(32, Math.round(prefixLength || 24)));
  const mask = (~0 << (32 - clampedPrefix)) >>> 0;

  return (intA & mask) === (intB & mask);
}

export interface ResolveLocalWebSocketCandidatesOptions {
  networkInfo?: AndroidLocalNetworkInfo | null;
  discoveredHosts?: ReadonlyArray<string>;
}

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
  options?: ResolveLocalWebSocketCandidatesOptions,
): string[] {
  const networkInfo = options?.networkInfo ?? null;

  if (networkInfo && !networkInfo.isWifi) {
    return [];
  }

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

  const discovered = options?.discoveredHosts ?? [];
  const seen = new Set<string>();
  const candidates: string[] = [];

  const pushCandidate = (rawHost: string | null | undefined) => {
    const host = normalizeLocalWsHost(rawHost);

    if (host && !seen.has(host)) {
      seen.add(host);
      candidates.push(host);
    }
  };

  if (networkInfo?.isWifi) {
    const isSoftApSubnet =
      networkInfo.gateway === DEFAULT_LOCAL_WS_HOSTS[0] ||
      (networkInfo.ipv4 ? isSameIpv4Subnet(networkInfo.ipv4, DEFAULT_LOCAL_WS_HOSTS[0], 24) : false);

    if (isSoftApSubnet) {
      pushCandidate(DEFAULT_LOCAL_WS_HOSTS[0]);

      for (const host of discovered) pushCandidate(host);
      pushCandidate(localIp);
      pushCandidate(rememberedHost);
      pushCandidate(DEFAULT_LOCAL_WS_HOSTS[1]);

      return candidates;
    }

    // Connected to a router Wi-Fi LAN: prioritize NSD-discovered hosts and same-subnet STA IPs,
    // avoiding a 5s stall probing 192.168.4.1 when the phone has a known LAN IPv4 subnet.
    for (const host of discovered) pushCandidate(host);

    const prefix = networkInfo.prefixLength > 0 ? networkInfo.prefixLength : 24;

    for (const rawHost of [localIp, rememberedHost]) {
      const host = normalizeLocalWsHost(rawHost);

      if (!host) continue;

      if (!networkInfo.ipv4 || parseIpv4Int(host) === null || isSameIpv4Subnet(host, networkInfo.ipv4, prefix)) {
        pushCandidate(host);
      }
    }

    pushCandidate(DEFAULT_LOCAL_WS_HOSTS[1]);

    if (!networkInfo.ipv4) {
      pushCandidate(DEFAULT_LOCAL_WS_HOSTS[0]);
    }

    return candidates;
  }

  // Prefer the current STA address, then try the fixed SoftAP address before mDNS.
  // This keeps direct AP discovery independent of stale remembered addresses and .local resolution.
  for (const rawHost of [
    localIp,
    ...discovered,
    DEFAULT_LOCAL_WS_HOSTS[0],
    rememberedHost,
    DEFAULT_LOCAL_WS_HOSTS[1],
  ]) {
    pushCandidate(rawHost);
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
  send: (data: string | ArrayBufferLike | ArrayBufferView) => void;
  close: () => void;
}

export interface LocalWebSocketControllerDeps {
  localIp?: string | null;
  getLocalIp?: () => string | null;
  setLocalIp?: (ip: string | null) => void;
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
  onCommandAck?: (pinId: string, acknowledgement?: PinCommandAckPayload) => void;
  scheduleTimeout?: (fn: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: (id: ReturnType<typeof setTimeout>) => void;
  randomFn?: () => number;
  setIsLocalWebSocketConnected?: (connected: boolean) => void;
  getIsMqttDeviceOnline?: () => boolean;
  onLocalConnected?: () => void;
  requestMqttFallbackSync?: () => void;
  getLocalNetworkInfo?: () => Promise<AndroidLocalNetworkInfo | null>;
  discoverLocalHosts?: (timeoutMs?: number) => Promise<AndroidDiscoveredEspHost[]>;
  subscribeNetworkChanges?: (listener: (info: AndroidLocalNetworkInfo) => void) => () => void;
  subscribeLocalIp?: (listener: (ip: string | null) => void) => () => void;
  storage?: LocalWsHostStorage | null;
  handshakeTimeoutMs?: number;
  discoveryRetryMs?: number;
  keepaliveIntervalMs?: number;
  keepaliveTimeoutMs?: number;
}

/**
 * Dependency-injected Local WebSocket transport controller for Capacitor native builds.
 * Handles LAN/SoftAP discovery, handshake (`get_state`), incoming `state_sync` / pin updates,
 * automatic MQTT handoff & fallback, keepalive pings, and bounded exponential backoff + jitter reconnects.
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
  const getLocalNetworkInfoFn = deps.getLocalNetworkInfo ?? getAndroidLocalNetworkInfo;
  const discoverLocalHostsFn = deps.discoverLocalHosts ?? discoverAndroidLocalEspHosts;

  const subscribeNetworkChangesFn =
    deps.subscribeNetworkChanges ?? subscribeAndroidNetworkChanges;

  const readActiveLocalIp = () => (deps.getLocalIp ? deps.getLocalIp() : deps.localIp);

  let currentNetworkInfo: AndroidLocalNetworkInfo | null = null;
  let discoveredHosts: string[] = [];
  let candidates = resolveLocalWebSocketCandidates(readActiveLocalIp(), deps.storage);
  let ws: LocalWebSocketLike | null = null;
  let activeHost: string | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let handshakeTimer: ReturnType<typeof setTimeout> | null = null;
  let keepaliveIntervalTimer: ReturnType<typeof setTimeout> | null = null;
  let keepaliveTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectAttempt = 0;
  let candidateIndex = 0;
  let candidateFailures = 0;
  const synchronizedTimers = new Map<string, number>();
  let isConnected = false;
  let isMounted = true;
  let discoveryInFlight = false;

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

  const clearKeepaliveTimers = () => {
    if (keepaliveIntervalTimer !== null) {
      clearTimeoutFn(keepaliveIntervalTimer);
      keepaliveIntervalTimer = null;
    }

    if (keepaliveTimeoutTimer !== null) {
      clearTimeoutFn(keepaliveTimeoutTimer);
      keepaliveTimeoutTimer = null;
    }
  };

  const scheduleKeepalive = (socket: LocalWebSocketLike) => {
    clearKeepaliveTimers();

    if (!isMounted || !isPageVisible || ws !== socket || !isConnected) return;

    const intervalMs = deps.keepaliveIntervalMs ?? LOCAL_WS_KEEPALIVE_INTERVAL_MS;
    const timeoutMs = deps.keepaliveTimeoutMs ?? LOCAL_WS_KEEPALIVE_TIMEOUT_MS;

    keepaliveIntervalTimer = scheduleTimeout(() => {
      if (!isMounted || !isPageVisible || ws !== socket || !isConnected) return;

      if (socket.readyState !== WS_OPEN) {
        socket.close();

        return;
      }

      try {
        socket.send(JSON.stringify({ command: "ping" }));
      } catch {
        socket.close();

        return;
      }

      keepaliveTimeoutTimer = scheduleTimeout(() => {
        if (isMounted && ws === socket && isConnected) {
          console.warn("[LocalWS] Keepalive pong timed out; closing stale local socket.");
          socket.close();
        }
      }, timeoutMs);
    }, intervalMs);
  };

  const rebuildCandidates = () => {
    candidates = resolveLocalWebSocketCandidates(readActiveLocalIp(), deps.storage, {
      networkInfo: currentNetworkInfo,
      discoveredHosts,
    });
  };

  const scheduleReconnect = () => {
    if (!isMounted || !isPageVisible || candidates.length === 0) return;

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

    if (currentNetworkInfo && !currentNetworkInfo.isWifi) {
      deps.setIsLocalWebSocketConnected?.(false);
      deps.requestMqttFallbackSync?.();

      return;
    }

    if (candidates.length === 0) {
      deps.requestMqttFallbackSync?.();

      return;
    }

    if (ws?.readyState === WS_OPEN || ws?.readyState === WS_CONNECTING) return;

    const hostIndex = candidateIndex % candidates.length;
    const host = candidates[hostIndex];
    candidateIndex = (hostIndex + 1) % candidates.length;
    activeHost = host;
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

      if (isConnected) {
        scheduleKeepalive(socket);
      }

      try {
        const parsed: unknown = JSON.parse(event.data);

        if (!isJsonObject(parsed)) return;

        const data = parsed;

        if (data.type === "pong") {
          return;
        }

        if (data.type === "transport_ack") {
          if (data.mode === "sta" && isJsonString(data.ip)) {
            const normalizedStaIp = normalizeLocalWsHost(data.ip);

            if (
              normalizedStaIp &&
              parseIpv4Int(normalizedStaIp) !== null &&
              normalizedStaIp !== "0.0.0.0" &&
              readActiveLocalIp() !== normalizedStaIp
            ) {
              deps.setLocalIp?.(normalizedStaIp);
            }
          }

          return;
        }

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
          deps.onLocalConnected?.();
          scheduleKeepalive(socket);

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

          for (const [pin, state] of Object.entries(pinStates)) {
            const rawValue = isJsonObject(data.values) ? data.values[pin] : undefined;
            const rawResolution = isJsonObject(data.resolutions) ? data.resolutions[pin] : undefined;
            notifyPinStateUpdate(pin, {
              state,
              value: isJsonNumber(rawValue) ? Math.min(4095, Math.max(0, Math.round(rawValue))) : undefined,
              resolution: isJsonNumber(rawResolution) ? rawResolution : undefined,
            });
          }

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

          if (pinKey !== null) {
            const acknowledgement: PinCommandAckPayload = {
              state:
                isJsonBoolean(data.state)
                  ? data.state
                  : isJsonNumber(data.state)
                    ? data.state > 0
                    : undefined,
              value: isJsonNumber(data.value) ? data.value : undefined,
              resolution: isJsonNumber(data.resolution) ? data.resolution : undefined,
            };

            (deps.onCommandAck ?? notifyPinCommandAck)(pinKey, acknowledgement);
          }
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
          notifyPinStateUpdate(pinKey, {
            state: pinBool,
            value: analogVal,
            resolution:
              isJsonNumber(data.resolution) && data.resolution >= 8 && data.resolution <= 12
                ? Math.round(data.resolution)
                : undefined,
          });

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
      clearKeepaliveTimers();
      ws = null;
      activeHost = null;
      isConnected = false;

      if (wasConnected && candidates.length > 0) {
        candidateIndex = (hostIndex + 1) % candidates.length;
      }

      deps.setIsLocalWebSocketConnected?.(false);
      deps.setIsLocal(deps.getIsMqttDeviceOnline?.() ?? false);
      setLocalWsFn(null);

        const exhaustedCycle = candidates.length > 0 && candidateFailures + 1 >= candidates.length;

        if ((wasConnected || exhaustedCycle) && isPageVisible) {
          deps.requestMqttFallbackSync?.();
        }

        console.warn("[LocalWS] Local connection closed; trying the next discovery target.");
        scheduleReconnect();
      };

      socket.onerror = () => {
        if (ws === socket) socket.close();
      };
    };

    const applyNetworkUpdate = (info: AndroidLocalNetworkInfo | null, forceReprobe: boolean) => {
      currentNetworkInfo = info;
      rebuildCandidates();

      if (info && !info.isWifi) {
        if (reconnectTimer !== null) {
          clearTimeoutFn(reconnectTimer);
          reconnectTimer = null;
        }

        discoveredHosts = [];
        candidates = [];

        if (ws) {
          ws.close();
        } else {
          deps.setIsLocalWebSocketConnected?.(false);
          deps.setIsLocal(deps.getIsMqttDeviceOnline?.() ?? false);
          deps.requestMqttFallbackSync?.();
        }

        return;
      }

      if (!isConnected) {
        const shouldReplacePendingProbe =
          ws !== null &&
          ws.readyState === WS_CONNECTING &&
          (forceReprobe ||
            (activeHost !== null && !candidates.includes(activeHost)) ||
            (discoveredHosts.length > 0 && activeHost !== discoveredHosts[0]));

        if (shouldReplacePendingProbe && ws) {
          ws.close();
        }

        if (!ws && candidates.length > 0) {
          candidateIndex = 0;
          candidateFailures = 0;
          reconnectAttempt = 0;

          if (reconnectTimer !== null) {
            clearTimeoutFn(reconnectTimer);
            reconnectTimer = null;
          }

          connect();
        }
      }
    };

    const refreshNativeDiscovery = async (forceReprobe = false) => {
      if (!isMounted || !isPageVisible || !isNativeRuntime() || discoveryInFlight) return;
      discoveryInFlight = true;

      try {
        const info = await getLocalNetworkInfoFn();

        if (!isMounted || !isPageVisible) return;

        if (info && !info.isWifi) {
          applyNetworkUpdate(info, forceReprobe);

          return;
        }

        if (info) {
          currentNetworkInfo = info;
        }

        const hosts = await discoverLocalHostsFn(2000);

        if (!isMounted || !isPageVisible) return;

        discoveredHosts = hosts.map((item) => item.host);
        applyNetworkUpdate(currentNetworkInfo, forceReprobe);
      } finally {
        discoveryInFlight = false;
      }
    };

    const handlePageVisibilityChange = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;

      if (event.detail !== true && event.detail !== false) return;

      const isVisible = event.detail;

      isPageVisible = isVisible;

      if (!isVisible) {
        clearKeepaliveTimers();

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
          scheduleKeepalive(ws);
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
      void refreshNativeDiscovery(false);
    };

    if (typeof document !== "undefined") {
      document.addEventListener("dashboard:pagevisibilitychange", handlePageVisibilityChange);
    }

    const unsubscribeNetwork = isNativeRuntime()
      ? subscribeNetworkChangesFn((info) => {
        if (!isMounted) return;

        if (!info.isWifi) {
          applyNetworkUpdate(info, true);

          return;
        }

        currentNetworkInfo = info;
        void refreshNativeDiscovery(true);
      })
      : () => { };

    const unsubscribeLocalIp = deps.subscribeLocalIp
      ? deps.subscribeLocalIp((nextIp) => {
        if (!isMounted || isConnected) return;

        const normalized = normalizeLocalWsHost(nextIp);
        rebuildCandidates();

        if (normalized && candidates.includes(normalized) && isPageVisible) {
          if (ws?.readyState === WS_CONNECTING && activeHost !== normalized) {
            ws.close();
          }

          if (!ws) {
            candidateIndex = candidates.indexOf(normalized);
            candidateFailures = 0;
            connect();
          }
        }
      })
      : () => { };

    connect();
    void refreshNativeDiscovery(false);

    return () => {
      if (typeof document !== "undefined") {
        document.removeEventListener("dashboard:pagevisibilitychange", handlePageVisibilityChange);
      }

      unsubscribeNetwork();
      unsubscribeLocalIp();
      isMounted = false;

      if (reconnectTimer !== null) {
        clearTimeoutFn(reconnectTimer);
        reconnectTimer = null;
      }

      clearHandshakeTimer();
      clearKeepaliveTimers();

      if (ws) {
        const activeSocket = ws;
        ws = null;
        activeHost = null;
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
    const setLocalIp = useIoTStore((state) => state.setLocalIp);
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
        getLocalIp: () => useIoTStore.getState().localIp,
        setLocalIp,
        subscribeLocalIp: (listener) => useIoTStore.subscribe((state) => state.localIp, listener),
        setIsLocal,
        setIsLocalWebSocketConnected,
        getIsMqttDeviceOnline: () => useIoTStore.getState().isMqttDeviceOnline,
          onLocalConnected: () => {
            if (!getMqttClient()) return;

              void import("@/features/iot/services/mqtt/init").then(
                ({ suspendMqttForLocalWebSocket }) => {
                  suspendMqttForLocalWebSocket();
                },
              );
            },
              requestMqttFallbackSync: () => {
                void import("@/features/iot/services/mqtt/init").then(({ ensureMqttFallbackStarted }) => {
                  ensureMqttFallbackStarted();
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
      setLocalIp,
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
