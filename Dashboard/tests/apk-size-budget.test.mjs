import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { deflateRawSync } from "node:zlib";
import {
  classifyEntry,
  findBudgetViolations,
  nativeLibraryLabel,
  readZipEntries,
  summarizeApk,
} from "../scripts/analyze-apk-size.mjs";
import { findCompressedSidecars, findSourceMaps } from "../scripts/verify-native-web-assets.mjs";

/** Writes a real (stored + deflated) zip so the analyzer parses genuine structures. */
function writeZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const raw = entry.data;
    const deflated = entry.store === true ? raw : deflateRawSync(raw);

    const local = Buffer.alloc(30);

    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(entry.store === true ? 0 : 8, 8);
    local.writeUInt32LE(deflated.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);

    const central = Buffer.alloc(46);

    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(entry.store === true ? 0 : 8, 10);
    central.writeUInt32LE(deflated.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);

    locals.push(local, name, deflated);
    centrals.push(central, name);
    offset += local.length + name.length + deflated.length;
  }

  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);

  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...locals, directory, end]);
}

const CHUNK = Buffer.from(`!function(){console.log("${"chunk".repeat(400)}")}`, "utf8");
const VOSK = Buffer.alloc(64 * 1024, 7);

function buildApk() {
  return writeZip([
    { name: "assets/public/_next/static/chunks/a.js", data: CHUNK },
    { name: "assets/public/_next/static/chunks/a.js.br", data: CHUNK, store: true },
    { name: "assets/public/index.html", data: Buffer.from("<html></html>") },
    { name: "assets/public/font.woff2", data: Buffer.from("font"), store: true },
    { name: "lib/arm64-v8a/libvosk.so", data: VOSK, store: true },
    { name: "lib/arm64-v8a/libjnidispatch.so", data: Buffer.from("jna"), store: true },
    { name: "classes.dex", data: Buffer.from("dex") },
    { name: "res/layout.xml", data: Buffer.from("<x/>") },
  ]);
}

describe("APK size analyzer", () => {
  it("reads every central-directory entry of a real zip", () => {
    const entries = readZipEntries(buildApk());

    assert.equal(entries.length, 8);
    assert.deepEqual(entries.map((entry) => entry.name).sort(), [
      "assets/public/_next/static/chunks/a.js",
      "assets/public/_next/static/chunks/a.js.br",
      "assets/public/font.woff2",
      "assets/public/index.html",
      "classes.dex",
      "lib/arm64-v8a/libjnidispatch.so",
      "lib/arm64-v8a/libvosk.so",
      "res/layout.xml",
    ]);
  });

  it("attributes web, native, dex and res bytes to separate buckets", () => {
    const summary = summarizeApk(buildApk());
    const byBucket = Object.fromEntries(summary.buckets.map((bucket) => [bucket.bucket, bucket]));

    // Both the chunk and its .br sidecar land in web-chunks: that duplication is
    // exactly the regression the budget exists to catch.
    assert.equal(byBucket["web-chunks"].count, 2);
    assert.equal(byBucket["native:arm64-v8a"].count, 2);
    assert.equal(byBucket.dex.count, 1);
    assert.equal(byBucket.res.count, 1);
    assert.deepEqual(
      summary.abis.map((abi) => abi.abi),
      ["arm64-v8a"],
    );
    assert.equal(
      summary.buckets.reduce((total, bucket) => total + bucket.stored, 0),
      summary.storedBytes,
    );
    assert.ok(summary.overheadBytes >= 0);
  });

  it("stores native libraries uncompressed, so their share is their on-disk size", () => {
    const summary = summarizeApk(buildApk());
    const arm64 = summary.abis[0];

    assert.equal(arm64.stored, VOSK.length + 3);
  });

  it("names the libraries that dominate the APK", () => {
    assert.equal(nativeLibraryLabel("lib/arm64-v8a/libvosk.so"), "libvosk.so");
    assert.equal(nativeLibraryLabel("lib/x86_64/libjnidispatch.so"), "libjnidispatch.so (JNA)");
    assert.equal(nativeLibraryLabel("lib/arm64-v8a/libother.so"), null);
  });

  it("classifies paths the way an APK lays them out", () => {
    assert.equal(classifyEntry("assets/public/_next/static/chunks/a.js"), "web-chunks");
    assert.equal(classifyEntry("assets/public/_next/static/css/a.css"), "web-next-other");
    assert.equal(classifyEntry("assets/public/icon.png"), "web-public");
    assert.equal(classifyEntry("assets/capacitor.config.json"), "assets-other");
    assert.equal(classifyEntry("lib/armeabi-v7a/libvosk.so"), "native:armeabi-v7a");
    assert.equal(classifyEntry("classes2.dex"), "dex");
    assert.equal(classifyEntry("MATERIALS.txt"), "other");
  });

  it("fails the budget when the web payload grows past its share", () => {
    const summary = summarizeApk(buildApk());
    const webStored = summary.buckets
      .filter((bucket) => bucket.bucket.startsWith("web-"))
      .reduce((total, bucket) => total + bucket.stored, 0);
    const share = (webStored / summary.apkBytes) * 100;

    assert.deepEqual(findBudgetViolations(summary, { maxWebSharePercent: share + 1 }), []);
    assert.equal(findBudgetViolations(summary, { maxWebSharePercent: share - 1 }).length, 1);
    assert.equal(findBudgetViolations(summary, { maxApkBytes: 1024 }).length, 1);
  });

  it("rejects files that are not zips", () => {
    assert.throws(() => readZipEntries(Buffer.from("not an apk at all")), /Not a zip file/);
  });
});

describe("native web asset pre-flight", () => {
  function makeExport(files) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "native-web-assets-"));

    for (const [relativePath, contents] of Object.entries(files)) {
      const target = path.join(root, relativePath);

      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, contents);
    }

    return root;
  }

  it("flags .br/.gz sidecars that Capacitor would copy into the APK", async () => {
    const root = makeExport({
      "index.html": "<html></html>",
      "_next/static/chunks/a.js": "console.log(1)",
      "_next/static/chunks/a.js.br": "brotli-bytes",
      "_next/static/chunks/a.js.gz": "gzip-bytes",
    });
    const result = await findCompressedSidecars(root);

    assert.equal(result.files, 4);
    assert.deepEqual(result.sidecars.map((entry) => entry.path).sort(), [
      path.join("_next/static/chunks/a.js.br"),
      path.join("_next/static/chunks/a.js.gz"),
    ]);
    assert.equal(
      result.sidecars.reduce((total, entry) => total + entry.bytes, 0),
      "brotli-bytes".length + "gzip-bytes".length,
    );
  });

  it("accepts a clean Capacitor export", async () => {
    const root = makeExport({
      "index.html": "<html></html>",
      "_next/static/chunks/a.js": "console.log(1)",
      "_next/static/media/font.woff2": "font",
    });
    const result = await findCompressedSidecars(root);

    assert.equal(result.sidecars.length, 0);
    assert.equal(result.files, 3);
  });

  it("flags source maps in a shipped bundle", async () => {
    const root = makeExport({
      "index.html": "<html></html>",
      "_next/static/chunks/a.js.map": "{}",
    });

    assert.deepEqual(await findSourceMaps(root), [path.join("_next/static/chunks/a.js.map")]);
  });
});
