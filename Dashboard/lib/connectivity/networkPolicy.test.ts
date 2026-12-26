import test from "node:test";
import assert from "node:assert/strict";
import {
  getPlatformBehaviorGuide,
  resolveConnectivitySnapshot,
  shouldAutoProbeWorker,
} from "./networkPolicy";

test("first-time desktop user online without Worker sees calm local_device mode (not offline warning)", () => {
  const snap = resolveConnectivitySnapshot({
    isOnline: true,
    hasWorkerUrl: false,
    isMobile: false,
    isLocalOnly: true,
  });

  assert.equal(snap.mode, "local_device");
  assert.equal(snap.platform, "desktop");
  assert.equal(snap.isWarningTone, false);
  assert.equal(snap.canControlLocally, true);
  assert.equal(snap.recommendedAction, "configure_worker");
});

test("mobile offline with Worker URL enters global_offline_fallback and keeps local control", () => {
  const snap = resolveConnectivitySnapshot({
    isOnline: false,
    hasWorkerUrl: true,
    isMobile: true,
    isLocalOnly: false,
  });

  assert.equal(snap.mode, "global_offline_fallback");
  assert.equal(snap.platform, "mobile");
  assert.equal(snap.isWarningTone, true);
  assert.equal(snap.canControlLocally, true);
  assert.equal(snap.canSyncGlobally, false);
});

test("when internet returns while in local-only mode with Worker URL, suggests non-destructive sync", () => {
  const snap = resolveConnectivitySnapshot({
    isOnline: true,
    hasWorkerUrl: true,
    isMobile: true,
    isLocalOnly: true,
  });

  assert.equal(snap.mode, "global_reconnected_ready");
  assert.equal(snap.recommendedAction, "sync_global");
  assert.equal(snap.canSyncGlobally, true);
  assert.equal(snap.isWarningTone, false);
});

test("connected online with Worker URL and not local-only resolves to global_online", () => {
  const snap = resolveConnectivitySnapshot({
    isOnline: true,
    hasWorkerUrl: true,
    isMobile: false,
    isLocalOnly: false,
    workerReachable: true,
  });

  assert.equal(snap.mode, "global_online");
  assert.equal(snap.recommendedAction, "none");
  assert.equal(snap.canSyncGlobally, true);
});

test("shouldAutoProbeWorker never interrupts an authenticated local-only session", () => {
  assert.equal(
    shouldAutoProbeWorker({
      isOnline: true,
      hasWorkerUrl: true,
      isLocalOnly: true,
      isAuthenticated: true,
    }),
    false,
  );
  assert.equal(
    shouldAutoProbeWorker({
      isOnline: true,
      hasWorkerUrl: true,
      isLocalOnly: true,
      isAuthenticated: false,
    }),
    true,
  );
  assert.equal(
    shouldAutoProbeWorker({
      isOnline: false,
      hasWorkerUrl: true,
      isLocalOnly: false,
      isAuthenticated: false,
    }),
    false,
  );
});

test("platform behavior guide covers both mobile and desktop clearly", () => {
  const guide = getPlatformBehaviorGuide();
  assert.equal(guide.length, 2);
  assert.deepEqual(
    guide.map((r) => r.platform),
    ["mobile", "desktop"],
  );
});
