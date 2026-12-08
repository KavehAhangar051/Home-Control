import {
  createWorkflowConnectionValidator,
  isTriggerWorkflowNodeKind,
} from "@/features/iot/components/workflows/workflowEngine";
import type { WorkflowEdge, WorkflowNode } from "@/features/iot/components/workflows/workflowTypes";

/**
 * Pure state returned when a dragged wire enters the magnetic capture radius
 * of an eligible workflow target input port.
 */
export interface MagneticPortMatch {
  targetId: string;
  anchorX: number;
  anchorY: number;
  distance: number;
}

export interface FindMagneticPortOptions {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  sourceId: string;
  pointerWorldX: number;
  pointerWorldY: number;
  snapRadius?: number;
  validateTarget?: (targetId: string) => boolean;
}

export type CanvasNodeMotionState = {
  opacity: number;
  scale: number;
  rotate: number;
  y: number;
};

const MOTION_IDLE_STATE: CanvasNodeMotionState = Object.freeze({
  opacity: 1,
  scale: 1,
  rotate: 0,
  y: 0,
});

const MOTION_DRAG_1016: CanvasNodeMotionState = Object.freeze({
  opacity: 1,
  scale: 1.016,
  rotate: 0,
  y: -2,
});

const MOTION_DRAG_1018: CanvasNodeMotionState = Object.freeze({
  opacity: 1,
  scale: 1.018,
  rotate: 0,
  y: -2,
});

const MOTION_DRAG_1022: CanvasNodeMotionState = Object.freeze({
  opacity: 1,
  scale: 1.022,
  rotate: 0,
  y: -2,
});

/**
 * Computes the unified motion target state for canvas and workflow nodes
 * across idle, dragging, and reduced-motion states.
 */
export function resolveCanvasNodeMotionState(
  animationsEnabled: boolean,
  isDragging: boolean,
  dragTiltDeg: number,
  dragScale = 1.018,
): CanvasNodeMotionState {
  if (!animationsEnabled || !isDragging) {
    return MOTION_IDLE_STATE;
  }

  if (dragTiltDeg === 0) {
    if (dragScale === 1.016) return MOTION_DRAG_1016;

    if (dragScale === 1.018) return MOTION_DRAG_1018;

    if (dragScale === 1.022) return MOTION_DRAG_1022;
  }

  return {
    opacity: 1,
    scale: dragScale,
    rotate: dragTiltDeg,
    y: -2,
  };
}

/**
 * Converts horizontal pointer drag velocity (`deltaClientX` between pointermove frames)
 * into a subtle, physically grounded tilt angle in degrees (`[-maxDeg, +maxDeg]`).
 * Applies a small deadzone so micro-jitter during slow drags stays level.
 */
export function computeDragTiltDeg(deltaClientX: number, maxDeg = 2.6): number {
  if (!Number.isFinite(deltaClientX) || Math.abs(deltaClientX) < 1.5) {
    return 0;
  }

  const scaled = deltaClientX * 0.14;
  const clamped = Math.max(-maxDeg, Math.min(maxDeg, scaled));

  return Math.round(clamped * 100) / 100;
}

/**
 * Resolves the inner motion DOM element (`[data-canvas-node-motion="true"]`) for a dragged node once at gesture start.
 */
export function findNodeTiltElement(nodeId: string): HTMLElement | null {
  if (typeof document === "undefined") return null;

  const escapedId =
    typeof CSS !== "undefined" && CSS.escape instanceof Function ? CSS.escape(nodeId) : nodeId;

  const nodeRoot = document.querySelector<HTMLElement>(`[data-canvas-node-id="${escapedId}"]`);

  if (!nodeRoot) return null;

  return nodeRoot.querySelector<HTMLElement>('[data-canvas-node-motion="true"]') ?? nodeRoot;
}

/**
 * Updates `style.rotate` imperatively on the dragged card's motion element so pointer velocity
 * animates smoothly on the compositor thread without triggering React re-renders or inherited style recalculation.
 */
export function setNodeDragTiltCssVar(element: HTMLElement | null, tiltDeg: number): void {
  if (!element) return;

  if (!areSheetAnimationsAllowed()) {
    if (element.style.rotate) {
      element.style.removeProperty("rotate");
    }

    return;
  }

  const rotateValue = `0 0 1 ${tiltDeg}deg`;

  if (element.style.rotate !== rotateValue) {
    element.style.rotate = rotateValue;
  }
}

export function clearNodeDragTiltCssVar(element: HTMLElement | null): void {
  if (!element?.style.rotate) return;
  element.style.removeProperty("rotate");
}

/**
 * Uses the dashboard's explicit motion preference for imperative Canvas/sheet animations.
 * RuntimeDiagnosticsBootstrap sets this before hydration and MotionProvider keeps it in sync.
 * The OS media preference must not override a choice the user explicitly enabled in Settings.
 */
export function areSheetAnimationsAllowed(): boolean {
  if (typeof document === "undefined") return false;

  return document.documentElement.dataset.dashboardMotion !== "reduced";
}

interface MagneticInputCandidate {
  node: WorkflowNode;
  order: number;
  anchorX: number;
  anchorY: number;
}

/**
 * Builds a gesture-scoped spatial index for eligible input ports. Candidate
 * ordering is retained so equal-distance matches keep the original first-node rule.
 */
export function createMagneticInputPortFinder(
  nodes: WorkflowNode[],
  sourceId: string,
  snapRadius = 42,
): (
  pointerWorldX: number,
  pointerWorldY: number,
  validateTarget: (targetId: string) => boolean,
) => MagneticPortMatch | null {
  const cellSize = Math.max(1, snapRadius * 2);
  const buckets = new Map<number, Map<number, MagneticInputCandidate[]>>();

  for (let order = 0; order < nodes.length; order++) {
    const node = nodes[order];

    if (node.id === sourceId || isTriggerWorkflowNodeKind(node.kind)) continue;

    const anchorX = node.x;
    const anchorY = Math.round(node.y + node.height / 2);
    const cellX = Math.floor(anchorX / cellSize);
    const cellY = Math.floor(anchorY / cellSize);
    let column = buckets.get(cellX);

    if (!column) {
      column = new Map<number, MagneticInputCandidate[]>();
      buckets.set(cellX, column);
    }

    let bucket = column.get(cellY);

    if (!bucket) {
      bucket = [];
      column.set(cellY, bucket);
    }

    bucket.push({ node, order, anchorX, anchorY });
  }

  const nearbyCandidates: MagneticInputCandidate[] = [];

  return (pointerWorldX, pointerWorldY, validateTarget) => {
    nearbyCandidates.length = 0;

    const minCellX = Math.floor((pointerWorldX - snapRadius) / cellSize);
    const maxCellX = Math.floor((pointerWorldX + snapRadius) / cellSize);
    const minCellY = Math.floor((pointerWorldY - snapRadius) / cellSize);
    const maxCellY = Math.floor((pointerWorldY + snapRadius) / cellSize);

    for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
      const column = buckets.get(cellX);

      if (!column) continue;

      for (let cellY = minCellY; cellY <= maxCellY; cellY++) {
        const bucket = column.get(cellY);

        if (!bucket) continue;

        for (let i = 0; i < bucket.length; i++) {
          nearbyCandidates.push(bucket[i]);
        }
      }
    }

    // Restore source node order to preserve deterministic equal-distance selection.
    for (let i = 1; i < nearbyCandidates.length; i++) {
      const candidate = nearbyCandidates[i];
      let j = i - 1;

      while (j >= 0 && nearbyCandidates[j].order > candidate.order) {
        nearbyCandidates[j + 1] = nearbyCandidates[j];
        j--;
      }

      nearbyCandidates[j + 1] = candidate;
    }

    let bestMatch: MagneticPortMatch | null = null;
    let maxDistSq = snapRadius * snapRadius;

    for (let i = 0; i < nearbyCandidates.length; i++) {
      const candidate = nearbyCandidates[i];
      const dx = pointerWorldX - candidate.anchorX;
      const dy = pointerWorldY - candidate.anchorY;
      const distSq = dx * dx + dy * dy;

      if (distSq > maxDistSq || (bestMatch !== null && distSq >= maxDistSq)) continue;
      if (!validateTarget(candidate.node.id)) continue;

      maxDistSq = distSq;
      bestMatch = {
        targetId: candidate.node.id,
        anchorX: candidate.anchorX,
        anchorY: candidate.anchorY,
        distance: Math.sqrt(distSq),
      };
    }

    return bestMatch;
  };
}

/**
 * Finds the closest eligible workflow target input port within `snapRadius` world pixels
 * of the pointer during wire drafting, enforcing cycle/self-loop validation.
 */
export function findMagneticInputPort({
  nodes,
  edges,
  sourceId,
  pointerWorldX,
  pointerWorldY,
  snapRadius = 42,
  validateTarget,
}: FindMagneticPortOptions): MagneticPortMatch | null {
  let bestMatch: MagneticPortMatch | null = null;
  let maxDistSq = snapRadius * snapRadius;
  let canConnect: ((targetId: string) => boolean) | null = validateTarget ?? null;

  for (let i = 0; i < nodes.length; i++) {
    const candidate = nodes[i];

    if (candidate.id === sourceId || isTriggerWorkflowNodeKind(candidate.kind)) {
      continue;
    }

    const anchorX = candidate.x;
    const anchorY = Math.round(candidate.y + candidate.height / 2);
    const dx = pointerWorldX - anchorX;
    const dy = pointerWorldY - anchorY;
    const distSq = dx * dx + dy * dy;

    // Reject distant candidates before building graph indexes or running cycle validation.
    if (distSq > maxDistSq || (bestMatch !== null && distSq >= maxDistSq)) {
      continue;
    }

    canConnect ??= createWorkflowConnectionValidator(edges, nodes, sourceId);

    if (!canConnect(candidate.id)) {
      continue;
    }

    const distance = Math.sqrt(distSq);
    maxDistSq = distSq;
    bestMatch = {
      targetId: candidate.id,
      anchorX,
      anchorY,
      distance,
    };
  }

  return bestMatch;
}
