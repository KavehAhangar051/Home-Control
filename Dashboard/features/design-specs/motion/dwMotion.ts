/**
 * Motion kit — the same tiny interface the skill's headless player.html shim
 * provides (`kit.scene(id, { init, render })` plus seg/lerp/eo/ei/eio/clamp01/
 * stage/h/css). Scenes are pure functions of time: `render(t)` sets every
 * property from `t` alone, so a player can scrub to any frame and a headless
 * renderer can export MP4 later with the skill's adapter.
 */

export interface DwSceneDef {
  init(kit: DwKit): void;
  render(t: number, kit: DwKit): void;
}

export interface DwKit {
  readonly seg: (t: number, a: number, b: number) => number;
  readonly lerp: (a: number, b: number, p: number) => number;
  readonly eo: (x: number) => number;
  readonly ei: (x: number) => number;
  readonly eio: (x: number) => number;
  readonly clamp01: (x: number) => number;
  readonly stage: HTMLElement;
  readonly width: number;
  readonly height: number;
  h(html: string): HTMLElement;
  css(s: string): void;
  scene(id: string, def: DwSceneDef): void;
  readonly scenes: Readonly<Record<string, DwSceneDef>>;
}

/** Create the runtime kit bound to a stage element (1920×1080 by default). */
export function createDwKit(stage: HTMLElement, width = 1920, height = 1080): DwKit {
  const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
  const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
  const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
  const eo = (x: number) => 1 - (1 - x) ** 3;
  const ei = (x: number) => x * x * x;
  const eio = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
  const scenes: Record<string, DwSceneDef> = {};

  return {
    seg,
    lerp,
    eo,
    ei,
    eio,
    clamp01,
    stage,
    width,
    height,
    scenes,
    h: (html) => {
      const d = document.createElement("div");
      d.innerHTML = html.trim();

      // SAFETY: h() parses scene markup whose root is the mounted node.
      return d.firstElementChild as HTMLElement;
    },
    css: (s) => {
      const st = document.createElement("style");
      st.textContent = s;
      stage.appendChild(st);
    },
    scene: (id, def) => {
      scenes[id] = def;
    },
  };
}
