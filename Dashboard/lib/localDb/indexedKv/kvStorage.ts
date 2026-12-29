/**
 * @file lib/localDb/indexedKv/kvStorage.ts
 * @description Storage-like facade and resolver for the KV vault.
 */

import {
  readKvSync,
  writeKvSync,
  removeKv,
} from "./kvSync";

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
