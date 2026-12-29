/**
 * @file lib/localDb/indexedKv/kvPersistence.ts
 * @description IndexedDB/OPFS/legacy-localStorage persistence helpers for KV records.
 */

import {
  writeOpfsEntry,
} from "../opfsVault";
import {
  kvRuntime,
  LOCAL_KV_DB_NAME,
  LOCAL_KV_DB_VERSION,
  LOCAL_KV_STORE_NAME,
  isTrackedLocalKvKey,
  shouldMirrorKeyToOpfs,
  classifyKvKey,
  resolveLegacyLocalStorage,
  resolveIndexedDbFactory,
  syncMotionBootFlag,
} from "./kvState";
import type {
  KvHydrationBackendOptions,
  KvStorageRecord,
} from "./kvState";

export function openKvDatabase(factoryOverride?: IDBFactory | null): Promise<IDBDatabase | null> {
  const idbFactory = resolveIndexedDbFactory(factoryOverride);

  if (!idbFactory) return Promise.resolve(null);

  if (factoryOverride === undefined && kvRuntime.dbOpenPromise) {
    return kvRuntime.dbOpenPromise;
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

          if (factoryOverride === undefined) kvRuntime.dbOpenPromise = null;
        };

        db.onclose = () => {
          if (factoryOverride === undefined) kvRuntime.dbOpenPromise = null;
        };

        resolve(db);
      };

      request.onerror = () => {
        if (factoryOverride === undefined) kvRuntime.dbOpenPromise = null;
        resolve(null);
      };

      request.onblocked = () => {
        if (factoryOverride === undefined) kvRuntime.dbOpenPromise = null;
        resolve(null);
      };
    } catch {
      if (factoryOverride === undefined) kvRuntime.dbOpenPromise = null;
      resolve(null);
    }
  });

  if (factoryOverride === undefined) {
    kvRuntime.dbOpenPromise = attempt;
  }

  return attempt;
}

export function writeRecordToIdb(db: IDBDatabase, record: KvStorageRecord): Promise<boolean> {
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

export function deleteRecordFromIdb(db: IDBDatabase, key: string): Promise<boolean> {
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

export function readAllRecordsFromIdb(db: IDBDatabase): Promise<KvStorageRecord[]> {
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

export function removeFromLegacyLocalStorage(key: string, storage: Storage | null): void {
  if (!storage) return;

  try {
    storage.removeItem(key);
  } catch {
    // Ignore storage removal errors in restricted environments.
  }
}

export async function persistRecordToBackends(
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
