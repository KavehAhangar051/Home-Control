import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  buildDefaultCanvasNodes,
  canvasMacroNodeId,
  canvasSegmentNodeId,
  clampCanvasNodeSize,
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

describe("free canvas custom button interactions", () => {
  it("reuses digital segment resize bounds for custom buttons", () => {
    assert.deepEqual(clampCanvasNodeSize("segment", "segments", 1, 1), {
      width: 96,
      height: 96,
    });
    assert.deepEqual(clampCanvasNodeSize("segment", "segments", 900, 900), {
      width: 640,
      height: 640,
    });
  });

  it("renders custom buttons with the same canvas movement, resize, lock, and rotation controls as segments", () => {
    const canvasSource = readFileSync(
      new URL("../features/iot/components/canvas/CanvasWorkspace.tsx", import.meta.url),
      "utf8",
    );
    const cardSource = readFileSync(
      new URL("../features/iot/components/workspace/components/MacroWorkspaceCard.tsx", import.meta.url),
      "utf8",
    );

    assert.ok(canvasSource.includes('data-canvas-drag-handle="true"'));
    assert.ok(canvasSource.includes("startNodeDrag(nodeId, event)"));
    assert.ok(canvasSource.includes("<CanvasResizeHandles"));
    assert.ok(canvasSource.includes('kind="segment"'));
    assert.ok(canvasSource.includes("onStartResize={startNodeResize}"));
    assert.ok(canvasSource.includes("CanvasSegmentRotateHandle"));
    assert.ok(canvasSource.includes("onStartRotate={startNodeRotate}"));
    assert.ok(canvasSource.includes("!settings.isLocked"));
    assert.ok(canvasSource.includes("nodeAppearanceConfigs[nodeId]"));
    assert.ok(cardSource.includes("isUltraCompact"));
    assert.ok(cardSource.includes("isSelected"));
    assert.ok(cardSource.includes('"min-h-0 gap-1.5 p-1.5"'));
    assert.ok(cardSource.includes('"min-h-0 gap-2 p-2"'));
    assert.ok(canvasSource.includes("bringNodeToFront(nodeId)"));
  });
});
