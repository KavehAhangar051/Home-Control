import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readStoredCanvasSettings } from "../features/iot/components/canvas/canvasStorage.ts";

function fakeStorage(value) {
  return {
    getItem: () => value,
    setItem: () => {},
    removeItem: () => {},
  };
}

describe("canvas settings defaults", () => {
  it("locks drag-and-drop by default when nothing is stored (home)", () => {
    assert.equal(readStoredCanvasSettings("home", fakeStorage(null)).isLocked, true);
  });

  it("locks drag-and-drop by default when nothing is stored (workflows)", () => {
    assert.equal(readStoredCanvasSettings("workflows", fakeStorage(null)).isLocked, true);
  });

  it("locks drag-and-drop by default when the stored payload lacks the key", () => {
    const raw = JSON.stringify({ subMode: "groups", snapToGrid: true });

    assert.equal(readStoredCanvasSettings("home", fakeStorage(raw)).isLocked, true);
  });

  it("preserves an explicitly stored unlocked preference", () => {
    const raw = JSON.stringify({ isLocked: false });

    assert.equal(readStoredCanvasSettings("home", fakeStorage(raw)).isLocked, false);
  });

  it("preserves an explicitly stored locked preference", () => {
    const raw = JSON.stringify({ isLocked: true });

    assert.equal(readStoredCanvasSettings("workflows", fakeStorage(raw)).isLocked, true);
  });
});
