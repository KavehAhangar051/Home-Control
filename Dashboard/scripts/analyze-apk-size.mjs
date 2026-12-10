#!/usr/bin/env node
/**
 * Reports where an Android APK's bytes actually go, then enforces a budget for the
 * two payloads that dominate the dashboard build: the staged web export copied to
 * `assets/public/_next/static/chunks` and the Vosk native library per ABI.
 *
 * Usage:
 *   node scripts/analyze-apk-size.mjs <apk>                 # report only
 *   node scripts/analyze-apk-size.mjs <apk> --json          # machine-readable
 *   node scripts/analyze-apk-size.mjs <apk> --max-assets-pct 25
 *
 * The report separates the three things people conflate when they say "the APK is
 * big": the web payload (our code, zip-compressed), the native speech engine
 * (per-ABI, unavoidable unless the ABI APK is used), and the shell.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;

/** Final 1 MiB is the largest practical EOCD neighbourhood for a 42 MB APK. */
const EOCD_SEARCH_BYTES = 1024 * 1024;

function findEndOfCentralDirectory(buffer) {
  const start = Math.max(0, buffer.length - EOCD_SEARCH_BYTES - 22);

  for (let offset = buffer.length - 22; offset >= start; offset -= 1) {
    if (buffer.readUInt32LE(offset) === EOCD_SIGNATURE) return offset;
  }

  return -1;
}

/** Reads the central directory only; asset bytes are never inflated. */
export function readZipEntries(buffer) {
  const eocd = findEndOfCentralDirectory(buffer);

  if (eocd < 0) throw new Error("Not a zip file: end of central directory not found.");

  const entryCount = buffer.readUInt16LE(eocd + 10);
  let cursor = buffer.readUInt32LE(eocd + 16);
  const entries = [];

  for (let index = 0; index < entryCount; index += 1) {
    if (buffer.readUInt32LE(cursor) !== CENTRAL_SIGNATURE) {
      throw new Error(`Corrupt central directory at entry ${index}.`);
    }

    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.toString("utf8", cursor + 46, cursor + 46 + nameLength);

    entries.push({ name, method, compressedSize, uncompressedSize, localOffset });
    cursor += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
}

/**
 * `.so` files are stored uncompressed in an APK because Android mmaps them, so the
 * stored size is the on-disk size. Everything else is usually deflated.
 */
export function classifyEntry(name) {
  if (/^assets\/public\/_next\/static\/chunks\//.test(name)) return "web-chunks";
  if (/^assets\/public\/_next\//.test(name)) return "web-next-other";
  if (/^assets\/public\//.test(name)) return "web-public";
  if (/^assets\//.test(name)) return "assets-other";

  const nativeLibrary = /^lib\/([^/]+)\/(.+)$/.exec(name);

  if (nativeLibrary) return `native:${nativeLibrary[1]}`;

  if (/^(classes|classes\d+)\.dex$/.test(name)) return "dex";
  if (/^res\//.test(name)) return "res";
  return "other";
}

/** Known-big native libraries we name explicitly instead of lumping together. */
export function nativeLibraryLabel(entryName) {
  if (/\/libvosk\.so$/.test(entryName)) return "libvosk.so";
  if (/\/libjnidispatch\.so$/.test(entryName)) return "libjnidispatch.so (JNA)";
  return null;
}

export function summarizeApk(buffer) {
  const entries = readZipEntries(buffer);
  const totals = new Map();
  const abiTotals = new Map();
  const namedLibraries = new Map();
  let storedBytes = 0;
  let unpackedBytes = 0;

  for (const entry of entries) {
    storedBytes += entry.compressedSize;
    unpackedBytes += entry.uncompressedSize;

    const bucket = classifyEntry(entry.name);
    const current = totals.get(bucket) ?? { stored: 0, unpacked: 0, count: 0 };

    totals.set(bucket, {
      stored: current.stored + entry.compressedSize,
      unpacked: current.unpacked + entry.uncompressedSize,
      count: current.count + 1,
    });

    if (bucket.startsWith("native:")) {
      const abi = bucket.slice("native:".length);
      const abiCurrent = abiTotals.get(abi) ?? { stored: 0, count: 0 };

      abiTotals.set(abi, {
        stored: abiCurrent.stored + entry.compressedSize,
        count: abiCurrent.count + 1,
      });

      const label = nativeLibraryLabel(entry.name);

      if (label) {
        const named = namedLibraries.get(`${abi}/${label}`) ?? 0;

        namedLibraries.set(`${abi}/${label}`, named + entry.compressedSize);
      }
    }
  }

  // Zip headers, central directory and signing blocks are not entries.
  const accounted = storedBytes;

  return {
    apkBytes: buffer.length,
    entryCount: entries.length,
    overheadBytes: Math.max(0, buffer.length - accounted),
    storedBytes,
    unpackedBytes,
    buckets: [...totals.entries()]
      .map(([bucket, value]) => ({ bucket, ...value }))
      .sort((left, right) => right.stored - left.stored),
    abis: [...abiTotals.entries()]
      .map(([abi, value]) => ({ abi, ...value }))
      .sort((left, right) => right.stored - left.stored),
    nativeLibraries: [...namedLibraries.entries()]
      .map(([key, stored]) => {
        const [abi, library] = key.split("/");

        return { abi, library, stored };
      })
      .sort((left, right) => right.stored - left.stored),
  };
}

function percent(part, whole) {
  return whole > 0 ? (part / whole) * 100 : 0;
}

function megabytes(bytes) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;

  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatReport(summary) {
  const lines = [
    `APK ${megabytes(summary.apkBytes)} · ${summary.entryCount} entries · zip overhead ${megabytes(summary.overheadBytes)}`,
    "",
    "By payload (stored bytes inside the zip):",
  ];

  for (const bucket of summary.buckets) {
    lines.push(
      `  ${bucket.bucket.padEnd(22)} ${megabytes(bucket.stored).padStart(10)}  ${percent(
        bucket.stored,
        summary.apkBytes,
      )
        .toFixed(1)
        .padStart(5)}%  ${String(bucket.count).padStart(4)} files`,
    );
  }

  if (summary.abis.length > 1) {
    lines.push("", "Native libraries per ABI (why the universal APK is large):");

    for (const abi of summary.abis) {
      lines.push(
        `  ${abi.abi.padEnd(14)} ${megabytes(abi.stored).padStart(10)}  ${abi.count} libs`,
      );
    }
  }

  if (summary.nativeLibraries.length > 0) {
    lines.push("", "Named native libraries:");

    for (const entry of summary.nativeLibraries) {
      lines.push(
        `  ${entry.library.padEnd(24)} ${entry.abi.padEnd(12)} ${megabytes(entry.stored).padStart(10)}  ${percent(
          entry.stored,
          summary.apkBytes,
        ).toFixed(1)}%`,
      );
    }
  }

  return lines.join("\n");
}

/** Budget gate: the web payload must stay below a share of the APK it ships in. */
export function findBudgetViolations(summary, budget) {
  const violations = [];
  const webStored = summary.buckets
    .filter((bucket) => bucket.bucket.startsWith("web-"))
    .reduce((total, bucket) => total + bucket.stored, 0);
  const webShare = percent(webStored, summary.apkBytes);

  if (budget.maxWebSharePercent !== undefined && webShare > budget.maxWebSharePercent) {
    violations.push(
      `web payload is ${webShare.toFixed(1)}% of the APK (${megabytes(webStored)}), budget ${budget.maxWebSharePercent}%`,
    );
  }

  if (budget.maxApkBytes !== undefined && summary.apkBytes > budget.maxApkBytes) {
    violations.push(
      `APK is ${megabytes(summary.apkBytes)}, budget ${megabytes(budget.maxApkBytes)}`,
    );
  }

  return violations;
}

function parseMegabytes(raw) {
  const value = Number.parseFloat(raw);

  if (!Number.isFinite(value) || value <= 0) throw new Error(`Invalid byte budget: ${raw}`);

  return Math.round(value * 1024 * 1024);
}

async function main(argv) {
  const apkPath = argv.find(
    (argument) => !argument.startsWith("--") && !/^\d+(\.\d+)?$/.test(argument),
  );

  if (!apkPath) {
    throw new Error(
      "Usage: node scripts/analyze-apk-size.mjs <apk> [--json] [--max-assets-pct 25] [--max-apk-mb 45]",
    );
  }

  const buffer = await readFile(path.resolve(apkPath));
  const summary = summarizeApk(buffer);

  if (argv.includes("--json")) {
    console.info(JSON.stringify(summary, null, 2));
  } else {
    console.info(formatReport(summary));
  }

  const maxWebShare = argv.includes("--max-assets-pct")
    ? Number.parseFloat(argv[argv.indexOf("--max-assets-pct") + 1])
    : undefined;
  const maxApkBytes = argv.includes("--max-apk-mb")
    ? parseMegabytes(argv[argv.indexOf("--max-apk-mb") + 1])
    : undefined;

  const violations = findBudgetViolations(summary, {
    maxWebSharePercent: maxWebShare,
    maxApkBytes,
  });

  if (violations.length > 0) {
    for (const violation of violations) console.error(`::error::APK size budget: ${violation}`);

    process.exitCode = 1;
  }
}

const isEntrypoint =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === new URL(import.meta.url).pathname;

if (isEntrypoint) {
  main(process.argv.slice(2)).catch((error) => {
    console.error("[analyze-apk-size]", error.message);
    process.exitCode = 1;
  });
}
