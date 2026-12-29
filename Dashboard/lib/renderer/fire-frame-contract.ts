import type { FireContractSource } from "./types";

export interface FireRenderContract {
  readonly source: FireContractSource;
  nextFrameSlot(frame: bigint, period: bigint): bigint;
  safeLuminanceMilli(base: bigint, pulse: bigint, scale: bigint): bigint;
  lerpCoordMilli(start: bigint, target: bigint, t: bigint): bigint;
  blendByte(a: bigint, b: bigint, t: bigint): bigint;
}

interface FireExports {
  next_frame_slot: (a: bigint, b: bigint) => bigint;
  safe_luminance_milli: (a: bigint, b: bigint, t: bigint) => bigint;
  lerp_coord_milli: (a: bigint, b: bigint, t: bigint) => bigint;
  blend_byte: (a: bigint, b: bigint, t: bigint) => bigint;
}

const U64_MAX = (1n << 64n) - 1n;

function bounded(value: bigint, max: bigint): void {
  if (value < 0n || value > max) throw new RangeError("Fire contract precondition violated");
}

function result(value: bigint, max: bigint): bigint {
  if (value < 0n || value > max) throw new RangeError("Fire contract postcondition violated");

  return value;
}

function createContract(wasm?: FireExports): FireRenderContract {
  return {
    source: wasm ? "fire-wasm" : "ts-contract-mirror",
    nextFrameSlot(frame, period) {
      bounded(period, U64_MAX);
      bounded(frame, U64_MAX);

      if (period === 0n || frame >= period) throw new RangeError("Fire frame out of range");

      return result(
        wasm ? wasm.next_frame_slot(frame, period) : (frame + 1n) % period,
        period - 1n,
      );
    },
    safeLuminanceMilli(a, b, t) {
      bounded(a, 1000n);
      bounded(b, 1000n);
      bounded(t, 1000n);

      return result(
        wasm ? wasm.safe_luminance_milli(a, b, t) : (a * (1000n - t) + b * t) / 1000n,
        1000n,
      );
    },
    lerpCoordMilli(a, b, t) {
      bounded(a, 100000n);
      bounded(b, 100000n);
      bounded(t, 1000n);

      return result(
        wasm ? wasm.lerp_coord_milli(a, b, t) : (a * (1000n - t) + b * t) / 1000n,
        100000n,
      );
    },
    blendByte(a, b, t) {
      bounded(a, 255n);
      bounded(b, 255n);
      bounded(t, 1000n);

      return result(wasm ? wasm.blend_byte(a, b, t) : (a * (1000n - t) + b * t) / 1000n, 255n);
    },
  };
}

export function createMirrorRenderContract(): FireRenderContract {
  return createContract();
}

function isFireExports(mod: FireExports): mod is FireExports {
  return (
    typeof mod.next_frame_slot === "function" &&
    typeof mod.safe_luminance_milli === "function" &&
    typeof mod.lerp_coord_milli === "function" &&
    typeof mod.blend_byte === "function"
  );
}

export async function loadFireRenderContract(): Promise<FireRenderContract> {
  // Fire's --ts wrapper embeds Wasm bytes and exports synchronous scalar functions.
  // The optional public asset is copied by fire:wasm; this URL also works in static exports.
  try {
    const base = process.env["NEXT_PUBLIC_DASHBOARD_BASE_PATH"] || "";
    const url = `${base}/wasm/render_bounds.mjs`;

    const mod: FireExports = await import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ url
    );

    if (isFireExports(mod)) {
      return createContract(mod);
    }
  } catch {
    /* Optional artifact is absent or unsupported. */
  }

  return createMirrorRenderContract();
}

export function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

export function toMilliBigInt(value: number, maxUnits = 1000): bigint {
  return BigInt(Number.isFinite(value) ? Math.max(0, Math.min(maxUnits, Math.round(value))) : 0);
}
