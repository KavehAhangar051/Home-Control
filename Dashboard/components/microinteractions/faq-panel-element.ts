import { EASE_IN_OUT, EASE_OUT } from "@/lib/ease";

// Source: https://microinteractions.dev/faq-panel/
// WAAPI easing needs a resolved CSS value, not a var() reference.
const MOVE = 200;
const EASE = `cubic-bezier(${EASE_IN_OUT.join(",")})`;
const DECELERATE = `cubic-bezier(${EASE_OUT.join(",")})`;

// Opening the first answer or closing the last isn't a trip between questions: the panel appears or leaves.
// It runs on the ease-out, shorter, so it answers the click at once instead of easing into it.
const SHOW = 200;

// The new text starts before the old one is gone, so the panel never travels empty.
const TEXT_OUT = 140;
const TEXT_IN = 210;
const SHIFT = 6;
const BLUR = 3;

// With reduced motion the panel lands at once, and the new answer fades in where it is.
const FADE = 150;

let faqId = 0;

class FaqPanel extends HTMLElement {
  #controller: AbortController | undefined;

  connectedCallback() {
    this.#controller = new AbortController();
    const { signal } = this.#controller;
    const panel = this.querySelector<HTMLElement>("[data-panel]");
    const items = [...this.querySelectorAll<HTMLElement>("[data-item]")];
    const triggers = items.map((item) => item.querySelector<HTMLButtonElement>("[data-trigger]"));
    const answers = items.map((item) => item.querySelector<HTMLElement>("[data-answer]"));

    const buttons = triggers.filter((trigger): trigger is HTMLButtonElement => trigger !== null);

    const regions = answers.filter((answer): answer is HTMLElement => answer !== null);

    if (
      !panel ||
      !items.length ||
      buttons.length !== items.length ||
      regions.length !== items.length
    ) {
      throw new Error("FaqPanel: needs a panel, and a trigger and an answer in every item.");
    }

    // The answer's first child carries the text that fades; the answer itself only clips and resizes.
    const texts = regions.map((answer) =>
      answer.firstElementChild instanceof HTMLElement ? answer.firstElementChild : answer,
    );

    const reduceMotionMedia = matchMedia("(prefers-reduced-motion: reduce)");

    const reduceMotion = {
      get matches() {
        const dashboardMotion = document.documentElement.dataset["dashboardMotion"];

        return dashboardMotion !== undefined
          ? dashboardMotion === "reduced"
          : reduceMotionMedia.matches;
      },
    };

    let open = buttons.findIndex((button) => button.getAttribute("aria-expanded") === "true");
    // Each change gets a number. Animations a later change cancelled don't settle the state.
    let run = 0;
    let moving: Animation[] = [];
    // Set when a resize lands mid-move; the move then measures again as it settles.
    let stale = false;

    // The chevron's CSS transition reads the panel's timing from here, so the two can't drift apart.
    this.style.setProperty("--fqp-move", `${MOVE}ms`);
    this.style.setProperty("--fqp-ease", EASE);

    // Only missing ids are generated, so ids from the markup or an earlier run stay.
    const id = ++faqId;
    buttons.forEach((button, i) => {
      const region = regions[i];
      if (!region) return;
      button.id ||= `faq-panel-${id}-question-${i}`;
      region.id ||= `faq-panel-${id}-answer-${i}`;
      button.setAttribute("aria-controls", region.id);
      region.setAttribute("aria-labelledby", button.id);
    });

    // Boxes come back scaled by any transformed ancestor; dividing by the element's scale returns to its own units.
    // The panel is positioned from the padding edge, so the border comes off.
    const box = (element: Element) => {
      const host = this.getBoundingClientRect();
      const scale = host.width / this.offsetWidth || 1;
      const rect = element.getBoundingClientRect();

      return { y: (rect.top - host.top) / scale - this.clientTop, height: rect.height / scale };
    };

    // While an answer is open, the card reserves the height it has with the longest answer open. Each answer
    // keeps its own height and the panel fits it; what a shorter answer leaves sits below the last question.
    // The card then keeps its height between answers, and only changes when the first one opens or the last one closes.
    let closed = 0;
    let reserve = 0;

    const measure = () => {
      const saved: Array<[string | null, string]> = regions.map((answer) => [
        answer.getAttribute("hidden"),
        answer.style.height,
      ]);

      const minHeight = this.style.minHeight;
      // Rearranged for one synchronous read; nothing paints in between.
      this.style.minHeight = "";
      regions.forEach((answer) => {
        answer.setAttribute("hidden", "until-found");
      });
      closed = box(this).height;
      regions.forEach((answer) => {
        answer.removeAttribute("hidden");
        answer.style.height = "";
      });
      reserve = closed + Math.max(...regions.map((answer) => box(answer).height));
      regions.forEach((answer, i) => {
        const entry = saved[i];
        if (!entry) return;
        const [hidden, height] = entry;

        if (hidden === null) answer.removeAttribute("hidden");
        else answer.setAttribute("hidden", hidden);
        answer.style.height = height;
      });
      this.style.minHeight = minHeight;
    };

    // Closed answers stay in the DOM as hidden="until-found", so find in page can still reach them.
    const sync = () => {
      buttons.forEach((button, i) => {
        button.setAttribute("aria-expanded", String(i === open));
      });
      regions.forEach((answer, i) => {
        answer.style.height = "";
        answer.inert = false;

        if (i === open) answer.removeAttribute("hidden");
        else answer.setAttribute("hidden", "until-found");
      });
      this.style.minHeight = open < 0 ? "" : `${reserve}px`;
    };

    // Puts the panel on the open question at once, or hides it when every answer is closed.
    const place = () => {
      if (open < 0) {
        panel.style.opacity = "0";

        return;
      }

      const openItem = items[open];
      if (!openItem) return;
      const { y, height } = box(openItem);
      panel.style.transform = `translateY(${y}px)`;
      panel.style.height = `${height}px`;
      panel.style.opacity = "";
    };

    const settle = () => {
      moving.forEach((animation) => {
        animation.cancel();
      });
      moving = [];

      if (stale) {
        stale = false;
        measure();
      }

      sync();
      place();
    };

    const select = (index: number, animate: boolean) => {
      // Choosing the open question closes it.
      const next = index === open ? -1 : index;
      const interrupted = panel.getAnimations().length > 0;

      // First: where the panel and every answer are now, partway through a move included.
      const panelStyle = getComputedStyle(panel);
      const shown = Number(panelStyle.opacity) > 0;
      // From nothing open, the panel starts as the chosen question's row.
      const selectedItem = items[index];
      const from = shown
        ? box(panel)
        : box(selectedItem?.firstElementChild ?? selectedItem ?? this);
      const fromOpacity = Number(panelStyle.opacity);

      const heights = regions.map((answer) =>
        answer.hasAttribute("hidden") ? 0 : box(answer).height,
      );

      const card = box(this).height;

      const textStates = texts.map((text) => {
        const { opacity, transform, filter } = getComputedStyle(text);

        return { opacity, transform, filter };
      });

      // Read before the change: whether this opens the first answer or closes the last one.
      const shows = open < 0 || next < 0;
      const duration = shows ? SHOW : MOVE;
      const easing = shows || interrupted ? DECELERATE : EASE;

      run++;
      const current = run;
      panel.getAnimations().forEach((animation) => {
        animation.cancel();
      });
      moving.forEach((animation) => {
        animation.cancel();
      });
      moving = [];
      open = next;
      // Written before aria-expanded changes, so the chevrons turn on this move's clock and curve.
      this.style.setProperty("--fqp-move", `${duration}ms`);
      this.style.setProperty("--fqp-ease", easing);
      sync();

      if (!animate || reduceMotion.matches) {
        place();

        // Find in page stays instant; a click under reduced motion still shows which answer changed.
        if (animate && next >= 0 && texts[next]) {
          moving.push(
            texts[next].animate([{ opacity: 0 }, { opacity: 1 }], {
              duration: FADE,
              easing: DECELERATE,
            }),
          );
        }

        return;
      }

      // Answers that were showing stay visible while they close, but out of reach: their question already reads collapsed.
      regions.forEach((answer, i) => {
        if (i !== next && (heights[i] ?? 0) > 0) {
          answer.removeAttribute("hidden");
          answer.style.height = "0px";
          answer.inert = true;
        }
      });

      // Last: the open question's box once every answer has its final height, or the closed question's row.
      const toItem = items[next >= 0 ? next : index];
      if (!toItem) return;
      const to = box(toItem);
      const target = regions.map((answer, i) => (i === next ? box(answer).height : 0));
      const direction = to.y < from.y ? -1 : 1;
      place();

      if (next < 0) {
        panel.style.transform = `translateY(${to.y}px)`;
        panel.style.height = `${to.height}px`;
        panel.style.opacity = "0";
      }

      // Invert and play. Opacity only changes when the panel appears or leaves, and does so in the first half of
      // the time. The curve sits on the transform and height keyframe and opacity runs linear: on an ease-out,
      // eased progress passes the middle early, and the panel would vanish before it finished shrinking.
      const opacity = next < 0 ? 0 : 1;

      const move = panel.animate(
        [
          { offset: 0, transform: `translateY(${from.y}px)`, height: `${from.height}px`, easing },
          { offset: 0, opacity: fromOpacity },
          { offset: 0.5, opacity },
          { offset: 1, transform: `translateY(${to.y}px)`, height: `${to.height}px`, opacity },
        ],
        { duration },
      );

      // The card only grows or shrinks when the first answer opens or the last one closes.
      const cardTarget = next < 0 ? closed : reserve;

      if (Math.abs(card - cardTarget) >= 0.5) {
        moving.push(
          this.animate([{ minHeight: `${card}px` }, { minHeight: `${cardTarget}px` }], {
            duration,
            easing,
          }),
        );
      }

      regions.forEach((answer, i) => {
        const h = heights[i] ?? 0;
        const t = target[i] ?? 0;
        if (Math.abs(h - t) < 0.5) return;
        moving.push(
          answer.animate([{ height: `${h}px` }, { height: `${t}px` }], {
            duration,
            easing,
          }),
        );
      });

      // Both texts travel the way the panel does: the old one leaves ahead of it, the new one follows it in.
      const away = (sign: number) => ({
        opacity: 0,
        transform: `translateY(${sign * SHIFT}px)`,
        filter: `blur(${BLUR}px)`,
      });

      const rest = { opacity: 1, transform: "none", filter: "none" };
      texts.forEach((text, i) => {
        const state = textStates[i];
        const h = heights[i] ?? 0;
        if (i === next) {
          const resuming = h > 0 && state !== undefined;
          moving.push(
            text.animate([resuming ? state : away(-direction), rest], {
              duration: TEXT_IN,
              delay: resuming ? 0 : duration - TEXT_IN,
              easing: DECELERATE,
              fill: "backwards",
            }),
          );
        } else if (h > 0 && state) {
          moving.push(
            text.animate([state, away(direction)], {
              duration: TEXT_OUT,
              easing: DECELERATE,
              fill: "forwards",
            }),
          );
        }
      });

      // Settles on finish, and on a cancel from outside, such as an inspector; a newer change bumps `run` first.
      const done = () => current === run && settle();
      move.addEventListener("finish", done);
      move.addEventListener("cancel", done);
    };

    buttons.forEach((button, i) => {
      button.addEventListener("click", () => select(i, true), { signal });
    });

    // Find in page opens the answer it matched, without the move: the browser scrolls to it at once.
    regions.forEach((answer, i) => {
      answer.addEventListener("beforematch", () => i !== open && select(i, false), { signal });
    });

    // Up and Down move focus between questions, wrapping at the ends; Home and End jump.
    this.addEventListener(
      "keydown",
      (event) => {
        const current =
          event.target instanceof HTMLButtonElement ? buttons.indexOf(event.target) : -1;

        if (current < 0) return;

        // Holding Enter repeats the keydown, and each repeat would click again. One press is one change.
        if (event.key === "Enter" && event.repeat) {
          event.preventDefault();

          return;
        }

        let next: number | undefined;

        if (event.key === "ArrowDown") next = (current + 1) % buttons.length;
        else if (event.key === "ArrowUp") next = (current - 1 + buttons.length) % buttons.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = buttons.length - 1;

        if (next === undefined) return;
        event.preventDefault();
        buttons[next]?.focus();
      },
      { signal },
    );

    // Turning the dashboard preference off mid-move lands the current state at once.
    const finishForReducedMotion = () => {
      if (!reduceMotion.matches) return;

      for (const animation of new Set([...panel.getAnimations(), ...moving])) {
        try {
          animation.finish();
        } catch {
          animation.cancel();
        }
      }
    };

    reduceMotionMedia.addEventListener("change", finishForReducedMotion, { signal });

    const dashboardMotionObserver = new MutationObserver(finishForReducedMotion);
    dashboardMotionObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-dashboard-motion"],
    });
    signal.addEventListener("abort", () => dashboardMotionObserver.disconnect());

    // Font loading and container changes rewrap the answers; the card and the panel follow unless the panel is moving.
    // The fit runs in the next frame, since it resizes what the observer watches.
    let frame = 0;
    let width = -1;

    const fit = () => {
      if (panel.getAnimations().length) {
        stale = true;

        return;
      }

      stale = false;
      measure();
      sync();
      place();
    };

    const observer = new ResizeObserver((entries) => {
      const host = entries.find((entry) => entry.target === this);
      const widened = host !== undefined && host.contentRect.width !== width;

      if (host) width = host.contentRect.width;

      // Mid-move, the card's own min-height resizes it every frame. Only a new width or a rewrapped text needs measuring.
      if (panel.getAnimations().length) {
        if (widened || entries.some((entry) => entry.target !== this)) stale = true;

        return;
      }

      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });

    observer.observe(this);
    texts.forEach((text) => {
      observer.observe(text);
    });
    // Removed mid-move, it lands at once; a later connectedCallback starts over from the settled state.
    signal.addEventListener("abort", () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      run++;
      [...panel.getAnimations(), ...moving].forEach((animation) => {
        animation.cancel();
      });
      moving = [];
      sync();
    });

    measure();
    sync();
    place();
    this.toggleAttribute("data-ready", true);
  }

  disconnectedCallback() {
    this.#controller?.abort();
  }
}

if (!customElements.get("faq-panel")) customElements.define("faq-panel", FaqPanel);
