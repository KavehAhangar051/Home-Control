import { INSTANCE_FLOAT_STRIDE, type SpatialInstanceBuffer } from "./spatial-buffer";
import type { FrameUniforms } from "./types";

export class Canvas2DSpatialRenderer {
  private ctx: CanvasRenderingContext2D;
  constructor(ctx: CanvasRenderingContext2D) {
    this.ctx = ctx;
  }
  render(frame: FrameUniforms, buffer: SpatialInstanceBuffer): number {
    const ctx = this.ctx;
    const w = frame.viewportWidth;
    const h = frame.viewportHeight;
    const min = Math.min(w, h);
    const motion = frame.reducedMotion ? 0 : 1;
    ctx.fillStyle = frame.isDarkTheme ? "#0c0e16" : "#f0f4f8";
    ctx.fillRect(0, 0, w, h);

    const heat = Math.min(
      0.42,
      frame.ambientHeat *
        (0.35 + 0.15 * (0.5 + 0.5 * Math.sin(frame.timeSec * 0.85 * motion))) *
        frame.globalLuminance,
    );

    const bg = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.65);
    bg.addColorStop(
      0,
      frame.isDarkTheme ? `rgba(255,138,61,${heat})` : `rgba(249,115,22,${heat * 0.55})`,
    );
    bg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = frame.isDarkTheme ? "rgba(100,128,168,.07)" : "rgba(100,116,139,.07)";
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let i = 1; i < 24; i++) {
      const x = (i * w) / 24;
      const y = (i * h) / 24;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }

    ctx.stroke();
    const data = buffer.data;

    for (let i = 0; i < buffer.count; i++) {
      const p = i * INSTANCE_FLOAT_STRIDE;
      const x = ((data[p]! - frame.cameraX) * frame.zoom + 0.5) * w;
      const y = ((data[p + 1]! - frame.cameraY) * frame.zoom + 0.5) * h;

      const radius = Math.max(
        1,
        data[p + 2]! *
          min *
          frame.zoom *
          (1 + 0.14 * Math.sin(frame.timeSec * 2.4 * motion + data[p + 7]! * 6.28318)),
      );

      const alpha = data[p + 3]! * frame.globalLuminance;

      if (alpha <= 0.005) continue;
      const r = Math.round(data[p + 4]! * 255);
      const g = Math.round(data[p + 5]! * 255);
      const b = Math.round(data[p + 6]! * 255);
      const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
      grad.addColorStop(0, `rgba(255,250,240,${Math.min(1, alpha * 0.92)})`);
      grad.addColorStop(0.28, `rgba(${r},${g},${b},${Math.min(1, alpha * 0.72)})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    return 1;
  }
  destroy(): void {}
}
