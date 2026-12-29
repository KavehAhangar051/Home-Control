/**
 * @file lib/localDb/indexedKv/kvState.ts
 * @description Shared KV constants, types, in-memory cache, key classification and runtime state.
 */

import {
  STORAGE_KEYS,
  STORAGE_PREFIXES,
} from "@/lib/contracts/storageContracts";
import {
  isJsonBoolean,
  isJsonObject,
  isJsonString,
} from "@/lib/json";
import type {
  OpfsDirectoryHandleLike,
} from "../opfsVault";

export const kvRuntime: {
  dbOpenPromise: Promise<IDBDatabase | null> | null;
  hydrationPromise: Promise<KvMigrationSummary> | null;
  hasHydratedOnce: boolean;
  kvSyncChannel: BroadcastChannel | null;
} = {
  dbOpenPromise: null,
  hydrationPromise: null,
  hasHydratedOnce: false,
  kvSyncChannel: null,
};

export const LOCAL_KV_DB_NAME = "home-control-storage";
export const LOCAL_KV_DB_VERSION = 1;
export const LOCAL_KV_STORE_NAME = "kv_entries";
export const MOTION_BOOT_FLAG_KEY = STORAGE_KEYS.MOTION_BOOT;

type KvEntryCategory = "durable" | "preference" | "cache" | "setting";

export interface KvStorageRecord {
  key: string;
  value: string;
  category: KvEntryCategory;
  updatedAt: number;
  sizeBytes: number;
}

export interface KvMigrationSummary {
  hydratedCount: number;
  migratedFromLocalStorageCount: number;
  recoveredFromOpfsCount: number;
  opfsSupported: boolean;
  indexedDbSupported: boolean;
}

export interface KvHydrationBackendOptions {
  indexedDbFactory?: IDBFactory | null;
  opfsDirectory?: OpfsDirectoryHandleLike | null;
  legacyStorage?: Storage | null;
}

const TRACKED_EXACT_KEYS = new Set<string>([
  STORAGE_KEYS.PREFERENCES,
  STORAGE_KEYS.AUTH_VAULT,
  STORAGE_KEYS.REMOTE_AUTH_VAULT,
  STORAGE_KEYS.CACHED_ESP_CONFIG,
  STORAGE_KEYS.WORKFLOWS,
  STORAGE_KEYS.MQTT_BROKER_URL,
  STORAGE_KEYS.MQTT_BASE_TOPIC,
  STORAGE_KEYS.MQTT_QOS,
  STORAGE_KEYS.CLOUDFLARE_WORKER_URL,
  STORAGE_KEYS.DISPLAY_MODE,
  STORAGE_KEYS.LOCAL_WS_HOST,
  STORAGE_KEYS.MUSIC_CACHED_TRACK,
  STORAGE_KEYS.DASHBOARD_FONT,
  STORAGE_KEYS.PERMISSIONS_CONSENT,
  STORAGE_KEYS.PERF_DIAGNOSTICS,
  STORAGE_KEYS.EMOJI_RECENT,
  STORAGE_KEYS.EMOJI_SKIN_TONE,
]);

const TRACKED_PREFIXES = [
  STORAGE_PREFIXES.CANVAS,
  STORAGE_PREFIXES.SPATIAL,
  STORAGE_PREFIXES.TRELLIS_LEGACY,
  STORAGE_PREFIXES.TRELLIS,
];

const OPFS_MIRRORED_EXACT_KEYS = new Set<string>([
  STORAGE_KEYS.PREFERENCES,
  STORAGE_KEYS.AUTH_VAULT,
  STORAGE_KEYS.REMOTE_AUTH_VAULT,
  STORAGE_KEYS.CACHED_ESP_CONFIG,
  STORAGE_KEYS.WORKFLOWS,
]);

const OPFS_MIRRORED_PREFIXES = [
  STORAGE_PREFIXES.CANVAS,
  STORAGE_PREFIXES.SPATIAL,
  STORAGE_PREFIXES.TRELLIS_LEGACY,
  STORAGE_PREFIXES.TRELLIS,
];

export const memoryKvCache = new Map<string, string>();
export const dirtyInSessionKeys = new Set<string>();
export const deletedInSessionKeys = new Set<string>();
export const hydrationListeners = new Set<(summary: KvMigrationSummary) => void>();


export function ensureKvBroadcastChannel(): void {
  if (kvRuntime.kvSyncChannel || typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return;
  }

  try {
    kvRuntime.kvSyncChannel = new BroadcastChannel("home-control-kv-sync-v1");
    kvRuntime.kvSyncChannel.onmessage = (
      event: MessageEvent<{ kind?: unknown; key?: unknown; value?: unknown }>,
    ) => {
      const payload = event.data;

      if (!payload || !isJsonString(payload.key)) return;

      if (payload.kind === "set" && isJsonString(payload.value)) {
        deletedInSessionKeys.delete(payload.key);
        memoryKvCache.set(payload.key, payload.value);
      } else if (payload.kind === "del") {
        deletedInSessionKeys.add(payload.key);
        memoryKvCache.delete(payload.key);
      }
    };
  } catch {
    kvRuntime.kvSyncChannel = null;
  }
}

export function isTrackedLocalKvKey(key: string): boolean {
  if (TRACKED_EXACT_KEYS.has(key)) return true;

  for (let i = 0; i < TRACKED_PREFIXES.length; i++) {
    const prefix = TRACKED_PREFIXES[i];
    if (prefix && key.startsWith(prefix)) return true;
  }

  return false;
}

export function shouldMirrorKeyToOpfs(key: string, byteLength: number): boolean {
  if (byteLength >= 4096 || OPFS_MIRRORED_EXACT_KEYS.has(key)) return true;

  for (let i = 0; i < OPFS_MIRRORED_PREFIXES.length; i++) {
    const prefix = OPFS_MIRRORED_PREFIXES[i];
    if (prefix && key.startsWith(prefix)) return true;
  }

  return false;
}

export function classifyKvKey(key: string): KvEntryCategory {
  if (key === STORAGE_KEYS.PREFERENCES) return "preference";

  if (key === STORAGE_KEYS.CACHED_ESP_CONFIG) return "cache";

  if (shouldMirrorKeyToOpfs(key, 0)) return "durable";

  return "setting";
}

export function resolveLegacyLocalStorage(override?: Storage | null): Storage | null {
  if (override !== undefined) return override;

  if (typeof window === "undefined") return null;

  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function resolveIndexedDbFactory(override?: IDBFactory | null): IDBFactory | null {
  if (override !== undefined) return override;

  if (typeof window === "undefined") return null;

  try {
    return window.indexedDB ?? null;
  } catch {
    return null;
  }
}

export function syncMotionBootFlag(preferencesJson: string, legacyStorage: Storage | null): void {
  if (!legacyStorage) return;

  try {
    const parsed: unknown = JSON.parse(preferencesJson);

    if (!isJsonObject(parsed) || !isJsonObject(parsed["state"])) return;

    const animationsEnabled = parsed["state"]["animationsEnabled"];

    if (isJsonBoolean(animationsEnabled)) {
      legacyStorage.setItem(MOTION_BOOT_FLAG_KEY, animationsEnabled ? "1" : "0");
    }
  } catch {
    // Ignore malformed JSON or restricted storage failures.
  }
}
