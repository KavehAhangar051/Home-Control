import { STORAGE_KEYS, STORAGE_PREFIXES } from "@/lib/contracts/storageContracts";
import { isJsonBoolean, isJsonObject, isJsonString } from "@/lib/json";
import {
  deleteOpfsEntry,
  isOpfsSupported,
  type OpfsDirectoryHandleLike,
  readAllOpfsEntries,
  writeOpfsEntry,
} from "./opfsVault";

export const LOCAL_KV_DB_NAME = "home-control-storage";
export const LOCAL_KV_DB_VERSION = 1;
export const LOCAL_KV_STORE_NAME = "kv_entries";
export const MOTION_BOOT_FLAG_KEY = STORAGE_KEYS.MOTION_BOOT;

type KvEntryCategory = "durable" | "preference" | "cache" | "setting";

interface KvStorageRecord {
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

const memoryKvCache = new Map<string, string>();
const dirtyInSessionKeys = new Set<string>();
const deletedInSessionKeys = new Set<string>();
const hydrationListeners = new Set<(summary: KvMigrationSummary) => void>();

let dbOpenPromise: Promise<IDBDatabase | null> | null = null;
let hydrationPromise: Promise<KvMigrationSummary> | null = null;
let hasHydratedOnce = false;
let kvSyncChannel: BroadcastChannel | null = null;

function ensureKvBroadcastChannel(): void {
  if (kvSyncChannel || typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return;
  }

  try {
    kvSyncChannel = new BroadcastChannel("home-control-kv-sync-v1");
    kvSyncChannel.onmessage = (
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
    kvSyncChannel = null;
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

function shouldMirrorKeyToOpfs(key: string, byteLength: number): boolean {
  if (byteLength >= 4096 || OPFS_MIRRORED_EXACT_KEYS.has(key)) return true;

  for (let i = 0; i < OPFS_MIRRORED_PREFIXES.length; i++) {
    const prefix = OPFS_MIRRORED_PREFIXES[i];
    if (prefix && key.startsWith(prefix)) return true;
  }

  return false;
}

function classifyKvKey(key: string): KvEntryCategory {
  if (key === STORAGE_KEYS.PREFERENCES) return "preference";

  if (key === STORAGE_KEYS.CACHED_ESP_CONFIG) return "cache";

  if (shouldMirrorKeyToOpfs(key, 0)) return "durable";

  return "setting";
}

function resolveLegacyLocalStorage(override?: Storage | null): Storage | null {
  if (override !== undefined) return override;

  if (typeof window === "undefined") return null;

  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function resolveIndexedDbFactory(override?: IDBFactory | null): IDBFactory | null {
  if (override !== undefined) return override;

  if (typeof window === "undefined") return null;

  try {
    return window.indexedDB ?? null;
  } catch {
    return null;
  }
}

function syncMotionBootFlag(preferencesJson: string, legacyStorage: Storage | null): void {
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

function openKvDatabase(factoryOverride?: IDBFactory | null): Promise<IDBDatabase | null> {
  const idbFactory = resolveIndexedDbFactory(factoryOverride);

  if (!idbFactory) return Promise.resolve(null);

  if (factoryOverride === undefined && dbOpenPromise) {
    return dbOpenPromise;
  }

  const attempt = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = idbFactory.open(LOCAL_KV_DB_NAME, LOCAL_KV_DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;

        if (!db.objectStoreNames.contains(LOCAL_KV_STORE_NAME)) {
          const store = db.createObjectStore(LOCAL_KV_STORE_NAME, { keyPath: "key" });
          store.createIndex("category", "category", { unique: false });
        }
      };

      request.onsuccess = () => {
        const db = request.result;

        db.onversionchange = () => {
          db.close();

          if (factoryOverride === undefined) dbOpenPromise = null;
        };

        db.onclose = () => {
          if (factoryOverride === undefined) dbOpenPromise = null;
        };

        resolve(db);
      };

      request.onerror = () => {
        if (factoryOverride === undefined) dbOpenPromise = null;
        resolve(null);
      };

      request.onblocked = () => {
        if (factoryOverride === undefined) dbOpenPromise = null;
        resolve(null);
      };
    } catch {
      if (factoryOverride === undefined) dbOpenPromise = null;
      resolve(null);
    }
  });

  if (factoryOverride === undefined) {
    dbOpenPromise = attempt;
  }

  return attempt;
}

function writeRecordToIdb(db: IDBDatabase, record: KvStorageRecord): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(LOCAL_KV_STORE_NAME, "readwrite");
      const store = tx.objectStore(LOCAL_KV_STORE_NAME);
      store.put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function deleteRecordFromIdb(db: IDBDatabase, key: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(LOCAL_KV_STORE_NAME, "readwrite");
      const store = tx.objectStore(LOCAL_KV_STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function readAllRecordsFromIdb(db: IDBDatabase): Promise<KvStorageRecord[]> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(LOCAL_KV_STORE_NAME, "readonly");
      const store = tx.objectStore(LOCAL_KV_STORE_NAME);
      const req = store.getAll();

      req.onsuccess = () => {
        // SAFETY: Records read from LOCAL_KV_STORE_NAME match KvStorageRecord; key/value fields are verified in hydrateLocalStorageVault.
        const result = Array.isArray(req.result) ? (req.result as KvStorageRecord[]) : [];
        resolve(result);
      };

      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

function removeFromLegacyLocalStorage(key: string, storage: Storage | null): void {
  if (!storage) return;

  try {
    storage.removeItem(key);
  } catch {
    // Ignore storage removal errors in restricted environments.
  }
}

async function persistRecordToBackends(
  key: string,
  value: string,
  options?: KvHydrationBackendOptions,
): Promise<boolean> {
  const record: KvStorageRecord = {
    key,
    value,
    category: classifyKvKey(key),
    updatedAt: Date.now(),
    sizeBytes: value.length,
  };

  const legacyStorage = resolveLegacyLocalStorage(options?.legacyStorage);

  if (key === "home-control-preferences-v1") {
    syncMotionBootFlag(value, legacyStorage);
  }

  const db = await openKvDatabase(options?.indexedDbFactory);
  const idbPersisted = db ? await writeRecordToIdb(db, record) : false;

  const opfsPersisted = shouldMirrorKeyToOpfs(key, value.length)
    ? await writeOpfsEntry(key, value, options?.opfsDirectory)
    : false;

  if (idbPersisted || opfsPersisted) {
    // Evict migrated entry from synchronous 5 MB localStorage only AFTER durable async persistence succeeds.
    if (isTrackedLocalKvKey(key)) {
      removeFromLegacyLocalStorage(key, legacyStorage);
    }

    return true;
  }

  // Fallback for private/sandboxed browsers with neither IndexedDB nor OPFS.
  if (legacyStorage) {
    try {
      legacyStorage.setItem(key, value);

      return true;
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Reads a persisted string synchronously from the in-memory IDB/OPFS mirror, falling back
 * to legacy `localStorage` prior to cold-boot migration and queueing background migration.
 */
export function readKvSync(key: string, legacyStorageOverride?: Storage | null): string | null {
  if (deletedInSessionKeys.has(key)) return null;

  const cached = memoryKvCache.get(key);

  if (cached !== undefined) return cached;

  const legacyStorage = resolveLegacyLocalStorage(legacyStorageOverride);

  if (!legacyStorage) return null;

  try {
    const legacyValue = legacyStorage.getItem(key);

    if (legacyValue !== null) {
      memoryKvCache.set(key, legacyValue);

      if (isTrackedLocalKvKey(key) && legacyStorageOverride === undefined) {
        void persistRecordToBackends(key, legacyValue);
      }
    }

    return legacyValue;
  } catch {
    return null;
  }
}

export async function readKvAsync(
  key: string,
  options?: KvHydrationBackendOptions,
): Promise<string | null> {
  if (options === undefined) {
    await hydrateLocalStorageVault();
  }

  return readKvSync(key, options?.legacyStorage);
}

/**
 * Updates the in-memory mirror synchronously for instant 60 FPS reads, then persists
 * asynchronously into IndexedDB + OPFS and frees `localStorage`.
 */
export function writeKvSync(
  key: string,
  value: string,
  options?: KvHydrationBackendOptions,
): Promise<boolean> {
  deletedInSessionKeys.delete(key);
  dirtyInSessionKeys.add(key);
  memoryKvCache.set(key, value);

  if (options === undefined && kvSyncChannel) {
    try {
      kvSyncChannel.postMessage({ kind: "set", key, value });
    } catch {
      // Ignore closed channel errors.
    }
  }

  return persistRecordToBackends(key, value, options);
}

export function removeKv(key: string, options?: KvHydrationBackendOptions): Promise<void> {
  deletedInSessionKeys.add(key);
  dirtyInSessionKeys.delete(key);
  memoryKvCache.delete(key);

  if (options === undefined && kvSyncChannel) {
    try {
      kvSyncChannel.postMessage({ kind: "del", key });
    } catch {
      // Ignore closed channel errors.
    }
  }

  const legacyStorage = resolveLegacyLocalStorage(options?.legacyStorage);
  removeFromLegacyLocalStorage(key, legacyStorage);

  if (key === "home-control-preferences-v1") {
    removeFromLegacyLocalStorage(MOTION_BOOT_FLAG_KEY, legacyStorage);
  }

  return Promise.all([
    openKvDatabase(options?.indexedDbFactory).then((db) =>
      db ? deleteRecordFromIdb(db, key) : false,
    ),
    deleteOpfsEntry(key, options?.opfsDirectory),
  ]).then(() => undefined);
}

/**
 * Hydrates the in-memory mirror in one batch IndexedDB `getAll()` read, recovers any
 * missing entries from OPFS, and migrates remaining legacy `localStorage` keys into
 * IndexedDB + OPFS so `localStorage` stays virtually empty.
 */
export async function hydrateLocalStorageVault(
  options?: KvHydrationBackendOptions,
): Promise<KvMigrationSummary> {
  if (options === undefined && hydrationPromise) {
    return hydrationPromise;
  }

  const run = async (): Promise<KvMigrationSummary> => {
    if (options === undefined) {
      ensureKvBroadcastChannel();
    }

    const legacyStorage = resolveLegacyLocalStorage(options?.legacyStorage);
    const db = await openKvDatabase(options?.indexedDbFactory);

    const opfsSupported =
      options?.opfsDirectory !== undefined ? Boolean(options.opfsDirectory) : isOpfsSupported();

    let hydratedCount = 0;
    let recoveredFromOpfsCount = 0;
    let migratedFromLocalStorageCount = 0;

    if (db) {
      const records = await readAllRecordsFromIdb(db);

      for (let i = 0; i < records.length; i++) {
        const rec = records[i];
        if (!rec) continue;

        if (
          isJsonString(rec.key) &&
          isJsonString(rec.value) &&
          !dirtyInSessionKeys.has(rec.key) &&
          !deletedInSessionKeys.has(rec.key)
        ) {
          memoryKvCache.set(rec.key, rec.value);
          hydratedCount++;

          if (rec.key === "home-control-preferences-v1") {
            syncMotionBootFlag(rec.value, legacyStorage);
          }

          if (isTrackedLocalKvKey(rec.key)) {
            removeFromLegacyLocalStorage(rec.key, legacyStorage);
          }
        }
      }
    }

    if (opfsSupported) {
      const opfsEntries = await readAllOpfsEntries(options?.opfsDirectory);

      for (let i = 0; i < opfsEntries.length; i++) {
        const entry = opfsEntries[i];
        if (!entry) continue;
        const [key, value] = entry;

        if (
          !memoryKvCache.has(key) &&
          !dirtyInSessionKeys.has(key) &&
          !deletedInSessionKeys.has(key)
        ) {
          memoryKvCache.set(key, value);
          recoveredFromOpfsCount++;

          if (db) {
            await writeRecordToIdb(db, {
              key,
              value,
              category: classifyKvKey(key),
              updatedAt: Date.now(),
              sizeBytes: value.length,
            });
          }
        }
      }
    }

    if (legacyStorage) {
      const legacyKeysToMigrate: Array<[string, string]> = [];

      try {
        for (let i = 0; i < legacyStorage.length; i++) {
          const key = legacyStorage.key(i);

          if (!key || !isTrackedLocalKvKey(key)) continue;

          if (dirtyInSessionKeys.has(key) || deletedInSessionKeys.has(key)) continue;

          const rawValue = legacyStorage.getItem(key);

          if (rawValue === null) continue;

          if (!memoryKvCache.has(key)) {
            legacyKeysToMigrate.push([key, rawValue]);
          } else if (db || opfsSupported) {
            // Already safely persisted in IDB/OPFS — evict stale localStorage copy.
            removeFromLegacyLocalStorage(key, legacyStorage);
          }
        }
      } catch {
        // Ignore restricted WebView localStorage enumeration errors.
      }

      for (let i = 0; i < legacyKeysToMigrate.length; i++) {
        const pair = legacyKeysToMigrate[i];
        if (!pair) continue;
        const [key, value] = pair;
        memoryKvCache.set(key, value);
        const persisted = await persistRecordToBackends(key, value, options);

        if (persisted) {
          migratedFromLocalStorageCount++;
        }
      }
    }

    hasHydratedOnce = true;

    const summary: KvMigrationSummary = {
      hydratedCount,
      migratedFromLocalStorageCount,
      recoveredFromOpfsCount,
      opfsSupported,
      indexedDbSupported: Boolean(db),
    };

    for (const listener of hydrationListeners) {
      listener(summary);
    }

    return summary;
  };

  if (options === undefined) {
    hydrationPromise = run();

    return hydrationPromise;
  }

  return run();
}

export function subscribeKvHydration(listener: (summary: KvMigrationSummary) => void): () => void {
  hydrationListeners.add(listener);

  return () => {
    hydrationListeners.delete(listener);
  };
}

export function isKvVaultHydrated(): boolean {
  return hasHydratedOnce;
}

export type KvStorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const defaultKvStorageLike: KvStorageLike = {
  getItem: (key) => readKvSync(key),
  setItem: (key, value) => {
    void writeKvSync(key, value);
  },
  removeItem: (key) => {
    void removeKv(key);
  },
};

/**
 * Returns an explicit storage override (e.g. from unit tests) or the default
 * IndexedDB + OPFS-backed synchronous adapter.
 */
export function resolveKvStorage(override?: KvStorageLike | null): KvStorageLike | null {
  if (override !== undefined) return override;

  return defaultKvStorageLike;
}

export function resetKvMemoryForTesting(): void {
  memoryKvCache.clear();
  dirtyInSessionKeys.clear();
  deletedInSessionKeys.clear();
  hydrationPromise = null;
  dbOpenPromise = null;
  hasHydratedOnce = false;
}
