import assert from "node:assert/strict";
import { it } from "node:test";

it("imports canvas viewport culling without browser globals during prerendering", async () => {
  const module = await import("../features/iot/components/canvas/canvasViewportCulling.ts");

  assert.equal(typeof module.updateCanvasNodeCulling, "function");
  assert.equal(typeof module.prepareCanvasNodeCullingForPath, "function");
  assert.equal(typeof module.finishCanvasNodeCullingAnimation, "function");
  assert.equal(typeof module.disposeCanvasNodeCulling, "function");
});
