// Source: https://microinteractions.dev/plucked-underline/
// A longer string rings longer and lower, so each underline's timing comes from its own width.
const MS_PER_PX = 13;
const MIN_MS = 400;
const MAX_MS = 1200;

// iOS follows every tap with emulated mouse events, pointerenter included, so mouse input this soon after a
// touch is ignored. Shared by every underline: the emulated events can land on any of them.
const TOUCH_GRACE_MS = 50;
let touchedAt = -Infinity;

class PluckedUnderline extends HTMLElement {
  #controller: AbortController | undefined;

  connectedCallback() {
    this.#controller = new AbortController();
    const { signal } = this.#controller;
    const link = this.querySelector<HTMLElement>("[data-pluck]")!;
    const string = link.querySelector("svg")!;
    const path = string.querySelector("path")!;
    let quiet: ReturnType<typeof setTimeout> | undefined;
    // A mouse that entered the link but hasn't moved over it yet.
    let armed = false;
    let keyboardFocus = false;
    // Where the last pointer event on the page happened. Content scrolled under a still cursor fires pointerenter
    // and pointermove at the same position; a changed position counts as movement because some engines report
    // no movementX for synthesized moves.
    let last: { x: number; y: number } | undefined;

    const resize = new ResizeObserver(() => {
      const width = string.getBoundingClientRect().width;
      const ms = Math.min(Math.max(width * MS_PER_PX, MIN_MS), MAX_MS);
      link.style.setProperty("--pluck-duration", `${Math.round(ms)}ms`);
    });

    resize.observe(link);

    // Bend the string toward the pluck point, then release it from rest.
    function pluck(clientX: number) {
      const box = string.getBoundingClientRect();
      const x = Math.min(Math.max(((clientX - box.left) / box.width) * 100, 15), 85);
      // A longer string deflects further under the same pull.
      const bend = Math.min(Math.max(box.width / 18, 2), 5);
      link.removeAttribute("data-plucked");
      link.removeAttribute("data-ringing");
      string.style.transition = path.style.transition = "none";
      link.style.setProperty("--pluck-x", `${x}%`);
      path.setAttribute("d", `M0 6 Q${x.toFixed(1)} ${(6 + bend * 2).toFixed(1)} 100 6`);
      // Apply the rest state now, so the transition starts from the new bend.
      void getComputedStyle(string).clipPath;
      void getComputedStyle(path).transform;
      string.style.transition = path.style.transition = "";
      link.setAttribute("data-plucked", "");
      link.setAttribute("data-ringing", "");
    }

    // Closing lets the string ring on. Reset the bend once the underline has closed.
    // getAnimations() without subtree sees only the SVG's clip, not the path's ring.
    function settle() {
      if (!link.hasAttribute("data-plucked") && !string.getAnimations().length) {
        link.removeAttribute("data-ringing");
      }
    }

    function release() {
      link.removeAttribute("data-plucked");
      settle();
    }

    for (const type of ["transitionend", "transitioncancel"]) {
      string.addEventListener(
        type,
        (event) => {
          if (event.target === string) settle();
        },
        { signal },
      );
    }

    const touchedRecently = () => performance.now() - touchedAt < TOUCH_GRACE_MS;

    const moved = (event: PointerEvent) =>
      event.movementX !== 0 ||
      event.movementY !== 0 ||
      !last ||
      last.x !== event.clientX ||
      last.y !== event.clientY;

    const remember = (event: PointerEvent) => (last = { x: event.clientX, y: event.clientY });
    document.addEventListener("pointermove", remember, { signal, passive: true });
    document.addEventListener("pointerdown", remember, { signal, passive: true });

    // Entering only arms the pluck; the first move that really moved plucks, at that move's x. A page scrolled
    // under a still cursor enters links too, and a string shouldn't ring for a hand that never moved.
    link.addEventListener(
      "pointerenter",
      (event) => {
        if (event.pointerType === "mouse" && !touchedRecently()) armed = true;
      },
      { signal },
    );
    link.addEventListener(
      "pointermove",
      (event) => {
        if (!armed || event.pointerType !== "mouse" || touchedRecently() || !moved(event)) return;
        armed = false;
        pluck(event.clientX);
      },
      { signal },
    );
    // Releasing a string that was never plucked does nothing.
    link.addEventListener(
      "pointerleave",
      (event) => {
        if (event.pointerType !== "mouse") return;
        armed = false;
        release();
      },
      { signal },
    );
    // Touch has no hover: a tap plucks, and the underline closes after the string rings out.
    link.addEventListener(
      "pointerdown",
      (event) => {
        if (event.pointerType === "mouse") return;
        pluck(event.clientX);
        clearTimeout(quiet);
        const ms = parseFloat(link.style.getPropertyValue("--pluck-duration")) || MAX_MS;
        quiet = setTimeout(release, ms + 400);
      },
      { signal },
    );
    link.addEventListener(
      "pointerup",
      (event) => {
        if (event.pointerType !== "mouse") touchedAt = performance.now();
      },
      { signal },
    );
    // A touch that turns into a scroll cancels the pointer: let the string go, as a mouse leaving would.
    link.addEventListener(
      "pointercancel",
      (event) => {
        if (event.pointerType === "mouse") return;
        touchedAt = performance.now();
        clearTimeout(quiet);
        release();
      },
      { signal },
    );

    // Keyboard focus shows the flat line at once, so leaving it closes at once too. A 110ms close would retract
    // toward wherever the last pluck happened, which has nothing to do with the key that moved focus.
    link.addEventListener(
      "focus",
      () => {
        keyboardFocus = link.matches(":focus-visible");
      },
      { signal },
    );
    link.addEventListener(
      "blur",
      () => {
        const fromKeyboard = keyboardFocus;
        keyboardFocus = false;

        if (!fromKeyboard || link.hasAttribute("data-plucked")) return;
        string.style.transition = path.style.transition = "none";
        // Focus may have cut a ring short, which leaves data-ringing behind; settle() clears it while nothing moves.
        settle();
        void getComputedStyle(string).clipPath;
        void getComputedStyle(path).transform;
        string.style.transition = path.style.transition = "";
      },
      { signal },
    );

    signal.addEventListener("abort", () => {
      resize.disconnect();
      clearTimeout(quiet);
    });
  }

  disconnectedCallback() {
    this.#controller?.abort();
  }
}

if (!customElements.get("plucked-underline"))
  customElements.define("plucked-underline", PluckedUnderline);

export {};
