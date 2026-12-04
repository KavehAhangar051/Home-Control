// Source: https://microinteractions.dev/tab-indicator/
// Width of the edge fade; a tab scrolled into view clears it.
const FADE = 32;

function isNumericAnimationStartTime(value: Animation["startTime"]): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

let listId = 0;

class TabIndicator extends HTMLElement {
  #controller: AbortController | undefined;
  #select: ((index: number) => void) | undefined;

  get selectedIndex() {
    return [...this.querySelectorAll("[data-tab]")].findIndex(
      (tab) => tab.getAttribute("aria-selected") === "true",
    );
  }

  // Selecting from code, such as from the URL, moves the line and the scroll at once: motion answers a hand.
  // Focus on a tab follows the selection, so it never rests on a tab out of the tab order.
  set selectedIndex(index: number) {
    this.#select?.(index);
  }

  connectedCallback() {
    this.#controller = new AbortController();
    const { signal } = this.#controller;
    const list = this.querySelector<HTMLElement>("[data-list]");
    const tabs = [...this.querySelectorAll<HTMLButtonElement>("[data-tab]")];
    const panels = [...this.querySelectorAll<HTMLElement>("[data-panel]")];
    const line = this.querySelector<HTMLElement>("[data-line]");

    if (!list || !line || !tabs.length || tabs.length !== panels.length) {
      throw new Error("TabIndicator: needs a list, a line, and one panel per tab.");
    }

    const reduceMotionMedia = matchMedia("(prefers-reduced-motion: reduce)");

    const reduceMotion = {
      get matches() {
        return (
          document.documentElement.dataset.dashboardMotion === "reduced" ||
          reduceMotionMedia.matches
        );
      },
    };

    let selected = Math.max(
      0,
      tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true"),
    );

    // Only missing ids are generated, so ids from the markup or an earlier run stay.
    const id = ++listId;
    tabs.forEach((tab, i) => {
      tab.id ||= `tab-indicator-${id}-tab-${i}`;
      panels[i].id ||= `tab-indicator-${id}-panel-${i}`;
      tab.setAttribute("aria-controls", panels[i].id);
      panels[i].setAttribute("aria-labelledby", tab.id);
    });

    // Measured from the boxes rather than offsetLeft/offsetWidth, which round to whole pixels.
    // Boxes come back scaled by any transformed ancestor; dividing by the list's scale returns to the line's own units.
    const measure = (tab: HTMLElement) => {
      const listBox = list.getBoundingClientRect();
      const scale = listBox.width / list.offsetWidth || 1;
      const box = tab.getBoundingClientRect();

      return { x: (box.left - listBox.left) / scale + list.scrollLeft, width: box.width / scale };
    };

    // The line is 1px wide and scaled to the tab, so a move is one transform.
    // A transition retargets from wherever the line is when another tab is chosen mid-move.
    const place = (instant: boolean) => {
      const { x, width } = measure(tabs[selected]);

      if (instant) line.style.transition = "none";
      line.style.transform = `translateX(${x}px) scaleX(${width})`;

      if (instant) {
        void line.offsetWidth;
        line.style.transition = "";
      }
    };

    const sync = () => {
      tabs.forEach((tab, i) => {
        tab.setAttribute("aria-selected", String(i === selected));
        tab.tabIndex = i === selected ? 0 : -1;
      });
      panels.forEach((panel, i) => {
        panel.hidden = i !== selected;
      });
    };

    let frame = 0;

    const stopScroll = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };

    // Scrolls the list only, never the page, and keeps the tab clear of the edge fade.
    // The scroll runs on the line's clock: the same duration, read from the line's CSS so the stylesheet stays the
    // only source, and an ease-out that tracks its curve within about 2%. scrollTo({ behavior: 'smooth' }) runs on
    // the browser's own timing, so the line would pass its tab while the list was still catching up, then come back.
    const reveal = (tab: HTMLElement, animate: boolean) => {
      stopScroll();
      const { x, width } = measure(tab);
      const from = list.scrollLeft;
      const wanted = Math.min(Math.max(from, x + width + FADE - list.clientWidth), x - FADE);
      // Clamped, so the scroll doesn't stop at the end of the list while the line is still moving.
      const to = Math.min(Math.max(wanted, 0), list.scrollWidth - list.clientWidth);

      if (Math.abs(to - from) < 1) return;
      // The tabs are about to slide under a cursor that may not move; hover waits for it to (see pointermove).
      this.toggleAttribute("data-scrolling", true);

      const duration = animate
        ? parseFloat(getComputedStyle(line).transitionDuration) * 1000 || 0
        : 0;

      if (!duration) {
        list.scrollLeft = to;

        return;
      }

      // Timed from the moment the line's transition starts, which can be a frame after the click: a scroll a frame
      // ahead would carry the line backwards on screen before it sets off. Both clocks count in frame time.
      let start: number | undefined;

      const step = (now: number) => {
        if (start === undefined) {
          const transition = line.getAnimations()[0];

          if (!transition) start = now;
          else if (isNumericAnimationStartTime(transition.startTime)) start = transition.startTime;
        }

        const t = start === undefined ? 0 : Math.min(Math.max((now - start) / duration, 0), 1);
        list.scrollLeft = from + (to - from) * (1 - (1 - t) ** 5);
        frame = t < 1 ? requestAnimationFrame(step) : 0;
      };

      frame = requestAnimationFrame(step);
    };

    const select = (index: number, animate: boolean) => {
      if (index === selected) return;
      selected = index;
      sync();
      place(!animate || reduceMotion.matches);
      // Keyboard moves and reduced motion scroll at once, like the line.
      reveal(tabs[index], animate && !reduceMotion.matches);
    };

    // A hand on the list takes the scroll over from the tween.
    list.addEventListener("pointerdown", stopScroll, { signal });
    list.addEventListener("wheel", stopScroll, { passive: true, signal });
    signal.addEventListener("abort", stopScroll);

    // Content scrolled under a still cursor fires pointer events too, and would light up whichever tab arrived under
    // it. Hover comes back with the first move of the mouse itself. Some engines report no movementX for
    // synthesized moves, so a changed position counts as well.
    let last: { x: number; y: number } | undefined;

    const remember = (event: PointerEvent) => {
      const moved =
        event.movementX !== 0 ||
        event.movementY !== 0 ||
        (last !== undefined && (last.x !== event.clientX || last.y !== event.clientY));

      if (moved) this.removeAttribute("data-scrolling");
      last = { x: event.clientX, y: event.clientY };
    };

    list.addEventListener("pointermove", remember, { passive: true, signal });
    list.addEventListener("pointerdown", remember, { passive: true, signal });

    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => select(i, true), { signal });
    });
    this.#select = (index) => {
      if (!tabs[index]) return;

      const focused =
        document.activeElement instanceof HTMLButtonElement &&
        tabs.includes(document.activeElement);

      select(index, false);

      if (focused) tabs[index].focus({ preventScroll: true });
    };

    signal.addEventListener("abort", () => (this.#select = undefined));

    // Arrow keys move focus and selection together. Keyboard changes are not animated.
    list.addEventListener(
      "keydown",
      (event) => {
        if (!(event.target instanceof HTMLButtonElement)) return;
        const current = tabs.indexOf(event.target);

        if (current < 0) return;
        const isRtl = getComputedStyle(list).direction === "rtl";
        let next: number | undefined;

        if (event.key === "ArrowRight")
          next = isRtl ? (current - 1 + tabs.length) % tabs.length : (current + 1) % tabs.length;
        else if (event.key === "ArrowLeft")
          next = isRtl ? (current + 1) % tabs.length : (current - 1 + tabs.length) % tabs.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = tabs.length - 1;

        if (next === undefined) return;
        event.preventDefault();
        // reveal() does the scrolling, clear of the edge fade.
        tabs[next].focus({ preventScroll: true });
        select(next, false);
      },
      { signal },
    );

    // When the tabs overflow, fade the edge that has more of them.
    const edges = () => {
      const isRtl = getComputedStyle(list).direction === "rtl";

      if (isRtl) {
        this.toggleAttribute("data-more-end", list.scrollLeft < -1);
        this.toggleAttribute(
          "data-more-start",
          Math.abs(list.scrollLeft) + list.clientWidth < list.scrollWidth - 1,
        );
      } else {
        this.toggleAttribute("data-more-start", list.scrollLeft > 1);
        this.toggleAttribute(
          "data-more-end",
          list.scrollLeft + list.clientWidth < list.scrollWidth - 1,
        );
      }
    };

    list.addEventListener("scroll", edges, { passive: true, signal });

    // Font loading and container changes move the tabs; the line follows without animating,
    // unless it is already moving, in which case the transition retargets.
    const observer = new ResizeObserver(() => {
      place(!line.getAnimations().length);
      edges();
    });

    observer.observe(list);
    tabs.forEach((tab) => {
      observer.observe(tab);
    });
    signal.addEventListener("abort", () => observer.disconnect());

    sync();
    place(true);
    this.toggleAttribute("data-ready", true);
  }

  disconnectedCallback() {
    this.#controller?.abort();
  }
}

if (!customElements.get("tab-indicator")) customElements.define("tab-indicator", TabIndicator);

export {};
