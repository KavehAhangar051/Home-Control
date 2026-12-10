import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const ota = read("../.github/workflows/ota-release.yml");
const dashboardRecovery = read("../.github/workflows/publish-ota-draft.yml");
const nativeRecovery = read("../.github/workflows/recover-native-release.yml");
const agents = read("../AGENTS.md");
const design = read("../DESIGN.md");

test("Dashboard OTA artifact is checkpointed only after provenance verification and before Release creation", () => {
  const provenance = ota.indexOf("- name: Verify OTA bundle provenance");
  const checkpoint = ota.indexOf("- name: Retain verified OTA bundle for release recovery");
  const release = ota.indexOf("- name: Reuse or create immutable draft Dashboard release");
  assert.ok(provenance >= 0 && checkpoint > provenance && release > checkpoint);
  assert.match(ota.slice(checkpoint, release), /name: Home-Control-OTA-Bundle/);
  assert.match(ota.slice(checkpoint, release), /retention-days: 90/);
});

test("Dashboard recovery can recreate a missing Release from the exact attested original run", () => {
  assert.match(dashboardRecovery, /workflow_run:[\s\S]*types: \[completed\]/);
  assert.match(dashboardRecovery, /conclusion == 'failure'[\s\S]*startsWith\(github\.event\.workflow_run\.head_branch, 'dashboard-v'\)/);
  assert.match(dashboardRecovery, /name: Home-Control-OTA-Bundle/);
  assert.match(dashboardRecovery, /run-id: \$\{\{ github\.event\.workflow_run\.id \|\| inputs\.run_id \}\}/);
  assert.match(dashboardRecovery, /gh attestation verify/);
  assert.match(dashboardRecovery, /--source-ref "refs\/tags\/\$TAG"/);
  assert.match(dashboardRecovery, /gh release create "\$TAG".*--verify-tag --draft/);
  assert.match(dashboardRecovery, /Published OTA asset digest does not match/);
  const verification = dashboardRecovery.indexOf('print("Exact tag, package digest, size and official download URL verified.")');
  const publish = dashboardRecovery.indexOf('gh api --method PATCH');
  assert.ok(verification >= 0 && publish > verification, "Release must be published only after asset verification");
});

test("Native recovery handles failed tag runs and makes missing package artifacts visible", () => {
  const condition = nativeRecovery.match(/jobs:\s*detect:[\s\S]*?\n\s+if: ([^\n]+)/)?.[1] ?? "";
  assert.match(condition, /startsWith\(github\.event\.workflow_run\.head_branch, 'native-v'\)/);
  assert.doesNotMatch(condition, /conclusion == 'success'/);
  assert.match(nativeRecovery, /TRIGGER_TAG: \$\{\{ github\.event\.workflow_run\.head_branch \|\| '' \}\}/);
  assert.match(nativeRecovery, /has no unexpired Home-Control-Dashboard-APK artifact/);
  assert.match(nativeRecovery, /sha256sum --check SHA256SUMS/);
  assert.match(nativeRecovery, /gh attestation verify/);
});

test("AI release policy and Android design both require a persistent signing identity", () => {
  assert.match(agents, /Release completion contract for AI agents/);
  assert.match(agents, /published GitHub Releases/);
  assert.match(design, /single persistent release keystore/);
  assert.doesNotMatch(design, /fresh CI signing key/);
});
