import { cancelIdleStorageWrite, scheduleIdleStorageWrite } from "@/lib/asyncScheduler";
import { parseStoredSensorHistoryInWorker } from "../../workers/iotWorkerClient";
import {
  normalizeSensorHistory,
  SENSOR_HISTORY_STORAGE_KEY,
  type SensorHistory,
  type SensorHistoryPoint,
} from "../../components/analytics/sensorAnalytics";
import {
  normalizeSensorThresholdMap,
  parseStoredSensorThresholds,
  SENSOR_THRESHOLDS_STORAGE_KEY,
  type SensorThresholdMap,
} from "../../components/analytics/sensorThresholds";

const ANALYTICS_DB_NAME = "home-control-analytics";
const ANALYTICS_DB_VERSION = 1;
const HISTORY_STORE_NAME = "sensor_history";
const THRESHOLDS_STORE_NAME = "sensor_thresholds";
const THRESHOLDS_RECORD_KEY = "thresholds";

let openDbPromise: Promise<IDBDatabase | null> | null = null;

function isIndexedDbSupported(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function readLegacyLocalStorage(key: string): string | null {
  if (typeof window === "undefined") return null;

  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function removeLegacyLocalStorage(key: string): void {
  if (typeof window === "undefined") return;

  cancelIdleStorageWrite(key);

  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors in restricted environments.
  }
}

function writeFallbackLocalStorage(key: string, value: SensorHistory | SensorThresholdMap): void {
  if (typeof window === "undefined") return;

  scheduleIdleStorageWrite(key, () => JSON.stringify(value));
}

function openAnalyticsDatabase(): Promise<IDBDatabase | null> {
  if (!isIndexedDbSupported()) {
    return Promise.resolve(null);
  }

  if (openDbPromise) {
    return openDbPromise;
  }

  openDbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = window.indexedDB.open(ANALYTICS_DB_NAME, ANALYTICS_DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;

        if (!db.objectStoreNames.contains(HISTORY_STORE_NAME)) {
          db.createObjectStore(HISTORY_STORE_NAME);
        }

        if (!db.objectStoreNames.contains(THRESHOLDS_STORE_NAME)) {
          db.createObjectStore(THRESHOLDS_STORE_NAME);
        }
      };

      request.onsuccess = () => {
        const db = request.result;

        db.onversionchange = () => {
          db.close();
          openDbPromise = null;
        };

        db.onclose = () => {
          openDbPromise = null;
        };

        resolve(db);
      };

      request.onerror = () => {
        openDbPromise = null;
        resolve(null);
      };

      request.onblocked = () => {
        openDbPromise = null;
        resolve(null);
      };
    } catch {
      openDbPromise = null;
      resolve(null);
    }
  });

  return openDbPromise;
}

function isStringKey(value: IDBValidKey): value is string {
  return typeof value === "string";
}

function readAllHistoryFromDb(db: IDBDatabase): Promise<{
  entries: SensorHistory;
  rawCount: number;
}> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(HISTORY_STORE_NAME, "readonly");
      const store = tx.objectStore(HISTORY_STORE_NAME);
      const keysReq = store.getAllKeys();
      const valsReq = store.getAll();

      tx.oncomplete = () => {
        const keys = keysReq.result;
        const vals = valsReq.result;
        const raw: SensorHistory = {};
        const count = Math.min(keys.length, vals.length);

        for (let i = 0; i < count; i++) {
          const rawKey = keys[i];

          if (rawKey === undefined || !isStringKey(rawKey) || !rawKey.trim()) continue;

          const rawVal = vals[i];

          if (Array.isArray(rawVal)) {
            // SAFETY: Object store entries under sensor_history store SensorHistoryPoint[];
            // normalizeSensorHistory validates every element's numeric timestamp & value below.
            raw[rawKey] = rawVal as SensorHistoryPoint[];
          }
        }

        resolve({
          entries: normalizeSensorHistory(raw),
          rawCount: keys.length,
        });
      };

      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB history read failed"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB history read aborted"));
    } catch (error) {
      reject(error);
    }
  });
}

function writeHistoryEntriesToDb(db: IDBDatabase, entries: SensorHistory): Promise<void> {
  const sensorIds = Object.keys(entries);

  if (sensorIds.length === 0) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(HISTORY_STORE_NAME, "readwrite");
      const store = tx.objectStore(HISTORY_STORE_NAME);

      for (let i = 0; i < sensorIds.length; i++) {
        const sensorId = sensorIds[i];

        if (!sensorId || !sensorId.trim()) continue;

        const points = entries[sensorId];

        if (points && points.length > 0) {
          store.put(points, sensorId);
        } else {
          store.delete(sensorId);
        }
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB history write failed"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB history write aborted"));
    } catch (error) {
      reject(error);
    }
  });
}

function deleteHistoryEntryFromDb(db: IDBDatabase, sensorId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(HISTORY_STORE_NAME, "readwrite");
      const store = tx.objectStore(HISTORY_STORE_NAME);
      store.delete(sensorId);

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB history delete failed"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB history delete aborted"));
    } catch (error) {
      reject(error);
    }
  });
}

function readThresholdsFromDb(db: IDBDatabase): Promise<SensorThresholdMap | null> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(THRESHOLDS_STORE_NAME, "readonly");
      const store = tx.objectStore(THRESHOLDS_STORE_NAME);
      const req = store.get(THRESHOLDS_RECORD_KEY);

      tx.oncomplete = () => {
        if (req.result === undefined || req.result === null) {
          resolve(null);

          return;
        }

        // SAFETY: sensor_thresholds stores JSON-compatible SensorThresholdMap objects validated by normalizeSensorThresholdMap.
        resolve(normalizeSensorThresholdMap(req.result as SensorThresholdMap));
      };

      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB thresholds read failed"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB thresholds read aborted"));
    } catch (error) {
      reject(error);
    }
  });
}

function writeThresholdsToDb(db: IDBDatabase, thresholds: SensorThresholdMap): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(THRESHOLDS_STORE_NAME, "readwrite");
      const store = tx.objectStore(THRESHOLDS_STORE_NAME);
      store.put(thresholds, THRESHOLDS_RECORD_KEY);

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB thresholds write failed"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB thresholds write aborted"));
    } catch (error) {
      reject(error);
    }
  });
}

/**
 * Loads sensor history asynchronously from IndexedDB, automatically migrating
 * any legacy localStorage payload once and falling back cleanly when IDB is unavailable.
 */
export async function loadSensorHistory(): Promise<SensorHistory> {
  const db = await openAnalyticsDatabase();

  if (db) {
    try {
      const { entries, rawCount } = await readAllHistoryFromDb(db);

      if (rawCount > 0) {
        return entries;
      }

      const legacySerialized = readLegacyLocalStorage(SENSOR_HISTORY_STORAGE_KEY);

      if (legacySerialized) {
        const migrated = await parseStoredSensorHistoryInWorker(legacySerialized);

        if (Object.keys(migrated).length > 0) {
          await writeHistoryEntriesToDb(db, migrated);
        }

        removeLegacyLocalStorage(SENSOR_HISTORY_STORAGE_KEY);

        return migrated;
      }

      return entries;
    } catch {
      // Fall through to localStorage fallback below.
    }
  }

  const fallbackSerialized = readLegacyLocalStorage(SENSOR_HISTORY_STORAGE_KEY);

  if (!fallbackSerialized) return {};

  try {
    return await parseStoredSensorHistoryInWorker(fallbackSerialized);
  } catch {
    return {};
  }
}

/**
 * Persists only the modified sensor series into IndexedDB without blocking the UI thread.
 * Falls back to idle localStorage persistence if IndexedDB is blocked or unavailable.
 */
export async function saveSensorHistoryEntries(
  changedEntries: SensorHistory,
  fullHistoryFallback?: SensorHistory,
): Promise<void> {
  const db = await openAnalyticsDatabase();

  if (db) {
    try {
      await writeHistoryEntriesToDb(db, changedEntries);

      return;
    } catch {
      // Fall back to localStorage below if an IDB transaction fails.
    }
  }

  if (fullHistoryFallback) {
    writeFallbackLocalStorage(SENSOR_HISTORY_STORAGE_KEY, fullHistoryFallback);
  }
}

/**
 * Deletes a single sensor's history record from IndexedDB (O(1) key deletion).
 */
export async function clearSensorHistoryEntry(
  sensorId: string,
  fullHistoryFallback?: SensorHistory,
): Promise<void> {
  if (!sensorId.trim()) return;

  const db = await openAnalyticsDatabase();

  if (db) {
    try {
      await deleteHistoryEntryFromDb(db, sensorId);
      removeLegacyLocalStorage(SENSOR_HISTORY_STORAGE_KEY);

      return;
    } catch {
      // Fall back to localStorage below.
    }
  }

  if (fullHistoryFallback) {
    writeFallbackLocalStorage(SENSOR_HISTORY_STORAGE_KEY, fullHistoryFallback);
  }
}

/**
 * Loads sensor threshold bounds from IndexedDB with one-time migration from localStorage.
 */
export async function loadSensorThresholds(): Promise<SensorThresholdMap> {
  const db = await openAnalyticsDatabase();

  if (db) {
    try {
      const stored = await readThresholdsFromDb(db);

      if (stored !== null) {
        return stored;
      }

      const legacySerialized = readLegacyLocalStorage(SENSOR_THRESHOLDS_STORAGE_KEY);

      if (legacySerialized) {
        const migrated = parseStoredSensorThresholds(legacySerialized);

        if (Object.keys(migrated).length > 0) {
          await writeThresholdsToDb(db, migrated);
        }

        removeLegacyLocalStorage(SENSOR_THRESHOLDS_STORAGE_KEY);

        return migrated;
      }

      return {};
    } catch {
      // Fall through to localStorage fallback.
    }
  }

  const fallbackSerialized = readLegacyLocalStorage(SENSOR_THRESHOLDS_STORAGE_KEY);

  if (!fallbackSerialized) return {};

  try {
    return parseStoredSensorThresholds(fallbackSerialized);
  } catch {
    return {};
  }
}

/**
 * Persists sensor threshold bounds to IndexedDB (with localStorage fallback).
 */
export async function saveSensorThresholds(thresholds: SensorThresholdMap): Promise<void> {
  const db = await openAnalyticsDatabase();

  if (db) {
    try {
      await writeThresholdsToDb(db, thresholds);

      return;
    } catch {
      // Fall back to localStorage below.
    }
  }

  writeFallbackLocalStorage(SENSOR_THRESHOLDS_STORAGE_KEY, thresholds);
}
