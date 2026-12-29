import type {
  CameraTargetState,
  RenderBackendKind,
  RendererMetrics,
  SpatialLightNode,
} from "./types";

interface DualSpatialRendererOptions {
  container: HTMLElement;
  forceBackend?: RenderBackendKind;
  onMetrics?: (metrics: RendererMetrics) => void;
}

interface EnvironmentState {
  ambientHeat?: number;
  reducedMotion?: boolean;
  isDarkTheme?: boolean;
}

export class DualSpatialRenderer {
  private readonly container: HTMLElement;
  private readonly onMetrics?: ((metrics: RendererMetrics) => void) | undefined;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private nodes: readonly SpatialLightNode[] = [];
  private env: EnvironmentState = {};
  private rafId = 0;

  constructor(options: DualSpatialRendererOptions) {
    this.container = options.container;
    this.onMetrics = options.onMetrics;
  }

  public async init(): Promise<void> {
    if (typeof document === "undefined") return;
    const canvas = document.createElement("canvas");
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    this.container.innerHTML = "";
    this.container.appendChild(canvas);
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.draw();
    this.onMetrics?.({ backend: "canvas2d", fps: 60, drawCalls: this.nodes.length });
  }

  public setNodes(nodes: readonly SpatialLightNode[]): void {
    this.nodes = nodes;
    this.draw();
  }

  public setCameraTarget(_target: Partial<CameraTargetState>): void {
    this.draw();
  }

  public setEnvironment(env: EnvironmentState): void {
    this.env = { ...this.env, ...env };
    this.draw();
  }

  private draw(): void {
    const canvas = this.canvas;
    const ctx = this.ctx;
    if (!canvas || !ctx) return;

    const width = Math.max(1, this.container.clientWidth || 320);
    const height = Math.max(1, this.container.clientHeight || 200);
    const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = this.env.isDarkTheme === false ? "#f4f4f5" : "#141415";
    ctx.fillRect(0, 0, width, height);

    for (const node of this.nodes) {
      const px = width * 0.5 + node.x * 16;
      const py = height * 0.5 + node.y * 16;
      const radius = Math.max(18, (node.intensity ?? 1) * 42);
      const grad = ctx.createRadialGradient(px, py, 2, px, py, radius);
      const color = node.color ?? (node.active ? "#60a5fa" : "#52525b");
      grad.addColorStop(0, color);
      grad.addColorStop(1, "transparent");
      ctx.globalAlpha = node.active === false ? 0.25 : 0.65;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  public destroy(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.canvas?.remove();
    this.canvas = null;
    this.ctx = null;
  }
}
