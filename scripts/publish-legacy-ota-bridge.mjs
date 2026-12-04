import { createHash } from "node:crypto";

const API = "https://api.github.com";
const REPOSITORY = "KavehAhangar051/Home-Control-Dashboard";
const SOURCE_TAG = "dashboard-v1.0.793";
const COMPATIBILITY_TAG = "ota-793-1";
const ASSET_NAME = "home-control-ota.zip";
const TOKEN = process.env.CHILD_REPOS_TOKEN;

if (!TOKEN) throw new Error("CHILD_REPOS_TOKEN is required.");

const headers = {
  Accept: "application/vnd.github+json",
  Authorization: "Bearer " + TOKEN,
  "X-GitHub-Api-Version": "2022-11-28",
};

async function api(path, options = {}, allowNotFound = false) {
  const response = await fetch(API + "/repos/" + REPOSITORY + path, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) },
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (response.status === 404 && allowNotFound) return null;
  if (!response.ok) {
    const detail = typeof data === "object" && data?.message ? data.message : text;
    throw new Error("GitHub API " + response.status + " " + (options.method || "GET") + " " + path + ": " + detail);
  }
  return data;
}

async function resolveCommit(tagName) {
  const ref = await api("/git/ref/tags/" + encodeURIComponent(tagName));
  let object = ref.object;
  while (object?.type === "tag") {
    object = (await api("/git/tags/" + object.sha)).object;
  }
  if (object?.type !== "commit" || typeof object.sha !== "string") {
    throw new Error("Tag " + tagName + " does not resolve to a commit.");
  }
  return object.sha;
}

async function main() {
  const sourceRelease = await api("/releases/tags/" + encodeURIComponent(SOURCE_TAG), {}, true);
  if (!sourceRelease || sourceRelease.draft || sourceRelease.prerelease) {
    console.info("[ota-compat] SemVer source release is not published; bridge skipped.");
    return;
  }

  const sourceAsset = (sourceRelease.assets || []).find((asset) => asset.name === ASSET_NAME);
  const sourceDigest = sourceAsset?.digest;
  if (
    !sourceAsset ||
    typeof sourceAsset.browser_download_url !== "string" ||
    typeof sourceDigest !== "string" ||
    !/^sha256:[a-f0-9]{64}$/i.test(sourceDigest) ||
    !Number.isSafeInteger(sourceAsset.size) ||
    sourceAsset.size <= 0
  ) {
    throw new Error("The SemVer source release is missing a valid OTA ZIP or SHA-256 digest.");
  }

  const sourceCommit = await resolveCommit(SOURCE_TAG);
  let compatibilityRelease = await api(
    "/releases/tags/" + encodeURIComponent(COMPATIBILITY_TAG),
    {},
    true,
  );

  if (!compatibilityRelease) {
    const existingTag = await api(
      "/git/ref/tags/" + encodeURIComponent(COMPATIBILITY_TAG),
      {},
      true,
    );

    if (existingTag) {
      let object = existingTag.object;
      while (object?.type === "tag") object = (await api("/git/tags/" + object.sha)).object;
      if (object?.type !== "commit" || object.sha !== sourceCommit) {
        throw new Error("Existing compatibility tag points to another commit; refusing to move it.");
      }
    } else {
      try {
        await api("/git/refs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ref: "refs/tags/" + COMPATIBILITY_TAG, sha: sourceCommit }),
        });
      } catch (error) {
        const racedTag = await api(
          "/git/ref/tags/" + encodeURIComponent(COMPATIBILITY_TAG),
          {},
          true,
        );
        let object = racedTag?.object;
        while (object?.type === "tag") object = (await api("/git/tags/" + object.sha)).object;
        if (object?.type !== "commit" || object.sha !== sourceCommit) throw error;
      }
    }

    try {
      compatibilityRelease = await api("/releases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
        tag_name: COMPATIBILITY_TAG,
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
    } catch (error) {
      compatibilityRelease = await api(
        "/releases/tags/" + encodeURIComponent(COMPATIBILITY_TAG),
        {},
        true,
      );
      if (!compatibilityRelease) throw error;
    }
  }

  if (compatibilityRelease.draft || compatibilityRelease.prerelease) {
    throw new Error("The legacy OTA compatibility release is not publicly available.");
  }

  const existingAsset = (compatibilityRelease.assets || []).find((asset) => asset.name === ASSET_NAME);
  if (existingAsset) {
    if (existingAsset.digest !== sourceDigest || existingAsset.size !== sourceAsset.size) {
      throw new Error("Compatibility asset differs from the immutable SemVer source.");
    }
    console.info("[ota-compat] Verified existing alias:", COMPATIBILITY_TAG);
    return;
  }

  const download = await fetch(sourceAsset.browser_download_url, {
    redirect: "follow",
    signal: AbortSignal.timeout(120_000),
  });
  if (!download.ok) throw new Error("Could not download the published SemVer OTA asset.");

  const bytes = new Uint8Array(await download.arrayBuffer());
  const digest = "sha256:" + createHash("sha256").update(bytes).digest("hex");
  if (bytes.byteLength !== sourceAsset.size || digest !== sourceDigest) {
    throw new Error("Downloaded OTA ZIP does not match source size and SHA-256 digest.");
  }

  const uploadUrl = compatibilityRelease.upload_url?.replace(/\{\?name,label\}$/, "");
  if (!uploadUrl) throw new Error("GitHub did not return a release-asset upload URL.");

  const upload = await fetch(uploadUrl + "?name=" + encodeURIComponent(ASSET_NAME), {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/zip" },
    body: bytes,
    signal: AbortSignal.timeout(120_000),
  });
  const uploadText = await upload.text();
  let uploaded;
  try {
    uploaded = uploadText ? JSON.parse(uploadText) : null;
  } catch {
    uploaded = uploadText;
  }
  if (!upload.ok) {
    const racedRelease = await api(
      "/releases/tags/" + encodeURIComponent(COMPATIBILITY_TAG),
      {},
      true,
    );
    const racedAsset = (racedRelease?.assets || []).find((asset) => asset.name === ASSET_NAME);
    if (racedAsset?.digest === sourceDigest && racedAsset.size === sourceAsset.size) {
      console.info("[ota-compat] Another run uploaded the verified alias asset:", COMPATIBILITY_TAG);
      return;
    }
    const detail = typeof uploaded === "object" && uploaded?.message ? uploaded.message : uploadText;
    throw new Error("Compatibility asset upload failed: HTTP " + upload.status + " " + detail);
  }
  if (uploaded.digest !== sourceDigest || uploaded.size !== sourceAsset.size) {
    throw new Error("Uploaded compatibility asset digest or size differs from the SemVer source.");
  }

  const publishedRelease = await api(
    "/releases/tags/" + encodeURIComponent(COMPATIBILITY_TAG),
  );
  const publishedAsset = (publishedRelease.assets || []).find((asset) => asset.name === ASSET_NAME);
  if (
    publishedRelease.draft ||
    publishedRelease.prerelease ||
    publishedAsset?.digest !== sourceDigest ||
    publishedAsset?.size !== sourceAsset.size
  ) {
    throw new Error("Final GitHub release verification failed for the legacy OTA compatibility alias.");
  }

  console.info("[ota-compat] Published", COMPATIBILITY_TAG, "with verified digest", sourceDigest);
}

main().catch((error) => {
  console.error("[ota-compat] Failed:", error);
  process.exitCode = 1;
});
