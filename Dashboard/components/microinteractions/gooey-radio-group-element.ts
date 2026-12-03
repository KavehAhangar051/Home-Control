// Source: https://microinteractions.dev/gooey-radio-group/
// The dot pours to the new ring as a drop: a head, a tail on the same curve
// 40ms later, and blobs between them that taper from head to tail.
const PITCH = 44;
const DURATION = 300;
const LAG = 40;
const FRAMES = 60;

// A cubic-bezier easing: find the curve's t for x, then return its y.
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const curve = (t: number, a: number, b: number) =>
    3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let low = 0;
    let high = 1;
    for (let i = 0; i < 20; i++) {
      const mid = (low + high) / 2;
      if (curve(mid, x1, x2) < x) low = mid;
      else high = mid;
    }
    return curve((low + high) / 2, y1, y2);
  };
}

const pour = bezier(0.65, 0, 0.35, 1);
// A choice made mid-pour keeps the drop moving: ease-out starts at speed instead of from rest.
const redirect = bezier(0.23, 1, 0.32, 1);
const clamp = (value: number) => Math.min(Math.max(value, 0), 1);
const reduceMotionMedia = matchMedia("(prefers-reduced-motion: reduce)");
const reduceMotion = {
  get matches() {
    return (
      document.documentElement.dataset.dashboardMotion === "reduced" || reduceMotionMedia.matches
    );
  },
};
let groups = 0;

class GooeyRadioGroup extends HTMLElement {
  #controller: AbortController | undefined;

  connectedCallback() {
    this.#controller = new AbortController();
    const { signal } = this.#controller;
    const radios = [...this.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    const blobs = [...this.querySelectorAll<HTMLElement>("[data-goo-blob]")];
    // The goo only shows while the drop moves, so the script owns the filter and gives each group its own id.
    const filter = this.querySelector("filter")!;
    filter.id = `goo-merge-${++groups}`;
    blobs[0].parentElement!.style.filter = `url(#${filter.id})`;
    const checked = radios.findIndex((radio) => radio.checked);
    let current: number | undefined = checked < 0 ? undefined : checked * PITCH;
    let animations: Animation[] = [];
    let positionAt: ((ms: number) => [number, number]) | undefined;
    let resetTimer: ReturnType<typeof setTimeout> | undefined;

    // WebKit drops :focus-visible when arrow keys move between radios, so track the keyboard here.
    // It stays set until the next pointer press: clearing it on pointer movement would hide Safari's focus ring.
    this.addEventListener("keydown", () => this.setAttribute("data-keyboard", ""), { signal });
    this.addEventListener("pointerdown", () => this.removeAttribute("data-keyboard"), { signal });

    this.addEventListener(
      "change",
      (event) => {
        const index = radios.indexOf(event.target as HTMLInputElement);
        if (index < 0) return;
        const to = index * PITCH;
        const from = current;
        // A new choice mid-pour starts from wherever the head and tail are now.
        const running = animations[0];
        const redirected = positionAt !== undefined && running?.playState === "running";
        let [head, tail] = [from ?? to, from ?? to];
        if (redirected) [head, tail] = positionAt!(Number(running.currentTime));
        animations.forEach((animation) => {
          animation.cancel();
        });
        animations = [];
        positionAt = undefined;
        current = to;
        // Arrow keys repeat faster than the drop travels, so a keyboard move lands at once.
        if (this.hasAttribute("data-keyboard") || reduceMotion.matches) return;
        // The new ring and label wait until the head is about 94% of the way there. The ease-out of a
        // redirect or a swell gets there in 130ms; the ease-in-out pour takes 225ms.
        this.style.setProperty(
          "--goo-arrive",
          redirected || from === undefined ? "130ms" : "225ms",
        );

        if (from === undefined) {
          // The first choice has nowhere to pour from, so the dot swells into its ring.
          // Scale only: the filter's alpha cut would turn a fade into a pop.
          animations = blobs.map((blob) =>
            blob.animate(
              [
                { transform: `translateY(${to}px) scale(0.3)` },
                { transform: `translateY(${to}px) scale(1)` },
              ],
              { duration: DURATION, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
            ),
          );
          return;
        }

        const ease = redirected ? redirect : pour;
        // A redirected tail is already moving, so it doesn't wait: head and tail close in on the
        // new ring from the current stretch and land together at 300ms.
        const lag = redirected ? 0 : LAG;
        const at = (ms: number): [number, number] => [
          head + (to - head) * ease(clamp(ms / DURATION)),
          tail + (to - tail) * ease(clamp((ms - lag) / DURATION)),
        ];
        positionAt = at;
        const keyframes: Keyframe[][] = blobs.map(() => []);
        for (let frame = 0; frame <= FRAMES; frame++) {
          const [y1, y2] = at((frame / FRAMES) * (DURATION + lag));
          // The tail thins as the drop stretches.
          const thin = Math.max(1 - Math.abs(y1 - y2) / (PITCH * 2.2), 0.3);
          blobs.forEach((_, index) => {
            const share = index / (blobs.length - 1);
            const scale = thin + (1 - thin) * share * share;
            keyframes[index].push({
              transform: `translateY(${y2 + (y1 - y2) * share}px) scale(${scale})`,
            });
          });
        }
        animations = blobs.map((blob, index) =>
          blob.animate(keyframes[index], { duration: DURATION + lag, easing: "linear" }),
        );
      },
      { signal },
    );

    // A form reset restores the default radio without a change event, once the reset event is over.
    // The resting dot follows it through CSS; the next pour has to start from it too.
    this.closest("form")?.addEventListener(
      "reset",
      () => {
        // The reset lands without a drop, so the new ring doesn't wait for one.
        this.style.setProperty("--goo-arrive", "0ms");
        clearTimeout(resetTimer);
        resetTimer = setTimeout(() => {
          animations.forEach((animation) => {
            animation.cancel();
          });
          animations = [];
          positionAt = undefined;
          const index = radios.findIndex((radio) => radio.checked);
          current = index < 0 ? undefined : index * PITCH;
        });
      },
      { signal },
    );

    signal.addEventListener("abort", () => {
      animations.forEach((animation) => {
        animation.cancel();
      });
      clearTimeout(resetTimer);
    });
  }

  disconnectedCallback() {
    this.#controller?.abort();
  }
}

if (!customElements.get("gooey-radio-group"))
  customElements.define("gooey-radio-group", GooeyRadioGroup);

export {};
