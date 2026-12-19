import { getDisplayDpr } from "@/lib/gpuDisplay";
import { INSTANCE_FLOATS } from "./webgl-stage";

export type WebGPUGrainStep =
  | "dust"
  | "sand"
  | "ember"
  | "pixel"
  | "vortex"
  | "snap"
  | "fling"
  | "stream"
  | "gather"
  | "rain"
  | "print"
  | "charge";

export type WebGPUFrameParams = {
  progress: number;
  a0: number;
  a1: number;
  srcDpr: number;
  x: number;
  y: number;
  w: number;
  h: number;
  ox: number;
  oy: number;
  maxR: number;
  maxD: number;
  vx: number;
  vy: number;
  tw: number;
  th: number;
  dir: number;
  offX: number;
  offY: number;
};

interface GpuBuffer {
  destroy: () => void;
}

interface GpuTextureView {
  readonly label?: string;
}

interface GpuBindGroupLayout {
  readonly label?: string;
}

interface GpuBindGroup {
  readonly label?: string;
}

interface GpuShaderModule {
  readonly label?: string;
}

interface GpuSampler {
  readonly label?: string;
}

interface GpuCommandBuffer {
  readonly label?: string;
}

interface GpuDeviceLostInfo {
  reason: string;
  message: string;
}

interface GpuTextureViewDescriptor {
  format?: string;
  dimension?: string;
}

interface GpuTextureDescriptor {
  size: number[];
  format: string;
  usage: number;
}

interface GpuBufferDescriptor {
  size: number;
  usage: number;
}

interface GpuBufferBinding {
  buffer: GpuBuffer;
  offset?: number;
  size?: number;
}

type GpuBindGroupResource = GpuBufferBinding | GpuTextureView | GpuSampler;

interface GpuBindGroupEntry {
  binding: number;
  resource: GpuBindGroupResource;
}

interface GpuBindGroupDescriptor {
  layout: GpuBindGroupLayout;
  entries: GpuBindGroupEntry[];
}

interface GpuComputePipelineDescriptor {
  layout: "auto" | GpuBindGroupLayout;
  compute: { module: GpuShaderModule; entryPoint: string };
}

interface GpuBlendComponent {
  srcFactor: string;
  dstFactor: string;
  operation: string;
}

interface GpuRenderPipelineDescriptor {
  layout: "auto" | GpuBindGroupLayout;
  vertex: { module: GpuShaderModule; entryPoint: string };
  fragment: {
    module: GpuShaderModule;
    entryPoint: string;
    targets: Array<{
      format: string;
      blend: { color: GpuBlendComponent; alpha: GpuBlendComponent };
    }>;
  };
  primitive: { topology: string; cullMode: string };
}

interface GpuSamplerDescriptor {
  addressModeU: string;
  addressModeV: string;
  magFilter: string;
  minFilter: string;
}

interface GpuRenderPassDescriptor {
  colorAttachments: Array<{
    view: GpuTextureView;
    clearValue: { r: number; g: number; b: number; a: number };
    loadOp: "clear";
    storeOp: "store";
  }>;
}

interface GpuImageCopySource {
  source: HTMLCanvasElement;
  flipY: boolean;
}

interface GpuImageCopyDestination {
  texture: GpuTexture;
  premultipliedAlpha: boolean;
}

interface GpuExtent3D {
  width: number;
  height: number;
  depthOrArrayLayers: number;
}

interface GpuCanvasConfiguration {
  device: GpuDevice;
  format: string;
  alphaMode: "premultiplied";
}

type GpuTexture = {
  createView: (descriptor?: GpuTextureViewDescriptor) => GpuTextureView;
  destroy: () => void;
};

type GpuPipeline = { getBindGroupLayout: (index: number) => GpuBindGroupLayout };

type GpuComputePass = {
  setPipeline: (pipeline: GpuPipeline) => void;
  setBindGroup: (index: number, group: GpuBindGroup) => void;
  dispatchWorkgroups: (count: number) => void;
  end: () => void;
};

type GpuRenderPass = {
  setPipeline: (pipeline: GpuPipeline) => void;
  setBindGroup: (index: number, group: GpuBindGroup) => void;
  draw: (vertexCount: number, instanceCount: number) => void;
  end: () => void;
};

type GpuCommandEncoder = {
  beginComputePass: () => GpuComputePass;
  beginRenderPass: (descriptor: GpuRenderPassDescriptor) => GpuRenderPass;
  finish: () => GpuCommandBuffer;
};

type GpuDevice = {
  queue: {
    writeBuffer: (buffer: GpuBuffer, offset: number, data: ArrayBufferView) => void;
    copyExternalImageToTexture: (
      source: GpuImageCopySource,
      destination: GpuImageCopyDestination,
      size: GpuExtent3D,
    ) => void;
    submit: (commands: GpuCommandBuffer[]) => void;
  };
  lost: Promise<GpuDeviceLostInfo>;
  createShaderModule: (descriptor: { code: string }) => GpuShaderModule;
  createComputePipelineAsync: (descriptor: GpuComputePipelineDescriptor) => Promise<GpuPipeline>;
  createRenderPipelineAsync: (descriptor: GpuRenderPipelineDescriptor) => Promise<GpuPipeline>;
  createBuffer: (descriptor: GpuBufferDescriptor) => GpuBuffer;
  createTexture: (descriptor: GpuTextureDescriptor) => GpuTexture;
  createBindGroup: (descriptor: GpuBindGroupDescriptor) => GpuBindGroup;
  createSampler: (descriptor: GpuSamplerDescriptor) => GpuSampler;
  createCommandEncoder: () => GpuCommandEncoder;
  destroy: () => void;
};

type GpuAdapter = { requestDevice: () => Promise<GpuDevice> };

type GpuEntry = {
  requestAdapter: (options: { powerPreference: "high-performance" }) => Promise<GpuAdapter | null>;
  getPreferredCanvasFormat: () => string;
};

type GpuCanvasContext = {
  configure: (options: GpuCanvasConfiguration) => void;
  getCurrentTexture: () => GpuTexture;
  unconfigure?: () => void;
};

type NavigatorWithGpu = Navigator & { gpu?: GpuEntry };

type WebGPUBurstResources = {
  count: number;
  stride: number;
  grain: number;
  sourceWidth: number;
  sourceHeight: number;
  variant: WebGPUGrainStep | null;
  sourceTexture: GpuTexture;
  grainDataBuffer: GpuBuffer | null;
  tintedTexture: GpuTexture | null;
  instanceBuffer: GpuBuffer;
  hostInstances: Float32Array | null;
  computeUniformBuffer: GpuBuffer | null;
  computeUniformData: Float32Array | null;
  computeBindGroup: GpuBindGroup | null;
  renderUniformBuffer: GpuBuffer;
  renderUniformData: Float32Array;
  renderBindGroup: GpuBindGroup;
  released: boolean;
};

export type WebGPUBurstResourcesHandle = WebGPUBurstResources;

type PendingDraw = { resources: WebGPUBurstResources; count: number };

const BUFFER_USAGE = {
  COPY_DST: 0x0008,
  UNIFORM: 0x0040,
  STORAGE: 0x0080,
};

const TEXTURE_USAGE = { COPY_DST: 0x02, TEXTURE_BINDING: 0x04, RENDER_ATTACHMENT: 0x10 };

const COMPUTE_VARIANT_IDS: Record<WebGPUGrainStep, number> = {
  dust: 0,
  sand: 1,
  ember: 2,
  pixel: 3,
  vortex: 4,
  snap: 5,
  fling: 6,
  stream: 7,
  gather: 8,
  rain: 9,
  print: 10,
  charge: 11,
};

const COMPUTE_WGSL = /* wgsl */ `
struct ComputeParams {
  frame: vec4<f32>,
  box: vec4<f32>,
  origin: vec4<f32>,
  motion: vec4<f32>,
  grainInfo: vec4<f32>,
  source: vec4<f32>,
  direction: vec4<f32>,
}

struct Instance {
  transform: vec4<f32>,
  uv: vec4<f32>,
  color: vec4<f32>,
}

@group(0) @binding(0) var<uniform> params: ComputeParams;
@group(0) @binding(1) var<storage, read> grainData: array<f32>;
@group(0) @binding(2) var<storage, read_write> instances: array<Instance>;

fn smoothStep(t: f32) -> f32 {
  return t * t * (3.0 - 2.0 * t);
}

fn easeOut(t: f32) -> f32 {
  let u = 1.0 - t;
  return 1.0 - u * u * u;
}

fn backOut(t: f32) -> f32 {
  let u = t - 1.0;
  return 1.0 + 2.7 * u * u * u + 1.7 * u * u;
}

fn canSkipBaseAlpha(variant: u32) -> bool {
  return variant == 0u || variant == 1u || variant == 4u || variant == 5u || variant == 6u || variant == 11u;
}

@compute @workgroup_size(64)
fn stepGrains(@builtin(global_invocation_id) invocation: vec3<u32>) {
  let index = invocation.x;
  let count = u32(params.grainInfo.z);
  if (index >= count) {
    return;
  }

  let stride = u32(params.grainInfo.y);
  let k = index * stride;
  let variant = u32(params.grainInfo.w);
  var t = (params.frame.x - grainData[k + 6u]) / grainData[k + 7u];
  t = clamp(t, 0.0, 1.0);
  var alpha = 1.0 - t * t * (3.0 - 2.0 * t);

  if (canSkipBaseAlpha(variant) && alpha <= 0.01) {
    instances[index] = Instance(vec4<f32>(0.0, 0.0, 0.0, 1.0), vec4<f32>(0.0), vec4<f32>(0.0, 0.0, 1.0, 0.0));
    return;
  }

  let x = params.box.x;
  let y = params.box.y;
  let w = params.box.z;
  let h = params.box.w;
  let lx = grainData[k];
  let ly = grainData[k + 1u];
  var cx = x + lx;
  var cy = y + ly;
  var size = 1.0;
  var rotation = 0.0;
  var tintK = 0.0;
  var dark = 0.0;
  var shade = 1.0;
  let r2 = grainData[k + 3u];
  let r3 = grainData[k + 4u];
  let r4 = grainData[k + 5u];

  switch variant {
    case 0u: {
      let e = t * t;
      cx += (50.0 + grainData[k + 3u] * 150.0) * e;
      cy += -(15.0 + grainData[k + 4u] * 110.0) * e + sin(t * 7.0 + r4 * 6.28) * 5.0 * t;
      size = 1.0 - t * 0.55;
      rotation = (r4 - 0.5) * 6.0 * e;
    }
    case 1u: {
      let e = t * t;
      cx += (grainData[k + 3u] - 0.3) * 30.0 * e;
      cy += (60.0 + grainData[k + 4u] * 220.0) * e;
      size = 1.0 - t * 0.3;
    }
    case 2u: {
      let e = t * t;
      cx += (grainData[k + 3u] - 0.5) * 40.0 * e + sin(t * 5.0 + r4 * 6.28) * 8.0 * t;
      cy += -(40.0 + grainData[k + 4u] * 140.0) * e;
      rotation = (r4 - 0.5) * 3.0 * e;
      var heat = 0.4;
      if (t < 0.12) {
        heat = t / 0.12;
      } else if (t < 0.35) {
        heat = 1.0 - ((t - 0.12) / 0.23) * 0.6;
      }
      tintK = heat * 0.8;
      var f = 0.0;
      if (t >= 0.2) {
        f = (t - 0.2) / 0.8;
      }
      size = 1.0 - f * f * (3.0 - 2.0 * f);
      alpha = 1.0;
    }
    case 3u: {
      let q = floor(t * 5.0) / 5.0;
      cx += (grainData[k + 3u] - 0.5) * 24.0 * q;
      cy += (grainData[k + 4u] - 0.5) * 24.0 * q;
      size = 1.0 - q;
      alpha = 1.0 - q * q;
    }
    case 4u: {
      let dx = lx - w * 0.5;
      let dy = ly - h * 0.5;
      let r0 = sqrt(dx * dx + dy * dy);
      let angle0 = atan2(dy, dx);
      let e = t * t;
      let angle = angle0 + e * (2.5 + grainData[k + 3u] * 1.5);
      let radius = r0 * (1.0 - e);
      cx = x + w * 0.5 + cos(angle) * radius;
      cy = y + h * 0.5 + sin(angle) * radius;
      size = 1.0 - t * 0.6;
      rotation = angle - angle0;
    }
    case 5u: {
      let u = 1.0 - t;
      let e = 1.0 - u * u * u;
      cx += grainData[k + 8u] * e;
      cy += grainData[k + 9u] * e - 20.0 * t * t;
      size = 1.0 - 0.6 * t;
      rotation = (r4 - 0.5) * 4.0 * e;
    }
    case 6u: {
      let e = t * t;
      let u = 1.0 - t;
      let m = 1.0 - u * u * u;
      cx += grainData[k + 8u] * e + grainData[k + 10u] * m;
      cy += grainData[k + 9u] * e + grainData[k + 11u] * m;
      size = 1.0 - 0.5 * t;
      rotation = grainData[k + 12u] * e;
    }
    case 7u: {
      let rx = x + lx;
      let ry = y + ly;
      let c1x = grainData[k + 8u];
      let c1y = grainData[k + 9u];
      let ex = grainData[k + 10u];
      let ey = grainData[k + 11u];
      if (params.direction.x == 0.0) {
        let u = smoothStep(t);
        let v = 1.0 - u;
        cx = v * v * rx + 2.0 * v * u * c1x + u * u * ex;
        cy = v * v * ry + 2.0 * v * u * c1y + u * u * ey;
        size = 1.0 - 0.7 * u;
        rotation = (r4 - 0.5) * 8.0 * u;
        alpha = select((1.0 - t) * 10.0, 1.0, t < 0.9);
      } else if (t >= 1.0) {
        alpha = 1.0;
      } else {
        let u = easeOut(t);
        let v = 1.0 - u;
        cx = v * v * ex + 2.0 * v * u * c1x + u * u * rx;
        cy = v * v * ey + 2.0 * v * u * c1y + u * u * ry;
        size = 0.3 + 0.7 * u;
        rotation = (r4 - 0.5) * 8.0 * v;
        alpha = smoothStep(min(1.0, t * 4.0));
      }
    }
    case 8u: {
      if (t >= 1.0) {
        alpha = 1.0;
      } else {
        let v = 1.0 - backOut(t);
        cx += grainData[k + 8u] * v;
        cy += grainData[k + 9u] * v;
        size = 1.0 - 0.6 * (1.0 - min(1.0, t * 1.5));
        rotation = (r4 - 0.5) * 4.0 * v;
        alpha = smoothStep(min(1.0, t * 2.5));
      }
    }
    case 9u: {
      if (t >= 1.0) {
        alpha = 1.0;
      } else {
        let land = 0.82;
        if (t < land) {
          let q = t / land;
          cx += grainData[k + 8u] * (1.0 - q);
          cy -= grainData[k + 9u] * (1.0 - q * q);
        } else {
          let q = (t - land) / (1.0 - land);
          cy -= sin(3.141592653589793 * q) * (1.5 + r4 * 2.5) * (1.0 - q);
        }
        alpha = smoothStep(min(1.0, t * 4.0));
      }
    }
    case 10u: {
      if (t >= 1.0) {
        alpha = 1.0;
      } else {
        let v = 1.0 - easeOut(t);
        cy -= 8.0 * v;
        size = 1.0 + 0.45 * v;
        tintK = 1.0 - smoothStep(t);
        alpha = smoothStep(min(1.0, t * 2.5));
      }
    }
    case 11u: {
      let c = clamp(params.frame.y, 0.0, 1.0);
      if (c > 0.0) {
        let c2 = c * c;
        let keep = 1.0 - t;
        let a = c2 * 2.5 * keep;
        cx += sin(params.frame.z * 0.05 + r4 * 6.28) * a;
        cy += cos(params.frame.z * 0.047 + r2 * 6.28) * a;
        let band = c * 12.0;
        let edge = grainData[k + 12u];
        if (edge < band) {
          let f = 1.0 - edge / band;
          let push = f * c * 6.0 * r3 * keep * (0.6 + 0.4 * sin(params.frame.z * 0.013 + r2 * 6.28));
          cx += grainData[k + 10u] * push;
          cy += grainData[k + 11u] * push;
          alpha *= 1.0 - 0.3 * f * c;
        }
        tintK = c2 * 0.85;
      }
      if (t > 0.0) {
        let u = 1.0 - t;
        let e = 1.0 - u * u * u;
        cx += grainData[k + 8u] * e;
        cy += grainData[k + 9u] * e - 20.0 * t * t;
        size = 1.0 - 0.6 * t;
        rotation = (r4 - 0.5) * 4.0 * e;
      }
    }
    default: {}
  }

  if (alpha <= 0.01 || size <= 0.0) {
    alpha = 0.0;
  }

  let srcDpr = params.frame.w;
  let grain = params.grainInfo.x;
  let sourceWidth = params.source.x;
  let sourceHeight = params.source.y;
  let halfGrainSource = grain * srcDpr * 0.5;
  let uvX = (grainData[k] * srcDpr - halfGrainSource) / sourceWidth;
  let uvY = (grainData[k + 1u] * srcDpr - halfGrainSource) / sourceHeight;
  var cosRotation = 1.0;
  var sinRotation = 0.0;
  if (rotation != 0.0) {
    cosRotation = cos(rotation);
    sinRotation = sin(rotation);
  }

  instances[index] = Instance(
    vec4<f32>(cx + params.source.z, cy + params.source.w, size, cosRotation),
    vec4<f32>(sinRotation, uvX, uvY, alpha),
    vec4<f32>(tintK, dark, shade, 0.0),
  );
}
`;

const RENDER_WGSL = /* wgsl */ `
struct RenderParams {
  viewportAndGrain: vec4<f32>,
  uvAndTint: vec4<f32>,
}

struct Instance {
  transform: vec4<f32>,
  uv: vec4<f32>,
  color: vec4<f32>,
}

struct VertexOut {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) alpha: f32,
  @location(2) tintK: f32,
  @location(3) dark: f32,
  @location(4) shade: f32,
  @location(5) paper: f32,
  @location(6) hasTinted: f32,
}

const CORNERS: array<vec2<f32>, 4> = array<vec2<f32>, 4>(
  vec2<f32>(-1.0, -1.0),
  vec2<f32>(1.0, -1.0),
  vec2<f32>(-1.0, 1.0),
  vec2<f32>(1.0, 1.0),
);

@group(0) @binding(0) var<uniform> params: RenderParams;
@group(0) @binding(1) var<storage, read> instances: array<Instance>;
@group(0) @binding(2) var sourceTexture: texture_2d<f32>;
@group(0) @binding(3) var tintedTexture: texture_2d<f32>;
@group(0) @binding(4) var imageSampler: sampler;

@vertex
fn vertexMain(
  @builtin(vertex_index) vertexIndex: u32,
  @builtin(instance_index) instanceIndex: u32,
) -> VertexOut {
  let instance = instances[instanceIndex];
  let corner = CORNERS[vertexIndex];
  let halfGrain = params.viewportAndGrain.z * 0.5 * instance.transform.z;
  let local = corner * halfGrain;
  let cosRotation = instance.transform.w;
  let sinRotation = instance.uv.x;
  let rotated = vec2<f32>(
    local.x * cosRotation - local.y * sinRotation,
    local.x * sinRotation + local.y * cosRotation,
  );
  let position = instance.transform.xy + rotated;
  let ndc = (position / params.viewportAndGrain.xy) * 2.0 - 1.0;

  var output: VertexOut;
  output.position = vec4<f32>(ndc.x, -ndc.y, 0.0, 1.0);
  output.uv = instance.uv.yz + (corner * 0.5 + 0.5) * vec2<f32>(params.viewportAndGrain.w, params.uvAndTint.x);
  output.alpha = instance.uv.w;
  output.tintK = instance.color.x;
  output.dark = instance.color.y;
  output.shade = instance.color.z;
  output.paper = instance.color.w;
  output.hasTinted = params.uvAndTint.y;
  return output;
}

@fragment
fn fragmentMain(input: VertexOut) -> @location(0) vec4<f32> {
  if (input.alpha <= 0.01) {
    discard;
  }

  if (input.paper > 0.001) {
    let paper = input.paper * (246.0 / 255.0);
    let paperRgb = max(
      vec3<f32>(0.0),
      vec3<f32>(paper - 5.0 / 255.0, paper - 3.0 / 255.0, paper),
    );
    let paperAlpha = clamp(input.alpha, 0.0, 1.0);
    return vec4<f32>(paperRgb * paperAlpha, paperAlpha);
  }

  let source = textureSampleLevel(sourceTexture, imageSampler, input.uv, 0.0);
  let baseAlpha = source.a * clamp(input.alpha, 0.0, 1.0);
  if (baseAlpha <= 0.002) {
    discard;
  }

  var rgb = source.rgb;
  if (input.dark > 0.005) {
    rgb = mix(rgb, vec3<f32>(0.0), clamp(input.dark, 0.0, 1.0));
  }

  if (input.tintK > 0.01 && input.hasTinted > 0.5) {
    let tinted = textureSampleLevel(tintedTexture, imageSampler, input.uv, 0.0);
    let tintAmount = clamp(input.tintK, 0.0, 1.0);
    rgb = mix(rgb, tinted.rgb, tintAmount * tinted.a);
    if (input.shade < 0.999) {
      let shadeAlpha = clamp((1.0 - input.shade) * 0.9, 0.0, 1.0);
      rgb = mix(rgb, vec3<f32>(0.102, 0.114, 0.141), shadeAlpha);
    }
  }

  return vec4<f32>(rgb * baseAlpha, baseAlpha);
}
`;

export class WebGPUDissolveStage {
  readonly canvas: HTMLCanvasElement;
  private readonly context: GpuCanvasContext;
  private readonly gpu: GpuEntry;
  private device: GpuDevice | null = null;
  private computePipeline: GpuPipeline | null = null;
  private renderPipeline: GpuPipeline | null = null;
  private sampler: GpuSampler | null = null;
  private encoder: GpuCommandEncoder | null = null;
  private pendingDraws: PendingDraw[] = [];
  private readonly burstResources = new Set<WebGPUBurstResources>();
  private format = "";
  private configured = false;
  private cssW = 1;
  private cssH = 1;
  private active = false;
  private ready = false;
  private failed = false;
  private disposed = false;

  static create(): WebGPUDissolveStage | null {
    if (typeof document === "undefined" || typeof navigator === "undefined") return null;

    // SAFETY: Chromium exposes navigator.gpu in WebGPU-capable environments; the feature check below handles absent support.
    const gpu = (navigator as NavigatorWithGpu).gpu;

    if (!gpu) return null;

    const canvas = document.createElement("canvas");
    canvas.width = 0;
    canvas.height = 0;
    canvas.className = "dissolve-overlay dissolve-overlay-webgpu";
    canvas.setAttribute("aria-hidden", "true");
    Object.assign(canvas.style, {
      position: "fixed",
      left: "0",
      top: "0",
      pointerEvents: "none",
      zIndex: "var(--dissolve-overlay-z, 2147483000)",
      transform: "translate3d(0, 0, 0)",
      backfaceVisibility: "hidden",
      visibility: "hidden",
    });

    // SAFETY: WebGPU browsers implement the "webgpu" canvas context with the methods represented by GpuCanvasContext.
    const context = (
      canvas as HTMLCanvasElement & {
        getContext(contextId: "webgpu"): GpuCanvasContext | null;
      }
    ).getContext("webgpu");

    if (!context) return null;

    document.body.appendChild(canvas);
    const stage = new WebGPUDissolveStage(canvas, context, gpu);
    void stage.initialize().catch(() => stage.disable());

    return stage;
  }

  private constructor(canvas: HTMLCanvasElement, context: GpuCanvasContext, gpu: GpuEntry) {
    this.canvas = canvas;
    this.context = context;
    this.gpu = gpu;
  }

  isReady(): boolean {
    return this.ready && !this.failed && !this.disposed;
  }

  private async initialize(): Promise<void> {
    const adapter = await this.gpu.requestAdapter({ powerPreference: "high-performance" });

    if (!adapter) throw new Error("WebGPU adapter unavailable");

    const device = await adapter.requestDevice();

    if (this.disposed) {
      device.destroy();

      return;
    }

    this.device = device;
    this.format = this.gpu.getPreferredCanvasFormat();

    const computeModule = device.createShaderModule({ code: COMPUTE_WGSL });
    const renderModule = device.createShaderModule({ code: RENDER_WGSL });

    const [computePipeline, renderPipeline] = await Promise.all([
      device.createComputePipelineAsync({
        layout: "auto",
        compute: { module: computeModule, entryPoint: "stepGrains" },
      }),
      device.createRenderPipelineAsync({
        layout: "auto",
        vertex: { module: renderModule, entryPoint: "vertexMain" },
        fragment: {
          module: renderModule,
          entryPoint: "fragmentMain",
          targets: [
            {
              format: this.format,
              blend: {
                color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
                alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
              },
            },
          ],
        },
        primitive: { topology: "triangle-strip", cullMode: "none" },
      }),
    ]);

    if (this.disposed) {
      device.destroy();

      return;
    }

    this.computePipeline = computePipeline;
    this.renderPipeline = renderPipeline;
    this.sampler = device.createSampler({
      addressModeU: "clamp-to-edge",
      addressModeV: "clamp-to-edge",
      magFilter: "linear",
      minFilter: "linear",
    });
    this.ready = true;
    device.lost.then(() => this.disable());
  }

  resize(): void {
    if (this.disposed || this.failed || typeof window === "undefined") return;
    const dpr = Math.min(2, getDisplayDpr());
    this.cssW = Math.max(1, window.innerWidth);
    this.cssH = Math.max(1, window.innerHeight);

    if (!this.active) {
      if (this.canvas.width !== 0 || this.canvas.height !== 0) {
        this.canvas.width = 0;
        this.canvas.height = 0;
      }

      this.canvas.style.width = "0px";
      this.canvas.style.height = "0px";

      return;
    }

    const width = Math.round(this.cssW * dpr);
    const height = Math.round(this.cssH * dpr);

    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    this.canvas.style.width = `${this.cssW}px`;
    this.canvas.style.height = `${this.cssH}px`;
  }

  createBurstResources(
    source: HTMLCanvasElement,
    tinted: HTMLCanvasElement | null,
    data: Float32Array,
    stride: number,
    count: number,
    grain: number,
    variant: WebGPUGrainStep | null,
  ): WebGPUBurstResourcesHandle | null {
    if (!this.isReady() || !this.device || source.width <= 0 || source.height <= 0 || count <= 0) {
      return null;
    }

    const device = this.device;
    const sampler = this.sampler;

    if (!sampler) return null;

    let sourceTexture: GpuTexture | null = null;
    let tintedTexture: GpuTexture | null = null;
    const buffers: GpuBuffer[] = [];

    try {
      const makeTexture = (canvas: HTMLCanvasElement) => {
        const texture = device.createTexture({
          size: [canvas.width, canvas.height, 1],
          format: "rgba8unorm",
          usage: TEXTURE_USAGE.TEXTURE_BINDING | TEXTURE_USAGE.COPY_DST,
        });

        try {
          device.queue.copyExternalImageToTexture(
            { source: canvas, flipY: false },
            { texture, premultipliedAlpha: false },
            { width: canvas.width, height: canvas.height, depthOrArrayLayers: 1 },
          );

          return texture;
        } catch (error) {
          texture.destroy();
          throw error;
        }
      };

      sourceTexture = makeTexture(source);
      tintedTexture = tinted ? makeTexture(tinted) : null;

      const instanceBuffer = device.createBuffer({
        size: count * INSTANCE_FLOATS * Float32Array.BYTES_PER_ELEMENT,
        usage: BUFFER_USAGE.STORAGE | BUFFER_USAGE.COPY_DST,
      });

      buffers.push(instanceBuffer);

      const renderUniformBuffer = device.createBuffer({
        size: 32,
        usage: BUFFER_USAGE.UNIFORM | BUFFER_USAGE.COPY_DST,
      });

      buffers.push(renderUniformBuffer);

      const renderUniformData = new Float32Array(8);

      const renderBindGroup = device.createBindGroup({
        layout: this.renderPipeline!.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: renderUniformBuffer } },
          { binding: 1, resource: { buffer: instanceBuffer } },
          { binding: 2, resource: sourceTexture.createView() },
          { binding: 3, resource: (tintedTexture ?? sourceTexture).createView() },
          { binding: 4, resource: sampler },
        ],
      });

      let dataBuffer: GpuBuffer | null = null;
      let computeUniformBuffer: GpuBuffer | null = null;
      let computeUniformData: Float32Array | null = null;
      let computeBindGroup: GpuBindGroup | null = null;

      if (variant) {
        dataBuffer = device.createBuffer({
          size: data.byteLength,
          usage: BUFFER_USAGE.STORAGE | BUFFER_USAGE.COPY_DST,
        });
        buffers.push(dataBuffer);
        device.queue.writeBuffer(dataBuffer, 0, data);
        computeUniformBuffer = device.createBuffer({
          size: 112,
          usage: BUFFER_USAGE.UNIFORM | BUFFER_USAGE.COPY_DST,
        });
        buffers.push(computeUniformBuffer);
        computeUniformData = new Float32Array(28);
        computeBindGroup = device.createBindGroup({
          layout: this.computePipeline!.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: computeUniformBuffer } },
            { binding: 1, resource: { buffer: dataBuffer } },
            { binding: 2, resource: { buffer: instanceBuffer } },
          ],
        });
      }

      const resources: WebGPUBurstResources = {
        count,
        stride,
        grain,
        sourceWidth: source.width,
        sourceHeight: source.height,
        variant,
        sourceTexture,
        grainDataBuffer: dataBuffer,
        tintedTexture,
        instanceBuffer,
        hostInstances: variant ? null : new Float32Array(count * INSTANCE_FLOATS),
        computeUniformBuffer,
        computeUniformData,
        computeBindGroup,
        renderUniformBuffer,
        renderUniformData,
        renderBindGroup,
        released: false,
      };

      this.burstResources.add(resources);

      return resources;
    } catch (error) {
      sourceTexture?.destroy();
      tintedTexture?.destroy();

      for (const buffer of buffers) buffer.destroy();
      throw error;
    }
  }

  beginFrame(): void {
    if (!this.isReady() || !this.device) throw new Error("WebGPU stage is not ready");
    this.active = true;
    this.resize();

    if (!this.configured) {
      this.context.configure({
        device: this.device,
        format: this.format,
        alphaMode: "premultiplied",
      });
      this.configured = true;
    }

    this.encoder = this.device.createCommandEncoder();
    this.pendingDraws = [];
  }

  drawComputedBurst(resources: WebGPUBurstResourcesHandle, frame: WebGPUFrameParams): void {
    if (
      !this.encoder ||
      !this.device ||
      !this.computePipeline ||
      !resources.computeUniformBuffer ||
      !resources.computeUniformData ||
      !resources.computeBindGroup
    ) {
      throw new Error("WebGPU compute resources are unavailable");
    }

    const uniforms = resources.computeUniformData;
    uniforms[0] = frame.progress;
    uniforms[1] = frame.a0;
    uniforms[2] = frame.a1;
    uniforms[3] = frame.srcDpr;
    uniforms[4] = frame.x;
    uniforms[5] = frame.y;
    uniforms[6] = frame.w;
    uniforms[7] = frame.h;
    uniforms[8] = frame.ox;
    uniforms[9] = frame.oy;
    uniforms[10] = frame.maxR;
    uniforms[11] = frame.maxD;
    uniforms[12] = frame.vx;
    uniforms[13] = frame.vy;
    uniforms[14] = frame.tw;
    uniforms[15] = frame.th;
    uniforms[16] = resources.grain;
    uniforms[17] = resources.stride;
    uniforms[18] = resources.count;
    uniforms[19] = COMPUTE_VARIANT_IDS[resources.variant!];
    uniforms[20] = resources.sourceWidth;
    uniforms[21] = resources.sourceHeight;
    uniforms[22] = frame.offX;
    uniforms[23] = frame.offY;
    uniforms[24] = frame.dir;

    this.device.queue.writeBuffer(resources.computeUniformBuffer, 0, uniforms);
    this.writeRenderUniforms(resources, frame);

    const pass = this.encoder.beginComputePass();
    pass.setPipeline(this.computePipeline);
    pass.setBindGroup(0, resources.computeBindGroup);
    pass.dispatchWorkgroups(Math.ceil(resources.count / 64));
    pass.end();
    this.pendingDraws.push({ resources, count: resources.count });
  }

  drawCpuBurst(
    resources: WebGPUBurstResourcesHandle,
    frame: WebGPUFrameParams,
    visibleCount: number,
  ): void {
    if (!this.encoder || !this.device || !resources.hostInstances) {
      throw new Error("WebGPU CPU fallback resources are unavailable");
    }

    if (visibleCount > 0) {
      this.device.queue.writeBuffer(
        resources.instanceBuffer,
        0,
        resources.hostInstances.subarray(0, visibleCount * INSTANCE_FLOATS),
      );
      this.writeRenderUniforms(resources, frame);
      this.pendingDraws.push({ resources, count: visibleCount });
    }
  }

  private writeRenderUniforms(resources: WebGPUBurstResources, frame: WebGPUFrameParams): void {
    const uniforms = resources.renderUniformData;
    uniforms[0] = this.cssW;
    uniforms[1] = this.cssH;
    uniforms[2] = resources.grain;
    uniforms[3] = (resources.grain * frame.srcDpr) / resources.sourceWidth;
    uniforms[4] = (resources.grain * frame.srcDpr) / resources.sourceHeight;
    uniforms[5] = resources.tintedTexture ? 1 : 0;
    uniforms[6] = 0;
    uniforms[7] = 0;
    this.device!.queue.writeBuffer(resources.renderUniformBuffer, 0, uniforms);
  }

  endFrame(): void {
    const encoder = this.encoder;
    const device = this.device;
    this.encoder = null;

    if (!encoder || !device || !this.isReady() || this.pendingDraws.length === 0) {
      this.pendingDraws = [];
      this.suspend();

      return;
    }

    try {
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: this.context.getCurrentTexture().createView(),
            clearValue: { r: 0, g: 0, b: 0, a: 0 },
            loadOp: "clear",
            storeOp: "store",
          },
        ],
      });

      pass.setPipeline(this.renderPipeline!);

      for (const draw of this.pendingDraws) {
        pass.setBindGroup(0, draw.resources.renderBindGroup);
        pass.draw(4, draw.count);
      }

      pass.end();
      device.queue.submit([encoder.finish()]);
      this.canvas.style.visibility = "visible";
    } catch {
      this.disable();
    } finally {
      this.pendingDraws = [];
    }
  }

  releaseBurstResources(resources: WebGPUBurstResourcesHandle | null | undefined): void {
    if (!resources || resources.released) return;
    resources.released = true;
    this.burstResources.delete(resources);

    const release = (resource: { destroy: () => void } | null | undefined) => {
      try {
        resource?.destroy();
      } catch {
        // Device teardown can invalidate handles before individual bursts are released.
      }
    };

    release(resources.sourceTexture);
    release(resources.tintedTexture);
    release(resources.grainDataBuffer);
    release(resources.instanceBuffer);
    release(resources.computeUniformBuffer);
    release(resources.renderUniformBuffer);
  }

  abortFrame(): void {
    this.encoder = null;
    this.pendingDraws = [];
    this.hide();
  }

  invalidate(): void {
    this.disable();
  }

  hide(): void {
    this.canvas.style.visibility = "hidden";
  }

  suspend(): void {
    this.active = false;
    this.hide();
    this.resize();
  }

  private disable(): void {
    if (this.disposed || this.failed) return;
    this.failed = true;
    this.ready = false;
    this.active = false;
    this.encoder = null;
    this.pendingDraws = [];
    this.canvas.style.visibility = "hidden";

    for (const resources of this.burstResources) this.releaseBurstResources(resources);

    try {
      this.context.unconfigure?.();
      this.device?.destroy();
    } catch {
      // A lost or unsupported device is already unusable; the WebGL/Canvas fallback remains active.
    }
    this.canvas.width = 0;
    this.canvas.height = 0;
    this.canvas.remove();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.ready = false;
    this.active = false;
    this.encoder = null;
    this.pendingDraws = [];

    for (const resources of this.burstResources) this.releaseBurstResources(resources);

    try {
      this.context.unconfigure?.();
      this.device?.destroy();
    } catch {
      // Ignore device teardown errors during page shutdown or after device loss.
    }
    this.canvas.width = 0;
    this.canvas.height = 0;
    this.canvas.remove();
  }
}
