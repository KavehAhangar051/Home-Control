/**
 * @file lib/localDb/indexedKv.ts
 * @description Public entry point for the local IndexedDB/OPFS key-value vault.
 * Re-exports constants, sync read/write API, hydration, subscription and
 * storage helpers behind one stable import path.
 */

export {
  hydrateLocalStorageVault,
  subscribeKvHydration,
} from "./indexedKv/kvHydration";
export {
  isTrackedLocalKvKey,
  LOCAL_KV_DB_NAME,
  LOCAL_KV_DB_VERSION,
  LOCAL_KV_STORE_NAME,
  MOTION_BOOT_FLAG_KEY,
  type KvHydrationBackendOptions,
  type KvMigrationSummary,
} from "./indexedKv/kvState";
export { resolveKvStorage, type KvStorageLike } from "./indexedKv/kvStorage";
export { readKvSync, removeKv, writeKvSync } from "./indexedKv/kvSync";
