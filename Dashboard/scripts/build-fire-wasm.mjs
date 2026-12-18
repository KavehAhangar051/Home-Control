import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";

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
run(["check", "fire/render_bounds.fire"]);
if (!process.argv.includes("--check")) {
  mkdirSync("lib/fire-wasm", { recursive: true });
  run(["wasm", "fire/render_bounds.fire", "--ts", "-o", "lib/fire-wasm/render_bounds.wasm"]);
  if (!existsSync("lib/fire-wasm/render_bounds.mjs") || !existsSync("lib/fire-wasm/render_bounds.d.ts")) {
    throw new Error("Fire did not produce the expected module and declaration files");
  }
  mkdirSync("public/wasm", { recursive: true });
  copyFileSync("lib/fire-wasm/render_bounds.mjs", "public/wasm/render_bounds.mjs");
  console.info("[fire] Published optional embedded Wasm wrapper to public/wasm.");
}
