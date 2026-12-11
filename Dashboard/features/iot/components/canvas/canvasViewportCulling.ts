import type { CanvasViewport } from "./canvasTypes";

interface CanvasNodeBounds {
  element: HTMLElement;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface CanvasViewportCuller {
  update: (viewport: CanvasViewport) => void;
  dispose: () => void;
}

const cullers = new WeakMap<HTMLElement, CanvasViewportCuller>();

function readNodeBounds(element: HTMLElement): CanvasNodeBounds {
  return {
    element,
    x: Number(element.dataset.canvasNodeX) || 0,
    y: Number(element.dataset.canvasNodeY) || 0,
    width: Number(element.dataset.canvasNodeWidth) || 0,
    height: Number(element.dataset.canvasNodeHeight) || 0,
  };
}

function createCanvasViewportCuller(container: HTMLElement, worldPlane: HTMLElement): CanvasViewportCuller {
  let nodes: CanvasNodeBounds[] = [];
  let latestViewport: CanvasViewport = { x: 0, y: 0, zoom: 1 };

  const apply = () => {
    const zoom = Math.max(0.001, latestViewport.zoom);
    const width = container.clientWidth / zoom;
    const height = container.clientHeight / zoom;
    const overscanX = Math.max(180, width * 0.65);
    const overscanY = Math.max(180, height * 0.65);
    const left = -latestViewport.x / zoom - overscanX;
    const top = -latestViewport.y / zoom - overscanY;
    const right = (container.clientWidth - latestViewport.x) / zoom + overscanX;
    const bottom = (container.clientHeight - latestViewport.y) / zoom + overscanY;

    for (let index = 0; index < nodes.length; index++) {
      const node = nodes[index];
      const element = node.element;
      const active = element.dataset.canvasNodeActive === "true";
      const visible =
        active ||
        !(node.x + node.width < left || node.x > right || node.y + node.height < top || node.y > bottom);
      const display = visible ? "" : "none";
      if (element.style.display !== display) element.style.display = display;
    }
  };

  const refresh = () => {
    const elements = worldPlane.querySelectorAll<HTMLElement>("[data-canvas-node='true']");
    nodes = [];
    for (let index = 0; index < elements.length; index++) nodes.push(readNodeBounds(elements[index]));
    apply();
  };

  const observer = typeof MutationObserver === "undefined" ? null : new MutationObserver(refresh);
  observer?.observe(worldPlane, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: [
      "data-canvas-node-x",
      "data-canvas-node-y",
      "data-canvas-node-width",
      "data-canvas-node-height",
      "data-canvas-node-active",
    ],
  });

  const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(apply);
  resizeObserver?.observe(container);
  refresh();

  return {
    update(viewport) {
      latestViewport = viewport;
      if (!observer) refresh();
      else apply();
    },
    dispose() {
      observer?.disconnect();
      resizeObserver?.disconnect();
      for (const node of nodes) {
        if (node.element.style.display === "none") node.element.style.display = "";
      }
      nodes = [];
    },
  };
}

/** Update node visibility from the camera without triggering React renders. */
export function updateCanvasNodeCulling(
  container: HTMLElement | null,
  worldPlane: HTMLElement | null,
  viewport: CanvasViewport,
): void {
  if (!container || !worldPlane) return;
  let culler = cullers.get(worldPlane);
  if (!culler) {
    culler = createCanvasViewportCuller(container, worldPlane);
    cullers.set(worldPlane, culler);
  }
  culler.update(viewport);
}

export function disposeCanvasNodeCulling(worldPlane: HTMLElement | null): void {
  if (!worldPlane) return;
  const culler = cullers.get(worldPlane);
  if (!culler) return;
  culler.dispose();
  cullers.delete(worldPlane);
}
