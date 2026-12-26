import { Canvas2DSpatialRenderer } from "./canvas2d-renderer";
import {
  clamp01,
  createMirrorRenderContract,
  loadFireRenderContract,
  toMilliBigInt,
  type FireRenderContract,
} from "./fire-frame-contract";
import { SpatialInstanceBuffer } from "./spatial-buffer";
import type {
  CameraTargetState,
  DualRendererOptions,
  FrameUniforms,
  RenderBackendKind,
  SpatialLightNode,
} from "./types";
import { WebGPUSpatialRenderer } from "./webgpu-renderer";

export class DualSpatialRenderer {
  private readonly buffer: SpatialInstanceBuffer;
  private contract: FireRenderContract = createMirrorRenderContract();
  private canvas: HTMLCanvasElement | null = null;
  private gpu: WebGPUSpatialRenderer | null = null;
  private fallback: Canvas2DSpatialRenderer | null = null;
  private backend: RenderBackendKind = "canvas2d";
  private current: CameraTargetState = { x: 0.5, y: 0.5, zoom: 1 };
  private target: CameraTargetState = { x: 0.5, y: 0.5, zoom: 1 };
  private reduced: boolean;
  private dark: boolean;
  private heat = 0.35;
  private slot = 0n;
  private raf = 0;
  private start = 0;
  private metricsAt = 0;
  private frames = 0;
  private dpr = 1;
  private destroyed = false;
  private observer: ResizeObserver | null = null;
  private readonly frame: FrameUniforms = {
    viewportWidth: 1,
    viewportHeight: 1,
    cameraX: 0.5,
    cameraY: 0.5,
    timeSec: 0,
    zoom: 1,
    globalLuminance: 0.82,
    ambientHeat: 0.35,
    reducedMotion: false,
    isDarkTheme: true,
    frameSlot: 0,
  };
  constructor(private options: DualRendererOptions) {
    this.buffer = new SpatialInstanceBuffer(options.maxInstances);
    this.reduced = Boolean(options.reducedMotion);
    this.dark = options.isDarkTheme ?? true;
  }
  async init(): Promise<RenderBackendKind> {
    this.contract = await loadFireRenderContract();

    if (this.destroyed) return this.backend;

    if (this.options.forceBackend !== "canvas2d") {
      const canvas = this.mountCanvas();
      let initializing = true;
      let earlyLoss = false;

      const gpu = await WebGPUSpatialRenderer.attach(canvas, this.buffer.capacity, (reason) => {
        if (initializing) earlyLoss = true;
        else this.activateFallback(reason);
      });

      initializing = false;

      if (earlyLoss) gpu?.destroy();

      if (this.destroyed) {
        gpu?.destroy();

        return this.backend;
      }

      if (gpu && !earlyLoss) {
        this.gpu = gpu;
        this.backend = "webgpu";
        this.options.onBackendChange?.("webgpu", "WebGPU active");
      }
    }

    if (!this.gpu) this.activateFallback("WebGPU unavailable");

    if (typeof ResizeObserver !== "undefined") {
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(this.options.container);
    }

    window.addEventListener("resize", this.resize);
    document.addEventListener("visibilitychange", this.visibility);
    this.start = performance.now();
    this.metricsAt = this.start;

    if (!document.hidden) this.raf = requestAnimationFrame(this.tick);

    return this.backend;
  }
  setNodes(nodes: readonly SpatialLightNode[]): void {
    this.buffer.pack(nodes);
  }
  setCameraTarget(target: Partial<CameraTargetState>): void {
    if (target.x !== undefined) this.target.x = clamp01(target.x);

    if (target.y !== undefined) this.target.y = clamp01(target.y);

    if (target.zoom !== undefined && Number.isFinite(target.zoom))
      this.target.zoom = Math.max(0.5, Math.min(4, target.zoom));
  }
  setEnvironment(params: {
    reducedMotion?: boolean;
    isDarkTheme?: boolean;
    ambientHeat?: number;
  }): void {
    if (params.reducedMotion !== undefined) this.reduced = params.reducedMotion;

    if (params.isDarkTheme !== undefined) this.dark = params.isDarkTheme;

    if (params.ambientHeat !== undefined) this.heat = clamp01(params.ambientHeat);
  }
  private mountCanvas(): HTMLCanvasElement {
    this.canvas?.remove();
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "width:100%;height:100%;display:block;pointer-events:none";
    canvas.setAttribute("aria-hidden", "true");
    this.options.container.appendChild(canvas);
    this.canvas = canvas;
    this.resize();

    return canvas;
  }
  private readonly resize = (): void => {
    if (!this.canvas) return;
    const rect = this.options.container.getBoundingClientRect();
    const limit = this.options.maxDpr;
    const maxDpr = limit && Number.isFinite(limit) ? Math.max(0.5, limit) : 2;
    this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const w = Math.max(1, Math.round(rect.width * this.dpr));
    const h = Math.max(1, Math.round(rect.height * this.dpr));

    if (this.canvas.width !== w) this.canvas.width = w;

    if (this.canvas.height !== h) this.canvas.height = h;
  };
  private activateFallback(reason: string): void {
    if (this.destroyed) return;
    this.gpu?.destroy();
    this.gpu = null;
    const canvas = this.mountCanvas();
    const context = canvas.getContext("2d", { alpha: false });
    this.fallback = context ? new Canvas2DSpatialRenderer(context) : null;
    this.backend = "canvas2d";
    this.options.onBackendChange?.("canvas2d", reason);
  }
  private readonly visibility = (): void => {
    if (document.hidden) {
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
    } else if (!this.destroyed && !this.raf) {
      this.metricsAt = performance.now();
      this.frames = 0;
      this.raf = requestAnimationFrame(this.tick);
    }
  };
  private readonly tick = (now: number): void => {
    if (this.destroyed || document.hidden) {
      this.raf = 0;

      return;
    }

    const f = this.frame;
    const time = (now - this.start) / 1000;

    try {
      this.slot = this.contract.nextFrameSlot(this.slot, 3600n);
      f.globalLuminance =
        Number(
          this.contract.safeLuminanceMilli(
            820n,
            BigInt(Math.round((0.5 + 0.5 * Math.sin(time * 1.5)) * 1000)),
            this.reduced ? 0n : 350n,
          ),
        ) / 1000;
      const step = this.reduced ? 1000n : 180n;
      this.current.x =
        Number(
          this.contract.lerpCoordMilli(
            toMilliBigInt(this.current.x * 100000, 100000),
            toMilliBigInt(this.target.x * 100000, 100000),
            step,
          ),
        ) / 100000;
      this.current.y =
        Number(
          this.contract.lerpCoordMilli(
            toMilliBigInt(this.current.y * 100000, 100000),
            toMilliBigInt(this.target.y * 100000, 100000),
            step,
          ),
        ) / 100000;
    } catch {
      this.contract = createMirrorRenderContract();
      this.slot = 0n;
      f.globalLuminance = 0.82;
    }
    this.current.zoom += (this.target.zoom - this.current.zoom) * (this.reduced ? 1 : 0.18);
    f.viewportWidth = this.canvas?.width ?? 1;
    f.viewportHeight = this.canvas?.height ?? 1;
    f.cameraX = this.current.x;
    f.cameraY = this.current.y;
    f.zoom = this.current.zoom;
    f.timeSec = time;
    f.ambientHeat = this.heat;
    f.reducedMotion = this.reduced;
    f.isDarkTheme = this.dark;
    f.frameSlot = Number(this.slot);
    let draws = 0;

    try {
      draws = this.gpu
        ? this.gpu.render(f, this.buffer)
        : (this.fallback?.render(f, this.buffer) ?? 0);
    } catch {
      if (this.gpu) this.activateFallback("WebGPU rendering failed");
    }
    this.frames++;

    if (now - this.metricsAt >= 500) {
      this.options.onMetrics?.({
        backend: this.backend,
        contractSource: this.contract.source,
        fps: Math.round((this.frames * 1000) / (now - this.metricsAt)),
        drawCalls: draws,
        instanceCount: this.buffer.count,
        dpr: this.dpr,
      });
      this.frames = 0;
      this.metricsAt = now;
    }

    this.raf = requestAnimationFrame(this.tick);
  };
  destroy(): void {
    this.destroyed = true;

    if (this.raf) cancelAnimationFrame(this.raf);
    this.observer?.disconnect();
    window.removeEventListener("resize", this.resize);
    document.removeEventListener("visibilitychange", this.visibility);
    this.gpu?.destroy();
    this.fallback?.destroy();
    this.canvas?.remove();
  }
}
