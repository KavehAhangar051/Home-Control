import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createRetryablePreloader } from "../features/dashboard/components/layout/preloadWorkspaceSection.ts";

describe("Workspace section chunk preloader", () => {
  it("reuses a successful preload and evicts a rejected preload for retry", async () => {
    let attempts = 0;
    const preloader = createRetryablePreloader(async () => {
      attempts += 1;

      if (attempts === 1) {
        throw new Error("temporary chunk network failure");
      }

      return "workspace-module";
    });

    await assert.rejects(preloader(), /temporary chunk network failure/);
    assert.equal(await preloader(), "workspace-module");
    assert.equal(await preloader(), "workspace-module");
    assert.equal(attempts, 2);
  });

  it("shares the same promise while a preload is still in flight", async () => {
    let resolveLoad;
    let attempts = 0;
    const preloader = createRetryablePreloader(
      () =>
        new Promise((resolve) => {
          attempts += 1;
          resolveLoad = resolve;
        }),
    );

    const first = preloader();
    const second = preloader();

    assert.equal(first, second);
    assert.equal(attempts, 1);

    resolveLoad("workspace-module");
    assert.equal(await first, "workspace-module");
    assert.equal(await preloader(), "workspace-module");
    assert.equal(attempts, 1);
  });
});
