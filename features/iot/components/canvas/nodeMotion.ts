import { isTriggerWorkflowNodeKind } from "@/features/iot/components/workflows/workflowEngine";
import type { WorkflowNode } from "@/features/iot/components/workflows/workflowTypes";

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
  if (!isDragging || !animationsEnabled) {
    return MOTION_IDLE_STATE;
  }

  if (dragTiltDeg === 0) {
    if (dragScale === 1.018) return MOTION_DRAG_1018;

    if (dragScale === 1.016) return MOTION_DRAG_1016;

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
  const clamped = scaled > maxDeg ? maxDeg : scaled < -maxDeg ? -maxDeg : scaled;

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

  return document.documentElement.dataset["dashboardMotion"] !== "reduced";
}

interface MagneticInputCandidate {
  id: string;
  order: number;
  anchorX: number;
  anchorY: number;
}

const MAGNETIC_CELL_STRIDE = 131072;
const MAGNETIC_CELL_BIAS = 65536;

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
  const cellSize = snapRadius * 2 > 1 ? snapRadius * 2 : 1;
  const invCellSize = 1 / cellSize;
  const snapRadiusSq = snapRadius * snapRadius;
  const buckets = new Map<number, MagneticInputCandidate[]>();

  for (let order = 0; order < nodes.length; order++) {
    const node = nodes[order];

    if (!node || node.id === sourceId || isTriggerWorkflowNodeKind(node.kind)) continue;

    const anchorX = node.x;
    const anchorY = Math.round(node.y + node.height * 0.5);
    const cellX = Math.floor(anchorX * invCellSize);
    const cellY = Math.floor(anchorY * invCellSize);
    const key = (cellX + MAGNETIC_CELL_BIAS) * MAGNETIC_CELL_STRIDE + (cellY + MAGNETIC_CELL_BIAS);
    let bucket = buckets.get(key);

    if (!bucket) {
      bucket = [];
      buckets.set(key, bucket);
    }

    bucket.push({ id: node.id, order, anchorX, anchorY });
  }

  if (buckets.size === 0) {
    return () => null;
  }

  return (pointerWorldX, pointerWorldY, validateTarget) => {
    const minCellX = Math.floor((pointerWorldX - snapRadius) * invCellSize);
    const maxCellX = Math.floor((pointerWorldX + snapRadius) * invCellSize);
    const minCellY = Math.floor((pointerWorldY - snapRadius) * invCellSize);
    const maxCellY = Math.floor((pointerWorldY + snapRadius) * invCellSize);

    let bestCandidate: MagneticInputCandidate | null = null;
    let bestDistSq = snapRadiusSq;
    let bestOrder = Number.MAX_SAFE_INTEGER;

    for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
      const rowBase = (cellX + MAGNETIC_CELL_BIAS) * MAGNETIC_CELL_STRIDE + MAGNETIC_CELL_BIAS;

      for (let cellY = minCellY; cellY <= maxCellY; cellY++) {
        const bucket = buckets.get(rowBase + cellY);

        if (!bucket) continue;

        for (let i = 0; i < bucket.length; i++) {
          const candidate = bucket[i];
          if (!candidate) continue;
          const dx = pointerWorldX - candidate.anchorX;
          const dy = pointerWorldY - candidate.anchorY;
          const distSq = dx * dx + dy * dy;

          if (
            distSq > bestDistSq ||
            (bestCandidate !== null && distSq === bestDistSq && candidate.order >= bestOrder)
          ) {
            continue;
          }

          if (!validateTarget(candidate.id)) continue;

          bestDistSq = distSq;
          bestOrder = candidate.order;
          bestCandidate = candidate;
        }
      }
    }

    if (bestCandidate === null) return null;

    return {
      targetId: bestCandidate.id,
      anchorX: bestCandidate.anchorX,
      anchorY: bestCandidate.anchorY,
      distance: Math.sqrt(bestDistSq),
    };
  };
}
