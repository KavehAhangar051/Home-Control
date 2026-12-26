import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const bridgeUrl = new URL(
  "../features/settings/components/ota-section/capacitorUpdaterBridge.ts",
  import.meta.url,
);
const sectionUrl = new URL(
  "../features/settings/components/ota-section/OtaSection.tsx",
  import.meta.url,
);

test("Capacitor updater proxy accessor is synchronous", async () => {
  const source = await readFile(bridgeUrl, "utf8");

  assert.match(source, /export function getCapacitorUpdater\(\)/);
  assert.doesNotMatch(source, /export async function getCapacitorUpdater\s*\(/);
  assert.doesNotMatch(source, /Promise\.(?:resolve|all|race)\s*\(\s*CapacitorUpdater/);
});

test("OTA UI never awaits or timeout-wraps the Capacitor plugin proxy", async () => {
  const source = await readFile(sectionUrl, "utf8");

  assert.doesNotMatch(source, /await\s+getCapacitorUpdater\s*\(/);
  assert.doesNotMatch(source, /withTimeout\s*\(\s*getCapacitorUpdater\s*\(/);
  assert.doesNotMatch(source, /Promise\.(?:resolve|all|race)\s*\([^)]*getCapacitorUpdater\s*\(/s);
  assert.match(source, /const CapacitorUpdater = getCapacitorUpdater\(\)/);
});
