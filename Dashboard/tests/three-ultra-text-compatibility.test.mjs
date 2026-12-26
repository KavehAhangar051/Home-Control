import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const packageJson = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
);
const lockSource = await readFile(new URL("../bun.lock", import.meta.url), "utf8");
const lock = JSON.parse(lockSource.replace(/,\s*([}\]])/g, "$1"));

test("Three.js runtime and declarations use one r188 type graph supported by Ultra Text", () => {
  const expectedRange = "^0.188.0";

  assert.equal(packageJson.dependencies.three, expectedRange);
  assert.equal(packageJson.dependencies["@types/three"], expectedRange);
  assert.equal(packageJson.dependencies["ultra-text"], "1.7.0");

  assert.deepEqual(Object.keys(lock.workspaces), [""]);
  assert.equal(lock.packages["home-control-dashboard"], undefined);
  assert.equal(lock.workspaces[""].dependencies.three, expectedRange);
  assert.equal(lock.workspaces[""].dependencies["@types/three"], expectedRange);
  assert.equal(lock.workspaces[""].dependencies["ultra-text"], "1.7.0");

  assert.equal(lock.packages.three[0], "three@0.188.0");
  assert.equal(lock.packages["@types/three"][0], "@types/three@0.188.0");
  assert.equal(
    lock.packages["@types/three"][2].dependencies["@dimforge/rapier3d-compat"],
    "~0.21.0",
  );
  assert.equal(
    lock.packages["@dimforge/rapier3d-compat"][0],
    "@dimforge/rapier3d-compat@0.21.0",
  );
  assert.equal(lock.packages["ultra-text"][0], "ultra-text@1.7.0");
  assert.equal(lock.packages["ultra-text"][2].peerDependencies.three, ">=0.187.0");

  assert.equal(Object.values(lock.packages).filter(([id]) => id === "three@0.188.0").length, 1);
  assert.equal(
    Object.values(lock.packages).filter(([id]) => id === "@types/three@0.188.0").length,
    1,
  );
});
