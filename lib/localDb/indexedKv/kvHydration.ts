/**
 * @file lib/localDb/indexedKv/kvHydration.ts
 * @description One-shot hydration and migration of the local storage vault.
 */

import {
  isJsonString,
} from "@/lib/json";
import {
  isOpfsSupported,
  readAllOpfsEntries,
} from "../opfsVault";
import {
  kvRuntime,
  memoryKvCache,
  dirtyInSessionKeys,
  deletedInSessionKeys,
  hydrationListeners,
  ensureKvBroadcastChannel,
  isTrackedLocalKvKey,
  classifyKvKey,
  resolveLegacyLocalStorage,
  syncMotionBootFlag,
} from "./kvState";
import type {
  KvMigrationSummary,
  KvHydrationBackendOptions,
} from "./kvState";
import {
  openKvDatabase,
  persistRecordToBackends,
  readAllRecordsFromIdb,
  removeFromLegacyLocalStorage,
  writeRecordToIdb,
} from "./kvPersistence";

export async function hydrateLocalStorageVault(
  options?: KvHydrationBackendOptions,
): Promise<KvMigrationSummary> {
  if (options === undefined && kvRuntime.hydrationPromise) {
    return kvRuntime.hydrationPromise;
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

    kvRuntime.hasHydratedOnce = true;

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
    kvRuntime.hydrationPromise = run();

    return kvRuntime.hydrationPromise;
  }

  return run();
}

export function subscribeKvHydration(listener: (summary: KvMigrationSummary) => void): () => void {
  hydrationListeners.add(listener);

  return () => {
    hydrationListeners.delete(listener);
  };
}
