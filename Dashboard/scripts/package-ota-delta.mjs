import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { brotliCompress, constants, gzipSync } from "node:zlib";

const brotliAsync = promisify(brotliCompress);
const TEXT_EXTENSIONS = new Set([
  ".html", ".css", ".js", ".mjs", ".json", ".webmanifest", ".svg", ".txt", ".xml",
]);
const MAX_DELTA_ASSETS = 900;

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function isSafeRelativePath(value) {
  const parts = value.split("/");
  return (
    value.length > 0 &&
    !value.startsWith("/") &&
    !value.includes("\\") &&
    parts.every((part) => part && part !== "." && part !== ".." && !part.startsWith("."))
  );
}

async function collectFiles(root, current = root) {
  const entries = await readdir(current, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const absolutePath = path.join(current, entry.name);

    if (entry.isDirectory()) {
      files.push(...(await collectFiles(root, absolutePath)));
    } else if (entry.isFile()) {
      const relativePath = path.relative(root, absolutePath).split(path.sep).join("/");
      if (!isSafeRelativePath(relativePath)) {
        throw new Error("Unsafe OTA output path: " + relativePath);
      }
      files.push({ absolutePath, relativePath });
    }
  }

  return files.sort((left, right) => left.relativePath.localeCompare(right.relativePath));
}

export async function createOtaDeltaPackage({
  outputDir,
  assetsDir,
  manifestPath,
  tag,
  repository,
}) {
  const tagPattern = new RegExp(
    "^dashboard-v(0|[1-9][0-9]*)[.](0|[1-9][0-9]*)[.](0|[1-9][0-9]*)(-[0-9A-Za-z.-]+)?$",
  );
  const repositoryParts = (repository || "").split("/");
  if (!tagPattern.test(tag || "")) {
    throw new Error("A valid dashboard-v SemVer tag is required to create OTA delta assets.");
  }
  if (
    repositoryParts.length !== 2 ||
    repositoryParts.some((part) => !/^[A-Za-z0-9_.-]+$/.test(part))
  ) {
    throw new Error("GITHUB_REPOSITORY must contain a valid owner/repository pair.");
  }

  const files = await collectFiles(outputDir);
  if (!files.some((file) => file.relativePath === "index.html")) {
    throw new Error("OTA output is missing index.html.");
  }
  if (!files.some((file) => file.relativePath.startsWith("_next/static/"))) {
    throw new Error("OTA output is missing _next/static assets.");
  }

  await rm(assetsDir, { recursive: true, force: true });
  await mkdir(assetsDir, { recursive: true });
  await rm(manifestPath, { force: true });
  await rm(manifestPath + ".gz", { force: true });

  if (files.length > MAX_DELTA_ASSETS) {
    console.warn(
      "[ota-delta] " + files.length + " files exceed the GitHub Release asset safety limit; full ZIP fallback will be used.",
    );
    return { enabled: false, fileCount: files.length, assetCount: 0, originalBytes: 0, downloadBytes: 0 };
  }

  const releaseVersion = tag.slice("dashboard-v".length);
  const releasePrefix =
    "https://github.com/" + repository + "/releases/download/" + encodeURIComponent(tag) + "/";
  const manifestFiles = [];
  let originalBytes = 0;
  let downloadBytes = 0;
  let brotliFiles = 0;

  for (const file of files) {
    const original = await readFile(file.absolutePath);
    originalBytes += original.byteLength;

    const extension = path.extname(file.relativePath).toLowerCase();
    let payload = original;
    let compressed = false;

    if (TEXT_EXTENSIONS.has(extension) && original.byteLength >= 512) {
      const candidate = await brotliAsync(original, {
        params: {
          [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
          [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
          [constants.BROTLI_PARAM_SIZE_HINT]: original.byteLength,
        },
      });

      if (candidate.byteLength < original.byteLength) {
        payload = candidate;
        compressed = true;
        brotliFiles += 1;
      }
    }

    // Bind each immutable release asset to both its destination and exact payload bytes.
    const assetIdentity = Buffer.concat([Buffer.from(file.relativePath + "\0", "utf8"), payload]);
    const assetName =
      "home-control-delta-" + sha256(assetIdentity) + (compressed ? ".br" : ".bin");
    const fileName = file.relativePath + (compressed ? ".br" : "");
    const downloadUrl = releasePrefix + assetName;

    await writeFile(path.join(assetsDir, assetName), payload);
    manifestFiles.push({
      file_name: fileName,
      file_hash: sha256(original),
      asset_sha256: sha256(payload),
      download_url: downloadUrl,
      download_size: payload.byteLength,
    });
    downloadBytes += payload.byteLength;
  }

  const manifest = {
    schemaVersion: 1,
    version: releaseVersion,
    files: manifestFiles,
  };
  const manifestText = JSON.stringify(manifest);
  const manifestBytes = Buffer.from(manifestText + "\n", "utf8");
  const compressedManifest = gzipSync(manifestBytes, { level: 9, mtime: 0 });
  const manifestBase64 = compressedManifest.toString("base64");
  console.log(
    "[ota-delta] Manifest gzip payload: " +
    (compressedManifest.byteLength / 1024).toFixed(1) + " KB (" +
    manifestBase64.length + " Base64 characters).",
  );
  if (manifestBase64.length > 80_000) {
    await rm(assetsDir, { recursive: true, force: true });
    console.warn("[ota-delta] Compressed manifest exceeds the safe GitHub Release body size; full ZIP fallback will be used.");
    return { enabled: false, fileCount: files.length, assetCount: 0, originalBytes, downloadBytes: 0 };
  }
  await writeFile(manifestPath, manifestBytes);
  await writeFile(manifestPath + ".gz", compressedManifest);

  const reduction = originalBytes > 0
    ? (((originalBytes - downloadBytes) / originalBytes) * 100).toFixed(1)
    : "0.0";
  console.log(
    "[ota-delta] Prepared " + manifestFiles.length + " per-file assets; " +
    brotliFiles + " Brotli-compressed. " +
    (originalBytes / 1048576).toFixed(2) + " MB raw -> " +
    (downloadBytes / 1048576).toFixed(2) + " MB maximum delta payload (-" + reduction + "%).",
  );

  return {
    enabled: true,
    fileCount: manifestFiles.length,
    assetCount: manifestFiles.length,
    originalBytes,
    downloadBytes,
    manifestPath,
    assetsDir,
  };
}

const isEntrypoint =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  createOtaDeltaPackage({
    outputDir: path.resolve("out"),
    assetsDir: path.resolve(".ota-delta-assets"),
    manifestPath: path.resolve("home-control-ota-manifest.json"),
    tag: process.env.GITHUB_REF_NAME,
    repository: process.env.GITHUB_REPOSITORY,
  }).catch((error) => {
    console.error("[ota-delta] Packaging failed:", error);
    process.exitCode = 1;
  });
}
