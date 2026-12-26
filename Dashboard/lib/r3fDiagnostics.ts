"use client";

export interface R3fProbeSnapshot {
  supported: boolean;
  webglVersion: "WebGL 2" | "WebGL 1" | "unavailable";
  renderer: string;
  vendor: string;
  isSoftwareGl: boolean;
  maxTextureSize: number | null;
  initMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  dpr: number;
}

const SOFTWARE_GL_PATTERN = /SwiftShader|llvmpipe|Mesa OffScreen|Software|Basic Render Driver/i;

/**
 * Headless on-demand Three.js WebGL renderer probe for developer diagnostics.
 * Dynamically loads `three` only when invoked, renders a single offscreen frame
 * to collect real WebGL/renderer metrics, and immediately disposes the GL context.
 */
export async function probeR3fRenderer(): Promise<R3fProbeSnapshot> {
  if (typeof document === "undefined") {
    return {
      supported: false,
      webglVersion: "unavailable",
      renderer: "unavailable",
      vendor: "unavailable",
      isSoftwareGl: false,
      maxTextureSize: null,
      initMs: 0,
      drawCalls: 0,
      triangles: 0,
      geometries: 0,
      textures: 0,
      dpr: 1,
    };
  }

  const startedAt = performance.now();
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;

  let gl: import("three").WebGLRenderer | null = null;
  let geometry: import("three").BoxGeometry | null = null;
  let material: import("three").MeshBasicMaterial | null = null;

  try {
    const THREE = await import("three");

    gl = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
    });
    gl.setPixelRatio(1);
    gl.setSize(64, 64, false);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 10);
    camera.position.z = 3;

    geometry = new THREE.BoxGeometry(1, 1, 1);
    material = new THREE.MeshBasicMaterial({ color: "#ffffff" });
    scene.add(new THREE.Mesh(geometry, material));

    gl.render(scene, camera);

    const rawContext = gl.getContext();

    const isWebgl2 =
      typeof WebGL2RenderingContext !== "undefined" && rawContext instanceof WebGL2RenderingContext;

    let renderer = String(rawContext.getParameter(rawContext.RENDERER) ?? "unknown");
    let vendor = String(rawContext.getParameter(rawContext.VENDOR) ?? "unknown");
    const maxTexRaw = rawContext.getParameter(rawContext.MAX_TEXTURE_SIZE);
    const maxTextureSize = Number.isFinite(maxTexRaw) ? Number(maxTexRaw) : null;

    try {
      const debugInfo = rawContext.getExtension("WEBGL_debug_renderer_info");

      if (debugInfo) {
        const unmaskedRenderer = String(
          rawContext.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) ?? "",
        ).trim();

        const unmaskedVendor = String(
          rawContext.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) ?? "",
        ).trim();

        if (unmaskedRenderer) {
          renderer = unmaskedRenderer;
        }

        if (unmaskedVendor) {
          vendor = unmaskedVendor;
        }
      }
    } catch {
      // Fall back to masked strings when WEBGL_debug_renderer_info is restricted.
    }

    const result: R3fProbeSnapshot = {
      supported: true,
      webglVersion: isWebgl2 ? "WebGL 2" : "WebGL 1",
      renderer,
      vendor,
      isSoftwareGl: SOFTWARE_GL_PATTERN.test(renderer),
      maxTextureSize,
      initMs: Math.round((performance.now() - startedAt) * 10) / 10,
      drawCalls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      geometries: gl.info.memory.geometries,
      textures: gl.info.memory.textures,
      dpr: gl.getPixelRatio(),
    };

    try {
      rawContext.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      // Ignore WebGL cleanup errors on synthetic contexts.
    }

    return result;
  } catch {
    return {
      supported: false,
      webglVersion: "unavailable",
      renderer: "unavailable",
      vendor: "unavailable",
      isSoftwareGl: false,
      maxTextureSize: null,
      initMs: Math.round((performance.now() - startedAt) * 10) / 10,
      drawCalls: 0,
      triangles: 0,
      geometries: 0,
      textures: 0,
      dpr: 1,
    };
  } finally {
    geometry?.dispose();
    material?.dispose();

    try {
      gl?.dispose();
    } catch {
      // Ignore disposal errors after failed WebGL initialization.
    }

    canvas.width = 0;
    canvas.height = 0;
  }
}
