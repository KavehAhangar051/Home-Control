import assert from "node:assert/strict";
import { test } from "node:test";
import { createDashboardFramePacer, DASHBOARD_FRAME_INTERVAL_MS } from "../lib/dashboardFrames.ts";

function createFrameFixture() {
  const pending = new Map();
  let nextId = 0;
  const frames = createDashboardFramePacer(
    (callback) => {
      pending.set(++nextId, callback);
      return nextId;
    },
    (id) => pending.delete(id),
  );

  return {
    frames,
    pending,
    tick(timestamp) {
      const callbacks = [...pending.values()];
      pending.clear();
      for (const callback of callbacks) callback(timestamp);
    },
  };
}

for (const displayHz of [30, 50, 60, 90, 120, 144, 240]) {
  test(`paces ${displayHz} Hz display callbacks without drift or catch-up draws`, () => {
    const { frames, tick } = createFrameFixture();
    const timestamps = [];
    const interval = 1000 / displayHz;
    const render = (timestamp) => {
      timestamps.push(timestamp);
      frames.request(render);
    };

    frames.request(render);

    for (let index = 0; index < displayHz * 10; index += 1) {
      tick(index * interval + (index % 3 === 1 ? 0.2 : 0));
    }

    assert.equal(timestamps.length, Math.min(displayHz, 60) * 10);
    assert.ok(timestamps.every((value, index) => index === 0 || value > timestamps[index - 1]));
    tick(20_000);
    assert.equal(timestamps.length, Math.min(displayHz, 60) * 10 + 1);
    tick(20_000 + Math.min(interval, 8));
    assert.equal(timestamps.length, Math.min(displayHz, 60) * 10 + 1);
  });
}

test("batches frame producers, defers newly queued callbacks, and cancels idle display work", () => {
  const { frames, pending, tick } = createFrameFixture();
  const calls = [];

  frames.request((timestamp) => {
    calls.push(["cursor", timestamp]);
    frames.cancel(skipped);
    frames.request((next) => calls.push(["cursor", next]));
  });
  const skipped = frames.request(() => assert.fail("the cancelled callback ran"));
  frames.request((timestamp) => calls.push(["camera", timestamp]));

  assert.equal(pending.size, 1);
  tick(0);
  tick(DASHBOARD_FRAME_INTERVAL_MS / 2);
  assert.deepEqual(calls, [
    ["cursor", 0],
    ["camera", 0],
  ]);
  tick(DASHBOARD_FRAME_INTERVAL_MS);
  assert.deepEqual(calls.at(-1), ["cursor", DASHBOARD_FRAME_INTERVAL_MS]);
  assert.equal(pending.size, 0);

  const nextId = frames.request(() => assert.fail("the cancelled callback ran"));
  assert.equal(pending.size, 1);
  frames.cancel(nextId);
  assert.equal(pending.size, 0);
});

test("composited Canvas camera and grid use the same paced samples and settle exactly", async (context) => {
  globalThis.window = {};
  globalThis.document = { documentElement: { dataset: {} } };
  context.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });
  const { createSheetViewportAnimator } = await import(
    "../features/iot/components/canvas/sheetViewportAnimator.ts"
  );
  const tracks = [];
  const createElement = () => ({
    dataset: {},
    style: {},
    dispatchEvent() {},
    animate(keyframes, options) {
      const animation = { cancel: context.mock.fn() };
      tracks.push({ keyframes, options, animation });
      return animation;
    },
  });
  const world = createElement();
  const grid = createElement();
  const target = { x: 100, y: 200, zoom: 1 };
  const apply = context.mock.fn();
  const commit = context.mock.fn();
  const animator = createSheetViewportAnimator({
    getContainer: () => null,
    getWorldPlane: () => world,
    getGridLayer: () => grid,
    getCurrentViewport: () => ({ x: 0, y: 0, zoom: 1 }),
    applyTransientViewport: apply,
    commitViewport: commit,
  });

  animator.animateToViewport(target, 260);

  assert.equal(tracks.length, 2);
  for (const { keyframes, options } of tracks) {
    assert.equal(options.duration, 260);
    assert.equal(keyframes[1].offset * options.duration, DASHBOARD_FRAME_INTERVAL_MS);
    assert.equal(keyframes.at(-1).offset, 1);
    assert.ok(keyframes.every(({ easing }) => easing === "steps(1, end)"));
  }
  assert.deepEqual(
    tracks[0].keyframes.map(({ offset }) => offset),
    tracks[1].keyframes.map(({ offset }) => offset),
  );
  assert.equal(tracks[0].keyframes.at(-1).transform, "translate3d(100px, 200px, 0) scale(1)");
  assert.equal(commit.mock.callCount(), 0);
  tracks[0].animation.onfinish();
  assert.deepEqual(apply.mock.calls[0].arguments, [target]);
  assert.deepEqual(commit.mock.calls[0].arguments, [target]);
});
