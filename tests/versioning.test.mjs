import assert from "node:assert/strict";
import { test } from "node:test";
import { compareSemVer, parseSemVer } from "../lib/versioning/semver.ts";
import { normalizeLegacyDashboardVersion } from "../features/settings/components/ota-section/otaReleaseService.ts";

test("SemVer ordering follows numeric components and prerelease precedence", () => {
  assert.equal(compareSemVer("1.10.0", "1.9.9"), 1);
  assert.equal(compareSemVer("2.0.0", "10.0.0"), -1);
  assert.equal(compareSemVer("1.0.0-rc.2", "1.0.0"), -1);
  assert.equal(compareSemVer("1.0.0+build.1", "1.0.0+build.2"), 0);
  assert.equal(parseSemVer("01.0.0"), null);
});
test("legacy labels normalize to the migration baseline", () => {
  assert.equal(normalizeLegacyDashboardVersion("ota-792-1"), "1.0.792");
  assert.equal(normalizeLegacyDashboardVersion("1.0.792.1"), "1.0.792");
  assert.equal(normalizeLegacyDashboardVersion("1.0.792"), "1.0.792");
  assert.equal(normalizeLegacyDashboardVersion("unknown"), null);
});
