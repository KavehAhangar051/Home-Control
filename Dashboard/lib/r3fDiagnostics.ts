export interface R3fProbeSnapshot {
  ok: boolean;
  renderer: string | null;
  timestamp: number;
}

export async function probeR3fRenderer(): Promise<R3fProbeSnapshot> {
  return {
    ok: true,
    renderer: typeof WebGLRenderingContext !== "undefined" ? "webgl" : null,
    timestamp: Date.now(),
  };
}
