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
 *
 * The pure parsing/summarizing/formatting logic now lives in
 * `scripts/lib/apk-size.mjs` so it can be profiled and, if worthwhile, ported as a
 * standalone pure module without dragging the entry-script I/O into the port.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  classifyEntry,
  findBudgetViolations,
  formatReport,
  nativeLibraryLabel,
  readZipEntries,
  summarizeApk,
  parseMegabytes,
  findEndOfCentralDirectory,
  percent,
  megabytes,
} from "./lib/apk-size.mjs";

// Preserve the previous module surface so existing importers (tests, tooling) keep
// working unchanged.
export {
  classifyEntry,
  findBudgetViolations,
  formatReport,
  nativeLibraryLabel,
  readZipEntries,
  summarizeApk,
  parseMegabytes,
  findEndOfCentralDirectory,
  percent,
  megabytes,
} from "./lib/apk-size.mjs";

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
