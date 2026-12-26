import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const root = new URL("../", import.meta.url);
const readText = (path) => readFile(new URL(path, root), "utf8");
const readJson = async (path) => JSON.parse(await readText(path));

const [manifest, lock, androidInstaller, iosPrepare, otaWorkflow, otaSection] = await Promise.all([
  readJson("package.json"),
  readJson("bun.lock"),
  readText("scripts/install-capacitor-platform.mjs"),
  readText("scripts/prepare-ios.mjs"),
  readText(".github/workflows/ota-release.yml"),
  readText("features/settings/components/ota-section/OtaSection.tsx"),
]);

test("Capacitor 9 runtime and development packages are aligned in package.json and bun.lock", () => {
  const runtime = {
    "@capacitor-community/bluetooth-le": "9.0.0",
    "@capacitor/app": "9.0.3",
    "@capacitor/core": "9.2.1",
    "@capacitor/push-notifications": "9.0.3",
    "@capgo/capacitor-updater": "9.1.9",
  };
  const development = {
    "@capacitor/android": "9.2.1",
    "@capacitor/cli": "9.2.1",
  };

  for (const [name, version] of Object.entries(runtime)) {
    assert.equal(manifest.dependencies[name], version, name + " package.json dependency");
    assert.equal(lock.workspaces[""].dependencies[name], version, name + " Bun workspace lock");
    assert.equal(lock.packages[name][0], name + "@" + version, name + " Bun package lock");
  }

  for (const [name, version] of Object.entries(development)) {
    assert.equal(manifest.devDependencies[name], version, name + " package.json devDependency");
    assert.equal(lock.workspaces[""].devDependencies[name], version, name + " Bun workspace dev lock");
    assert.equal(lock.packages[name][0], name + "@" + version, name + " Bun package lock");
  }

  assert.equal(lock.packages["@capacitor/android"][2].peerDependencies["@capacitor/core"], "^9.2.0");
  assert.equal(lock.packages["@capacitor/app"][2].peerDependencies["@capacitor/core"], ">=9.0.0");
  assert.equal(lock.packages["@capacitor-community/bluetooth-le"][2].peerDependencies["@capacitor/core"], ">=9.0.0");
  assert.equal(lock.packages["@capgo/capacitor-updater"][2].peerDependencies["@capacitor/core"], "^9.0.0");
  assert.equal(lock.packages["@capacitor/cli"][2].dependencies["native-run"], "^2.1.0");
});

test("Android and iOS preparation validate every Capacitor plugin major", () => {
  for (const source of [androidInstaller, iosPrepare]) {
    assert.match(source, /@capacitor-community\/bluetooth-le/);
    assert.match(source, /@capacitor\/push-notifications/);
  }
});

test("Capgo v9 OTA integration uses the supported updaterEvent listener", () => {
  assert.match(otaSection, /addListener\(\s*["']updaterEvent["']/);
  assert.doesNotMatch(otaSection, /addListener\(\s*["'](?:download|appReady|set)["']/);
});

test("Native Android release builds use Node 24 and Android SDK 37", () => {
  const buildAndroid = otaWorkflow.slice(otaWorkflow.indexOf("  build-android:"));
  assert.match(buildAndroid, /node-version:\s*24/);
  assert.match(buildAndroid, /platforms\/android-37\.0/);
  assert.ok(otaWorkflow.includes('"platforms;android-37.0"'));
  assert.match(buildAndroid, /build-tools\/37\.0\.0/);
  assert.ok(otaWorkflow.includes("android-actions/setup-android@v4.0.4"));
  assert.ok(otaWorkflow.includes("cmdline-tools-version: 15859902"));
});
