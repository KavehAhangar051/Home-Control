import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

const read = (path) => readFileSync(resolve(process.cwd(), path), "utf8");

test("canvas segment shape controls are mounted inside the existing segment settings menu", () => {
  const node = read("features/iot/components/canvas/CanvasSegmentNode.tsx");
  const actions = read("features/iot/components/sortable-segment-card/components/SegmentActions.tsx");
  const menu = read("features/iot/components/sortable-segment-card/components/SegmentSettingsMenu.tsx");

  assert.match(node, /shapeSettingsContent=\{/);
  assert.match(node, /<CanvasSegmentShapeToolbar[\s\S]*?embedded/);
  assert.match(actions, /shapeSettingsContent=\{shapeSettingsContent\}/);
  assert.match(menu, /\{shapeSettingsContent && \(/);
});

test("canvas segment shape controls are no longer rendered as a floating toolbar", () => {
  const node = read("features/iot/components/canvas/CanvasSegmentNode.tsx");

  assert.doesNotMatch(node, /onToggleShapePanel/);
  assert.doesNotMatch(node, /isSelected && onUpdateShapeConfig && onResetShapeConfig && \([\s\S]*?<CanvasSegmentShapeToolbar/);
});

test("embedded shape controls use the settings panel layout instead of absolute positioning", () => {
  const toolbar = read("features/iot/components/canvas/CanvasSegmentShapeToolbar.tsx");

  assert.match(toolbar, /embedded\?: boolean/);
  assert.match(toolbar, /embedded\s*\?\s*"relative w-full"/);
  assert.match(toolbar, /embedded\s*\?\s*"flex w-full flex-col/);
});
