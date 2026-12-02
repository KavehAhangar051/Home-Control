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

async function main() {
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
