import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const target = "wasm32-unknown-unknown";
const required = process.env.REQUIRE_CANVAS_WASM === "true";
const outputDirectory = resolve("public/wasm");
const outputFile = resolve(outputDirectory, "canvas_engine.wasm");
const cargoOutput = resolve("rust/canvas-engine/target", target, "release", "canvas_engine.wasm");

mkdirSync(outputDirectory, { recursive: true });

const cargoAvailable = spawnSync("cargo", ["--version"], { stdio: "ignore" }).status === 0;
const targetList = spawnSync("rustup", ["target", "list", "--installed"], { encoding: "utf8" });
const targetAvailable = targetList.status === 0 && targetList.stdout.split(/\s+/).includes(target);

if (!cargoAvailable || !targetAvailable) {
  const reason = !cargoAvailable ? "Cargo is not installed" : `Rust target ${target} is not installed`;
  if (required) throw new Error(`Canvas WASM build is required, but ${reason}.`);
  console.warn(`[canvas-wasm] Skipping optional Rust build: ${reason}. The worker will use its JavaScript engine.`);
  if (!existsSync(outputFile)) {
    throw new Error("Canvas WASM fallback artifact is missing from public/wasm.");
  }
  process.exit(0);
}

const build = spawnSync(
  "cargo",
  ["build", "--manifest-path", "rust/canvas-engine/Cargo.toml", "--target", target, "--release"],
  { stdio: "inherit" },
);

if (build.status !== 0) {
  throw new Error("Rust Canvas Engine compilation failed.");
}

if (!existsSync(cargoOutput)) {
  throw new Error(`Cargo completed without producing ${cargoOutput}.`);
}

copyFileSync(cargoOutput, outputFile);
console.info(`[canvas-wasm] Built ${outputFile} (${statSync(outputFile).size} bytes)`);
