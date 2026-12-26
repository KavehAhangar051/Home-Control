import assert from "node:assert/strict";
import { test } from "node:test";
import { createMirrorRenderContract } from "../lib/renderer/fire-frame-contract.ts";
import { SpatialInstanceBuffer } from "../lib/renderer/spatial-buffer.ts";

const contract = createMirrorRenderContract();
test("frame bounds and reduced motion", () => {
  assert.equal(contract.nextFrameSlot(59n, 60n), 0n);
  assert.throws(() => contract.nextFrameSlot(60n, 60n), RangeError);
  assert.throws(() => contract.nextFrameSlot(0n, 0n), RangeError);
  assert.equal(contract.safeLuminanceMilli(650n, 950n, 0n), 650n);
  assert.ok(contract.safeLuminanceMilli(1000n, 1000n, 1000n) <= 1000n);
  assert.throws(() => contract.safeLuminanceMilli(1001n, 0n, 0n), RangeError);
});
test("coordinate and color bounds", () => {
  assert.equal(contract.lerpCoordMilli(20000n, 80000n, 500n), 50000n);
  assert.equal(contract.lerpCoordMilli(80000n, 20000n, 500n), 50000n);
  assert.ok(contract.lerpCoordMilli(100000n, 0n, 1n) <= 100000n);
  assert.ok(contract.blendByte(255n, 255n, 500n) <= 255n);
  assert.throws(() => contract.blendByte(-1n, 0n, 0n), RangeError);
});
test("instance packing clamps and limits capacity", () => {
  const buffer = new SpatialInstanceBuffer(1);
  const node = { id: "a", x: NaN, y: 2, radius: NaN, intensity: -1, r: 2, g: 0, b: NaN, phase: NaN };
  assert.equal(buffer.pack([node, node]), 1);
  assert.deepEqual(Array.from(buffer.data).map((x) => Math.round(x * 100)), [0, 100, 5, 0, 100, 0, 0, 0]);
});
