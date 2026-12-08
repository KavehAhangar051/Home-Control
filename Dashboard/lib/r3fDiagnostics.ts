"use client";

import * as React from "react";
import * as THREE from "three";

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
 * Headless on-demand React Three Fiber renderer probe for developer optimization workflows.
 * Dynamically loads `@react-three/fiber` only when called, renders a single offscreen frame
 * to collect real WebGL/renderer metrics, and immediately disposes the root and GL context.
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

  const r3f = await import("@react-three/fiber");
  const root = r3f.createRoot(canvas);

  try {
    await root.configure({
      frameloop: "demand",
      dpr: 1,
      size: { width: 64, height: 64, top: 0, left: 0 },
      gl: {
        antialias: false,
        alpha: false,
        powerPreference: "high-performance",
      },
    });

    const probeElement = React.createElement(
      "mesh",
      null,
      React.createElement("boxGeometry", { args: [1, 1, 1] }),
      React.createElement("meshBasicMaterial", { color: "#ffffff" }),
    );

    const store = root.render(probeElement);
    const { gl, scene, camera } = store.getState();

    gl.render(scene, camera);

    const rawContext = gl.getContext();
    const isWebgl2 =
      typeof WebGL2RenderingContext !== "undefined" && rawContext instanceof WebGL2RenderingContext;
    let renderer = String(rawContext.getParameter(rawContext.RENDERER) ?? "unknown");
    let vendor = String(rawContext.getParameter(rawContext.VENDOR) ?? "unknown");
    const maxTexRaw = rawContext.getParameter(rawContext.MAX_TEXTURE_SIZE);
    const maxTextureSize = typeof maxTexRaw === "number" ? maxTexRaw : null;

    try {
      const debugInfo = rawContext.getExtension("WEBGL_debug_renderer_info");

      if (debugInfo) {
        const unmaskedRenderer = rawContext.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
        const unmaskedVendor = rawContext.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL);

        if (typeof unmaskedRenderer === "string" && unmaskedRenderer.trim()) {
          renderer = unmaskedRenderer.trim();
        }

        if (typeof unmaskedVendor === "string" && unmaskedVendor.trim()) {
          vendor = unmaskedVendor.trim();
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
      gl.dispose();
      rawContext.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      // Ignore WebGL cleanup errors on synthetic contexts.
    }

    // Ensure Three.js module side-effect reference remains explicit for tree-shaking safety
    if (THREE.REVISION.length === 0) return result;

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
    try {
      root.unmount();
    } catch {
      // Ignore unmount errors after failed WebGL initialization.
    }

    canvas.width = 0;
    canvas.height = 0;
  }
}
