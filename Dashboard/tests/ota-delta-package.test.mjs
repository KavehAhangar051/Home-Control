import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { test } from "node:test";
import { createOtaDeltaPackage } from "../scripts/package-ota-delta.mjs";

test("creates a Brotli manifest with raw-file SHA-256 hashes and official release URLs", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "home-control-ota-delta-"));
  const outputDir = path.join(root, "out");
  const assetsDir = path.join(root, "assets");
  const manifestPath = path.join(root, "home-control-ota-manifest.json");

  try {
    await mkdir(path.join(outputDir, "_next", "static", "chunks"), { recursive: true });
    const index = Buffer.from("<!doctype html><html><body>Home Control</body></html>");
    const script = Buffer.from(("const stableMessage = 'Home Control dashboard bundle';\n").repeat(3000));
    await writeFile(path.join(outputDir, "index.html"), index);
    await writeFile(path.join(outputDir, "_next", "static", "chunks", "app.js"), script);

    const result = await createOtaDeltaPackage({
      outputDir,
      assetsDir,
      manifestPath,
      tag: "dashboard-v1.4.0",
      repository: "KavehAhangar051/Home-Control-Dashboard",
    });
    const manifestBytes = await readFile(manifestPath);
    const compressedManifest = await readFile(manifestPath + ".gz");
    assert.deepEqual(gunzipSync(compressedManifest), manifestBytes);
    assert.ok(compressedManifest.byteLength < manifestBytes.byteLength);
    const manifest = JSON.parse(manifestBytes.toString("utf8"));
    const scriptEntry = manifest.files.find((entry) => entry.file_name.endsWith("app.js.br"));
    const assetName = new URL(scriptEntry.download_url).pathname.split("/").pop();
    const compressed = await readFile(path.join(assetsDir, assetName));

    assert.equal(result.enabled, true);
    assert.equal(manifest.version, "1.4.0");
    assert.equal(scriptEntry.file_hash, createHash("sha256").update(script).digest("hex"));
    assert.equal(scriptEntry.asset_sha256, createHash("sha256").update(compressed).digest("hex"));
    assert.equal(scriptEntry.download_size, compressed.byteLength);
    assert.deepEqual(brotliDecompressSync(compressed), script);
    assert.match(scriptEntry.download_url, /releases\/download\/dashboard-v1\.4\.0\/home-control-delta-[a-f0-9]{64}\.br$/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("changes the immutable delta asset name when a file payload changes", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "home-control-ota-content-addressed-"));
  const outputDir = path.join(root, "out");
  const assetsDir = path.join(root, "assets");
  const manifestPath = path.join(root, "home-control-ota-manifest.json");
  const scriptPath = path.join(outputDir, "_next", "static", "app.js");

  try {
    await mkdir(path.dirname(scriptPath), { recursive: true });
    await writeFile(path.join(outputDir, "index.html"), "index");
    await writeFile(scriptPath, Buffer.from(("const revision = 'first';\\n").repeat(2000)));

    const options = {
      outputDir,
      assetsDir,
      manifestPath,
      tag: "dashboard-v1.4.0",
      repository: "KavehAhangar051/Home-Control-Dashboard",
    };

    await createOtaDeltaPackage(options);
    const firstManifest = JSON.parse((await readFile(manifestPath)).toString("utf8"));
    const firstEntry = firstManifest.files.find((entry) => entry.file_name.startsWith("_next/static/app.js"));
    const firstAssetName = new URL(firstEntry.download_url).pathname.split("/").pop();

    await writeFile(scriptPath, Buffer.from(("const revision = 'second';\\n").repeat(2000)));
    await createOtaDeltaPackage(options);
    const secondManifest = JSON.parse((await readFile(manifestPath)).toString("utf8"));
    const secondEntry = secondManifest.files.find((entry) => entry.file_name.startsWith("_next/static/app.js"));
    const secondAssetName = new URL(secondEntry.download_url).pathname.split("/").pop();
    const secondAsset = await readFile(path.join(assetsDir, secondAssetName));

    assert.notEqual(secondAssetName, firstAssetName);
    assert.equal(secondEntry.asset_sha256, createHash("sha256").update(secondAsset).digest("hex"));
    assert.equal(secondEntry.download_size, secondAsset.byteLength);
    assert.deepEqual(brotliDecompressSync(secondAsset), await readFile(scriptPath));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects invalid release tags and repository names", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "home-control-ota-invalid-"));
  const outputDir = path.join(root, "out");
  const assetsDir = path.join(root, "assets");
  const manifestPath = path.join(root, "manifest.json");

  try {
    await mkdir(path.join(outputDir, "_next", "static"), { recursive: true });
    await writeFile(path.join(outputDir, "index.html"), "index");
    await writeFile(path.join(outputDir, "_next", "static", "app.js"), "bundle");
    await assert.rejects(
      createOtaDeltaPackage({
        outputDir,
        assetsDir,
        manifestPath,
        tag: "native-v1.4.0",
        repository: "KavehAhangar051/Home-Control-Dashboard",
      }),
      /dashboard-v SemVer/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
