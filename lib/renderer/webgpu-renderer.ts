import { INSTANCE_BYTE_STRIDE, type SpatialInstanceBuffer } from "./spatial-buffer";
import type { FrameUniforms } from "./types";
import {
  GPU_BUFFER_USAGE,
  type GPUBufferHandle,
  type GPUBindGroupHandle,
  type GPUContextHandle,
  type GPUDeviceHandle,
  type GPUNavigatorHandle,
  type GPUPipelineHandle,
} from "./webgpu-types";

const SHADER = `
struct Frame { viewport: vec2f, camera: vec2f, time: f32, zoom: f32, lum: f32, heat: f32, reduced: f32, dark: f32, pad: vec2f };
@group(0) @binding(0) var<uniform> u: Frame;
@vertex fn heatVertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  var p = array<vec2f, 3>(vec2f(-1.,-1.), vec2f(3.,-1.), vec2f(-1.,3.));
  return vec4f(p[i], 0., 1.);
}
@fragment fn heatFragment(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let uv = p.xy / max(u.viewport, vec2f(1.));
  let wave = 0.5 + 0.5 * sin(u.time * 0.85 * (1. - u.reduced) + uv.x * 3.14159);
  let glow = clamp(u.heat * (0.65 + 0.25 * wave) * u.lum, 0., 1.);
  let base = mix(vec3f(.94,.955,.975), vec3f(.045,.055,.085), u.dark);
  let warm = mix(vec3f(.99,.91,.82), vec3f(.16,.09,.05), u.dark);
  let vignette = 1. - smoothstep(.15,.95,length(uv - vec2f(.5)));
  let grid = min(abs(fract(uv.x * 24.) - .5), abs(fract(uv.y * 24.) - .5));
  let line = 1. - smoothstep(0., .035, grid);
  return vec4f(mix(mix(base, warm, glow * vignette * .55), vec3f(.45,.52,.62), line * .05), 1.);
}
struct Input { @location(0) node: vec4f, @location(1) colorPhase: vec4f };
struct Output { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) color: vec3f, @location(2) alpha: f32 };
@vertex fn nodeVertex(@builtin(vertex_index) i: u32, input: Input) -> Output {
  var corners = array<vec2f, 6>(vec2f(-1.,-1.), vec2f(1.,-1.), vec2f(-1.,1.), vec2f(-1.,1.), vec2f(1.,-1.), vec2f(1.,1.));
  let corner = corners[i]; let vp = max(u.viewport, vec2f(1.));
  let center = (input.node.xy - u.camera) * u.zoom + vec2f(.5);
  let pulse = 1. + .14 * sin(u.time * 2.4 * (1. - u.reduced) + input.colorPhase.w * 6.28318);
  let radius = input.node.z * min(vp.x,vp.y) * u.zoom * pulse;
  var out: Output;
  out.pos = vec4f(center.x * 2. - 1. + corner.x * radius * 2. / vp.x, 1. - center.y * 2. + corner.y * radius * 2. / vp.y, 0., 1.);
  out.uv = corner; out.color = input.colorPhase.rgb; out.alpha = clamp(input.node.w * u.lum, 0., 1.); return out;
}
@fragment fn nodeFragment(input: Output) -> @location(0) vec4f {
  let d = length(input.uv); if (d > 1.) { discard; }
  let halo = pow(max(0., 1. - d), 2.2); let core = 1. - smoothstep(0., .28, d);
  return vec4f(mix(input.color, vec3f(1.,.98,.94), core * .65), clamp((halo * .72 + core * .55) * input.alpha, 0., 1.));
}`;

export class WebGPUSpatialRenderer {
  private readonly uniforms = new Float32Array(12);
  private destroyed = false;
  private device: GPUDeviceHandle;
  private context: GPUContextHandle;
  private uniformBuffer: GPUBufferHandle;
  private instanceBuffer: GPUBufferHandle;
  private heat: GPUPipelineHandle;
  private nodes: GPUPipelineHandle;
  private heatGroup: GPUBindGroupHandle;
  private nodeGroup: GPUBindGroupHandle;
  private constructor(
    device: GPUDeviceHandle,
    context: GPUContextHandle,
    uniformBuffer: GPUBufferHandle,
    instanceBuffer: GPUBufferHandle,
    heat: GPUPipelineHandle,
    nodes: GPUPipelineHandle,
    heatGroup: GPUBindGroupHandle,
    nodeGroup: GPUBindGroupHandle,
  ) {
    this.device = device;
    this.context = context;
    this.uniformBuffer = uniformBuffer;
    this.instanceBuffer = instanceBuffer;
    this.heat = heat;
    this.nodes = nodes;
    this.heatGroup = heatGroup;
    this.nodeGroup = nodeGroup;
  }
  static async attach(
    canvas: HTMLCanvasElement,
    capacity: number,
    onLost: (reason: string) => void,
  ): Promise<WebGPUSpatialRenderer | null> {
    // Browser implementations expose WebGPU before all DOM typings do.
    const navigatorValue: unknown = navigator;
    // SAFETY: navigator is a browser Navigator; gpu is optional across implementations.
    const gpu = (navigatorValue as { gpu?: GPUNavigatorHandle }).gpu;

    if (!gpu) return null;
    let device: GPUDeviceHandle | null = null;

    try {
      const adapter = await gpu.requestAdapter({ powerPreference: "high-performance" });

      if (!adapter) return null;
      device = await adapter.requestDevice();
      const format = gpu.getPreferredCanvasFormat();
      const module = device.createShaderModule({ code: SHADER });

      const heat = await device.createRenderPipelineAsync({
        layout: "auto",
        vertex: { module, entryPoint: "heatVertex" },
        fragment: { module, entryPoint: "heatFragment", targets: [{ format }] },
        primitive: { topology: "triangle-list" },
      });

      const nodes = await device.createRenderPipelineAsync({
        layout: "auto",
        vertex: {
          module,
          entryPoint: "nodeVertex",
          buffers: [
            {
              arrayStride: INSTANCE_BYTE_STRIDE,
              stepMode: "instance",
              attributes: [
                { shaderLocation: 0, offset: 0, format: "float32x4" },
                { shaderLocation: 1, offset: 16, format: "float32x4" },
              ],
            },
          ],
        },
        fragment: {
          module,
          entryPoint: "nodeFragment",
          targets: [
            {
              format,
              blend: {
                color: {
                  srcFactor: "src-alpha",
                  dstFactor: "one-minus-src-alpha",
                  operation: "add",
                },
                alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
              },
            },
          ],
        },
        primitive: { topology: "triangle-list" },
      });

      device.pushErrorScope("validation");

      const uniformBuffer = device.createBuffer({
        size: 48,
        usage: GPU_BUFFER_USAGE.UNIFORM | GPU_BUFFER_USAGE.COPY_DST,
      });

      const instanceBuffer = device.createBuffer({
        size: capacity * INSTANCE_BYTE_STRIDE,
        usage: GPU_BUFFER_USAGE.VERTEX | GPU_BUFFER_USAGE.COPY_DST,
      });

      const entries = [{ binding: 0, resource: { buffer: uniformBuffer } }];
      // Auto-generated layouts are pipeline-specific, even for identical bindings.
      const heatGroup = device.createBindGroup({ layout: heat.getBindGroupLayout(0), entries });
      const nodeGroup = device.createBindGroup({ layout: nodes.getBindGroupLayout(0), entries });

      if (await device.popErrorScope()) throw new Error("WebGPU resource validation failed");
      // A canvas context cannot be reused for 2D after requesting WebGPU.
      // SAFETY: getContext accepts webgpu at runtime even when DOM typings omit it.
      const rawContext: unknown = canvas.getContext("webgpu" as "2d");
      // SAFETY: the webgpu context identifier returns GPUCanvasContext or null.
      const context = rawContext as GPUContextHandle | null;

      if (!context) throw new Error("WebGPU canvas unavailable");
      context.configure({ device, format, alphaMode: "opaque" });

      const renderer = new WebGPUSpatialRenderer(
        device,
        context,
        uniformBuffer,
        instanceBuffer,
        heat,
        nodes,
        heatGroup,
        nodeGroup,
      );

      void device.lost.then((info) => {
        if (!renderer.destroyed) onLost(info.message || info.reason || "device lost");
      });

      return renderer;
    } catch {
      device?.destroy();

      return null;
    }
  }
  render(frame: FrameUniforms, buffer: SpatialInstanceBuffer): number {
    const u = this.uniforms;
    u[0] = frame.viewportWidth;
    u[1] = frame.viewportHeight;
    u[2] = frame.cameraX;
    u[3] = frame.cameraY;
    u[4] = frame.timeSec;
    u[5] = frame.zoom;
    u[6] = frame.globalLuminance;
    u[7] = frame.ambientHeat;
    u[8] = frame.reducedMotion ? 1 : 0;
    u[9] = frame.isDarkTheme ? 1 : 0;
    this.device.queue.writeBuffer(this.uniformBuffer, 0, u);

    if (buffer.count)
      this.device.queue.writeBuffer(this.instanceBuffer, 0, buffer.data, 0, buffer.count * 8);
    const encoder = this.device.createCommandEncoder();

    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: this.context.getCurrentTexture().createView(),
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
          loadOp: "clear",
          storeOp: "store",
        },
      ],
    });

    pass.setPipeline(this.heat);
    pass.setBindGroup(0, this.heatGroup);
    pass.draw(3, 1, 0, 0);

    if (buffer.count) {
      pass.setPipeline(this.nodes);
      pass.setBindGroup(0, this.nodeGroup);
      pass.setVertexBuffer(0, this.instanceBuffer);
      pass.draw(6, buffer.count, 0, 0);
    }

    pass.end();
    this.device.queue.submit([encoder.finish()]);

    return buffer.count ? 2 : 1;
  }
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.uniformBuffer.destroy();
    this.instanceBuffer.destroy();
    this.context.unconfigure();
    this.device.destroy();
  }
}
