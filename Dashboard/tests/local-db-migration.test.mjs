import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  hydrateLocalStorageVault,
  isKvVaultHydrated,
  isTrackedLocalKvKey,
  LOCAL_KV_DB_NAME,
  LOCAL_KV_DB_VERSION,
  LOCAL_KV_STORE_NAME,
  MOTION_BOOT_FLAG_KEY,
  readKvAsync,
  readKvSync,
  removeKv,
  resetKvMemoryForTesting,
  resolveKvStorage,
  subscribeKvHydration,
  writeKvSync,
} from "../lib/localDb/indexedKv.ts";
import {
  deleteOpfsEntry,
  encodeOpfsEntryFileName,
  readAllOpfsEntries,
  readOpfsEntry,
  writeOpfsEntry,
} from "../lib/localDb/opfsVault.ts";

function createFakeLegacyStorage(initial = {}) {
  const data = new Map(Object.entries(initial));

  return {
    get length() {
      return data.size;
    },
    key: (index) => Array.from(data.keys())[index] ?? null,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => {
      data.set(key, String(value));
    },
    removeItem: (key) => {
      data.delete(key);
    },
    clear: () => {
      data.clear();
    },
    snapshot: () => Object.fromEntries(data.entries()),
  };
}

function createFakeOpfsDirectory() {
  const files = new Map();

  return {
    files,
    async getDirectoryHandle() {
      return this;
    },
    async getFileHandle(name, options) {
      if (!files.has(name)) {
        if (!options?.create) {
          throw new Error(`File not found: ${name}`);
        }

        files.set(name, "");
      }

      return {
        async getFile() {
          return {
            async text() {
              return files.get(name) ?? "";
            },
          };
        },
        async createWritable() {
          let buffer = "";

          return {
            async write(chunk) {
              buffer = String(chunk);
            },
            async close() {
              files.set(name, buffer);
            },
          };
        },
      };
    },
    async removeEntry(name) {
      files.delete(name);
    },
    async *values() {
      for (const name of files.keys()) {
        yield { kind: "file", name };
      }
    },
  };
}

function createFakeIdbFactory(initialRecords = []) {
  const stores = new Map();
  const records = new Map(initialRecords.map((rec) => [rec.key, structuredClone(rec)]));
  stores.set(LOCAL_KV_STORE_NAME, records);

  const db = {
    objectStoreNames: {
      contains: (name) => stores.has(name),
    },
    onversionchange: null,
    onclose: null,
    close: () => {},
    createObjectStore: (name) => {
      const storeMap = new Map();
      stores.set(name, storeMap);

      return {
        createIndex: () => {},
      };
    },
    transaction: (storeName) => {
      const targetStore = stores.get(storeName);

      const tx = {
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore: () => ({
          put: (record) => {
            targetStore.set(record.key, structuredClone(record));
          },
          delete: (key) => {
            targetStore.delete(key);
          },
          getAll: () => {
            const req = {
              result: Array.from(targetStore.values()).map((rec) => structuredClone(rec)),
              onsuccess: null,
              onerror: null,
            };

            queueMicrotask(() => {
              req.onsuccess?.();
              tx.oncomplete?.();
            });

            return req;
          },
        }),
      };

      queueMicrotask(() => {
        tx.oncomplete?.();
      });

      return tx;
    },
  };

  return {
    records,
    factory: {
      open: () => {
        const req = {
          result: db,
          onupgradeneeded: null,
          onsuccess: null,
          onerror: null,
          onblocked: null,
        };

        queueMicrotask(() => {
          if (initialRecords.length === 0) {
            req.onupgradeneeded?.();
          }

          req.onsuccess?.();
        });

        return req;
      },
    },
  };
}

describe("OPFS Vault and Unified IndexedDB KV Engine", () => {
  beforeEach(() => {
    resetKvMemoryForTesting();
  });

  it("writes, reads, enumerates, and coalesces concurrent OPFS operations cleanly", async () => {
    const dir = createFakeOpfsDirectory();
    const longKey = `iot_spatial_layout_${"segment_".repeat(30)}v1`;
    const fileName = encodeOpfsEntryFileName(longKey);

    assert.equal(fileName.endsWith(".json"), true);
    assert.equal(fileName.length <= 165, true);

    const writes = [
      writeOpfsEntry(longKey, '{"step":1}', dir),
      writeOpfsEntry(longKey, '{"step":2}', dir),
      writeOpfsEntry("home-control-auth-vault-v1", '{"users":[1]}', dir),
    ];

    const results = await Promise.all(writes);
    assert.deepEqual(results, [true, true, true]);
    assert.equal(await readOpfsEntry(longKey, dir), '{"step":2}');

    const allEntries = await readAllOpfsEntries(dir);
    assert.equal(allEntries.length, 2);

    await deleteOpfsEntry(longKey, dir);
    assert.equal(await readOpfsEntry(longKey, dir), null);
  });

  it("migrates legacy localStorage keys into IndexedDB + OPFS and evicts bloated copies", async () => {
    const preferencesPayload = JSON.stringify({
      state: { animationsEnabled: false, isDark: true },
      version: 13,
    });

    const legacyStorage = createFakeLegacyStorage({
      "home-control-preferences-v1": preferencesPayload,
      "home-control-auth-vault-v1": JSON.stringify({ users: [{ id: "u1" }] }),
      cached_esp_config: JSON.stringify({ segments: [{ id: "g1" }] }),
      iot_canvas_nodes_groups_v1: JSON.stringify({ "group:A": { x: 10, y: 20 } }),
      dashboard_font_family: "vazirmatn",
      unrelated_third_party_key: "keep-untouched",
    });

    const fakeIdb = createFakeIdbFactory();
    const fakeOpfs = createFakeOpfsDirectory();

    const notifications = [];
    const unsubscribe = subscribeKvHydration((summary) => notifications.push(summary));

    const summary = await hydrateLocalStorageVault({
      indexedDbFactory: fakeIdb.factory,
      opfsDirectory: fakeOpfs,
      legacyStorage,
    });

    unsubscribe();

    assert.equal(LOCAL_KV_DB_NAME, "home-control-storage");
    assert.equal(LOCAL_KV_DB_VERSION, 1);
    assert.equal(LOCAL_KV_STORE_NAME, "kv_entries");
    assert.equal(isKvVaultHydrated(), true);
    assert.equal(summary.indexedDbSupported, true);
    assert.equal(summary.opfsSupported, true);
    assert.equal(summary.migratedFromLocalStorageCount, 5);
    assert.equal(notifications.length, 1);

    // Tracked entries are now in memory, IndexedDB, and OPFS (for heavy/durable keys).
    assert.equal(readKvSync("home-control-preferences-v1", legacyStorage), preferencesPayload);
    assert.equal(readKvSync("dashboard_font_family", legacyStorage), "vazirmatn");
    assert.equal(fakeIdb.records.has("cached_esp_config"), true);
    assert.equal(fakeIdb.records.get("home-control-auth-vault-v1")?.category, "durable");
    assert.equal(
      await readOpfsEntry("home-control-auth-vault-v1", fakeOpfs),
      JSON.stringify({ users: [{ id: "u1" }] }),
    );

    // Heavy/migrated keys are evicted from localStorage, while unrelated keys remain intact
    // and the 1-byte motion-boot flag stays synced for pre-paint bootstrap.
    const remainingLegacy = legacyStorage.snapshot();
    assert.equal(remainingLegacy["home-control-preferences-v1"], undefined);
    assert.equal(remainingLegacy.cached_esp_config, undefined);
    assert.equal(remainingLegacy.dashboard_font_family, undefined);
    assert.equal(remainingLegacy.unrelated_third_party_key, "keep-untouched");
    assert.equal(remainingLegacy[MOTION_BOOT_FLAG_KEY], "0");
  });

  it("recovers entries from OPFS when IndexedDB is cold and removes motion-boot on reset", async () => {
    const legacyStorage = createFakeLegacyStorage();
    const fakeIdb = createFakeIdbFactory();
    const fakeOpfs = createFakeOpfsDirectory();

    await writeOpfsEntry(
      "iot_workflows_studio_v1",
      JSON.stringify({ workflows: [{ id: "wf-1" }], activeWorkflowId: "wf-1" }),
      fakeOpfs,
    );

    const summary = await hydrateLocalStorageVault({
      indexedDbFactory: fakeIdb.factory,
      opfsDirectory: fakeOpfs,
      legacyStorage,
    });

    assert.equal(summary.recoveredFromOpfsCount, 1);
    assert.equal(
      fakeIdb.records.get("iot_workflows_studio_v1")?.value,
      JSON.stringify({ workflows: [{ id: "wf-1" }], activeWorkflowId: "wf-1" }),
    );
    assert.equal(
      await readKvAsync("iot_workflows_studio_v1", {
        indexedDbFactory: fakeIdb.factory,
        opfsDirectory: fakeOpfs,
        legacyStorage,
      }),
      JSON.stringify({ workflows: [{ id: "wf-1" }], activeWorkflowId: "wf-1" }),
    );

    await writeKvSync(
      "home-control-preferences-v1",
      JSON.stringify({ state: { animationsEnabled: true } }),
      {
        indexedDbFactory: fakeIdb.factory,
        opfsDirectory: fakeOpfs,
        legacyStorage,
      },
    );
    assert.equal(legacyStorage.getItem(MOTION_BOOT_FLAG_KEY), "1");

    await removeKv("home-control-preferences-v1", {
      indexedDbFactory: fakeIdb.factory,
      opfsDirectory: fakeOpfs,
      legacyStorage,
    });
    assert.equal(readKvSync("home-control-preferences-v1", legacyStorage), null);
    assert.equal(legacyStorage.getItem(MOTION_BOOT_FLAG_KEY), null);
  });

  it("falls back safely to legacy localStorage when both IndexedDB and OPFS are unavailable", async () => {
    const legacyStorage = createFakeLegacyStorage();

    const wrote = await writeKvSync("mqtt_broker_url", "wss://broker.example.com/mqtt", {
      indexedDbFactory: null,
      opfsDirectory: null,
      legacyStorage,
    });

    assert.equal(wrote, true);
    assert.equal(legacyStorage.getItem("mqtt_broker_url"), "wss://broker.example.com/mqtt");
    assert.equal(isTrackedLocalKvKey("mqtt_broker_url"), true);
    assert.equal(isTrackedLocalKvKey("iot_spatial_layout_segments_v1"), true);
    assert.equal(isTrackedLocalKvKey("random_other_key"), false);
    assert.equal(resolveKvStorage(legacyStorage), legacyStorage);
  });
});
