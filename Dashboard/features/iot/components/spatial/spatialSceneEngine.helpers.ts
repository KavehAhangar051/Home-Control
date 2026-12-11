/**
 * @file spatialSceneEngine.helpers.ts
 * @description WebGL detection and pure helpers for SpatialSceneEngine.
 */
import type { WebGLCapabilityCheck } from "./spatialSceneEngine.types";

export function detectWebGLSupport(): WebGLCapabilityCheck {
  if (typeof document === "undefined") {
    return { supported: false, isSoftwareGl: true };
  }

  try {
    const probeCanvas = document.createElement("canvas");
    const gl = probeCanvas.getContext("webgl2") ?? probeCanvas.getContext("webgl");

    if (!gl) return { supported: false, isSoftwareGl: true };

    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param) ?? "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();

    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);

    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: true };
  }
}
