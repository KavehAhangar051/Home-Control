import { spawnSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const outputDirectory = resolve("public/wasm");
const outputFile = resolve(outputDirectory, "sensor_stats.wasm");
const sourceFile = resolve("assemblyscript/sensor-stats.ts");
mkdirSync(outputDirectory, { recursive: true });

const build = spawnSync(
  process.execPath,
  [
    fileURLToPath(import.meta.resolve("assemblyscript/bin/asc.js")),
    sourceFile,
    "--outFile",
    outputFile,
    "--runtime",
    "stub",
    "--optimizeLevel",
    "3",
    "--shrinkLevel",
    "2",
    "--noAssert",
  ],
  { stdio: "inherit" },
);

if (build.status !== 0) {
  throw new Error("AssemblyScript sensor statistics compilation failed.");
}

console.info(`[assemblyscript-wasm] Built ${outputFile} (${statSync(outputFile).size} bytes)`);
