#!/usr/bin/env node
import { spawnSync } from "node:child_process";
const roots = ["app/", "components/", "features/", "lib/"];
const extensions = new Set([".ts", ".tsx", ".js", ".jsx", ".json", ".css"]);
function run(command, args, options = {}) {
  const r = spawnSync(command, args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, ...options });
  if (r.error) throw r.error;
  if (r.status !== 0) { process.stderr.write(r.stderr || ""); process.exit(r.status ?? 1); }
  return r.stdout;
}
const gitFiles = (args) => run("git", args).split("\0").filter(Boolean);
const base = process.env.FORMAT_BASE_SHA, head = process.env.GITHUB_SHA;
let changed;
if (base && head) {
  if (!/^[0-9a-f]{40}$/i.test(base) || !/^[0-9a-f]{40}$/i.test(head)) {
    console.error("Invalid FORMAT_BASE_SHA or GITHUB_SHA; refusing to skip formatting verification.");
    process.exit(1);
  }
  const hasCommit = (sha) => {
    const result = spawnSync("git", ["cat-file", "-e", `${sha}^{commit}`], {
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
    });
    return result.status === 0;
  };

  if (!hasCommit(base)) {
    console.log(`Fetching missing format baseline ${base} from origin (shallow checkout).`);
    run("git", ["fetch", "--no-tags", "--depth=1", "origin", base]);
  }
  if (!hasCommit(base)) {
    console.error(`Format baseline ${base} is unavailable after fetch; refusing to skip verification.`);
    process.exit(1);
  }
  if (!hasCommit(head)) {
    console.error(`Checked-out head ${head} is unavailable; refusing to skip verification.`);
    process.exit(1);
  }

  changed = gitFiles(["diff", "--diff-filter=ACMRT", "--name-only", "-z", base, head, "--", "app", "components", "features", "lib"]);
} else {
  changed = [
    ...gitFiles(["diff", "--diff-filter=ACMRT", "--name-only", "-z", "HEAD", "--", ...roots]),
    ...gitFiles(["ls-files", "--others", "--exclude-standard", "-z", "--", ...roots]),
  ];
}
const files = [...new Set(changed)].filter((file) => {
  if (!roots.some((root) => file.startsWith(root))) return false;
  const dot = file.lastIndexOf(".");
  return dot >= 0 && extensions.has(file.slice(dot));
});
if (!files.length) { console.log("Biome format check: no changed source files to verify."); process.exit(0); }
console.log(`Biome format check: verifying ${files.length} changed source file(s).`);
const result = spawnSync("bunx", ["biome", "ci", "--formatter-enabled=true", "--linter-enabled=false", "--assist-enabled=false", ...files], {
  stdio: "inherit", shell: process.platform === "win32",
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
