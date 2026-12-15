import { appendFile, readFile } from "node:fs/promises";
import { compareSemVer, parseSemVer } from "../Dashboard/lib/versioning/semver.ts";

const owner = "KavehAhangar051";
const repository = "Home-Control-Dashboard";
const apiBase = `https://api.github.com/repos/${owner}/${repository}`;
const token = process.env.CHILD_REPOS_TOKEN;
const mode = process.argv[2];
const allowDashboardRelease = process.env.ALLOW_DASHBOARD_RELEASE === "true";
const allowNativeRelease = process.env.ALLOW_NATIVE_RELEASE === "true";
const expectedDashboardSha = process.env.EXPECTED_DASHBOARD_SHA;

if (!token) throw new Error("CHILD_REPOS_TOKEN is required for cross-repository release tag creation.");
if (!["--plan", "--create"].includes(mode)) {
  throw new Error("Usage: bun scripts/create-module-release-tags.mjs --plan|--create");
}

const headers = {
  Accept: "application/vnd.github+json",
  Authorization: `Bearer ${token}`,
  "X-GitHub-Api-Version": "2022-11-28",
};

async function github(path, options = {}) {
  const response = await fetch(`${apiBase}${path}`, {
    ...options,
    headers: { ...headers, ...(options.headers ?? {}) },
  });
  const body = await response.text();
  let data;
  try {
    data = body ? JSON.parse(body) : null;
  } catch {
    data = body;
  }
  if (!response.ok) {
    const message = typeof data === "object" && data?.message ? data.message : body;
    throw new Error(`GitHub API ${response.status} ${options.method ?? "GET"} ${path}: ${message}`);
  }
  return data;
}

async function contentAt(path, ref) {
  const result = await github(`/contents/${path}?ref=${encodeURIComponent(ref)}`);
  if (result.encoding !== "base64" || typeof result.content !== "string") {
    throw new Error(`Could not decode ${path} at ${ref} from GitHub Contents API.`);
  }
  return Buffer.from(result.content.replace(/\n/g, ""), "base64").toString("utf8");
}

async function readJsonAt(path, ref) {
  return JSON.parse(await contentAt(path, ref));
}

function maxVersion(tags, prefix) {
  let highest = null;
  for (const item of tags) {
    const name = item.ref.replace("refs/tags/", "");
    if (!name.startsWith(prefix)) continue;
    const version = name.slice(prefix.length);
    if (!parseSemVer(version)) throw new Error(`Published release tag has invalid SemVer: ${name}`);
    if (!highest || compareSemVer(version, highest.version) > 0) highest = { name, version };
  }
  return highest;
}

async function planTrack(track, version, baseline, tags, metadata, childSha) {
  const prefix = `${track}-v`;
  const tagName = `${prefix}${version}`;
  const matching = tags.find((item) => item.ref === `refs/tags/${tagName}`);
  const highest = maxVersion(tags, prefix);

  if (highest && compareSemVer(version, highest.version) < 0) {
    throw new Error(`${track} version ${version} is lower than latest published tag ${highest.name}; refusing release.`);
  }
  if (matching) {
    console.info(`[release] ${tagName} already exists; published tags are immutable.`);
    return null;
  }
  if (compareSemVer(version, baseline) <= 0) {
    console.info(`[release] ${track} ${version} is the migration baseline; no new tag is required.`);
    return null;
  }
  if (highest && compareSemVer(version, highest.version) === 0) {
    throw new Error(`${track} version ${version} has the same SemVer precedence as ${highest.name} but a different tag name.`);
  }

  if (track === "native") {
    if (metadata.androidVersionCode <= metadata.legacyBaseline.androidVersionCode) {
      throw new Error("Native release requires androidVersionCode above the immutable legacy baseline.");
    }
    if (highest) {
      const previous = await readJsonAt("version.json", highest.name);
      if (metadata.androidVersionCode <= previous.androidVersionCode) {
        throw new Error(
          `Native androidVersionCode ${metadata.androidVersionCode} must exceed ${previous.androidVersionCode} from ${highest.name}.`,
        );
      }
    }
  }

  return { track, tagName, version, childSha };
}

function isReleaseOnlyChange(path) {
  return (
    path.startsWith(".github/") ||
    path.startsWith("docs/") ||
    path.startsWith("agents/") ||
    ["AGENTS.md", "VERSIONING.md", "CHANGELOG.md", "README.md", "DESIGN.md", "ARCHITECTURE.md", "CONTRIBUTING.md"].includes(path)
  );
}

async function validateDeployedDashboardSource(deployedSha, currentSha, currentMetadata) {
  if (!/^[0-9a-f]{40}$/i.test(deployedSha || "")) {
    throw new Error("A valid dashboard_deployed_sha is required before creating a Dashboard OTA tag.");
  }

  const [comparison, deployedMetadata, deployedPackage] = await Promise.all([
    github(`/compare/${deployedSha}...${currentSha}`),
    readJsonAt("version.json", deployedSha),
    readJsonAt("package.json", deployedSha),
  ]);

  if (!Array.isArray(comparison.files) || comparison.files.length >= 300) {
    throw new Error("Could not safely verify all changes made since the deployed Dashboard commit.");
  }

  const changedRuntimeFiles = comparison.files
    .map((file) => file.filename)
    .filter((path) => typeof path !== "string" || !isReleaseOnlyChange(path));

  if (changedRuntimeFiles.length > 0) {
    throw new Error(
      "Dashboard runtime files changed after the successful deployment; deploy the latest commit before releasing OTA: " +
        changedRuntimeFiles.slice(0, 10).join(", "),
    );
  }

  if (deployedMetadata.dashboard !== currentMetadata.dashboard ||
      deployedPackage.version !== currentMetadata.dashboard) {
    throw new Error("Dashboard version metadata changed after deployment; refusing to tag an unbuilt version.");
  }

  console.info(`[release] Verified current source differs from deployed commit ${deployedSha} only in release metadata, docs, or workflow files.`);
}

async function writeOutput(values) {
  if (!process.env.GITHUB_OUTPUT) return;
  const lines = Object.entries(values).map(([key, value]) => `${key}=${value}`).join("\n");
  await appendFile(process.env.GITHUB_OUTPUT, `${lines}\n`);
}

async function main() {
  const parentMetadata = JSON.parse(await readFile(new URL("../Dashboard/version.json", import.meta.url), "utf8"));
  const parentPackage = JSON.parse(await readFile(new URL("../Dashboard/package.json", import.meta.url), "utf8"));
  if (parentPackage.version !== parentMetadata.dashboard) {
    throw new Error("Parent Dashboard/package.json version does not match Dashboard/version.json.");
  }

  const branch = await github("/git/ref/heads/main");
  const childSha = branch.object.sha;
  const [childMetadata, childPackage, dashboardTags, nativeTags] = await Promise.all([
    readJsonAt("version.json", childSha),
    readJsonAt("package.json", childSha),
    github("/git/matching-refs/tags/dashboard-v"),
    github("/git/matching-refs/tags/native-v"),
  ]);

  if (JSON.stringify(childMetadata) !== JSON.stringify(parentMetadata)) {
    throw new Error("Dashboard/version.json is not synchronized between Home-Control and Home-Control-Dashboard.");
  }
  if (childPackage.version !== childMetadata.dashboard || childPackage.version !== parentPackage.version) {
    throw new Error("Dashboard/package.json is not synchronized or does not match the canonical Dashboard version.");
  }

  const latestBranch = await github("/git/ref/heads/main");
  if (latestBranch.object.sha !== childSha) {
    throw new Error("Dashboard main advanced during release planning; rerun synchronization before creating tags.");
  }

  if (allowDashboardRelease) {
    await validateDeployedDashboardSource(expectedDashboardSha, childSha, childMetadata);
  }

  const tags = [...dashboardTags, ...nativeTags];
  const pending = [];
  const allowedTracks = [
    ...(allowDashboardRelease ? ["dashboard"] : []),
    ...(allowNativeRelease ? ["native"] : []),
  ];
  for (const track of allowedTracks) {
    const release = await planTrack(
      track,
      childMetadata[track],
      childMetadata.legacyBaseline[track],
      tags,
      childMetadata,
      childSha,
    );
    if (release) pending.push(release);
  }

  console.info(`[release] Synchronized Dashboard child commit: ${childSha}`);
  console.info(pending.length
    ? `[release] Pending tags: ${pending.map((item) => item.tagName).join(", ")}`
    : "[release] No new product versions require tags.");

  if (mode === "--plan") {
    await writeOutput({
      pending: pending.length ? "true" : "false",
      child_sha: childSha,
      tags: pending.map((item) => item.tagName).join(","),
    });
    return;
  }

  const expectedSha = process.env.EXPECTED_CHILD_SHA;
  if (!expectedSha || expectedSha !== childSha) {
    throw new Error("Dashboard main changed after release validation; refusing to tag an unvalidated commit.");
  }

  for (const release of pending) {
    try {
      const created = await github("/git/refs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ref: `refs/tags/${release.tagName}`, sha: childSha }),
      });
      if (created.object?.sha !== childSha) {
        throw new Error(`GitHub created ${release.tagName} at an unexpected commit.`);
      }
      console.info(`[release] Created ${release.tagName} -> ${childSha}`);
    } catch (error) {
      const existing = await github(`/git/ref/tags/${release.tagName}`).catch(() => null);
      if (existing) {
        console.info(`[release] ${release.tagName} was created concurrently; leaving the immutable tag unchanged.`);
        continue;
      }
      throw error;
    }
  }
}

await main();
