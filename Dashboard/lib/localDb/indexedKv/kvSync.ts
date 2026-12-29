/**
 * @file lib/localDb/indexedKv/kvSync.ts
 * @description Synchronous KV read/write/remove API backed by the in-memory mirror.
 */

import {
  deleteOpfsEntry,
} from "../opfsVault";
import {
  kvRuntime,
  MOTION_BOOT_FLAG_KEY,
  memoryKvCache,
  dirtyInSessionKeys,
  deletedInSessionKeys,
  isTrackedLocalKvKey,
  resolveLegacyLocalStorage,
} from "./kvState";
import type {
  KvHydrationBackendOptions,
} from "./kvState";
import {
  deleteRecordFromIdb,
  openKvDatabase,
  persistRecordToBackends,
  removeFromLegacyLocalStorage,
} from "./kvPersistence";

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

  if (options === undefined && kvRuntime.kvSyncChannel) {
    try {
      kvRuntime.kvSyncChannel.postMessage({ kind: "set", key, value });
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

  if (options === undefined && kvRuntime.kvSyncChannel) {
    try {
      kvRuntime.kvSyncChannel.postMessage({ kind: "del", key });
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
