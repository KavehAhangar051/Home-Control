import { EASE_OUT } from "@/lib/ease";

// Source: https://microinteractions.dev/worm-dots/
// Where the trailing edge starts moving, as a fraction of a swipe. The leading edge reaches the next dot by then,
// and each edge's move lasts the rest: halfway through, the worm spans both dots.
const TRAIL_START = 0.5;

// A press that moves less than this is a tap. Fingers wobble more than a mouse, so touch gets more room.
const MOUSE_SLOP = 4;
const TOUCH_SLOP = 10;

// Release snap, and a tap's travel plus a little per extra dot crossed. Across these six dots at 60Hz, the worm
// then moves less than one dot per frame; in a flat 280ms a long jump skipped some.
const SNAP = 180;
const TRAVEL = 280;
const PER_DOT = 20;

// A scrub closes in on the pointer with this time constant, so a press far from the worm glides there.
// Once it has caught up, it follows the pointer exactly.
const CATCH_UP = 60;

// On touch, a dot waits this long before showing pressed, so a thumb scrolling the page past it doesn't light it up.
const PRESS_DELAY = 100;

// iOS follows a tap with a pointerenter of type mouse. The ring ignores mouse events this long after a touch.
const TOUCH_GHOST = 50;

// The slide is announced once the scroll has been still this long, never mid-swipe.
const ANNOUNCE_AFTER = 250;

// Solve the project curve for x.
const easeOut = (t: number) => {
  const at = (a: number, b: number, s: number) =>
    3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;

  let lo = 0;
  let hi = 1;
  let s = t;

  for (let i = 0; i < 20; i++) {
    const x = at(EASE_OUT[0], EASE_OUT[2], s);

    if (Math.abs(x - t) < 1e-5) break;

    if (x < t) lo = s;
    else hi = s;
    s = (lo + hi) / 2;
  }

  return at(EASE_OUT[1], EASE_OUT[3], s);
};

const clamp = (value: number, min = 0, max = 1) => Math.min(Math.max(value, min), max);
const smoothstep = (t: number) => t * t * (3 - 2 * t);

// Left to right only: in dir="rtl", scrollLeft runs negative and the mapping would need mirroring, so the
// markup fixes dir="ltr" on the carousel and lets each slide take its text direction from its content.
class WormDots extends HTMLElement {
  #controller: AbortController | undefined;

  connectedCallback() {
    this.#controller = new AbortController();
    const { signal } = this.#controller;
    const track = this.querySelector<HTMLElement>("[data-track]");
    const strip = this.querySelector<HTMLElement>("[data-strip]");
    const worm = this.querySelector<HTMLElement>("[data-worm]");
    const halo = this.querySelector<HTMLElement>("[data-ring]");
    const counter = this.querySelector<HTMLElement>("[data-counter]");
    const status = this.querySelector<HTMLElement>("[data-status]");
    const slides = [...this.querySelectorAll<HTMLElement>("[data-slide]")];
    const dots = [...this.querySelectorAll<HTMLButtonElement>("[data-dot]")];

    if (!track || !strip || !worm || !halo || slides.length < 2 || slides.length !== dots.length) {
      throw new Error("WormDots: needs a track, a strip, a worm, a ring, and one dot per slide.");
    }

    const count = slides.length;
    const last = count - 1;
    const reduceMotionMedia = matchMedia("(prefers-reduced-motion: reduce)");

    const reduceMotion = {
      get matches() {
        const dashboardMotion = document.documentElement.dataset["dashboardMotion"];

        return dashboardMotion !== undefined
          ? dashboardMotion === "reduced"
          : reduceMotionMedia.matches;
      },
    };

    const finePointer = matchMedia("(hover: hover) and (pointer: fine)");

    // Sizes come from the CSS. The custom properties are registered as <length>, so they compute to px
    // whatever unit they're written in. The distance between slides is cached here and refreshed on resize,
    // so no frame reads layout between its scrollLeft writes.
    let size = { dot: 0, pill: 0, gap: 0, ring: 0, step: 0 };

    const measure = () => {
      const style = getComputedStyle(this);
      const read = (name: string) => parseFloat(style.getPropertyValue(name)) || 0;
      size = {
        dot: read("--wd-dot"),
        pill: read("--wd-pill"),
        gap: read("--wd-gap"),
        ring: read("--wd-ring"),
        step: (slides[1]?.offsetLeft ?? 0) - (slides[0]?.offsetLeft ?? 0),
      };
    };

    // One value drives everything: the track's scroll position, in slides. A hidden component has no step yet.
    const position = () => (size.step > 0 ? clamp(track.scrollLeft / size.step, 0, last) : 0);

    let current = -1;
    // The position last drawn, so a resize can restore it, fraction included.
    let drawn = 0;
    let frame = 0;
    let driving = false;
    let pointer: number | undefined;

    // Hover: one ring behind the dots marks the dot nearest the mouse, the same one a click there picks,
    // and glides between dots instead of blinking. During a scrub it keeps following, showing where a release snaps.
    let hovered = -1;

    const placeRing = (index: number, instant: boolean) => {
      hovered = index;
      const pad = size.ring - size.dot;
      const width = index === current ? Math.max(size.ring, size.pill + pad) : size.ring;

      if (instant) halo.style.transition = "none";
      halo.style.transform = `translateX(${index * size.gap + size.gap / 2 - width / 2}px) scaleX(${width / size.ring})`;

      if (instant) {
        void halo.offsetWidth;
        halo.style.transition = "";
      }
    };

    const hideRing = () => {
      hovered = -1;
      halo.removeAttribute("data-visible");
    };

    // Once the scroll settles, the new slide is announced. If focus was on a dot, it moves to the current one
    // instead, which announces it, so the tab stop agrees with the worm. Keyboard and tap changes move focus
    // themselves and mark the slide as spoken before they move.
    let spoken = 0;
    let quiet = 0;

    const announceLater = () => {
      clearTimeout(quiet);
      quiet = window.setTimeout(() => {
        if (pointer !== undefined || current === spoken) return;
        spoken = current;

        if (strip.contains(document.activeElement)) dots[current]?.focus({ preventScroll: true });
        else if (status) status.textContent = `Slide ${current + 1} of ${count}`;
      }, ANNOUNCE_AFTER);
    };

    // The worm is a function of the scroll position and nothing else, so it never runs on its own clock:
    // let go of a swipe halfway and it stays stretched halfway. Scrolling back, the other edge leads by the same rule.
    const render = () => {
      const p = position();
      drawn = p;
      const i = Math.min(Math.floor(p), last);
      const f = p - i;
      const span = 1 - TRAIL_START;
      const lead = smoothstep(clamp(f / span));
      const trail = smoothstep(clamp((f - TRAIL_START) / span));
      const left = i * size.gap + size.gap / 2 - size.pill / 2 + size.gap * trail;
      const right = i * size.gap + size.gap / 2 + size.pill / 2 + size.gap * lead;
      // A box with the dots' radius rather than a clip-path, so both snap to the same pixels on a half-pixel row.
      worm.style.transform = `translateX(${left}px) scaleX(${(right - left) / size.pill})`;

      const nearest = Math.round(p);

      if (nearest === current) return;
      current = nearest;
      dots.forEach((dot, index) => {
        dot.tabIndex = index === nearest ? 0 : -1;

        if (index === nearest) dot.setAttribute("aria-current", "true");
        else dot.removeAttribute("aria-current");
      });

      if (counter) counter.textContent = `${nearest + 1} / ${count}`;

      if (hovered >= 0) placeRing(hovered, false);
      this.dispatchEvent(
        new CustomEvent("slidechange", { detail: { index: nearest }, bubbles: true }),
      );
    };

    track.addEventListener(
      "scroll",
      () => {
        render();
        announceLater();
      },
      { passive: true, signal },
    );

    // While the strip drives the scroll, snapping is off, or the browser would pull it back to a slide.
    const takeOver = () => {
      cancelAnimationFrame(frame);
      driving = true;
      track.style.scrollSnapType = "none";
    };

    const release = () => {
      cancelAnimationFrame(frame);
      driving = false;
      track.style.scrollSnapType = "";
    };

    // Each write draws the worm at once: the scroll event arrives a frame later, and the worm would trail the slides.
    const jump = (index: number) => {
      takeOver();
      track.scrollLeft = index * size.step;
      render();
      release();
    };

    const travel = (index: number, duration: number) => {
      const from = position();

      if (reduceMotion.matches || Math.abs(index - from) < 0.001) return jump(index);
      takeOver();
      const start = performance.now();

      const tick = (now: number) => {
        const t = clamp((now - start) / duration);
        track.scrollLeft = (from + (index - from) * easeOut(t)) * size.step;
        render();

        if (t < 1) frame = requestAnimationFrame(tick);
        else release();
      };

      frame = requestAnimationFrame(tick);
    };

    // A mouse press focuses the dot under it; focus moves to the dot the strip settles on, so it matches the tab stop.
    const settle = (index: number, duration: number) => {
      if (strip.contains(document.activeElement)) {
        spoken = index;
        dots[index]?.focus({ preventScroll: true });
      }

      travel(index, duration);
    };

    // Grabbing the slides mid-travel hands the scroll back to the browser: a finger or a pen on the track,
    // or a sideways wheel. A mouse can't drag a scroll container, and a vertical wheel scrolls the page,
    // so neither takes over: a click on a slide would otherwise stop the travel partway.
    const yieldToTrack = () => driving && pointer === undefined && release();
    track.addEventListener(
      "pointerdown",
      (event) => event.pointerType !== "mouse" && yieldToTrack(),
      { signal },
    );
    track.addEventListener(
      "wheel",
      (event) => Math.abs(event.deltaX) > Math.abs(event.deltaY) && yieldToTrack(),
      {
        passive: true,
        signal,
      },
    );

    // Measured from the first dot, so the strip's padding extends the hit area past both ends without shifting the mapping.
    const toPosition = (clientX: number) =>
      clamp((clientX - (dots[0]?.getBoundingClientRect().left ?? 0) - size.gap / 2) / size.gap, 0, last);

    // Scrub: press anywhere on the strip. A press that doesn't move is a tap and travels to the dot it went down on;
    // once it moves past the slop, the scroll follows the pointer in fractions and snaps on release.
    let downX = 0;
    let slop = MOUSE_SLOP;
    let goal = 0;
    // The dot a scrub started from, where Escape takes it back.
    let from = 0;
    let caught = false;
    let scrubbing = false;
    let pressed: HTMLElement | undefined;
    let pressTimer = 0;
    let lastTouch = -Infinity;

    const unpress = () => {
      clearTimeout(pressTimer);
      pressed?.removeAttribute("data-pressed");
      pressed = undefined;
    };

    const follow = () => {
      caught = false;
      let then = performance.now();

      const tick = (now: number) => {
        // Input is aligned to frames, so the frame's timestamp can precede the press that started the scrub.
        const elapsed = Math.max(now - then, 0);
        then = now;
        const p = position();

        // A twentieth of a slide is close enough to count as caught; from then on the slides are the pointer.
        if (!caught && Math.abs(goal - p) < 0.05) caught = true;
        const blend = reduceMotion.matches || caught ? 1 : 1 - Math.exp(-elapsed / CATCH_UP);
        track.scrollLeft = (p + (goal - p) * blend) * size.step;
        render();
        frame = requestAnimationFrame(tick);
      };

      frame = requestAnimationFrame(tick);
    };

    strip.addEventListener(
      "pointerdown",
      (event) => {
        // A second finger would make the scrub jump between them.
        if (pointer !== undefined || event.button !== 0) return;
        pointer = event.pointerId;
        downX = event.clientX;
        const fine = event.pointerType === "mouse";
        slop = fine ? MOUSE_SLOP : TOUCH_SLOP;
        // The dot a tap here travels to, so a press in the strip's padding past either end shows too.
        const target = dots[Math.round(toPosition(downX))];
        if (!target) return;
        pressed = target;

        if (fine) target.setAttribute("data-pressed", "");
        else
          pressTimer = window.setTimeout(
            () => target.setAttribute("data-pressed", ""),
            PRESS_DELAY,
          );
        strip.setPointerCapture(event.pointerId);
      },
      { signal },
    );

    strip.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerId !== pointer) return;

        if (!scrubbing) {
          if (Math.abs(event.clientX - downX) < slop) return;
          scrubbing = true;
          from = Math.round(position());
          unpress();
          takeOver();
          this.toggleAttribute("data-scrubbing", true);
          follow();
        }

        goal = toPosition(event.clientX);
      },
      { signal },
    );

    // A release commits: a tap travels to its dot, a scrub snaps to where the pointer let go.
    // A cancel, such as the page taking over a vertical swipe, commits nothing and settles where the scroll is.
    const end = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return;
      const committed = event.type === "pointerup";
      pointer = undefined;
      unpress();
      this.removeAttribute("data-scrubbing");

      if (hovered >= 0 && !strip.matches(":hover")) hideRing();
      const wasScrubbing = scrubbing;
      scrubbing = false;

      // Only the scrub's own loop: a tap still travelling from an earlier press keeps going.
      if (wasScrubbing) cancelAnimationFrame(frame);

      if (!committed) {
        if (wasScrubbing) travel(Math.round(position()), SNAP);

        return;
      }

      // From where the press went down, not where it lifted: a finger rolls a few pixels as it leaves the glass.
      if (!wasScrubbing) {
        const index = Math.round(toPosition(downX));
        settle(index, TRAVEL + PER_DOT * Math.max(Math.abs(index - position()) - 1, 0));

        return;
      }

      // From where the pointer let go, not where the catch-up has reached: a quick scrub can end before it arrives.
      settle(Math.round(goal), SNAP);
    };

    strip.addEventListener("pointerup", end, { signal });
    strip.addEventListener("pointercancel", end, { signal });
    strip.addEventListener("lostpointercapture", end, { signal });

    // Escape takes a scrub back to the dot it started from, and drops a press that hasn't moved yet.
    // It listens on the document: Safari doesn't focus a clicked button, so focus may be anywhere.
    // The release that follows finds no pointer and does nothing.
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Escape" || pointer === undefined) return;
        event.preventDefault();
        const id = pointer;
        pointer = undefined;
        unpress();
        this.removeAttribute("data-scrubbing");

        if (strip.hasPointerCapture(id)) strip.releasePointerCapture(id);

        if (scrubbing) travel(from, SNAP);
        scrubbing = false;
      },
      { signal },
    );

    // Remembers the last touch, so the mouse events iOS sends after it don't light up the ring.
    strip.addEventListener(
      "pointerup",
      (event) => {
        if (event.pointerType !== "mouse") lastTouch = performance.now();
      },
      { signal },
    );
    const afterTouch = () => performance.now() - lastTouch < TOUCH_GHOST;

    // Keyboard: Enter or Space on a dot goes there, arrows, Home, and End move one tab stop. None of it animates.
    strip.addEventListener(
      "click",
      (event) => {
        const target = event.target;

        if (!(target instanceof Element)) return;
        const dot = target.closest<HTMLButtonElement>("[data-dot]");

        if (!dot || event.detail !== 0) return;
        spoken = dots.indexOf(dot);
        jump(spoken);
      },
      { signal },
    );

    strip.addEventListener(
      "keydown",
      (event) => {
        let next: number | undefined;

        if (event.key === "ArrowRight") next = Math.min(current + 1, last);
        else if (event.key === "ArrowLeft") next = Math.max(current - 1, 0);
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = last;

        if (next === undefined) return;
        event.preventDefault();
        spoken = next;
        jump(next);
        dots[next]?.focus({ preventScroll: true });
      },
      { signal },
    );

    // Each visit fades in at the nearest dot rather than sliding over from where the last one ended.
    strip.addEventListener(
      "pointerenter",
      (event) => {
        if (event.pointerType !== "mouse" || !finePointer.matches || afterTouch()) return;
        placeRing(Math.round(toPosition(event.clientX)), true);
        halo.setAttribute("data-visible", "");
      },
      { signal },
    );

    strip.addEventListener(
      "pointermove",
      (event) => {
        if (hovered < 0 || event.pointerType !== "mouse" || afterTouch()) return;
        const index = Math.round(toPosition(event.clientX));

        if (index !== hovered) placeRing(index, false);
      },
      { signal },
    );

    strip.addEventListener("pointerleave", () => pointer === undefined && hideRing(), { signal });

    // Container changes resize the slides: keep the same position, fraction included, and redraw.
    const observer = new ResizeObserver(() => {
      measure();

      if (!driving) track.scrollLeft = drawn * size.step;
      render();
    });

    observer.observe(track);

    // Removed mid-interaction, nothing should be left half done for the next connection.
    signal.addEventListener("abort", () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(quiet);
      track.style.scrollSnapType = "";
      unpress();
      hideRing();
      this.removeAttribute("data-scrubbing");
    });

    measure();
    render();
  }

  disconnectedCallback() {
    this.#controller?.abort();
  }
}

if (!customElements.get("worm-dots")) customElements.define("worm-dots", WormDots);
