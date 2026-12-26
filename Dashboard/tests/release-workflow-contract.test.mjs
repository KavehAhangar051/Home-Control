import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const ota = read("../.github/workflows/ota-release.yml");
const dashboardRecovery = read("../.github/workflows/publish-ota-draft.yml");
const nativeRecovery = read("../.github/workflows/recover-native-release.yml");
const pages = read("../.github/workflows/deploy-pages.yml");
const oxlintWorkflow = read("../.github/workflows/oxlint-compatibility.yml");
const codeqlWorkflow = read("../.github/workflows/codeql.yml");
const knipWorkflow = read("../.github/workflows/knip-audit.yml");
const versionPolicyWorkflow = read("../.github/workflows/version-policy.yml");
const agents = read("../AGENTS.md");
const design = read("../DESIGN.md");
const androidPreparation = read("../scripts/prepare-android.mjs");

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

test("Pages cleanup stays bounded and never retires the current run", () => {
  assert.match(pages, /deployments\?environment=github-pages&per_page=20/);
  assert.doesNotMatch(pages, /gh api --paginate[^\n]*deployments/);
  assert.match(pages, /target_url.*\/actions\/runs\/\$\{RUN_ID\}/);
  assert.ok(pages.indexOf("name: Setup Pages") > pages.indexOf("name: Upload artifact"));
  assert.match(pages, /name: Install dependencies[\s\S]*?run: bun ci/);
  assert.match(pages, /name: Build static site[\s\S]*?run: bun run build/);
  assert.match(pages, /deploy:[\s\S]*?needs: \[build\]/);
  assert.match(pages, /deploy:[\s\S]*?name: Setup Pages[\s\S]*?name: Retire superseded in-progress Pages deployments/);
  assert.match(pages, /permissions:\n  contents: read\n/);
  assert.match(pages, /deploy:\n[\s\S]*?permissions:\n      contents: read\n      pages: write\n      deployments: write\n      id-token: write/);
  assert.doesNotMatch(pages.slice(0, pages.indexOf("jobs:")), /pages: write|deployments: write|id-token: write/);
  assert.match(oxlintWorkflow, /branches: \["chore\/restore-anti-slop-plugin"\]/);
  assert.match(codeqlWorkflow, /schedule:[\s\S]*?workflow_dispatch:/);
  assert.doesNotMatch(codeqlWorkflow, /workflow_run:|push:|pull_request:/);
  assert.match(knipWorkflow, /workflow_dispatch:/);
  assert.doesNotMatch(knipWorkflow, /workflow_run:|push:|pull_request:/);
  assert.doesNotMatch(versionPolicyWorkflow, /bun ci|Test SemVer and legacy OTA migration/);
});

test("Native recovery checks the triggering run before searching historical runs", () => {
  assert.match(nativeRecovery, /TRIGGER_RUN_ID: \$\{\{ github\.event\.workflow_run\.id \|\| '' \}\}/);
  assert.match(nativeRecovery, /actions\/runs\/\$TRIGGER_RUN_ID\/artifacts\?name=Home-Control-Dashboard-APK/);
  const directLookup = nativeRecovery.indexOf("actions/runs/$TRIGGER_RUN_ID/artifacts");
  const historicalLookup = nativeRecovery.indexOf("gh run list --workflow .github/workflows/ota-release.yml");
  assert.ok(directLookup >= 0 && historicalLookup > directLookup);
  assert.match(nativeRecovery, /gh run list --workflow .github\/workflows\/ota-release\.yml --branch "\$CANDIDATE_TAG" --status completed --limit 30/);
});

test("AI release policy and Android design both require a persistent signing identity", () => {
  assert.match(agents, /Release completion contract for AI agents/);
  assert.match(agents, /published GitHub Releases/);
  assert.match(design, /single persistent release keystore/);
  assert.doesNotMatch(design, /fresh CI signing key/);
});


test("Native ABI downloads are complete standalone APKs, not Gradle split packages", () => {
  assert.match(androidPreparation, /providers\.gradleProperty\('homeControlAbi'\)\.orNull/);
  assert.match(androidPreparation, /abiFilters\.addAll\(homeControlSelectedAbis\)/);
  assert.match(androidPreparation, /enable false/);
  assert.match(ota, /Build standalone Android APKs and AAB/);
  assert.match(ota, /-PhomeControlAbi="\$ABI" assembleRelease/);
  assert.match(ota, /manifest print "\$APK"/);
  assert.match(ota, /split-package metadata is forbidden/);
});
