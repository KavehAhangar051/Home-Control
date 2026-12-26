import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";

const available = (bin) => spawnSync(bin, ["--version"], { stdio: "ignore" }).status === 0;
const fire = process.env.FIRE_BIN || ["firec", "fire"].find(available);
if (!fire || !available(fire) || !available("z3")) {
  console.info("[fire] firec/fire and z3 are required for optional Wasm; using the TypeScript mirror.");
  process.exit(process.argv.includes("--strict") ? 1 : 0);
}
const run = (args) => {
  const result = spawnSync(fire, args, { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
};
const files = readdirSync("fire").filter((name) => name.endsWith(".fire")).sort();
if (!files.length) throw new Error("No Fire source files found");
for (const file of files) {
  const source = `fire/${file}`;
  const name = file.slice(0, -5);
  run(["check", source]);
  if (process.argv.includes("--check")) continue;
  mkdirSync("lib/fire-wasm", { recursive: true });
  run(["wasm", source, "--ts", "-o", `lib/fire-wasm/${name}.wasm`]);
  if (!existsSync(`lib/fire-wasm/${name}.mjs`) || !existsSync(`lib/fire-wasm/${name}.d.ts`)) {
    throw new Error(`Fire did not produce the expected module and declaration for ${name}`);
  }
  mkdirSync("public/wasm", { recursive: true });
  copyFileSync(`lib/fire-wasm/${name}.mjs`, `public/wasm/${name}.mjs`);
  console.info(`[fire] Published ${name} wrapper to public/wasm.`);
}
