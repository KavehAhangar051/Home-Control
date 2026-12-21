import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeSharedCanvasWorkspace } from "../features/iot/services/sharedCanvasWorkspace.ts";

describe("shared free-canvas personalization", () => {
  it("preserves group and segment positions, dimensions, and stacking across devices", () => {
    const workspace = normalizeSharedCanvasWorkspace({
      settings: {
        subMode: "segments",
        snapToGrid: false,
        cascadeGroupDrag: false,
        compactView: true,
        isLocked: true,
      },
      nodes: {
        groups: {
          "group:Living room": { x: 128, y: 256, width: 320, height: 240, zIndex: 8 },
        },
        segments: {
          "segment:relay-1": { x: 512, y: 96, width: 224, height: 144, zIndex: 12 },
        },
      },
    });

    assert.deepEqual(workspace, {
      settings: {
        subMode: "segments",
        snapToGrid: false,
        cascadeGroupDrag: false,
        compactView: true,
      },
      nodes: {
        groups: {
          "group:Living room": { x: 128, y: 256, width: 320, height: 240, zIndex: 8 },
        },
        segments: {
          "segment:relay-1": { x: 512, y: 96, width: 224, height: 144, zIndex: 12 },
        },
      },
    });
  });

  it("drops unsupported node identifiers and clamps imported geometry to safe canvas bounds", () => {
    const workspace = normalizeSharedCanvasWorkspace({
      settings: { subMode: "groups" },
      nodes: {
        groups: {
          "group:Kitchen": { x: 900_000, y: 16, width: 1, height: 1, zIndex: 900_000 },
          "macro:scene": { x: 0, y: 0, width: 100, height: 100, zIndex: 1 },
        },
      },
    });

    assert.deepEqual(workspace?.nodes.groups?.["group:Kitchen"], {
      x: 900_000,
      y: 16,
      width: 256,
      height: 192,
      zIndex: 100_000,
    });
    assert.equal(workspace?.nodes.groups?.["macro:scene"], undefined);
  });

  it("rejects snapshots without a supported canvas mode", () => {
    assert.equal(normalizeSharedCanvasWorkspace({ settings: { subMode: "graph" } }), null);
    assert.equal(normalizeSharedCanvasWorkspace(null), null);
  });
});
