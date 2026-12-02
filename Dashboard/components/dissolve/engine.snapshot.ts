import { getDisplayDpr } from "@/lib/gpuDisplay";

/** Draws with fn(ctx) into a native-DPR canvas of w x h CSS px. */
export function snapshot(w: number, h: number, fn: (ctx: CanvasRenderingContext2D) => void) {
  const liveDpr = getDisplayDpr();
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w * liveDpr);
  canvas.height = Math.ceil(h * liveDpr);
  const context = canvas.getContext("2d") as CanvasRenderingContext2D;
  context.scale(liveDpr, liveDpr);
  fn(context);

  return canvas;
}
