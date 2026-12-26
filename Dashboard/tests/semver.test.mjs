import assert from "node:assert/strict";
import { test } from "node:test";
import { compareSemVer, parseSemVer } from "../lib/versioning/semver.ts";

test("parses stable, prerelease, and build metadata versions", () => {
  assert.deepEqual(parseSemVer("1.2.3"), {
    major: "1",
    minor: "2",
    patch: "3",
    prerelease: [],
  });
  assert.deepEqual(parseSemVer("2.0.0-rc.2+build.17"), {
    major: "2",
    minor: "0",
    patch: "0",
    prerelease: ["rc", "2"],
  });
});

test("rejects malformed SemVer strings", () => {
  for (const version of ["1.2", "01.2.3", "1.2.3.4", "1.2.3-01", "v1.2.3"]) {
    assert.equal(parseSemVer(version), null, version);
  }
});

test("compares numeric components rather than strings or bounded integers", () => {
  assert.equal(compareSemVer("1.10.0", "1.9.9"), 1);
  assert.equal(compareSemVer("2.0.0", "10.0.0"), -1);
  assert.equal(compareSemVer("999999999999999999999.0.0", "10.0.0"), 1);
});

test("orders prereleases below stable versions", () => {
  const ordered = [
    "1.0.0-alpha",
    "1.0.0-alpha.1",
    "1.0.0-alpha.beta",
    "1.0.0-beta",
    "1.0.0-beta.2",
    "1.0.0-beta.11",
    "1.0.0-rc.1",
    "1.0.0",
  ];
  for (let index = 0; index < ordered.length - 1; index += 1) {
    assert.equal(compareSemVer(ordered[index], ordered[index + 1]), -1);
  }
});

test("ignores build metadata when comparing precedence", () => {
  assert.equal(compareSemVer("1.2.3+build.1", "1.2.3+build.9"), 0);
});

test("returns null when either comparison value is not SemVer", () => {
  assert.equal(compareSemVer("ota-713-1", "1.0.0"), null);
});
