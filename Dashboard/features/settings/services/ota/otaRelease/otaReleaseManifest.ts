/**
 * @file features/settings/services/ota/otaRelease/otaReleaseManifest.ts
 * @description Fetches, verifies and validates the compressed per-file delta
 * manifest embedded in an OTA release.
 */

import { isJsonNumber, isJsonObject, isJsonString } from "@/lib/json";
import { DELTA_ASSET_RE, HEX_BYTES, SHA256_HEX_RE } from "./otaReleaseConstants";
import type { OtaDeltaFile, OtaDeltaManifest, OtaRelease } from "./otaReleaseTypes";

/**
 * Fetch and validate the per-file OTA manifest. GitHub's release-asset SHA-256
 * authenticates the manifest; Capacitor Updater verifies each final file hash.
 */
export async function fetchLatestOtaManifest(
  release: OtaRelease,
): Promise<OtaDeltaManifest | null> {
  if (!release.manifestBase64 || !release.manifestSha256) return null;

  let compressedBytes: Uint8Array;

  try {
    const binary = atob(release.manifestBase64);
    const len = binary.length;
    compressedBytes = new Uint8Array(len);

    for (let i = 0; i < len; i += 1) {
      compressedBytes[i] = binary.charCodeAt(i);
    }
  } catch {
    throw new Error("رمزگذاری فهرست فایل‌های افزایشی معتبر نیست.");
  }

  // SAFETY: compressedBytes is a fresh Uint8Array from atob; slicing its exact view creates an owned ArrayBuffer.
  const compressedBuffer = compressedBytes.buffer.slice(
    compressedBytes.byteOffset,
    compressedBytes.byteOffset + compressedBytes.byteLength,
  ) as ArrayBuffer;

  const digest = await crypto.subtle.digest("SHA-256", compressedBuffer);
  const digestBytes = new Uint8Array(digest);
  let actualHash = "";

  for (let i = 0; i < digestBytes.length; i += 1) {
    actualHash += HEX_BYTES[digestBytes[i]!]!;
  }

  if (actualHash !== release.manifestSha256) {
    throw new Error("هش SHA-256 فهرست فایل‌های افزایشی معتبر نیست.");
  }

  if (typeof DecompressionStream === "undefined") {
    throw new Error("این نسخه WebView از بازکردن فهرست فشرده پشتیبانی نمی‌کند.");
  }

  const decompressed = new Blob([compressedBuffer])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));

  const raw = await new Response(decompressed).text();

  if (raw.length > 1_000_000) {
    throw new Error("حجم فهرست فایل‌های افزایشی از حد مجاز بیشتر است.");
  }

  let payload: unknown;

  try {
    payload = JSON.parse(raw);
  } catch {
    throw new Error("ساختار فهرست فایل‌های افزایشی معتبر نیست.");
  }

  if (
    !isJsonObject(payload) ||
    payload["schemaVersion"] !== 1 ||
    payload["version"] !== release.version ||
    !Array.isArray(payload["files"]) ||
    payload["files"].length === 0 ||
    payload["files"].length > 900
  ) {
    throw new Error("نسخه یا ساختار فهرست فایل‌های افزایشی با انتشار مطابقت ندارد.");
  }

  const expectedPrefix = `/KavehAhangar051/Home-Control-Dashboard/releases/download/dashboard-v${release.version}/`;

  const seenTargets = new Set<string>();
  const files: OtaDeltaFile[] = [];
  let hasIndex = false;
  let hasNextStatic = false;

  for (const entry of payload["files"]) {
    if (
      !isJsonObject(entry) ||
      !isJsonString(entry["file_name"]) ||
      !isJsonString(entry["file_hash"]) ||
      !isJsonString(entry["asset_sha256"]) ||
      !isJsonString(entry["download_url"]) ||
      !isJsonNumber(entry["download_size"]) ||
      !Number.isSafeInteger(entry["download_size"]) ||
      entry["download_size"] < 0 ||
      !SHA256_HEX_RE.test(entry["file_hash"]) ||
      !SHA256_HEX_RE.test(entry["asset_sha256"])
    ) {
      throw new Error("یکی از ورودی‌های فهرست فایل‌های افزایشی نامعتبر است.");
    }

    const isBrotli = entry["file_name"].endsWith(".br");
    const targetName = isBrotli ? entry["file_name"].slice(0, -3) : entry["file_name"];
    const pathParts = targetName.split("/");

    if (
      !targetName ||
      targetName.startsWith("/") ||
      targetName.includes("\\") ||
      pathParts.some((part) => !part || part === "." || part === ".." || part.startsWith("."))
    ) {
      throw new Error("مسیر یکی از فایل‌های افزایشی ناامن است.");
    }

    if (seenTargets.has(targetName)) {
      throw new Error("فهرست فایل‌های افزایشی دارای مسیر تکراری است.");
    }

    seenTargets.add(targetName);

    const url = new URL(entry["download_url"]);
    const assetName = url.pathname.slice(expectedPrefix.length);

    if (
      url.protocol !== "https:" ||
      url.hostname !== "github.com" ||
      !url.pathname.startsWith(expectedPrefix) ||
      !DELTA_ASSET_RE.test(assetName)
    ) {
      throw new Error("آدرس یکی از فایل‌های افزایشی به انتشار رسمی این نسخه تعلق ندارد.");
    }

    hasIndex ||= targetName === "index.html";
    hasNextStatic ||= targetName.startsWith("_next/static/");

    files.push({
      file_name: entry["file_name"],
      file_hash: entry["file_hash"].toLowerCase(),
      asset_sha256: entry["asset_sha256"].toLowerCase(),
      download_url: url.href,
      download_size: entry["download_size"],
    });
  }

  if (!hasIndex || !hasNextStatic) {
    throw new Error("فهرست افزایشی فاقد فایل‌های اصلی داشبورد است.");
  }

  return { schemaVersion: 1, version: release.version, files };
}
