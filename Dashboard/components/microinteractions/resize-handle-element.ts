import { EASE_DRAWER } from "@/lib/ease";

// Source: https://microinteractions.dev/resize-handle/
// Sidebar widths in pixels; the starting width is --rsb-width in the CSS.
// Below half the minimum, a drag collapses the sidebar.
const MIN_WIDTH = 120;
const MAX_WIDTH = 320;
const STEP = 12;
const LARGE_STEP = 48;

// A press becomes a drag only past this much horizontal travel, so a wobbly tap or a click stays a click.
// Fingers wobble more than a mouse.
const TOUCH_SLOP = 10;
const MOUSE_SLOP = 2;

// On touch the press look waits this long, unless the drag starts sooner, so a scroll that starts on the divider doesn't flash it.
const TOUCH_PRESS_DELAY = 100;

// Snaps run on the drawer curve below; the grip's own transitions use --ease-out in the CSS.
const SNAP = 240;

// The grip never touches the divider's ends.
const GRIP_INSET = 8;

let sidebarId = 0;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const pixel = (value: number) => Math.round(value * devicePixelRatio) / devicePixelRatio;

// Find the curve's t for x, then return its y.
function drawer(x: number) {
  const curve = (t: number, a: number, b: number) =>
    3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;

  let low = 0;
  let high = 1;

  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;

    if (curve(mid, EASE_DRAWER[0], EASE_DRAWER[2]) < x) low = mid;
    else high = mid;
  }

  return curve((low + high) / 2, EASE_DRAWER[1], EASE_DRAWER[3]);
}

type Drag = {
  id: number;
  // Where the pointer went down, and from the moment the press passes the slop, where it passed it.
  x: number;
  width: number;
  moved: boolean;
  timer: number;
  before: { collapsed: boolean };
  // The last pointer position, for Escape and blur, which end the drag without a pointer event.
  point: { x: number; y: number; type: string };
};

class ResizableSidebar extends HTMLElement {
  #controller: AbortController | undefined;

  connectedCallback() {
    this.#controller = new AbortController();
    const { signal } = this.#controller;
    const side = this.querySelector<HTMLElement>("[data-side]");
    const handle = this.querySelector<HTMLElement>("[data-handle]");
    const grip = this.querySelector<HTMLElement>("[data-grip]");

    if (!side || !handle || !grip) {
      throw new Error("ResizableSidebar: missing required elements.");
    }

    side.id = `resizable-sidebar-${++sidebarId}`;
    handle.setAttribute("aria-controls", side.id);
    handle.setAttribute("aria-valuemin", "0");

    const page = document.documentElement;
    // 1 when the sidebar sits on the left, -1 in right-to-left, where dragging left widens it.
    const flow = () => (getComputedStyle(this).direction === "rtl" ? -1 : 1);
    const reduceMotionMedia = matchMedia("(prefers-reduced-motion: reduce)");

    const reduceMotion = {
      get matches() {
        const dashboardMotion = document.documentElement.dataset["dashboardMotion"];

        return dashboardMotion !== undefined
          ? dashboardMotion === "reduced"
          : reduceMotionMedia.matches;
      },
    };

    // The width the sidebar starts at, and returns to on double-click: --rsb-width in the CSS, in px.
    const style = getComputedStyle(this);
    const initial = parseFloat(style.getPropertyValue("--rsb-width"));
    // The main pane never gets narrower than --rsb-main-min, which the CSS also applies before the script runs.
    const mainMin = parseFloat(style.getPropertyValue("--rsb-main-min"));
    // `preferred` is the width the user chose; `width` is what fits the container now.
    // A narrow container squeezes `width`, and `preferred` comes back when there is room, or after a collapse.
    let preferred = initial;
    let width = initial;
    let collapsed = false;
    let drag: Drag | null = null;
    // A snap animates an offset that decays to zero, added to the width the pointer asks for.
    // The pointer keeps driving the width mid-snap, and a new snap starts from what is on screen.
    let snap: { offset: number; start: number } | null = null;
    // Below the minimum the edge gives a little with the pointer before the sidebar collapses, while the width stays
    // at the minimum. Like the snap offset, it is added to the width on screen; letting go turns it into a snap.
    let give = 0;
    let shown = width;
    let frame = 0;
    // Where the last pointer event on the page happened, to tell a mouse that moved from content scrolled under a
    // still one. Some engines report no movementX for synthesized moves, so a changed position counts as well.
    let last: { x: number; y: number } | null = null;
    // Half the handle's width: the handle never sits closer to the left edge than this.
    let edge = 0;

    // The container's width, kept by the ResizeObserver so a drag never reads layout.
    let available = this.clientWidth;

    const limits = () => {
      const max = clamp(Math.floor(available) - mainMin, 0, MAX_WIDTH);

      return { min: Math.min(MIN_WIDTH, max), max };
    };

    const render = () => {
      frame = 0;
      let offset = 0;

      if (snap) {
        const progress = (performance.now() - snap.start) / SNAP;

        if (progress >= 1) snap = null;
        else offset = snap.offset * (1 - drawer(progress));
      }

      shown = Math.max(0, width + offset + give);
      // One property places both the column and the handle.
      this.style.setProperty("--rsb-width", `${shown}px`);
      // The handle stops at the left edge, so the line can no longer follow a narrower sidebar and hides.
      // The collapse hides it in its last frames, not when it starts.
      this.toggleAttribute("data-collapsed", shown < edge);

      if (snap) frame = requestAnimationFrame(render);
    };

    // The cursor shows which way the divider can still move.
    const updateCursor = () => {
      const cursor = collapsed ? "e-resize" : width >= limits().max ? "w-resize" : "col-resize";
      handle.style.cursor = cursor;

      if (drag) page.style.cursor = cursor;
    };

    const setWidth = (next: number, animate = false) => {
      if (animate && !reduceMotion.matches)
        snap = { offset: shown - next - give, start: performance.now() };
      width = next;
      cancelAnimationFrame(frame);
      render();
      // A container with no room for the sidebar hides it as surely as a collapse.
      const closed = collapsed || width === 0;
      side.inert = closed;
      handle.setAttribute("aria-valuenow", String(width));
      handle.setAttribute("aria-valuetext", closed ? "Collapsed" : `${width} pixels`);
      updateCursor();
    };

    const setCollapsed = (on: boolean, animate: boolean) => {
      if (on === collapsed) return;
      collapsed = on;
      setWidth(on ? 0 : clamp(preferred, limits().min, limits().max), animate);
    };

    // A width the user settled on: keys, double-click, and the end of a drag.
    const choose = (next: number, animate = false) => {
      collapsed = false;
      preferred = next;
      setWidth(clamp(next, limits().min, limits().max), animate);
    };

    // Below half the minimum the sidebar collapses; dragging back past it reopens at the minimum.
    // Between the two the edge follows the pointer with tension, each pixel less than the last, so the drag
    // still answers before the collapse. The max end keeps a hard stop: there is no next state to warn of.
    const resize = (proposed: number) => {
      const { min, max } = limits();

      if (proposed < min / 2) {
        // The collapse starts from the edge on screen, give included.
        give = 0;
        setCollapsed(true, true);

        return;
      }

      // clientX can be fractional; a whole-pixel width keeps the 1px line sharp.
      const next = clamp(Math.round(proposed), min, max);
      const previous = give;
      // iOS rubber band, with the minimum as the dimension: about 10px at 100, 26px at 61.
      give =
        proposed < min ? -Math.round((1 - 1 / (((min - proposed) * 0.55) / min + 1)) * min) : 0;

      if (collapsed) {
        collapsed = false;
        setWidth(next, true);
      } else if (next !== width) setWidth(next);
      else if (give !== previous) {
        cancelAnimationFrame(frame);
        render();
      }
    };

    // The give goes back to the minimum on the same snap as a collapse; with reduced motion, at once.
    const settle = () => {
      if (!give) return;
      give = 0;
      snap = reduceMotion.matches ? null : { offset: shown - width, start: performance.now() };
      cancelAnimationFrame(frame);
      render();
    };

    // The grip appears where the pointer meets the divider and follows it along the edge.
    const placeGrip = (y: number) => grip.style.setProperty("--rsb-grip-y", `${pixel(y)}px`);
    const center = () => placeGrip((handle.clientHeight - grip.offsetHeight) / 2);

    const follow = (event: PointerEvent) => {
      // Touch has no hover, so its grip stays visible at the middle.
      if (event.pointerType === "touch") return;
      const box = handle.getBoundingClientRect();
      const length = grip.offsetHeight;
      placeGrip(
        clamp(event.clientY - box.top - length / 2, GRIP_INSET, box.height - length - GRIP_INSET),
      );
    };

    // The press look: a wider, darker grip.
    const press = () => {
      if (drag) handle.dataset["state"] = "drag";
    };

    const end = (keep: boolean, event?: PointerEvent) => {
      if (!drag) return;
      const { id, before, point, timer } = drag;
      drag = null;
      clearTimeout(timer);

      // Escape ends the drag while the button is still down.
      if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id);
      page.style.removeProperty("cursor");
      page.style.removeProperty("user-select");
      page.style.removeProperty("-webkit-user-select");

      // A drag commits its width only when it ends, so a collapse keeps the width from before the drag
      // and a cancelled drag leaves the chosen width as it was.
      if (keep && !collapsed) preferred = width;

      if (keep) settle();
      else {
        // Back to the chosen width, fitted to the container as it is now; it may have changed mid-drag.
        collapsed = before.collapsed;
        give = 0;
        setWidth(collapsed ? 0 : clamp(preferred, limits().min, limits().max), true);
      }

      const { x, y, type } = event
        ? { x: event.clientX, y: event.clientY, type: event.pointerType }
        : point;

      const box = handle.getBoundingClientRect();

      const over =
        type !== "touch" && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

      handle.dataset["state"] = over ? "hover" : "idle";
    };

    // Hover starts from a mouse that moved over the handle, not from pointerenter: content scrolled under a still
    // cursor, or a tap on a touch laptop, enters the handle too, and neither should reveal the grip.
    const moved = (event: PointerEvent) =>
      event.movementX !== 0 ||
      event.movementY !== 0 ||
      !last ||
      last.x !== event.clientX ||
      last.y !== event.clientY;

    const remember = (event: PointerEvent) => (last = { x: event.clientX, y: event.clientY });
    document.addEventListener("pointermove", remember, { signal, passive: true });
    document.addEventListener("pointerdown", remember, { signal, passive: true });

    handle.addEventListener(
      "pointerleave",
      () => {
        if (!drag) handle.dataset["state"] = "idle";
      },
      { signal },
    );

    handle.addEventListener(
      "pointerdown",
      (event) => {
        // A second finger or button mid-drag would make the divider jump. Ctrl-click opens the context menu on macOS.
        if (drag || !event.isPrimary || event.button !== 0 || event.ctrlKey) return;
        event.preventDefault();
        handle.setPointerCapture(event.pointerId);

        // Grabbing the divider mid-snap takes it over where it is on screen, so it stays under the pointer.
        // A collapse keeps running, and so does a snap below the minimum, which the width can't follow.
        if (snap && !collapsed && shown >= limits().min) {
          snap = null;
          setWidth(clamp(Math.round(shown), limits().min, limits().max));
        }

        const touch = event.pointerType === "touch";
        drag = {
          id: event.pointerId,
          x: event.clientX,
          width: collapsed ? 0 : width,
          moved: false,
          timer: touch ? window.setTimeout(press, TOUCH_PRESS_DELAY) : 0,
          before: { collapsed },
          point: { x: event.clientX, y: event.clientY, type: event.pointerType },
        };
        follow(event);

        if (!touch) press();
        page.style.userSelect = "none";
        page.style.setProperty("-webkit-user-select", "none");
        updateCursor();
      },
      { signal },
    );

    handle.addEventListener(
      "pointermove",
      (event) => {
        if (drag?.id === event.pointerId) {
          follow(event);
          drag.point = { x: event.clientX, y: event.clientY, type: event.pointerType };

          if (!drag.moved) {
            const slop = event.pointerType === "touch" ? TOUCH_SLOP : MOUSE_SLOP;

            if (Math.abs(event.clientX - drag.x) < slop) return;
            // Measure from here, so the divider starts from rest instead of jumping to catch up.
            drag.moved = true;
            drag.x = event.clientX;
            press();
          }

          resize(drag.width + (event.clientX - drag.x) * flow());

          return;
        }

        if (drag || event.pointerType !== "mouse") return;

        if (handle.dataset["state"] === "idle" && !moved(event)) return;
        follow(event);
        handle.dataset["state"] = "hover";
      },
      { signal },
    );

    handle.addEventListener(
      "pointerup",
      (event) => drag?.id === event.pointerId && end(true, event),
      {
        signal,
      },
    );
    // A cancelled pointer, or capture lost without a pointerup, never confirmed the drag.
    handle.addEventListener(
      "pointercancel",
      (event) => drag?.id === event.pointerId && end(false, event),
      {
        signal,
      },
    );
    handle.addEventListener(
      "lostpointercapture",
      (event) => drag?.id === event.pointerId && end(false, event),
      {
        signal,
      },
    );

    handle.addEventListener("dblclick", () => choose(initial, true), { signal });

    // Window splitter keys, never animated. The component is laid out left to right, so the arrows are physical.
    // The arrows adjust and stop at the limits; Home and Enter collapse, so one press never hides the sidebar by accident.
    handle.addEventListener(
      "keydown",
      (event) => {
        // Modified arrows belong to the browser: Alt+Left and Cmd+Left go back.
        if (event.altKey || event.metaKey || event.ctrlKey) return;
        const { min, max } = limits();
        const step = event.shiftKey ? LARGE_STEP : STEP;

        // The arrow that points away from the sidebar widens it: Right here, Left in right-to-left.
        const [narrow, widen] =
          flow() > 0 ? ["ArrowLeft", "ArrowRight"] : ["ArrowRight", "ArrowLeft"];

        if (event.key === narrow) {
          if (!collapsed) choose(Math.max(min, width - step));
        } else if (event.key === widen) choose(collapsed ? min : Math.min(max, width + step));
        // Home collapses, matching aria-valuemin="0".
        else if (event.key === "Home") setCollapsed(true, false);
        else if (event.key === "End") choose(max);
        // Holding Enter toggles once; the arrows above keep repeating.
        else if (event.key === "Enter") {
          if (!event.repeat) setCollapsed(!collapsed, false);
        } else return;
        event.preventDefault();
      },
      { signal },
    );

    // Escape puts the sidebar back where the drag started, with the same snap as a collapse.
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape" && drag) end(false);
      },
      { signal },
    );
    window.addEventListener("blur", () => end(false), { signal });

    // Keyboard focus has no pointer to follow, so the grip shows at the middle.
    handle.addEventListener(
      "focus",
      () => {
        if (handle.dataset["state"] === "idle") center();
      },
      { signal },
    );

    // Keep the sidebar inside its limits when the container changes size.
    const fit = () => {
      edge = handle.offsetWidth / 2;
      const { min, max } = limits();
      handle.setAttribute("aria-valuemax", String(max));
      setWidth(collapsed ? 0 : clamp(drag ? width : preferred, min, max));

      if (handle.dataset["state"] === "idle") center();
    };

    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      available = entry.contentRect.width;
      fit();
    });

    observer.observe(this);
    fit();

    // Moving the element in the DOM starts it over from the CSS, not from the width the script left inline.
    signal.addEventListener("abort", () => {
      end(false);
      observer.disconnect();
      cancelAnimationFrame(frame);
      snap = null;
      give = 0;
      this.style.removeProperty("--rsb-width");
      this.removeAttribute("data-collapsed");
    });
  }

  disconnectedCallback() {
    this.#controller?.abort();
  }
}

if (!customElements.get("resizable-sidebar"))
  customElements.define("resizable-sidebar", ResizableSidebar);
