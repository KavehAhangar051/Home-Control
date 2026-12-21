import { readdir } from "node:fs/promises";
import path from "node:path";

const roots = ["app", "components", "features", "lib"];
const sourceExtensions = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);
const collisions = [];

async function visit(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return;
    throw error;
  }

  const modulesByStem = new Map();
  for (const entry of entries) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await visit(absolutePath);
      continue;
    }
    if (!entry.isFile()) continue;
    const extension = path.extname(entry.name);
    if (!sourceExtensions.has(extension)) continue;
    const stem = absolutePath.slice(0, -extension.length);
    const siblings = modulesByStem.get(stem) ?? [];
    siblings.push(absolutePath);
    modulesByStem.set(stem, siblings);
  }

  for (const files of modulesByStem.values()) {
    if (files.length > 1) collisions.push(files);
  }
}

for (const root of roots) await visit(root);

if (collisions.length) {
  for (const files of collisions) {
    console.error("Ambiguous module basename; keep one canonical source file:");
    for (const file of files) console.error(`  - ${file}`);
  }
  process.exitCode = 1;
} else {
  console.info("Module resolution check passed: no duplicate source basenames.");
}
