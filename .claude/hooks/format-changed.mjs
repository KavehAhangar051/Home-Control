#!/usr/bin/env node
/**
 * PostToolUse (Edit|Write) hook: format edited Dashboard source files with the
 * repository-pinned Biome CLI so diffs stay clean without a separate pass.
 *
 * Best-effort: missing dependencies or unsupported paths exit silently so the
 * hook never blocks an edit or produces transcript noise.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");
const DASHBOARD = path.join(ROOT, "Dashboard");
const ALLOWED_ROOTS = ["app", "components", "features", "lib"].map((name) =>
  path.join(DASHBOARD, name) + path.sep,
);
const ALLOWED_EXT = new Set([".ts", ".tsx", ".js", ".jsx", ".json", ".css"]);

let payload = "";
try {
  payload = await new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data));
  });
  const input = JSON.parse(payload);
  const filePath = input?.tool_input?.file_path;

  if (typeof filePath !== "string" || !filePath) process.exit(0);

  const absolute = path.resolve(filePath);

  if (!ALLOWED_ROOTS.some((prefix) => absolute.startsWith(prefix))) process.exit(0);
  if (!ALLOWED_EXT.has(path.extname(absolute))) process.exit(0);

  const localBiome = path.join(DASHBOARD, "node_modules/.bin/biome");
  const rootBiome = path.join(ROOT, "node_modules/.bin/biome");
  const biome = existsSync(localBiome) ? localBiome : existsSync(rootBiome) ? rootBiome : null;

  if (!biome) process.exit(0);

  const relative = path.relative(DASHBOARD, absolute);
  const result = spawnSync(biome, ["format", "--write", relative], {
    cwd: DASHBOARD,
    encoding: "utf8",
    timeout: 20_000,
  });

  if (result.status !== 0 && result.stderr) {
    process.stderr.write(result.stderr);
  }
} catch {
  // Never break the harness on malformed stdin or formatter failure.
}
