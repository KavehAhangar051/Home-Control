import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const targets = [
  "README.md", "AGENTS.md", "CONTRIBUTING.md", "VERSIONING.md", "SECURITY.md",
  "DESIGN.md", "ARCHITECTURE.md", "NATIVE-APP-ROADMAP.md", "CHANGELOG.md",
  "docs/architecture/INDEX.md", "docs/architecture/OVERVIEW.md",
  "docs/native/RELEASE-OPERATIONS.md", "docs/security/THREAT-MODEL.md",
];
const failures = [];
for (const relativeFile of targets) {
  const absoluteFile = resolve(root, relativeFile);
  if (!existsSync(absoluteFile) || !statSync(absoluteFile).isFile()) {
    failures.push(`Missing documentation source: ${relativeFile}`);
    continue;
  }
  const source = readFileSync(absoluteFile, "utf8");
  const links = /!?\[[^\]]*\]\((<[^>]+>|[^)]+)\)/g;
  for (const match of source.matchAll(links)) {
    const raw = match[1].trim().replace(/^<|>$/g, "");
    const destination = raw.split(/\s+["']/)[0];
    if (!destination || destination.startsWith("#") || /^[a-z][a-z\d+.-]*:/i.test(destination) || destination.startsWith("//")) continue;
    let pathname;
    try { pathname = decodeURIComponent(destination.split(/[?#]/, 1)[0]); }
    catch { failures.push(`${relativeFile}: malformed URL encoding in ${destination}`); continue; }
    if (!pathname) continue;
    const candidate = pathname.startsWith("/") ? resolve(root, `.${pathname}`) : resolve(dirname(absoluteFile), pathname);
    if (!existsSync(candidate)) failures.push(`${relativeFile}: broken relative link: ${pathname}`);
    else if (statSync(candidate).isDirectory() && !existsSync(resolve(candidate, "README.md")) && !existsSync(resolve(candidate, "index.md")) && !existsSync(resolve(candidate, "INDEX.md"))) failures.push(`${relativeFile}: directory link has no README/index: ${pathname}`);
  }
}
const read = (file) => readFileSync(resolve(root, file), "utf8");
const packageJson = JSON.parse(read("package.json"));
const versions = JSON.parse(read("version.json"));
if (packageJson.version !== versions.dashboard) failures.push("package.json.version must equal version.json.dashboard");
if (!read("AGENTS.md").includes("Release completion contract for AI agents")) failures.push("AGENTS.md is missing the AI Release completion contract");
if (!read("CONTRIBUTING.md").includes("Work directly on `main`")) failures.push("CONTRIBUTING.md must describe the main-only workflow");
if (!read("DESIGN.md").includes("single persistent release keystore")) failures.push("DESIGN.md signing guidance conflicts with persistent signing policy");
if (!read("README.md").includes("published GitHub Releases")) failures.push("README.md must distinguish published Releases from tags/drafts");
if (!read(".github/workflows/ota-release.yml").includes("Home-Control-OTA-Bundle")) failures.push("OTA workflow must retain a verified recovery artifact");
if (!read(".github/workflows/publish-ota-draft.yml").includes("gh attestation verify")) failures.push("Dashboard recovery must verify package provenance");
if (!read(".github/workflows/recover-native-release.yml").includes("startsWith(github.event.workflow_run.head_branch, 'native-v')")) failures.push("Native recovery must cover completed native tag runs");
if (!read("docs/native/RELEASE-OPERATIONS.md").includes("published GitHub Releases")) failures.push("Native runbook must explain the updater publication boundary");
if (failures.length) { for (const failure of failures) console.error(`✗ ${failure}`); process.exitCode = 1; }
else console.log(`Documentation contract and relative links verified across ${targets.length} canonical documents.`);
