"use client";

export interface WebglCapabilityProfile {
  supported: boolean;
  webglVersion: "WebGL 2" | "WebGL 1" | "نامشخص";
  renderer: string;
  vendor: string;
  isSoftwareGl: boolean;
  maxTextureSize: number | null;
}

const SOFTWARE_GL_PATTERN = /SwiftShader|llvmpipe|Mesa OffScreen|Software|Basic Render Driver/i;

let cachedProfile: WebglCapabilityProfile | null = null;

/**
 * Probes WebGL support, renderer identity, and software-rasterizer fallback once per session,
 * then immediately releases the temporary probe context via WEBGL_lose_context.
 */
export function probeWebglCapability(): WebglCapabilityProfile {
  if (cachedProfile) return cachedProfile;

  if (typeof document === "undefined") {
    return {
      supported: false,
      webglVersion: "نامشخص",
      renderer: "نامشخص",
      vendor: "نامشخص",
      isSoftwareGl: false,
      maxTextureSize: null,
    };
  }

  const canvas = document.createElement("canvas");
  let gl: WebGL2RenderingContext | WebGLRenderingContext | null = null;
  let webglVersion: WebglCapabilityProfile["webglVersion"] = "نامشخص";

  try {
    gl = canvas.getContext("webgl2", {
      powerPreference: "high-performance",
      failIfMajorPerformanceCaveat: false,
    }) as WebGL2RenderingContext | null;

    if (gl) {
      webglVersion = "WebGL 2";
    } else {
      gl = canvas.getContext("webgl", {
        powerPreference: "high-performance",
        failIfMajorPerformanceCaveat: false,
      }) as WebGLRenderingContext | null;

      if (gl) webglVersion = "WebGL 1";
    }
  } catch {
    gl = null;
  }

  if (!gl) {
    cachedProfile = {
      supported: false,
      webglVersion: "نامشخص",
      renderer: "غیرفعال",
      vendor: "نامشخص",
      isSoftwareGl: false,
      maxTextureSize: null,
    };

    return cachedProfile;
  }

  let renderer = String(gl.getParameter(gl.RENDERER) ?? "نامشخص");
  let vendor = String(gl.getParameter(gl.VENDOR) ?? "نامشخص");
  const maxTextureRaw = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const maxTextureSize = typeof maxTextureRaw === "number" ? maxTextureRaw : null;

  try {
    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");

    if (debugInfo) {
      const unmaskedRenderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
      const unmaskedVendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL);

      if (typeof unmaskedRenderer === "string" && unmaskedRenderer.trim()) {
        renderer = unmaskedRenderer.trim();
      }

      if (typeof unmaskedVendor === "string" && unmaskedVendor.trim()) {
        vendor = unmaskedVendor.trim();
      }
    }
  } catch {
    // Fall back to masked renderer/vendor strings when debug info is restricted.
  }

  try {
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    // Ignore context loss errors on cleanup.
  }

  cachedProfile = {
    supported: true,
    webglVersion,
    renderer,
    vendor,
    isSoftwareGl: SOFTWARE_GL_PATTERN.test(renderer),
    maxTextureSize,
  };

  return cachedProfile;
}
