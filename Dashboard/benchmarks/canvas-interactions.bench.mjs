import { createCanvasSpatialIndex } from "../features/iot/components/canvas/canvasSpatialIndex.ts";
import {
  buildBezierWireGeometry,
  buildDefaultCanvasNodes,
  canvasGroupNodeId,
  canvasSegmentNodeId,
  computeFitCanvasViewport,
  getCanvasGridTransform,
} from "../features/iot/components/canvas/canvasGeometry.ts";
import {
  commitCanvasNodePositionDraft,
  createCanvasNodePositionDraft,
  updateCanvasNodePositionDraft,
} from "../features/iot/components/canvas/canvasNodePositionDraft.ts";
import { createCanvasTransientNodeGeometryStore } from "../features/iot/components/canvas/canvasTransientNodeGeometry.ts";
import {
  computeDragTiltDeg,
  createMagneticInputPortFinder,
  resolveCanvasNodeMotionState,
} from "../features/iot/components/canvas/nodeMotion.ts";
import { createWorkflowConnectionValidator } from "../features/iot/components/workflows/workflowGraphEvaluator.ts";
import { buildSegments } from "./fixtures.mjs";

const segments = buildSegments();
const groups = ["LivingRoom", "Kitchen", "Bedroom", "Yard"];
const nodeRects = buildDefaultCanvasNodes("graph", groups, segments, "desktop");
const visibleNodeIds = Object.keys(nodeRects);
const wireSegments = segments.map((segment) => ({
  source: nodeRects[canvasGroupNodeId(segment.group)],
  target: nodeRects[canvasSegmentNodeId(segment.id)],
}));
const dragGroupName = "LivingRoom";
const dragGroupId = canvasGroupNodeId(dragGroupName);
const dragGroupRect = nodeRects[dragGroupId];
const dragChildren = segments
  .filter((segment) => segment.group === dragGroupName)
  .map((segment) => ({
    id: canvasSegmentNodeId(segment.id),
    rect: nodeRects[canvasSegmentNodeId(segment.id)],
  }));
const dragDelta = { x: 37, y: -21 };
const alternateDragDelta = { x: 53, y: -37 };
const dragPositionDraft = createCanvasNodePositionDraft(
  dragGroupId,
  dragGroupRect,
  dragChildren,
);
let dragFrameIndex = 0;
const transientNodeGeometry = createCanvasTransientNodeGeometryStore();

function buildMagneticGraph(nodeCount = 96) {
  const nodes = [];
  const edges = [];

  for (let i = 0; i < nodeCount; i++) {
    nodes.push({
      id: `drag-node-${i}`,
      kind: i === 0 ? "trigger_manual" : "logic_and",
      x: i * 64,
      y: 128,
      width: 160,
      height: 80,
      zIndex: i,
      label: `Node ${i}`,
    });

    if (i > 0) {
      edges.push({
        id: `drag-edge-${i}`,
        sourceId: `drag-node-${i - 1}`,
        targetId: `drag-node-${i}`,
      });
    }
  }

  return { nodes, edges };
}

const magneticGraph = buildMagneticGraph();
const magneticTarget = magneticGraph.nodes[90];
const findMagneticMatch = createMagneticInputPortFinder(
  magneticGraph.nodes,
  magneticGraph.nodes[0].id,
);
let validatorNodes = null;
let validatorEdges = null;
let cachedConnectionValidator = null;

const validateMagneticTarget = (targetId) => {
  if (validatorNodes !== magneticGraph.nodes || validatorEdges !== magneticGraph.edges) {
    validatorNodes = magneticGraph.nodes;
    validatorEdges = magneticGraph.edges;
    cachedConnectionValidator = createWorkflowConnectionValidator(
      magneticGraph.edges,
      magneticGraph.nodes,
      magneticGraph.nodes[0].id,
    );
  }

  return cachedConnectionValidator?.(targetId) ?? false;
};

// Prime the gesture-scoped graph index outside the per-pointer-frame benchmark.
validateMagneticTarget(magneticTarget.id);

const cullingFixtures = Array.from({ length: 10_000 }, (_, index) => {
  const column = index % 100;
  const row = Math.floor(index / 100);
  return { x: column * 256, y: row * 176, width: 224, height: 144 };
});
const cullingViewport = { left: 0, top: 0, right: 1440, bottom: 900 };
const cullingSpatialIndex = createCanvasSpatialIndex(cullingFixtures, 512);
let spatialCandidateCount = 0;
const countSpatialCandidate = (index) => {
  const node = cullingFixtures[index];
  if (
    node.x + node.width >= cullingViewport.left &&
    node.x <= cullingViewport.right &&
    node.y + node.height >= cullingViewport.top &&
    node.y <= cullingViewport.bottom
  ) spatialCandidateCount++;
};

const wireFanoutNodes = Object.fromEntries(
  Array.from({ length: 1_000 }, (_, index) => [
    `wire-node-${index}`,
    { x: (index % 100) * 256, y: Math.floor(index / 100) * 176, width: 224, height: 144, zIndex: index },
  ]),
);
const wireFanoutStore = createCanvasTransientNodeGeometryStore();
let wireFanoutNotifications = 0;
for (let index = 0; index < 2_000; index++) {
  const sourceId = `wire-node-${index % 1_000}`;
  const targetId = `wire-node-${(index + 1) % 1_000}`;
  wireFanoutStore.subscribeNode(sourceId, () => wireFanoutNotifications++);
  wireFanoutStore.subscribeNode(targetId, () => wireFanoutNotifications++);
}
const wireFanoutEntries = Array.from({ length: 5 }, (_, index) => ({
  id: `wire-node-${index * 100}`,
  x: index * 100 + 12,
  y: index * 100 - 8,
}));
let wireFanoutFrame = 0;

const motionSamples = Array.from({ length: 128 }, (_, index) => ({
  tilt: ((index % 17) - 8) * 0.42,
  scale: index % 3 === 0 ? 1.016 : index % 3 === 1 ? 1.018 : 1.022,
}));

export function registerCanvasInteractionBenchmarks(bench) {
  bench
    .add("canvas: full scan culling 10,000 nodes", () => {
      let visibleCount = 0;
      for (let index = 0; index < cullingFixtures.length; index++) {
        const node = cullingFixtures[index];
        if (
          node.x + node.width >= cullingViewport.left &&
          node.x <= cullingViewport.right &&
          node.y + node.height >= cullingViewport.top &&
          node.y <= cullingViewport.bottom
        ) visibleCount++;
      }
      return visibleCount;
    })
    .add("canvas: spatial culling 10,000 nodes", () => {
      spatialCandidateCount = 0;
      cullingSpatialIndex.forEachCandidate(
        cullingViewport.left,
        cullingViewport.top,
        cullingViewport.right,
        cullingViewport.bottom,
        countSpatialCandidate,
      );
      return spatialCandidateCount;
    })
    .add("canvas: notify connected wire edges only (2,000 wires)", () => {
      const offset = wireFanoutFrame++ % 2 === 0 ? 1 : -1;
      for (let index = 0; index < wireFanoutEntries.length; index++) {
        wireFanoutEntries[index].x += offset;
        wireFanoutEntries[index].y -= offset;
      }
      wireFanoutNotifications = 0;
      wireFanoutStore.publishPositions(wireFanoutEntries, wireFanoutNodes);
      return wireFanoutNotifications;
    })
    .add("canvas: fit viewport for 23-segment graph", () =>
      computeFitCanvasViewport(nodeRects, visibleNodeIds, 390, 844, {
        top: 60,
        right: 16,
        bottom: 96,
        left: 16,
      }),
    )
    .add("canvas: cascade-drag group and all child nodes", () => {
      const offset = dragFrameIndex++ % 2 === 0 ? dragDelta : alternateDragDelta;
      updateCanvasNodePositionDraft(dragPositionDraft, offset.x, offset.y, true);
      transientNodeGeometry.publishPositions(dragPositionDraft.entries, nodeRects);

      const primary = dragPositionDraft.entries[0];

      return primary ? primary.x + primary.y + transientNodeGeometry.getRects().size : 0;
    })
    .add("canvas: commit cascade-drag snapshot once", () => {
      const draft = createCanvasNodePositionDraft(dragGroupId, dragGroupRect, dragChildren);
      updateCanvasNodePositionDraft(draft, dragDelta.x, dragDelta.y, true);

      return commitCanvasNodePositionDraft(nodeRects, draft);
    })
    .add("canvas: rebuild Bezier geometry for 23 segment wires", () => {
      const geometry = [];

      for (let i = 0; i < wireSegments.length; i++) {
        const wire = wireSegments[i];
        geometry.push(buildBezierWireGeometry(wire.source, wire.target));
      }

      return geometry;
    })
    .add("canvas: calculate grid transform for one pan frame", () =>
      getCanvasGridTransform(483.25, -226.75, 0.92),
    )
    .add("canvas: find magnetic target per frame with gesture-cached validator", () =>
      findMagneticMatch(
        magneticTarget.x,
        magneticTarget.y + magneticTarget.height / 2,
        validateMagneticTarget,
      ),
    )
    .add("motion: compute drag tilt for 128 active nodes", () => {
      let totalTilt = 0;

      for (let i = 0; i < motionSamples.length; i++) {
        totalTilt += computeDragTiltDeg(motionSamples[i].tilt);
      }

      return totalTilt;
    })
    .add("motion: resolve drag target state for 128 active nodes", () => {
      let totalScale = 0;

      for (let i = 0; i < motionSamples.length; i++) {
        const sample = motionSamples[i];
        const state = resolveCanvasNodeMotionState(true, true, sample.tilt, sample.scale);
        totalScale += state.scale;
      }

      return totalScale;
    });
}
