import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildDefaultCanvasNodes,
  canvasMacroNodeId,
  canvasSegmentNodeId,
} from "../features/iot/components/canvas/canvasGeometry.ts";

describe("free canvas custom button placement", () => {
  it("allocates independent canvas nodes for grouped custom buttons beside segments", () => {
    const segments = [
      { id: "light-1" },
      { id: "light-2" },
      { id: "light-3" },
      { id: "light-4" },
    ];
    const macros = [
      { id: "macro-scenes", group: "سناریوها", actions: [] },
      { id: "macro-automation", group: "اتوماسیون‌ها", actions: [] },
    ];

    const nodes = buildDefaultCanvasNodes("segments", [], segments, "desktop", macros);

    assert.ok(nodes[canvasSegmentNodeId("light-1")]);
    assert.ok(nodes[canvasSegmentNodeId("light-2")]);
    assert.ok(nodes[canvasSegmentNodeId("light-3")]);
    assert.ok(nodes[canvasSegmentNodeId("light-4")]);
    assert.ok(nodes[canvasMacroNodeId("macro-scenes")]);
    assert.ok(nodes[canvasMacroNodeId("macro-automation")]);

    const positions = Object.values(nodes).map(({ x, y }) => `${x},${y}`);
    assert.equal(new Set(positions).size, positions.length);
  });

  it("keeps the existing segment-only layout when no custom buttons are assigned", () => {
    const nodes = buildDefaultCanvasNodes("segments", [], [{ id: "light-1" }], "desktop");

    assert.deepEqual(Object.keys(nodes), [canvasSegmentNodeId("light-1")]);
  });
});