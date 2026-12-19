/**
 * @file components/dissolve/webgl-stage.ts
 * @description Hardware-accelerated WebGL2 instanced GPU/VRAM renderer for the Dissolve grain
 * engine (`engine.ts`). Uploads burst snapshot textures once directly into GPU VRAM (`TEXTURE_2D`)
 * and renders up to 6,000 grains per burst in a single `drawArraysInstanced` GPU draw call at
 * full native physical display resolution (`getDisplayDpr()`) and native refresh rate (60Hz–360Hz).
 * Falls back transparently to the 2D overlay stage when WebGL2 is unavailable.
 */

import { getDisplayDpr } from "@/lib/gpuDisplay";

/** Floats packed per visible grain instance:
 * [0] cx (css px), [1] cy (css px), [2] scale, [3] cosRot, [4] sinRot,
 * [5] uvX (0..1), [6] uvY (0..1), [7] alpha, [8] tintK, [9] dark, [10] shade, [11] paper
 */
export const INSTANCE_FLOATS = 12;
const INSTANCE_STRIDE_BYTES = INSTANCE_FLOATS * Float32Array.BYTES_PER_ELEMENT;

const VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_corner;
layout(location = 1) in vec4 a_xform; // cx, cy, scale, cosRot
layout(location = 2) in vec4 a_uvfx;  // sinRot, uvX, uvY, alpha
layout(location = 3) in vec4 a_color; // tintK, dark, shade, paper

uniform vec2 u_viewport;
uniform float u_grainSize;
uniform vec2 u_uvSize;

out vec2 v_uv;
out float v_alpha;
out float v_tintK;
out float v_dark;
out float v_shade;
out float v_paper;

void main() {
  float halfG = u_grainSize * 0.5 * a_xform.z;
  vec2 local = a_corner * halfG;
  float cs = a_xform.w;
  float sn = a_uvfx.x;
  vec2 rot = vec2(
    local.x * cs - local.y * sn,
    local.x * sn + local.y * cs
  );
  vec2 pos = a_xform.xy + rot;
  vec2 ndc = (pos / u_viewport) * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);

  v_uv = a_uvfx.yz + (a_corner * 0.5 + 0.5) * u_uvSize;
  v_alpha = a_uvfx.w;
  v_tintK = a_color.x;
  v_dark = a_color.y;
  v_shade = a_color.z;
  v_paper = a_color.w;
}
`;

const FRAG_SRC = `#version 300 es
precision mediump float;

uniform sampler2D u_source;
uniform sampler2D u_tinted;
uniform float u_hasTinted;

in vec2 v_uv;
in float v_alpha;
in float v_tintK;
in float v_dark;
in float v_shade;
in float v_paper;

out vec4 outColor;

void main() {
  if (v_paper > 0.001) {
    float pv = v_paper * (246.0 / 255.0);
    vec3 paperRgb = max(vec3(0.0), vec3(pv - 5.0 / 255.0, pv - 3.0 / 255.0, pv));
    float a = clamp(v_alpha, 0.0, 1.0);
    outColor = vec4(paperRgb * a, a);
    return;
  }

  vec4 src = texture(u_source, v_uv);
  float baseAlpha = src.a * clamp(v_alpha, 0.0, 1.0);
  if (baseAlpha <= 0.002) discard;

  vec3 rgb = src.rgb;

  if (v_dark > 0.005) {
    rgb = mix(rgb, vec3(0.0), clamp(v_dark, 0.0, 1.0));
  }

  if (v_tintK > 0.01 && u_hasTinted > 0.5) {
    vec4 tinted = texture(u_tinted, v_uv);
    float k = clamp(v_tintK, 0.0, 1.0);
    rgb = mix(rgb, tinted.rgb, k * tinted.a);
    if (v_shade < 0.999) {
      float shadeA = clamp((1.0 - v_shade) * 0.9, 0.0, 1.0);
      rgb = mix(rgb, vec3(0.102, 0.114, 0.141), shadeA);
    }
  }

  outColor = vec4(rgb * baseAlpha, baseAlpha);
}
`;

export interface BurstGpuTextures {
  sourceTex: WebGLTexture;
  tintedTex: WebGLTexture | null;
  srcWidth: number;
  srcHeight: number;
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);

  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);

    return null;
  }

  return shader;
}

function uploadCanvasTexture(
  gl: WebGL2RenderingContext,
  canvas: HTMLCanvasElement,
): WebGLTexture | null {
  const tex = gl.createTexture();

  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.bindTexture(gl.TEXTURE_2D, null);

  return tex;
}

export class WebGLDissolveStage {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly quadVbo: WebGLBuffer;
  private readonly instanceVbo: WebGLBuffer;
  private readonly uViewport: WebGLUniformLocation | null;
  private readonly uGrainSize: WebGLUniformLocation | null;
  private readonly uUvSize: WebGLUniformLocation | null;
  private readonly uSource: WebGLUniformLocation | null;
  private readonly uTinted: WebGLUniformLocation | null;
  private readonly uHasTinted: WebGLUniformLocation | null;
  readonly instanceData: Float32Array;
  private contextLost = false;
  private disposed = false;
  private readonly onContextLost = () => {
    // Restoration invalidates every GPU handle. Keep the Canvas2D renderer active instead.
    this.contextLost = true;
    this.canvas.style.display = "none";
  };
  private cssW = 1;
  private cssH = 1;

  static create(maxGrains: number): WebGLDissolveStage | null {
    if (typeof document === "undefined") return null;

    const canvas = document.createElement("canvas");
    canvas.className = "dissolve-overlay dissolve-overlay-webgl";
    canvas.setAttribute("aria-hidden", "true");
    Object.assign(canvas.style, {
      position: "fixed",
      left: "0",
      top: "0",
      pointerEvents: "none",
      zIndex: "var(--dissolve-overlay-z, 2147483000)",
      transform: "translate3d(0, 0, 0)",
      backfaceVisibility: "hidden",
    });

    const gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: "default",
      desynchronized: true,
    });

    if (!gl) return null;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);

    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);

      if (fs) gl.deleteShader(fs);

      return null;
    }

    const program = gl.createProgram();

    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);

      return null;
    }

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);

      return null;
    }

    const vao = gl.createVertexArray();
    const quadVbo = gl.createBuffer();
    const instanceVbo = gl.createBuffer();

    if (!vao || !quadVbo || !instanceVbo) {
      if (vao) gl.deleteVertexArray(vao);

      if (quadVbo) gl.deleteBuffer(quadVbo);

      if (instanceVbo) gl.deleteBuffer(instanceVbo);
      gl.deleteProgram(program);

      return null;
    }

    gl.bindVertexArray(vao);

    // Static unit quad corners: triangle strip (-1,-1), (1,-1), (-1,1), (1,1)
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // Dynamic instanced VRAM buffer
    const instanceData = new Float32Array(maxGrains * INSTANCE_FLOATS);
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceVbo);
    gl.bufferData(gl.ARRAY_BUFFER, instanceData.byteLength, gl.DYNAMIC_DRAW);

    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, INSTANCE_STRIDE_BYTES, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(
      2,
      4,
      gl.FLOAT,
      false,
      INSTANCE_STRIDE_BYTES,
      4 * Float32Array.BYTES_PER_ELEMENT,
    );
    gl.vertexAttribDivisor(2, 1);

    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(
      3,
      4,
      gl.FLOAT,
      false,
      INSTANCE_STRIDE_BYTES,
      8 * Float32Array.BYTES_PER_ELEMENT,
    );
    gl.vertexAttribDivisor(3, 1);

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    document.body.appendChild(canvas);

    return new WebGLDissolveStage(canvas, gl, program, vao, quadVbo, instanceVbo, instanceData);
  }

  private constructor(
    canvas: HTMLCanvasElement,
    gl: WebGL2RenderingContext,
    program: WebGLProgram,
    vao: WebGLVertexArrayObject,
    quadVbo: WebGLBuffer,
    instanceVbo: WebGLBuffer,
    instanceData: Float32Array,
  ) {
    this.canvas = canvas;
    this.gl = gl;
    this.program = program;
    this.vao = vao;
    this.quadVbo = quadVbo;
    this.instanceVbo = instanceVbo;
    this.instanceData = instanceData;

    this.uViewport = gl.getUniformLocation(program, "u_viewport");
    this.uGrainSize = gl.getUniformLocation(program, "u_grainSize");
    this.uUvSize = gl.getUniformLocation(program, "u_uvSize");
    this.uSource = gl.getUniformLocation(program, "u_source");
    this.uTinted = gl.getUniformLocation(program, "u_tinted");
    this.uHasTinted = gl.getUniformLocation(program, "u_hasTinted");

    canvas.addEventListener("webglcontextlost", this.onContextLost);

    this.resize();
  }

  isReady(): boolean {
    return !this.contextLost && !this.gl.isContextLost();
  }

  resize(): void {
    const dpr = Math.min(2, getDisplayDpr());
    this.cssW = Math.max(1, window.innerWidth);
    this.cssH = Math.max(1, window.innerHeight);
    const pw = Math.round(this.cssW * dpr);
    const ph = Math.round(this.cssH * dpr);

    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }

    this.canvas.style.width = `${this.cssW}px`;
    this.canvas.style.height = `${this.cssH}px`;
  }

  uploadBurstTextures(
    source: HTMLCanvasElement,
    tinted: HTMLCanvasElement | null,
  ): BurstGpuTextures | null {
    if (!this.isReady() || source.width <= 0 || source.height <= 0) return null;
    const sourceTex = uploadCanvasTexture(this.gl, source);

    if (!sourceTex) return null;
    const tintedTex = tinted ? uploadCanvasTexture(this.gl, tinted) : null;

    if (tinted && !tintedTex) {
      this.gl.deleteTexture(sourceTex);

      return null;
    }

    return {
      sourceTex,
      tintedTex,
      srcWidth: source.width,
      srcHeight: source.height,
    };
  }

  releaseBurstTextures(textures: BurstGpuTextures | null | undefined): void {
    if (!textures) return;

    if (!this.gl.isContextLost()) {
      this.gl.deleteTexture(textures.sourceTex);

      if (textures.tintedTex) this.gl.deleteTexture(textures.tintedTex);
    }
  }

  beginFrame(): void {
    if (!this.isReady()) return;
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // biome-ignore lint/correctness/useHookAtTopLevel: WebGL2RenderingContext.useProgram is a WebGL API method, not a React hook
    gl.useProgram(this.program);
    gl.uniform2f(this.uViewport, this.cssW, this.cssH);
    gl.uniform1i(this.uSource, 0);
    gl.uniform1i(this.uTinted, 1);
  }

  drawBurst(
    textures: BurstGpuTextures,
    grainCss: number,
    uvSizeX: number,
    uvSizeY: number,
    count: number,
  ): void {
    if (!this.isReady() || count <= 0) return;
    const gl = this.gl;

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, textures.sourceTex);

    if (textures.tintedTex) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, textures.tintedTex);
      gl.uniform1f(this.uHasTinted, 1);
    } else {
      gl.uniform1f(this.uHasTinted, 0);
    }

    gl.uniform1f(this.uGrainSize, grainCss);
    gl.uniform2f(this.uUvSize, uvSizeX, uvSizeY);

    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.instanceData, 0, count * INSTANCE_FLOATS);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    gl.bindVertexArray(null);
  }

  clear(): void {
    if (!this.isReady()) return;
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /** Releases every resource owned by this stage when the Dissolve provider unmounts. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.removeEventListener("webglcontextlost", this.onContextLost);

    if (!this.gl.isContextLost()) {
      this.gl.deleteVertexArray(this.vao);
      this.gl.deleteBuffer(this.quadVbo);
      this.gl.deleteBuffer(this.instanceVbo);
      this.gl.deleteProgram(this.program);
    }

    // The context is no longer needed; explicitly release its GPU allocation.
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
    this.canvas.width = 0;
    this.canvas.height = 0;
    this.canvas.remove();
  }
}
