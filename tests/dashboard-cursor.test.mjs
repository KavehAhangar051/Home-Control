import assert from "node:assert/strict";
import { test } from "node:test";
import { installHardwareCursorListeners } from "../components/custom-cursor/hooks/use-cursor-listeners.ts";

function createCursorFixture(context) {
  const classes = new Set();
  const root = {
    dataset: {},
    classList: { toggle: (name, active) => (active ? classes.add(name) : classes.delete(name)) },
  };
  const browser = Object.assign(new EventTarget(), { devicePixelRatio: 2 });
  const doc = Object.assign(new EventTarget(), {
    documentElement: root,
    body: { classList: { toggle() {} } },
    hidden: false,
  });
  const frames = new Map();
  let nextFrameId = 0;
  let frameTime = 0;
  const globals = {
    window: browser,
    document: doc,
    requestAnimationFrame(callback) {
      frames.set(++nextFrameId, callback);
      return nextFrameId;
    },
    cancelAnimationFrame(frameId) {
      frames.delete(frameId);
    },
  };
  const original = Object.fromEntries(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  Object.assign(globalThis, globals);

  const cursor = { style: { opacity: "0" } };
  const inner = { style: {} };
  const stop = installHardwareCursorListeners(cursor, inner);
  context.after(() => {
    stop();
    for (const [key, descriptor] of Object.entries(original)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });

  return {
    cursor,
    inner,
    doc,
    classes,
    frames,
    stop,
    move(clientX, clientY, pointerType = "mouse") {
      browser.dispatchEvent(
        Object.assign(new Event("pointermove"), { clientX, clientY, pointerType }),
      );
    },
    frame(interval = 16.67) {
      frameTime += interval;
      const ready = [...frames.values()];
      frames.clear();
      for (const callback of ready) callback(frameTime);
    },
  };
}

test("the cursor uses the latest position on the next native refresh frame", (context) => {
  const fixture = createCursorFixture(context);
  fixture.move(10, 10);
  fixture.frame();

  fixture.move(30, 20);
  fixture.move(62.24, 40.26);
  assert.equal(fixture.frames.size, 1);
  assert.equal(fixture.cursor.style.transform, "translate3d(10px,10px,0)");

  fixture.frame(8.33);
  assert.equal(fixture.cursor.style.transform, "translate3d(62px,40.5px,0)");

  fixture.move(72.24, 40.26);
  fixture.frame(8.33);
  assert.equal(fixture.cursor.style.transform, "translate3d(72px,40.5px,0)");
  assert.doesNotMatch(fixture.inner.style.transform, /rotateZ\(0deg\)/);

  for (let step = 0; step < 45; step += 1) fixture.frame(8.33);

  assert.equal(fixture.cursor.style.transform, "translate3d(72px,40.5px,0)");
  assert.match(fixture.inner.style.transform, /rotateZ\(0deg\)/);
  assert.equal(fixture.frames.size, 0);
});

test("touch, page hiding, and teardown do not leave cursor frames running", (context) => {
  const fixture = createCursorFixture(context);
  fixture.move(15, 30, "touch");
  assert.equal(fixture.frames.size, 0);

  fixture.move(20, 30, "pen");
  fixture.frame();
  assert.equal(fixture.cursor.style.opacity, "1");
  assert.equal(fixture.classes.has("dashboard-custom-cursor-active"), true);

  fixture.move(22, 30);
  fixture.doc.hidden = true;
  fixture.doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(fixture.frames.size, 0);
  assert.equal(fixture.cursor.style.opacity, "0");
  assert.equal(fixture.classes.has("dashboard-custom-cursor-active"), false);

  fixture.doc.hidden = false;
  fixture.doc.dispatchEvent(new Event("visibilitychange"));
  fixture.move(30, 40);
  assert.equal(fixture.frames.size, 1);

  fixture.stop();
  fixture.move(32, 42);
  assert.equal(fixture.frames.size, 0);
});
