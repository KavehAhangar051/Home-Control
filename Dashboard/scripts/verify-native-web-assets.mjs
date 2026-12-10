#!/usr/bin/env node
/**
 * Pre-flight check for the exact regression that inflates the Android APK's
 * `assets/public/_next/static/chunks` share: a web export built without
 * `CAPACITOR_BUILD=true` still contains `.br`/`.gz` sidecars from
 * `scripts/compress-export.mjs`, and Capacitor copies every one of them into the
 * APK as another asset.
 *
 * Measured on the real export: 216 chunks (7.65 MB) vs 658 files (12.02 MB) once
 * sidecars are present. Android stores them uncompressed (APK >= 24 keeps assets
 * uncompressed for mmap), so they add ~4.4 MB of pure duplication to every ABI
 * APK. This script fails the build instead of shipping that.
 *
 * Usage:
 *   node scripts/verify-native-web-assets.mjs            # default: out/
 *   node scripts/verify-native-web-assets.mjs <dir>
 *   node scripts/verify-native-web-assets.mjs android/app/src/main/assets/public
 */
import { readdir, stat } from "node:fs/promises";
import path from "node:path";

const COMPRESSED_SIDECAR = /\.(?:br|gz)$/i;

/**
 * Sidecars the renderer/agent never serves from a Capacitor bundle: the native
 * WebView loads `index.html` from disk and has no content negotiation.
 */
export async function findCompressedSidecars(directory) {
  const found = [];
  let files = 0;
  let bytes = 0;

  async function walk(current) {
    const entries = await readdir(current, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);

      if (entry.isDirectory()) {
        await walk(fullPath);

        continue;
      }

      if (!entry.isFile()) continue;

      const info = await stat(fullPath);

      files += 1;
      bytes += info.size;

      if (COMPRESSED_SIDECAR.test(entry.name)) {
        found.push({ path: path.relative(directory, fullPath), bytes: info.size });
      }
    }
  }

  await walk(directory);

  return { files, bytes, sidecars: found };
}

/** Map files must never be copied into a shipped bundle either. */
export async function findSourceMaps(directory) {
  const found = [];

  async function walk(current) {
    const entries = await readdir(current, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);

      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith(".map")) {
        found.push(path.relative(directory, fullPath));
      }
    }
  }

  await walk(directory);

  return found;
}

function megabytes(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function main(argv) {
  const target = path.resolve(argv[0] ?? "out");
  const info = await stat(target).catch(() => null);

  if (!info?.isDirectory()) {
    console.error(`[verify-native-web-assets] Missing web export at ${target}.`);

    process.exitCode = 1;

    return;
  }

  const { files, bytes, sidecars } = await findCompressedSidecars(target);
  const sourceMaps = await findSourceMaps(target);
  const sidecarBytes = sidecars.reduce((total, entry) => total + entry.bytes, 0);

  console.info(
    `[verify-native-web-assets] ${target}: ${files} files, ${megabytes(bytes)}` +
      (sidecars.length > 0
        ? `, ${sidecars.length} compressed sidecars (${megabytes(sidecarBytes)})`
        : ""),
  );

  const problems = [];

  if (sidecars.length > 0) {
    problems.push(
      `${sidecars.length} .br/.gz sidecars would be copied into the APK (+${megabytes(
        sidecarBytes,
      )} of duplication); build the native bundle with CAPACITOR_BUILD=true so compress-export.mjs skips them. ` +
        `First offenders: ${sidecars
          .slice(0, 3)
          .map((entry) => entry.path)
          .join(", ")}`,
    );
  }

  if (sourceMaps.length > 0) {
    problems.push(
      `${sourceMaps.length} source map(s) found in the native bundle (e.g. ${sourceMaps[0]}); disable productionBrowserSourceMaps for Capacitor builds.`,
    );
  }

  for (const problem of problems)
    console.error(`::error file=${path.relative(process.cwd(), target)}::${problem}`);

  if (problems.length > 0) process.exitCode = 1;
}

const isEntrypoint =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === new URL(import.meta.url).pathname;

if (isEntrypoint) {
  main(process.argv.slice(2)).catch((error) => {
    console.error("[verify-native-web-assets]", error.message);
    process.exitCode = 1;
  });
}
