"use client";

import { useEffect } from "react";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  dispatchIrLearned,
  dispatchLocalState,
  type MinimalLocalSocket,
  setLocalWs,
} from "@/features/iot/services/localWs/client";
import { getMqttClient } from "@/features/iot/services/mqtt/client";
import {
  decodeV2UplinkFrame,
  V2_PING_FRAME,
  V2_SYNC_REQ_FRAME,
} from "@/features/iot/services/mqtt/wireV2";
import { logicalOutput, logicalOutputSnapshot } from "@/features/iot/utils/outputPolarity";
import { getSegmentByPin } from "@/features/iot/utils/segmentPinIndex";
import {
  recordAnalogInputTelemetry,
  recordAnalogInputTelemetryValue,
  recordDigitalInputTelemetry,
  recordDigitalInputTelemetryValue,
} from "@/features/iot/utils/sensorTelemetry";
import {
  type AndroidDiscoveredEspHost,
  type AndroidLocalNetworkInfo,
  discoverAndroidLocalEspHosts,
  getAndroidLocalNetworkInfo,
  subscribeAndroidNetworkChanges,
} from "@/lib/capacitor/local-network-discovery";
import { isCapacitorNativePlatform } from "@/lib/capacitor/runtime";
import { DASHBOARD_EVENTS } from "@/lib/contracts/dashboardEvents";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { debugLog } from "@/lib/debug";
import { deviceTelemetryTracker } from "@/lib/iot/safety-boundary/device-telemetry-tracker";
import { isJsonNumber, isJsonObject, isJsonString, type JsonValue } from "@/lib/json";
import { resolveKvStorage } from "@/lib/localDb/indexedKv";
import { computeFullJitterDelayMs } from "@/lib/resilience";

const LOCAL_WS_RECONNECT_BASE_MS = 1000;
const LOCAL_WS_RECONNECT_MAX_MS = 30_000;
const LOCAL_WS_HANDSHAKE_TIMEOUT_MS = 5_000;
const LOCAL_WS_DISCOVERY_RETRY_MS = 400;
const LOCAL_WS_KEEPALIVE_INTERVAL_MS = 15_000;
const LOCAL_WS_KEEPALIVE_TIMEOUT_MS = 5_000;
const LOCAL_WS_HOST_STORAGE_KEY = STORAGE_KEYS.LOCAL_WS_HOST;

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

  const safePrefixLength = Number.isFinite(prefixLength) ? prefixLength : 24;
  const clampedPrefix = Math.max(1, Math.min(32, Math.round(safePrefixLength || 24)));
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
      storage !== undefined ? storage : globalThis.window ? resolveKvStorage() : null;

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
      (networkInfo.ipv4
        ? isSameIpv4Subnet(networkInfo.ipv4, DEFAULT_LOCAL_WS_HOSTS[0], 24)
        : false);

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

      if (
        !networkInfo.ipv4 ||
        parseIpv4Int(host) === null ||
        isSameIpv4Subnet(host, networkInfo.ipv4, prefix)
      ) {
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

/**
 * Update an own data property without assigning through a remote-derived key.
 * Object.fromEntries uses CreateDataProperty and cannot invoke prototype setters.
 */
function withOwnRecordEntry<Value>(
  record: Record<string, Value>,
  key: string,
  value: Value,
): Record<string, Value> {
  const entries = Object.entries(record).filter(([existingKey]) => existingKey !== key);
  entries.push([key, value]);

  return Object.fromEntries(entries);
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
  binaryType?: string;
  onopen: ((ev: Event) => void) | (() => void) | null;
  onmessage: ((event: { data: string | ArrayBuffer | ArrayBufferView }) => void) | null;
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
  setPinsStateAndAnalogValues?: (
    pins: Record<string, boolean>,
    analogValues: Record<string, number>,
  ) => void;
  getPinsAnalogValue?: () => Record<string, number>;
  /** Coalescing window (ms) for rapid LocalWS pin_update bursts. Defaults to 85ms in browser, 0ms in Node tests. */
  telemetryBatchMs?: number;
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
  const isNativeRuntime = deps.isNativeRuntime ?? isCapacitorNativePlatform;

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

  const subscribeNetworkChangesFn = deps.subscribeNetworkChanges ?? subscribeAndroidNetworkChanges;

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

  interface PendingWsPinTelemetry {
    state: boolean;
    analogValue?: number;
    clearAnalogOnOff?: boolean;
    resolution?: number;
  }

  const telemetryBatchMs = Math.max(
    0,
    deps.telemetryBatchMs ?? (typeof window !== "undefined" ? 85 : 0),
  );

  const pendingPinUpdates = new Map<string, PendingWsPinTelemetry>();
  let telemetryFlushTimer: ReturnType<typeof setTimeout> | null = null;

  const clearPendingTelemetry = () => {
    if (telemetryFlushTimer !== null) {
      clearTimeoutFn(telemetryFlushTimer);
      telemetryFlushTimer = null;
    }

    pendingPinUpdates.clear();
  };

  const flushPendingPinUpdates = () => {
    if (telemetryFlushTimer !== null) {
      clearTimeoutFn(telemetryFlushTimer);
      telemetryFlushTimer = null;
    }

    if (pendingPinUpdates.size === 0) return;

    const batch = Array.from(pendingPinUpdates.entries());
    pendingPinUpdates.clear();

    let hasAnalogOrClear = false;
    let hasPositiveAnalog = false;
    let hasResolution = false;

    for (const [, patch] of batch) {
      if (patch.analogValue !== undefined) {
        hasAnalogOrClear = true;

        if (patch.analogValue > 0) hasPositiveAnalog = true;
      } else if (patch.clearAnalogOnOff) {
        hasAnalogOrClear = true;
      }

      if (patch.resolution !== undefined) {
        hasResolution = true;
      }
    }

    if (hasAnalogOrClear && deps.setPinsStateAndAnalogValues) {
      const digitalPatch: Record<string, boolean> = {};
      const analogPatch: Record<string, number> = {};
      const currentAnalog = deps.getPinsAnalogValue?.() ?? {};

      for (const [pinKey, patch] of batch) {
        digitalPatch[pinKey] = patch.state;

        if (patch.analogValue !== undefined) {
          analogPatch[pinKey] = patch.analogValue;
        } else if (patch.clearAnalogOnOff && Object.hasOwn(currentAnalog, pinKey)) {
          analogPatch[pinKey] = 0;
        }
      }

      deps.setPinsStateAndAnalogValues(digitalPatch, analogPatch);
    } else {
      deps.setPinsState((prev) => {
        let next = prev;

        for (const [pinKey, patch] of batch) {
          next = withOwnRecordEntry(next, pinKey, patch.state);
        }

        return next;
      });

      if (hasAnalogOrClear) {
        deps.setPinsAnalogValue?.((prev) => {
          let next = prev;

          for (const [pinKey, patch] of batch) {
            if (patch.analogValue !== undefined) {
              next = withOwnRecordEntry(next, pinKey, patch.analogValue);
            } else if (patch.clearAnalogOnOff && Object.hasOwn(next, pinKey)) {
              next = withOwnRecordEntry(next, pinKey, 0);
            }
          }

          return next;
        });
      }
    }

    if (hasPositiveAnalog) {
      deps.setPinsLastNonZeroValue?.((prev) => {
        let next = prev;

        for (const [pinKey, patch] of batch) {
          if (patch.analogValue !== undefined && patch.analogValue > 0) {
            next = withOwnRecordEntry(next, pinKey, patch.analogValue);
          }
        }

        return next;
      });
    }

    if (hasResolution) {
      deps.setPinsPwmResolution?.((prev) => {
        let next = prev;

        for (const [pinKey, patch] of batch) {
          if (patch.resolution !== undefined) {
            next = withOwnRecordEntry(next, pinKey, patch.resolution);
          }
        }

        return next;
      });
    }

    for (const [pinKey] of batch) {
      synchronizedTimers.set(pinKey, 0);
    }

    deps.setAutoOffRemaining?.(Object.fromEntries(synchronizedTimers));

    for (const [pinKey, patch] of batch) {
      dispatchLocalStateFn(pinKey, patch.state);
    }
  };

  const queueLocalPinUpdate = (pinKey: string, patch: PendingWsPinTelemetry) => {
    const existing = pendingPinUpdates.get(pinKey);

    if (existing) {
      existing.state = patch.state;

      if (patch.analogValue !== undefined) {
        existing.analogValue = patch.analogValue;
        existing.clearAnalogOnOff = false;
      } else if (patch.clearAnalogOnOff) {
        existing.analogValue = undefined;
        existing.clearAnalogOnOff = true;
      }

      if (patch.resolution !== undefined) {
        existing.resolution = patch.resolution;
      }
    } else {
      pendingPinUpdates.set(pinKey, patch);
    }

    if (telemetryBatchMs <= 0) {
      flushPendingPinUpdates();
    } else if (telemetryFlushTimer === null) {
      telemetryFlushTimer = scheduleTimeout(flushPendingPinUpdates, telemetryBatchMs);
    }
  };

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
        socket.send(V2_PING_FRAME);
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
      debugLog.info("LocalWS", "Skipped: not running inside a native Capacitor app.");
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
    debugLog.info("LocalWS", `Probing ESP32 at ws://${host}:81`);

    let socket: LocalWebSocketLike;

    try {
      socket = createWebSocket(`ws://${host}:81`);
    } catch (error) {
      console.warn(`[LocalWS] Could not create socket for ${host}:`, error);
      scheduleReconnect();

      return;
    }

    ws = socket;
    if ("binaryType" in socket) socket.binaryType = "arraybuffer";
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
        socket.send(V2_SYNC_REQ_FRAME);
      } catch (error) {
        console.warn("[LocalWS] Failed to start the local handshake:", error);
        socket.close();
      }
    };

    const confirmLocalHandshake = (socketToConfirm: LocalWebSocketLike) => {
      if (isConnected) return;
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
      scheduleKeepalive(socketToConfirm);

      try {
        const activeStorage =
          deps.storage !== undefined ? deps.storage : globalThis.window ? resolveKvStorage() : null;

        activeStorage?.setItem(LOCAL_WS_HOST_STORAGE_KEY, host);
      } catch (error) {
        debugLog.warn(
          "LocalWS",
          "Could not remember the connected host; discovery remains available.",
          error,
        );
      }

      console.info("[LocalWS] ESP32 state handshake confirmed; local transport is active.");
    };

    const applyStateSyncSnapshot = (
      pinStates: Record<string, boolean>,
      rawValuesInput: Record<string, number>,
      resolutionsInput: Record<string, number>,
      timersInput: Record<string, number> | null,
      nodesInput?: Array<{ id: number; online: boolean }>,
    ) => {
      for (const [pin, state] of Object.entries(pinStates)) {
        deviceTelemetryTracker.recordPin("esp32_ws", pin, state);
      }

      clearPendingTelemetry();
      const snapshot = useIoTStore.getState();
      const logical = logicalOutputSnapshot(snapshot, pinStates, rawValuesInput, resolutionsInput);
      recordAnalogInputTelemetry(snapshot.segments, logical.values);
      recordDigitalInputTelemetry(snapshot.segments, logical.states);
      deps.setPinsState(logical.states);

      synchronizedTimers.clear();
      for (const pin of Object.keys(pinStates)) synchronizedTimers.set(pin, 0);

      if (timersInput) {
        for (const [pin, seconds] of Object.entries(timersInput)) {
          synchronizedTimers.set(
            pin,
            logical.states[pin] && Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 0,
          );
        }
      }

      deps.setAutoOffRemaining?.(Object.fromEntries(synchronizedTimers));

      if (Object.keys(rawValuesInput).length > 0) {
        const syncedValues = logical.values ?? {};
        const syncedEntries = Object.entries(syncedValues);
        deps.setPinsAnalogValue?.(syncedValues);
        deps.setPinsLastNonZeroValue?.((prev) => {
          let next = prev;
          for (const [pin, val] of syncedEntries) {
            if (val > 0 && next[pin] !== val) next = withOwnRecordEntry(next, pin, val);
          }
          return next;
        });
      }

      if (Object.keys(resolutionsInput).length > 0) {
        deps.setPinsPwmResolution?.(resolutionsInput);
      }

      if (nodesInput && nodesInput.length > 0) {
        deps.updateAuxNodesOnlineStatus?.(nodesInput);
      }
    };

    socket.onmessage = (event) => {
      if (!isMounted || ws !== socket) return;

      if (isConnected) {
        scheduleKeepalive(socket);
      }

      if (typeof event.data !== "string") {
        const bytes =
          event.data instanceof ArrayBuffer
            ? new Uint8Array(event.data)
            : new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength);
        const frame = decodeV2UplinkFrame(bytes);

        if (!frame || frame.kind === "pong" || frame.kind === "command_ack") return;

        if (frame.kind === "state_sync") {
          confirmLocalHandshake(socket);
          applyStateSyncSnapshot(
            frame.states,
            frame.values,
            frame.resolutions,
            frame.timers,
            frame.nodes.map((n) => ({ id: n.id, online: n.online })),
          );
          return;
        }

        if (frame.kind === "ir_learned") {
          dispatchIrLearned({ busId: frame.busId, encoding: frame.encoding, hex: frame.hex });
          return;
        }

        if (frame.kind === "aux_node_ack") {
          const actionText =
            frame.action === "delete"
              ? `برد کمکی #${frame.nodeId} از ESP32 مرکزی حذف شد.`
              : `برد کمکی #${frame.nodeId} در حافظه ESP32 مرکزی ذخیره شد.`;
          deps.showToast?.(actionText, "success");
          return;
        }

        if (frame.kind === "pin_update") {
          deviceTelemetryTracker.recordPin("esp32_ws", frame.pinId, frame.state);
          const snapshot = useIoTStore.getState();
          const segment = getSegmentByPin(snapshot.segments, frame.pinId);
          const logical = logicalOutput(
            segment,
            frame.state,
            frame.value,
            frame.resolution ?? snapshot.pinsPwmResolution[frame.pinId],
          );
          recordAnalogInputTelemetryValue(segment, logical.value);
          recordDigitalInputTelemetryValue(segment, logical.state);
          queueLocalPinUpdate(frame.pinId, {
            state: logical.state,
            analogValue: logical.value,
            clearAnalogOnOff: logical.value === undefined && !logical.state,
            resolution: frame.resolution,
          });
        }

        return;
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
              deps.storage !== undefined
                ? deps.storage
                : globalThis.window
                  ? resolveKvStorage()
                  : null;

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
          if (isJsonObject(data.states)) {
            for (const [rawPin, state] of Object.entries(data.states)) {
              const pin = normalizeManagedPinIdentifier(rawPin);

              if (
                pin !== null &&
                (state === true || state === false || state === 1 || state === 0)
              ) {
                deviceTelemetryTracker.recordPin("esp32_ws", pin, state === true || state === 1);
              }
            }
          }

          clearPendingTelemetry();
          const snapshot = useIoTStore.getState();
          const rawValues: Record<string, number> = {};
          if (isJsonObject(data.values)) {
            for (const [rawPin, value] of Object.entries(data.values)) {
              const pin = normalizeManagedPinIdentifier(rawPin);
              const num = Number(value);
              if (pin !== null && Number.isFinite(num))
                rawValues[pin] = Math.min(4095, Math.max(0, Math.round(num)));
            }
          }
          const resolutions: Record<string, number> = {};
          if (isJsonObject(data.resolutions)) {
            for (const [rawPin, value] of Object.entries(data.resolutions)) {
              const pin = normalizeManagedPinIdentifier(rawPin);
              if (pin !== null && isJsonNumber(value) && value >= 8 && value <= 12)
                resolutions[pin] = Math.round(value);
            }
          }
          const logical = logicalOutputSnapshot(snapshot, pinStates, rawValues, resolutions);
          recordAnalogInputTelemetry(snapshot.segments, logical.values);
          recordDigitalInputTelemetry(snapshot.segments, logical.states);
          deps.setPinsState(logical.states);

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
              const pinState = logical.states[pin];

              const isPinOn = pinState;

              synchronizedTimers.set(
                pin,
                isPinOn && Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 0,
              );
            }
          }

          deps.setAutoOffRemaining?.(Object.fromEntries(synchronizedTimers));

          if (isJsonObject(data.values)) {
            const syncedValues = logical.values ?? {};
            const syncedValueEntries = Object.entries(syncedValues);
            deps.setPinsAnalogValue?.(syncedValues);
            deps.setPinsLastNonZeroValue?.((prev) => {
              let next = prev;

              for (const [pin, val] of syncedValueEntries) {
                if (val > 0 && next[pin] !== val) next = withOwnRecordEntry(next, pin, val);
              }

              return next;
            });
          }

          if (isJsonObject(data.resolutions)) {
            const syncedResolutionEntries: Array<[string, number]> = [];

            for (const [rawPin, res] of Object.entries(data.resolutions)) {
              const pin = normalizeManagedPinIdentifier(rawPin);

              if (pin === null) continue;

              const num = Number(res);

              if (Number.isFinite(num) && num >= 8 && num <= 12) {
                syncedResolutionEntries.push([pin, Math.round(num)]);
              }
            }

            deps.setPinsPwmResolution?.(Object.fromEntries(syncedResolutionEntries));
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

          console.info("[LocalWS] Received full state sync.", {
            pinCount: Object.keys(pinStates).length,
            timerCount: synchronizedTimers.size,
          });
        } else if (data.type === "ir_learned") {
          if (isJsonNumber(data.busId) && isJsonNumber(data.enc) && isJsonString(data.hex)) {
            dispatchIrLearned({
              busId: data.busId,
              encoding: data.enc === 5 ? 5 : 4,
              hex: data.hex,
            });
          }
        } else if (data.type === "aux_node_ack") {
          const actionText =
            data.action === "delete"
              ? `برد کمکی #${data.id ?? ""} از ESP32 مرکزی حذف شد.`
              : `برد کمکی #${data.id ?? ""} در حافظه ESP32 مرکزی ذخیره شد.`;

          deps.showToast?.(actionText, "success");
        } else if (
          (data.type === undefined || data.type === "pin_update") &&
          (data.state !== undefined || data.value !== undefined)
        ) {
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

          const resolution =
            isJsonNumber(data.resolution) && data.resolution >= 8 && data.resolution <= 12
              ? Math.round(data.resolution)
              : undefined;

          if (
            data.type === "pin_update" &&
            (data.state === true || data.state === false || data.state === 1 || data.state === 0)
          ) {
            deviceTelemetryTracker.recordPin("esp32_ws", pinKey, pinBool);
          }

          const snapshot = useIoTStore.getState();
          const segment = getSegmentByPin(snapshot.segments, pinKey);
          const logical = logicalOutput(
            segment,
            pinBool,
            analogVal,
            resolution ?? snapshot.pinsPwmResolution[pinKey],
          );
          recordAnalogInputTelemetryValue(segment, logical.value);
          recordDigitalInputTelemetryValue(segment, logical.state);
          queueLocalPinUpdate(pinKey, {
            state: logical.state,
            analogValue: logical.value,
            clearAnalogOnOff: logical.value === undefined && !logical.state,
            resolution,
          });
        }
      } catch (e) {
        console.error("[LocalWS] Message parsing error:", e);
      }
    };

    socket.onclose = () => {
      if (!isMounted || ws !== socket) return;
      const wasConnected = isConnected;
      deviceTelemetryTracker.clearSource("esp32_ws");
      clearPendingTelemetry();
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
        ws.send(V2_SYNC_REQ_FRAME);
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
    document.addEventListener(DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE, handlePageVisibilityChange);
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
    : () => {};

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
    : () => {};

  connect();
  void refreshNativeDiscovery(false);

  return () => {
    if (typeof document !== "undefined") {
      document.removeEventListener(
        DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE,
        handlePageVisibilityChange,
      );
    }

    unsubscribeNetwork();
    unsubscribeLocalIp();
    isMounted = false;

    if (reconnectTimer !== null) {
      clearTimeoutFn(reconnectTimer);
      reconnectTimer = null;
    }

    clearPendingTelemetry();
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
  const setPinsStateAndAnalogValues = useIoTStore((state) => state.setPinsStateAndAnalogValues);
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
      setPinsStateAndAnalogValues,
      getPinsAnalogValue: () => useIoTStore.getState().pinsAnalogValue,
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
    setPinsStateAndAnalogValues,
    setAutoOffRemaining,
    setPinsAnalogValue,
    setPinsLastNonZeroValue,
    setPinsPwmResolution,
    updateAuxNodesOnlineStatus,
    showToast,
  ]);
}
