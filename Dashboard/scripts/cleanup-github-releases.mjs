import { createHash } from "node:crypto";
const API = "https://api.github.com";
const REPOSITORY = process.env.GITHUB_REPOSITORY || "KavehAhangar051/Home-Control-Dashboard";
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
const KEEP_OTA_RELEASES = 5;
const PAGE_SIZE = 100;
const MAX_RETRIES = 4;

if (!TOKEN) {
  throw new Error("GH_TOKEN or GITHUB_TOKEN is required.");
}

const headers = {
  Accept: "application/vnd.github+json",
  Authorization: "Bearer " + TOKEN,
  "X-GitHub-Api-Version": "2022-11-28",
};

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function request(path, options = {}) {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let response;
    try {
      response = await fetch(API + path, {
        ...options,
        headers: { ...headers, ...options.headers },
        signal: AbortSignal.timeout(20_000),
      });
    } catch (error) {
      if (attempt === MAX_RETRIES) throw error;
      await wait(500 * 2 ** attempt);
      continue;
    }

    if (response.ok || response.status === 404) return response;

    const retryable =
      response.status === 429 ||
      response.status === 500 ||
      response.status === 502 ||
      response.status === 503 ||
      response.status === 504 ||
      (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0");

    if (!retryable || attempt === MAX_RETRIES) {
      const detail = await response.text();
      throw new Error(
        options.method + " " + path + " failed: HTTP " + response.status + " " + detail,
      );
    }

    const retryAfter = Number(response.headers.get("retry-after"));
    const delay = Number.isFinite(retryAfter) && retryAfter > 0
      ? retryAfter * 1000
      : 500 * 2 ** attempt;
    await wait(delay);
  }

  throw new Error("Request retry budget exhausted: " + path);
}

async function listReleases() {
  const releases = [];
  for (let page = 1; ; page += 1) {
    const response = await request(
      "/repos/" + REPOSITORY + "/releases?per_page=" + PAGE_SIZE + "&page=" + page,
      { method: "GET" },
    );
    const batch = await response.json();
    if (!Array.isArray(batch)) throw new Error("GitHub releases response was not an array.");
    releases.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return releases;
}

async function listAutomatedTags() {
  const response = await request(
    "/repos/" + REPOSITORY + "/git/matching-refs/tags/",
    { method: "GET" },
  );
  const refs = await response.json();
  if (!Array.isArray(refs)) throw new Error("GitHub tag refs response was not an array.");
  return refs
    .map((item) => item.ref)
    .filter((ref) => typeof ref === "string" && /^refs\/tags\/(?:ota-|android-build-)/.test(ref));
}

async function runPool(items, concurrency, task) {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      await task(items[index]);
    }
  });
  await Promise.all(workers);
}

async function ensureLegacyOtaCompatibilityRelease() {
  // One-time bridge for installed 1.0.792 clients whose updater only queries ota-* tags.
  const sourceTag = "dashboard-v1.0.793";
  const compatibilityTag = "ota-793-1";
  const releases = await listReleases();
  const sourceRelease = releases.find(
    (release) =>
      release.tag_name === sourceTag &&
      release.draft === false &&
      release.prerelease === false,
  );

  if (!sourceRelease) {
    console.info("[release-retention] SemVer source release is not available; compatibility bridge skipped.");
    return;
  }

  const sourceAsset = sourceRelease.assets.find(
    (asset) => asset.name === "home-control-ota.zip",
  );
  const sourceDigest = sourceAsset?.digest;

  if (
    !sourceAsset ||
    typeof sourceAsset.browser_download_url !== "string" ||
    typeof sourceDigest !== "string" ||
    !/^sha256:[a-f0-9]{64}$/i.test(sourceDigest) ||
    !Number.isSafeInteger(sourceAsset.size) ||
    sourceAsset.size <= 0
  ) {
    throw new Error("The SemVer OTA source release is missing a valid ZIP asset or SHA-256 digest.");
  }

  const existingRelease = releases.find(
    (release) => release.tag_name === compatibilityTag,
  );
  let compatibilityRelease = existingRelease;

  if (!compatibilityRelease) {
    const sourceRefResponse = await request(
      "/repos/" + REPOSITORY + "/git/ref/tags/" + encodeURIComponent(sourceTag),
      { method: "GET" },
    );
    if (!sourceRefResponse.ok) {
      throw new Error("Could not resolve the immutable SemVer source tag for the legacy OTA bridge.");
    }

    const sourceRef = await sourceRefResponse.json();
    let target = sourceRef.object;

    while (target?.type === "tag") {
      const annotatedTagResponse = await request(
        "/repos/" + REPOSITORY + "/git/tags/" + target.sha,
        { method: "GET" },
      );
      if (!annotatedTagResponse.ok) {
        throw new Error("Could not resolve the annotated SemVer source tag.");
      }
      target = (await annotatedTagResponse.json()).object;
    }

    if (target?.type !== "commit" || typeof target.sha !== "string") {
      throw new Error("The SemVer source tag does not resolve to a commit.");
    }

    const existingTagResponse = await request(
      "/repos/" + REPOSITORY + "/git/ref/tags/" + encodeURIComponent(compatibilityTag),
      { method: "GET" },
    );

    if (existingTagResponse.status === 404) {
      await request("/repos/" + REPOSITORY + "/git/refs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ref: "refs/tags/" + compatibilityTag,
          sha: target.sha,
        }),
      });
    } else if (!existingTagResponse.ok) {
      throw new Error("Could not inspect the existing legacy OTA compatibility tag.");
    }

    const createResponse = await request("/repos/" + REPOSITORY + "/releases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tag_name: compatibilityTag,
        name: "Home Control Dashboard 1.0.793 (legacy OTA compatibility)",
        body: [
          "One-time compatibility alias for already-installed Dashboard 1.0.792 clients.",
          "This release contains the exact same home-control-ota.zip bytes and SHA-256 digest as dashboard-v1.0.793.",
          "It is not a separate product release. New clients use SemVer dashboard-v* releases.",
        ].join("\n\n"),
        draft: false,
        prerelease: false,
        make_latest: "false",
      }),
    });
    compatibilityRelease = await createResponse.json();
  }

  if (compatibilityRelease.draft || compatibilityRelease.prerelease) {
    throw new Error("The legacy OTA compatibility release exists but is not publicly available.");
  }

  const existingAsset = (compatibilityRelease.assets || []).find(
    (asset) => asset.name === "home-control-ota.zip",
  );

  if (existingAsset) {
    if (existingAsset.digest !== sourceDigest || existingAsset.size !== sourceAsset.size) {
      throw new Error("The existing legacy OTA compatibility asset differs from the immutable SemVer source.");
    }
    console.info("[release-retention] Verified existing legacy OTA compatibility release:", compatibilityTag);
    return;
  }

  const downloadResponse = await fetch(sourceAsset.browser_download_url, {
    redirect: "follow",
    signal: AbortSignal.timeout(120_000),
  });
  if (!downloadResponse.ok) {
    throw new Error("Could not download the verified SemVer OTA asset for the compatibility bridge.");
  }

  const bytes = new Uint8Array(await downloadResponse.arrayBuffer());
  const downloadedDigest = "sha256:" + createHash("sha256").update(bytes).digest("hex");

  if (bytes.byteLength !== sourceAsset.size || downloadedDigest !== sourceDigest) {
    throw new Error("The downloaded OTA ZIP does not match the source release size and SHA-256 digest.");
  }

  const uploadUrl = compatibilityRelease.upload_url?.replace(/\{\?name,label\}$/, "");
  if (!uploadUrl) {
    throw new Error("GitHub did not return an upload URL for the legacy OTA compatibility release.");
  }

  const uploadResponse = await fetch(
    uploadUrl + "?name=" + encodeURIComponent("home-control-ota.zip"),
    {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/zip" },
      body: bytes,
      signal: AbortSignal.timeout(120_000),
    },
  );

  if (!uploadResponse.ok) {
    throw new Error(
      "Uploading the legacy OTA compatibility asset failed: HTTP " +
        uploadResponse.status +
        " " +
        (await uploadResponse.text()),
    );
  }

  const uploadedAsset = await uploadResponse.json();
  if (uploadedAsset.digest !== sourceDigest || uploadedAsset.size !== sourceAsset.size) {
    throw new Error("GitHub's uploaded compatibility asset does not match the verified SemVer source.");
  }

  console.info(
    "[release-retention] Published legacy OTA compatibility alias:",
    compatibilityTag,
    "with source digest",
    sourceDigest,
  );
}

async function main() {
  await ensureLegacyOtaCompatibilityRelease();
  const [releases, automatedTags] = await Promise.all([listReleases(), listAutomatedTags()]);
  const ota = releases
    .filter((release) =>
      typeof release.tag_name === "string" &&
      release.tag_name.startsWith("ota-") &&
      !release.draft &&
      !release.prerelease
    )
    .sort(
      (left, right) =>
        Date.parse(right.published_at || right.created_at) -
        Date.parse(left.published_at || left.created_at),
    );
  const retainedTags = new Set(ota.slice(0, KEEP_OTA_RELEASES).map((release) => release.tag_name));
  const releaseDeletions = releases.filter((release) => {
    const tag = release.tag_name || "";
    return tag.startsWith("android-build-") || (tag.startsWith("ota-") && !retainedTags.has(tag));
  });
  const tagDeletions = automatedTags.filter((ref) => {
    const tag = ref.slice("refs/tags/".length);
    return tag.startsWith("android-build-") || (tag.startsWith("ota-") && !retainedTags.has(tag));
  });

  console.info("[release-retention] Repository:", REPOSITORY);
  console.info("[release-retention] Releases found:", releases.length);
  console.info("[release-retention] OTA rollback window:", [...retainedTags].join(", ") || "(none)");
  console.info("[release-retention] Obsolete releases:", releaseDeletions.length);
  console.info("[release-retention] Obsolete automated tags:", tagDeletions.length);

  await runPool(releaseDeletions, 4, async (release) => {
    const response = await request(
      "/repos/" + REPOSITORY + "/releases/" + release.id,
      { method: "DELETE" },
    );
    console.info(
      "[release-retention] Release",
      response.status === 404 ? "already absent:" : "deleted:",
      release.tag_name,
    );
  });

  await runPool(tagDeletions, 4, async (ref) => {
    const tagName = ref.slice("refs/tags/".length);
    const response = await request(
      "/repos/" + REPOSITORY + "/git/refs/tags/" + encodeURIComponent(tagName),
      { method: "DELETE" },
    );
    console.info(
      "[release-retention] Tag",
      response.status === 404 ? "already absent:" : "deleted:",
      ref.slice("refs/tags/".length),
    );
  });

  console.info("[release-retention] Cleanup completed.");
}

main().catch((error) => {
  console.error("[release-retention] Cleanup failed:", error);
  process.exitCode = 1;
});
