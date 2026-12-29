import { supportsElementAnimation } from "@/lib/capabilityProbe";
import { DASHBOARD_TARGET_FPS, dashboardFrames } from "@/lib/dashboardFrames";
import { getDisplayDpr, snapToDevicePixel } from "@/lib/gpuDisplay";
import { lookupEaseOutCubic, lookupInertiaDecay, lookupZoomAlpha } from "@/lib/gpuLut";
import {
  type CanvasGridStyle,
  clampCanvasZoom,
  computeFocalZoomViewport,
  getCanvasGridStyle,
  getCanvasGridTransform,
} from "./canvasGeometry";
import type { CanvasViewport } from "./canvasTypes";
import { updateCanvasNodeCulling } from "./canvasViewportCulling";
import { areSheetAnimationsAllowed } from "./nodeMotion";

export const SHEET_INTERACTING_EVENT = "canvas:sheetinteractingchange";

/**
 * Promotes the transformed world plane to a dedicated GPU compositor layer ONLY while
 * actively panning, pinching, or animating the camera. Clearing the hint at rest lets
 * the browser re-rasterize card text at 100% native sharpness.
 */
export function setWorldPlaneInteracting(
  worldPlane: HTMLElement | null,
  interacting: boolean,
): void {
  if (!worldPlane) return;

  const wasInteracting = worldPlane.dataset["sheetInteracting"] === "true";

  if (interacting) {
    if (!wasInteracting) {
      worldPlane.dataset["sheetInteracting"] = "true";
    }

    if (worldPlane.style.willChange !== "transform") {
      worldPlane.style.willChange = "transform";
    }
  } else {
    if (worldPlane.dataset["sheetInteracting"] !== undefined) {
      delete worldPlane.dataset["sheetInteracting"];
    }

    if (worldPlane.style.willChange) {
      worldPlane.style.willChange = "";
    }
  }

  if (wasInteracting !== interacting && typeof CustomEvent !== "undefined") {
    worldPlane.dispatchEvent(
      new CustomEvent<boolean>(SHEET_INTERACTING_EVENT, {
        detail: interacting,
        bubbles: true,
      }),
    );
  }
}

/**
 * Directly updates the 2D-transformed world plane and dot-grid layers plus cached zoom
 * readouts without a React render pass, quantized to native device pixels.
 */
export function applyViewportToDom(
  container: HTMLElement | null,
  worldPlane: HTMLElement | null,
  viewport: CanvasViewport,
  computeGridStyle: (x: number, y: number, zoom: number) => CanvasGridStyle = getCanvasGridStyle,
  gridLayer?: HTMLElement | null,
  cachedReadouts?: HTMLElement[] | null,
): void {
  if (worldPlane) {
    const transform = `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})`;

    if (worldPlane.style.transform !== transform) {
      worldPlane.style.transform = transform;
    }

    updateCanvasNodeCulling(container, worldPlane, viewport);
  }

  if (gridLayer) {
    const gridTransform = getCanvasGridTransform(viewport.x, viewport.y, viewport.zoom);
    const stepKey = String(gridTransform.visualStep);

    if (gridLayer.dataset["gridStep"] !== stepKey) {
      gridLayer.dataset["gridStep"] = stepKey;
      gridLayer.style.backgroundSize = gridTransform.backgroundSize;
    }

    if (gridLayer.style.transform !== gridTransform.transform) {
      gridLayer.style.transform = gridTransform.transform;
    }
  } else if (container) {
    const grid = computeGridStyle(viewport.x, viewport.y, viewport.zoom);

    if (container.style.backgroundSize !== grid.backgroundSize) {
      container.style.backgroundSize = grid.backgroundSize;
    }

    if (container.style.backgroundPosition !== grid.backgroundPosition) {
      container.style.backgroundPosition = grid.backgroundPosition;
    }
  }

  if (typeof document !== "undefined") {
    const zoomText = `${Math.round(viewport.zoom * 100)}%`;

    if (cachedReadouts?.length === 0) return;

    if (cachedReadouts && cachedReadouts.length > 0 && cachedReadouts[0]?.isConnected) {
      for (let i = 0; i < cachedReadouts.length; i++) {
        const readout = cachedReadouts[i];
        if (readout && readout.textContent !== zoomText) {
          readout.textContent = zoomText;
        }
      }

      return;
    }

    const badges = document.querySelectorAll<HTMLElement>('[data-sheet-zoom-readout="true"]');

    for (let i = 0; i < badges.length; i++) {
      const badge = badges[i];
      if (badge && badge.textContent !== zoomText) {
        badge.textContent = zoomText;
      }
    }
  }
}

export interface SheetViewportAnimatorDeps {
  getContainer: () => HTMLElement | null;
  getWorldPlane: () => HTMLElement | null;
  getGridLayer: () => HTMLElement | null;
  getCurrentViewport: () => CanvasViewport;
  applyTransientViewport: (next: CanvasViewport) => void;
  commitViewport: (finalViewport: CanvasViewport) => void;
  prepareViewportAnimation?: (start: CanvasViewport, end: CanvasViewport) => boolean;
  finishViewportAnimation?: (viewport: CanvasViewport) => void;
}

export interface SheetViewportAnimator {
  cancelAll: () => void;
  animateToViewport: (target: CanvasViewport, durationMs?: number) => void;
  queueSmoothFocalZoom: (deltaZoom: number, anchorX: number, anchorY: number) => void;
  startPanInertia: (velocityXPerMs: number, velocityYPerMs: number) => void;
}

const MIN_INERTIA_SPEED_PX_PER_MS = 0.32;
const STOP_INERTIA_SPEED_PX_PER_MS = 0.024;
const STOP_INERTIA_SPEED_SQUARED = STOP_INERTIA_SPEED_PX_PER_MS ** 2;
const MAX_INERTIA_SPEED_PX_PER_MS = 3.2;
const MAX_COMPOSITOR_FRAMES = 120;
const CAMERA_SAMPLE_INTERVAL_MS = 1000 / DASHBOARD_TARGET_FPS;

interface CameraKeyframe {
  x: number;
  y: number;
}

/** Reads the compositor's current camera matrix once when an animation is interrupted. */
function readCompositorViewport(deps: SheetViewportAnimatorDeps): CanvasViewport | null {
  const plane = deps.getWorldPlane();
  const view = plane?.ownerDocument.defaultView;

  if (!plane || !view) return null;

  const transform = view.getComputedStyle(plane).transform;

  if (!transform || transform === "none") return null;

  try {
    const matrix = new DOMMatrixReadOnly(transform);
    const zoom = Math.hypot(matrix.a, matrix.b);

    if (!Number.isFinite(matrix.e) || !Number.isFinite(matrix.f) || !Number.isFinite(zoom)) {
      return null;
    }

    return { x: matrix.e, y: matrix.f, zoom: clampCanvasZoom(zoom) };
  } catch {
    const is3d = transform.startsWith("matrix3d(");
    const open = transform.indexOf("(");

    if (open < 0) return null;

    const values = transform
      .slice(open + 1, -1)
      .split(",")
      .map(Number);

    const x = values[is3d ? 12 : 4];
    const y = values[is3d ? 13 : 5];
    const zoom = Math.hypot(values[0] ?? 1, values[1] ?? 0);

    if (
      x === undefined ||
      y === undefined ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(zoom)
    ) {
      return null;
    }

    return { x, y, zoom: clampCanvasZoom(zoom) };
  }
}

/** Avoid repeating imperative DOM/store updates when frame quantization yields the same viewport. */
function applyViewportIfChanged(deps: SheetViewportAnimatorDeps, next: CanvasViewport): void {
  const current = deps.getCurrentViewport();

  if (current.x === next.x && current.y === next.y && current.zoom === next.zoom) {
    return;
  }

  deps.applyTransientViewport(next);
}

/**
 * Creates a frame-rate-independent imperative viewport camera & inertia engine
 * for infinite sheets (Home Canvas & Workflow Studio).
 */
export function createSheetViewportAnimator(
  deps: SheetViewportAnimatorDeps,
): SheetViewportAnimator {
  let activeFrameId: number | null = null;
  let activeMode: "idle" | "flight" | "zoom" | "inertia" = "idle";
  let zoomTargetViewport: CanvasViewport | null = null;
  let compositorAnimations: Animation[] = [];

  const stopAnimationLoop = (shouldCommit: boolean) => {
    const hadActiveLoop = activeMode !== "idle";

    if (compositorAnimations.length > 0) {
      const sampledViewport = readCompositorViewport(deps) ?? deps.getCurrentViewport();

      for (const animation of compositorAnimations) animation.cancel();
      compositorAnimations = [];
      setWorldPlaneInteracting(deps.getWorldPlane(), false);
      deps.finishViewportAnimation?.(sampledViewport);
      deps.applyTransientViewport(sampledViewport);
    }

    if (activeFrameId !== null) {
      dashboardFrames.cancel(activeFrameId);
      activeFrameId = null;
    }

    activeMode = "idle";
    zoomTargetViewport = null;

    if (hadActiveLoop) {
      setWorldPlaneInteracting(deps.getWorldPlane(), false);
    }

    if (shouldCommit && hadActiveLoop) {
      deps.commitViewport(deps.getCurrentViewport());
    }
  };

  const startCompositorPanAnimation = (
    points: CameraKeyframe[],
    durationMs: number,
    mode: "flight" | "inertia",
    target: CanvasViewport,
  ): boolean => {
    const worldPlane = deps.getWorldPlane();
    const gridLayer = deps.getGridLayer();

    if (!worldPlane || !gridLayer) return false;

    if (!supportsElementAnimation(worldPlane) || !supportsElementAnimation(gridLayer)) return false;

    const start = points[0];

    if (!start || points.length < 2) return false;

    const gridStart = getCanvasGridTransform(start.x, start.y, target.zoom);
    const gridValues = gridStart.transform.match(/-?\d+(?:\.\d+)?(?=px)/g);

    if (!gridValues || gridValues.length < 2) return false;

    const gridX = Number(gridValues[0]);
    const gridY = Number(gridValues[1]);
    const worldKeyframes: Keyframe[] = [];
    const gridKeyframes: Keyframe[] = [];

    for (let index = 0; index < points.length; index++) {
      const point = points[index];
      if (!point) continue;
      const dx = point.x - start.x;
      const dy = point.y - start.y;

      const offset =
        index === points.length - 1 ? 1 : (index * CAMERA_SAMPLE_INTERVAL_MS) / durationMs;

      worldKeyframes.push({
        offset,
        transform: `translate3d(${point.x}px, ${point.y}px, 0) scale(${target.zoom})`,
      });
      gridKeyframes.push({
        offset,
        transform: `translate3d(${gridX + dx}px, ${gridY + dy}px, 0)`,
      });
    }

    const startViewport: CanvasViewport = { x: start.x, y: start.y, zoom: target.zoom };

    if (deps.prepareViewportAnimation && !deps.prepareViewportAnimation(startViewport, target)) {
      return false;
    }

    setWorldPlaneInteracting(worldPlane, true);

    let worldAnimation: Animation | null = null;
    let gridAnimation: Animation | null = null;

    try {
      const options: KeyframeAnimationOptions = {
        duration: durationMs,
        fill: "both",
      };

      worldAnimation = worldPlane.animate(worldKeyframes, options);
      gridAnimation = gridLayer.animate(gridKeyframes, options);
    } catch {
      worldAnimation?.cancel();
      gridAnimation?.cancel();
      setWorldPlaneInteracting(worldPlane, false);
      deps.finishViewportAnimation?.(startViewport);

      return false;
    }

    const world = worldAnimation;
    const grid = gridAnimation;

    if (!world || !grid) {
      world?.cancel();
      grid?.cancel();
      setWorldPlaneInteracting(worldPlane, false);
      deps.finishViewportAnimation?.(startViewport);

      return false;
    }

    compositorAnimations = [world, grid];
    activeMode = mode;

    world.onfinish = () => {
      if (compositorAnimations[0] !== world) return;

      for (const animation of compositorAnimations) animation.cancel();
      compositorAnimations = [];
      activeMode = "idle";
      setWorldPlaneInteracting(worldPlane, false);
      deps.finishViewportAnimation?.(target);
      deps.applyTransientViewport(target);
      deps.commitViewport(target);
    };

    return true;
  };

  const cancelAll = () => {
    stopAnimationLoop(false);
  };

  const animateToViewport = (target: CanvasViewport, durationMs = 260) => {
    stopAnimationLoop(false);

    const safeTarget: CanvasViewport = {
      x: Math.round(target.x),
      y: Math.round(target.y),
      zoom: clampCanvasZoom(target.zoom),
    };

    const start = deps.getCurrentViewport();
    const dx = safeTarget.x - start.x;
    const dy = safeTarget.y - start.y;
    const dz = safeTarget.zoom - start.zoom;

    if (
      !areSheetAnimationsAllowed() ||
      durationMs <= 0 ||
      (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(dz) < 0.005)
    ) {
      deps.applyTransientViewport(safeTarget);
      deps.commitViewport(safeTarget);

      return;
    }

    const frameCount = Math.ceil(durationMs / CAMERA_SAMPLE_INTERVAL_MS);

    if (Math.abs(dz) < 0.0005 && frameCount <= MAX_COMPOSITOR_FRAMES) {
      const points = Array.from({ length: frameCount + 1 }, (_, index) => {
        const progress = Math.min(1, (index * CAMERA_SAMPLE_INTERVAL_MS) / durationMs);
        const eased = lookupEaseOutCubic(progress);

        return { x: start.x + dx * eased, y: start.y + dy * eased };
      });

      if (startCompositorPanAnimation(points, durationMs, "flight", safeTarget)) return;
    }

    activeMode = "flight";
    setWorldPlaneInteracting(deps.getWorldPlane(), true);
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = lookupEaseOutCubic(progress);

      if (progress >= 1) {
        activeFrameId = null;
        activeMode = "idle";
        setWorldPlaneInteracting(deps.getWorldPlane(), false);
        deps.finishViewportAnimation?.(safeTarget);
        deps.applyTransientViewport(safeTarget);
        deps.commitViewport(safeTarget);

        return;
      }

      const dpr = getDisplayDpr();
      const nextX = snapToDevicePixel(start.x + dx * eased, dpr);
      const nextY = snapToDevicePixel(start.y + dy * eased, dpr);
      const nextZoom = Math.round((start.zoom + dz * eased) * 1000) / 1000;

      applyViewportIfChanged(deps, {
        x: nextX,
        y: nextY,
        zoom: nextZoom,
      });

      activeFrameId = dashboardFrames.request(step);
    };

    activeFrameId = dashboardFrames.request(step);
  };

  const queueSmoothFocalZoom = (deltaZoom: number, anchorX: number, anchorY: number) => {
    if (activeMode !== "zoom") {
      stopAnimationLoop(false);
    }

    const baseViewport = zoomTargetViewport ?? deps.getCurrentViewport();

    const nextTarget = computeFocalZoomViewport(
      baseViewport,
      baseViewport.zoom + deltaZoom,
      anchorX,
      anchorY,
    );

    if (!areSheetAnimationsAllowed()) {
      zoomTargetViewport = null;
      deps.applyTransientViewport(nextTarget);
      deps.commitViewport(nextTarget);

      return;
    }

    zoomTargetViewport = nextTarget;

    if (activeMode === "zoom" && activeFrameId !== null) {
      return;
    }

    activeMode = "zoom";
    setWorldPlaneInteracting(deps.getWorldPlane(), true);
    let lastTime = performance.now();

    const step = (now: number) => {
      const target = zoomTargetViewport;

      if (!target) {
        stopAnimationLoop(true);

        return;
      }

      const dt = Math.min(64, Math.max(1, now - lastTime));
      lastTime = now;

      const current = deps.getCurrentViewport();
      const alpha = lookupZoomAlpha(dt);

      const nextZoom = current.zoom + (target.zoom - current.zoom) * alpha;
      const nextX = current.x + (target.x - current.x) * alpha;
      const nextY = current.y + (target.y - current.y) * alpha;

      const done =
        Math.abs(target.zoom - nextZoom) < 0.003 &&
        Math.abs(target.x - nextX) < 0.6 &&
        Math.abs(target.y - nextY) < 0.6;

      if (done) {
        activeFrameId = null;
        activeMode = "idle";
        zoomTargetViewport = null;
        setWorldPlaneInteracting(deps.getWorldPlane(), false);
        deps.finishViewportAnimation?.(target);
        deps.applyTransientViewport(target);
        deps.commitViewport(target);

        return;
      }

      const dpr = getDisplayDpr();
      applyViewportIfChanged(deps, {
        x: snapToDevicePixel(nextX, dpr),
        y: snapToDevicePixel(nextY, dpr),
        zoom: Math.round(nextZoom * 1000) / 1000,
      });

      activeFrameId = dashboardFrames.request(step);
    };

    activeFrameId = dashboardFrames.request(step);
  };

  const startPanInertia = (velocityXPerMs: number, velocityYPerMs: number) => {
    stopAnimationLoop(false);

    const rawSpeed = Math.hypot(velocityXPerMs, velocityYPerMs);

    if (!areSheetAnimationsAllowed() || rawSpeed < MIN_INERTIA_SPEED_PX_PER_MS) {
      deps.commitViewport(deps.getCurrentViewport());

      return;
    }

    const scale =
      rawSpeed > MAX_INERTIA_SPEED_PX_PER_MS ? MAX_INERTIA_SPEED_PX_PER_MS / rawSpeed : 1;

    let vx = velocityXPerMs * scale;
    let vy = velocityYPerMs * scale;

    const initialVp = deps.getCurrentViewport();
    const zoom = initialVp.zoom;
    let previewVx = vx;
    let previewVy = vy;
    let previewX = initialVp.x;
    let previewY = initialVp.y;
    const compositorPoints: CameraKeyframe[] = [{ x: previewX, y: previewY }];
    const decay = lookupInertiaDecay(CAMERA_SAMPLE_INTERVAL_MS);

    for (let frame = 0; frame < MAX_COMPOSITOR_FRAMES; frame++) {
      previewVx *= decay;
      previewVy *= decay;

      if (previewVx * previewVx + previewVy * previewVy < STOP_INERTIA_SPEED_SQUARED) break;

      previewX += previewVx * CAMERA_SAMPLE_INTERVAL_MS;
      previewY += previewVy * CAMERA_SAMPLE_INTERVAL_MS;
      compositorPoints.push({ x: previewX, y: previewY });
    }

    const compositorTarget: CanvasViewport = {
      x: Math.round(previewX * 10) / 10,
      y: Math.round(previewY * 10) / 10,
      zoom,
    };

    if (
      compositorPoints.length > 1 &&
      startCompositorPanAnimation(
        compositorPoints,
        (compositorPoints.length - 1) * CAMERA_SAMPLE_INTERVAL_MS,
        "inertia",
        compositorTarget,
      )
    ) {
      return;
    }

    let floatX = initialVp.x;
    let floatY = initialVp.y;
    let lastTime = performance.now();
    activeMode = "inertia";
    setWorldPlaneInteracting(deps.getWorldPlane(), true);

    const step = (now: number) => {
      const dt = Math.min(48, Math.max(1, now - lastTime));
      lastTime = now;

      const decay = lookupInertiaDecay(dt);
      vx *= decay;
      vy *= decay;

      const speedSquared = vx * vx + vy * vy;

      if (speedSquared < STOP_INERTIA_SPEED_SQUARED) {
        activeFrameId = null;
        activeMode = "idle";

        const settled: CanvasViewport = {
          x: Math.round(floatX * 10) / 10,
          y: Math.round(floatY * 10) / 10,
          zoom,
        };

        setWorldPlaneInteracting(deps.getWorldPlane(), false);
        deps.finishViewportAnimation?.(settled);
        deps.applyTransientViewport(settled);
        deps.commitViewport(settled);

        return;
      }

      floatX += vx * dt;
      floatY += vy * dt;

      const dpr = getDisplayDpr();
      applyViewportIfChanged(deps, {
        x: snapToDevicePixel(floatX, dpr),
        y: snapToDevicePixel(floatY, dpr),
        zoom,
      });

      activeFrameId = dashboardFrames.request(step);
    };

    activeFrameId = dashboardFrames.request(step);
  };

  return {
    cancelAll,
    animateToViewport,
    queueSmoothFocalZoom,
    startPanInertia,
  };
}
