import type {
  CameraTargetState,
  RenderBackendKind,
  RendererMetrics,
  SpatialLightNode,
} from "./types";

export class DualSpatialRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private nodes: SpatialLightNode[] = [];
  private camera: CameraTargetState = { yaw: 0.6, pitch: 0.45, distance: 6 };
  private rafId = 0;

  constructor(canvas: HTMLCanvasElement, _opts?: { onMetrics?: (m: RendererMetrics) => void }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
  }

  getBackend(): RenderBackendKind {
    return "canvas2d";
  }
  setNodes(nodes: SpatialLightNode[]): void {
    this.nodes = nodes;
    this.render();
  }
  setCamera(camera: Partial<CameraTargetState>): void {
    this.camera = { ...this.camera, ...camera };
    this.render();
  }
  resize(width: number, height: number): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.floor(width * dpr));
    this.canvas.height = Math.max(1, Math.floor(height * dpr));
    this.render();
  }
  start(): void {
    const loop = () => {
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }
  render(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const { width, height } = this.canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#141415";
    ctx.fillRect(0, 0, width, height);
    for (const node of this.nodes) {
      const px = width * 0.5 + node.x * 40;
      const py = height * 0.5 + node.y * 40;
      ctx.beginPath();
      ctx.arc(px, py, node.active ? 10 : 6, 0, Math.PI * 2);
      ctx.fillStyle = node.active ? node.color : "#3f3f46";
      ctx.fill();
    }
  }
  dispose(): void {
    if (this.rafId) cancelAnimationFrame(this.rafId);
  }
}
