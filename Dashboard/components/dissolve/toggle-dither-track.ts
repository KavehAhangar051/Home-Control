import { getDisplayDpr } from "@/lib/gpuDisplay";
import { clamp } from "./kit";

/**
 * 4x4 Bayer ordered-dither threshold matrix adapted from chatcn's StretchSwitch.
 * Drives the wavering ordered-dither flood in the square toggle track behind
 * the Dissolve grain thumb.
 */
const BAYER_4X4: readonly (readonly [number, number, number, number])[] = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

export interface ToggleDitherTrack {
  readonly canvas: HTMLCanvasElement;
  resize: (width: number, height: number, initialCov: number) => void;
  setColor: (onColor: string) => void;
  snap: (coverage: number) => void;
  step: (dt: number, targetCoverage: number, reduced: boolean, instant: boolean) => boolean;
  destroy: () => void;
}

export function createToggleDitherTrack(initialOn: boolean): ToggleDitherTrack {
  const canvas = document.createElement("canvas");
  canvas.className = "dissolve-toggle-on";
  canvas.setAttribute("aria-hidden", "true");
  canvas.width = 0;
  canvas.height = 0;

  let ctx: CanvasRenderingContext2D | null = null;
  let width = 0;
  let height = 0;
  let cols = 18;
  let rows = 10;
  let cw = 1;
  let ch = 1;
  let band = 20;
  let wobScale = 0.75;
  let xs = new Int32Array(0);
  let ys = new Int32Array(0);

  let accent = "#ededed";
  let covX = initialOn ? 1 : 0;
  let covV = 0;
  let phase = 0;
  let drawnKey = -1;

  const ensureContext = (): CanvasRenderingContext2D | null => {
    if (!ctx) {
      ctx = canvas.getContext("2d");
    }

    return ctx;
  };

  const draw = (front: number, act: number) => {
    const g = ensureContext();

    if (!g || canvas.width === 0 || canvas.height === 0) return;

    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);

    if (front <= -band + 0.5 && act < 0.01) {
      return;
    }

    g.fillStyle = accent;

    if (front >= width + band - 0.5 && act < 0.01) {
      g.fillRect(0, 0, canvas.width, canvas.height);

      return;
    }

    for (let j = 0; j < rows; j++) {
      const y = (j + 0.5) * ch;
      const yn = height > 0 ? (y / height) * 38 : 0;

      const wob =
        (Math.sin(yn * 0.2 + phase) * 3.5 * act + Math.sin(yn * 0.47 - phase * 1.3) * 1.5 * act) *
        wobScale;

      const bayerRow = BAYER_4X4[j & 3]!;
      const y0 = ys[j]!;
      const cellH = ys[j + 1]! - y0;

      if (cellH <= 0) continue;

      for (let i = 0; i < cols; i++) {
        const t = (front + wob - (i + 0.5) * cw) / band;

        if (t <= 0) continue;

        if (t >= 1 || t > (bayerRow[i & 3]! + 0.5) / 16) {
          const x0 = xs[i]!;
          const cellW = xs[i + 1]! - x0;

          if (cellW > 0) {
            g.fillRect(x0, y0, cellW, cellH);
          }
        }
      }
    }
  };

  const drawAtCurrentCoverage = () => {
    const front = -band + covX * (width + 2 * band);
    draw(front, 0);
    drawnKey = Math.round(front * 20);
  };

  return {
    canvas,
    resize(nextWidth, nextHeight, initialCov) {
      width = nextWidth;
      height = nextHeight;
      covX = clamp(initialCov, 0, 1);
      covV = 0;

      const dpr = Math.min(3, getDisplayDpr());
      const pxW = Math.max(1, Math.round(width * dpr));
      const pxH = Math.max(1, Math.round(height * dpr));

      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
      }

      cols = Math.max(14, Math.round(width / 2.45));
      rows = Math.max(8, Math.round(height / 2.45));
      cw = width / cols;
      ch = height / rows;
      band = Math.max(16, Math.round(width * 0.44));
      wobScale = Math.max(0.75, width / 58);

      // Snap grid lines to device pixels so Bayer dither cells never show seams.
      xs = new Int32Array(cols + 1);
      ys = new Int32Array(rows + 1);

      for (let i = 0; i <= cols; i++) {
        xs[i] = Math.round(i * cw * dpr);
      }

      for (let j = 0; j <= rows; j++) {
        ys[j] = Math.round(j * ch * dpr);
      }

      drawnKey = -1;
      drawAtCurrentCoverage();
    },
    setColor(onColor) {
      accent = onColor;
      drawnKey = -1;
      drawAtCurrentCoverage();
    },
    snap(coverage) {
      covX = clamp(coverage, 0, 1);
      covV = 0;
      drawnKey = -1;
      drawAtCurrentCoverage();
    },
    step(dt, targetCoverage, reduced, instant) {
      const clampedTarget = clamp(targetCoverage, 0, 1);

      if (instant) {
        covX = clampedTarget;
        covV = 0;
        const front = clampedTarget >= 0.5 ? width + band : -band;
        drawnKey = Math.round(front * 20);
        draw(front, 0);

        return true;
      }

      if (reduced) {
        covX = clampedTarget;
        covV = 0;
      } else {
        covV += (-26 * (covX - clampedTarget) - 9.6 * covV) * dt;
        covX = clamp(covX + covV * dt, -0.05, 1.05);
      }

      const act = reduced ? 0 : Math.min(1, Math.abs(covV) * 1.75);
      phase += dt * 7.2;

      const settled =
        act <= 0.01 && Math.abs(covX - clampedTarget) < 0.001 && Math.abs(covV) < 0.01;

      if (settled && (clampedTarget === 0 || clampedTarget === 1)) {
        covX = clampedTarget;
        covV = 0;
        const endFront = clampedTarget === 1 ? width + band : -band;
        const endKey = Math.round(endFront * 20);

        if (endKey !== drawnKey) {
          drawnKey = endKey;
          draw(endFront, 0);
        }

        return true;
      }

      const front = -band + covX * (width + 2 * band);
      const key = Math.round(front * 20) + Math.round(act * 100) * 100000;

      if (key !== drawnKey || act > 0.01) {
        drawnKey = key;
        draw(front, act);
      }

      return settled;
    },
    destroy() {
      canvas.width = 0;
      canvas.height = 0;
      canvas.remove();
      ctx = null;
    },
  };
}
