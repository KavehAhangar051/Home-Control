import assert from "node:assert/strict";
import { test } from "node:test";
import { createRetryablePreloader } from "../features/dashboard/components/layout/preloadWorkspaceSection.ts";

test("retryable preloader shares an in-flight load and caches success", async () => {
  let resolveLoad;
  let loadCount = 0;

  const preload = createRetryablePreloader(() => {
    loadCount += 1;

    return new Promise((resolve) => {
      resolveLoad = resolve;
    });
  });

  const first = preload();
  const second = preload();

  assert.strictEqual(second, first);
  assert.equal(loadCount, 1);

  resolveLoad("ready");

  assert.equal(await first, "ready");
  assert.strictEqual(preload(), first);
  assert.equal(loadCount, 1);
});

test("retryable preloader clears a rejected request and allows retry", async () => {
  let attempts = 0;

  const preload = createRetryablePreloader(() => {
    attempts += 1;

    if (attempts === 1) {
      return Promise.reject(new Error("temporary chunk failure"));
    }

    return Promise.resolve("loaded");
  });

  await assert.rejects(preload(), /temporary chunk failure/);

  assert.equal(await preload(), "loaded");
  assert.equal(attempts, 2);
});
