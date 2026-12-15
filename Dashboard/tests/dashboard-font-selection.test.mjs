import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { useIoTStore } from "../features/iot/hooks/useIoTStore.ts";
import { usePreferencesStore } from "../features/iot/hooks/usePreferencesStore.ts";
import { STORAGE_KEYS } from "../lib/contracts/storageContracts.ts";
import { resetKvMemoryForTesting } from "../lib/localDb/indexedKv.ts";

const workspaceRoot = path.resolve(new URL("..", import.meta.url).pathname);
const readSource = (file) => fs.readFileSync(path.join(workspaceRoot, file), "utf8");

function installBrowserGlobals() {
  const storage = new Map();
  const cssVars = new Map();
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  const listeners = [];

  const localStorage = {
    get length() {
      return storage.size;
    },
    key: (index) => [...storage.keys()][index] ?? null,
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
    clear: () => storage.clear(),
  };

  resetKvMemoryForTesting();
  globalThis.window = {
    localStorage,
    addEventListener: (type) => listeners.push(type),
    removeEventListener() {},
    // Keep the idle KV write pending so it matches a selection that has not
    // reached durable storage yet (the race that used to revert the font).
    requestIdleCallback: () => 1,
    cancelIdleCallback() {},
  };
  globalThis.document = {
    documentElement: {
      dataset: {},
      style: {
        setProperty: (name, value) => cssVars.set(name, value),
        getPropertyValue: (name) => cssVars.get(name) ?? "",
      },
    },
    addEventListener() {},
    removeEventListener() {},
  };

  return {
    storage,
    cssVars,
    cleanup() {
      globalThis.window = previousWindow;
      globalThis.document = previousDocument;
      resetKvMemoryForTesting();
      useIoTStore.setState({ selectedFont: "dana" });
      usePreferencesStore.setState({ selectedFont: "dana" });
    },
  };
}

describe("dashboard font selection", () => {
  afterEach(() => {
    useIoTStore.setState({ selectedFont: "dana" });
    usePreferencesStore.setState({ selectedFont: "dana" });
  });

  it("keeps a freshly selected font instead of reverting to the not-yet-flushed legacy KV entry", async () => {
    const browser = installBrowserGlobals();

    try {
      // Simulate the previous font that is still the only value in the legacy
      // `dashboard_font_family` key; the new selection is written lazily.
      browser.storage.set(STORAGE_KEYS.DASHBOARD_FONT, "dana");
      resetKvMemoryForTesting();

      useIoTStore.getState().setSelectedFont("kalameh");

      assert.equal(useIoTStore.getState().selectedFont, "kalameh");
      assert.equal(usePreferencesStore.getState().selectedFont, "kalameh");
      assert.equal(globalThis.document.documentElement.dataset.font, "kalameh");
      assert.match(
        globalThis.document.documentElement.style.getPropertyValue("--selected-font"),
        /Dashboard Kalameh/,
      );
      assert.equal(
        JSON.parse(browser.storage.get(STORAGE_KEYS.PREFERENCES_MIRROR)).state.selectedFont,
        "kalameh",
        "the preferences snapshot stores the new font synchronously",
      );

      // A later hydration keeps the newer snapshot selection, never the stale legacy key.
      await usePreferencesStore.persist.rehydrate();
      assert.equal(usePreferencesStore.getState().selectedFont, "kalameh");
      assert.equal(useIoTStore.getState().selectedFont, "kalameh");
    } finally {
      browser.cleanup();
    }
  });

  it("never re-reads the legacy font key to overwrite the live selection", () => {
    const source = readSource("features/iot/components/DashboardStyles.tsx");

    assert.doesNotMatch(
      source,
      /getStoredDashboardFont/,
      "DashboardStyles must not revert selectedFont from stale storage",
    );
    assert.doesNotMatch(source, /setSelectedFont\(/);
    assert.match(source, /applyDashboardFontToDocument\(selectedFont\)/);
  });

  it("migrates a legacy `dashboard_font_family` value into snapshots that predate the preferences field", () => {
    const browser = installBrowserGlobals();

    try {
      browser.storage.set(STORAGE_KEYS.DASHBOARD_FONT, "vazir");
      resetKvMemoryForTesting();

      const { migrate } = usePreferencesStore.persist.getOptions();
      const migrated = migrate({ headerTitle: "قدیمی" }, 3);

      assert.equal(migrated.selectedFont, "vazir");
      assert.equal(migrated.headerTitle, "قدیمی");
      assert.equal(migrate({ selectedFont: "shabnam" }, 3).selectedFont, "shabnam");
      assert.equal(migrate({ selectedFont: "not-a-font" }, 3).selectedFont, "dana");

      browser.storage.delete(STORAGE_KEYS.DASHBOARD_FONT);
      resetKvMemoryForTesting();
      assert.equal(migrate({}, 3).selectedFont, "dana");
    } finally {
      browser.cleanup();
    }
  });
});
