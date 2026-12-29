// Source: https://microinteractions.dev/hold-confirm/
const HOLD_DURATION = 1200;
let holdId = 0;

class HoldToConfirm extends HTMLElement {
  #controller: AbortController | undefined;

  connectedCallback() {
    this.#controller = new AbortController();
    const { signal } = this.#controller;
    const button = this.querySelector("button");
    const progress = this.querySelector<HTMLSpanElement>("[data-hold-progress]");
    const instructions = this.querySelector<HTMLSpanElement>("[data-hold-instructions]");
    const status = this.querySelector<HTMLSpanElement>('[role="status"]');
    const dialog = this.querySelector("dialog");

    if (!button || !progress || !instructions || !status || !dialog) {
      throw new Error("HoldToConfirm: missing required elements.");
    }

    let activeInput: number | string | null = null;
    // Set by a confirmation, cleared by the next press: a pointer still down after the reset
    // can't slide off and back on to confirm a second time.
    let spent = false;
    let pointerHold: AbortController | undefined;
    let holdStart = 0;
    let holdTimer: ReturnType<typeof setTimeout> | undefined;
    let resetTimer: ReturnType<typeof setTimeout> | undefined;
    let scrollStyle: Pick<CSSStyleDeclaration, "overflow" | "scrollbarGutter"> | undefined;

    const unlockScroll = () => {
      if (!scrollStyle) return;
      Object.assign(document.documentElement.style, scrollStyle);
      scrollStyle = undefined;
    };

    button.style.setProperty("--hold-duration", `${HOLD_DURATION}ms`);
    instructions.id = `hold-instructions-${++holdId}`;
    instructions.textContent = `Press and hold for ${HOLD_DURATION / 1000} seconds. Release to cancel. Activate to open a confirmation dialog.`;
    button.setAttribute("aria-describedby", instructions.id);

    const reset = () => {
      button.dataset["state"] = "idle";
      button.removeAttribute("aria-disabled");
      status.textContent = "";
    };

    const startHold = (input: number | string, type: "pointer" | "keyboard") => {
      // A new press starts at zero, even if the previous fill is still retracting.
      progress.getAnimations().forEach((animation) => {
        animation.finish();
      });
      activeInput = input;
      holdStart = performance.now();
      status.textContent = "";
      button.dataset["input"] = type;
      button.dataset["state"] = "holding";
      holdTimer = setTimeout(confirmHold, HOLD_DURATION);
    };

    // Stops the hold but keeps the press: a pointer dragged off the button can come back.
    const disarm = () => {
      delete button.dataset["pressed"];
      clearTimeout(holdTimer);

      if (button.dataset["state"] !== "holding") return;

      button.dataset["state"] = "idle";

      if (performance.now() - holdStart > 300) status.textContent = "Cancelled";
    };

    const cancelHold = () => {
      activeInput = null;
      pointerHold?.abort();
      pointerHold = undefined;
      disarm();
    };

    // Judge by the contact area, not its center, so a fingertip on the edge still counts as on.
    const isOver = (event: PointerEvent) => {
      const rect = button.getBoundingClientRect();
      const x = event.width / 2;
      const y = event.height / 2;

      return (
        event.clientX + x >= rect.left &&
        event.clientX - x <= rect.right &&
        event.clientY + y >= rect.top &&
        event.clientY - y <= rect.bottom
      );
    };

    const confirmHold = () => {
      spent = true;
      button.dataset["state"] = "confirmed";
      button.setAttribute("aria-disabled", "true");
      status.textContent = "Confirmed";
      resetTimer = setTimeout(reset, 1400);
      button.dispatchEvent(new CustomEvent("holdconfirm", { bubbles: true }));
    };

    button.addEventListener(
      "pointerdown",
      (event) => {
        // Pointer events still reach a disabled button; only clicks are blocked. `:disabled`
        // also covers a disabled fieldset, which the `disabled` property doesn't reflect.
        // Ctrl+click is a right-click on macOS; modified clicks stay with the browser.
        if (
          event.button !== 0 ||
          event.ctrlKey ||
          event.metaKey ||
          event.altKey ||
          !event.isPrimary ||
          button.matches(":disabled")
        )
          return;
        // Keep Escape available without WebKit's mouse default blurring the button.
        event.preventDefault();
        button.dataset["pointerFocus"] = "";
        button.focus({ preventScroll: true });

        if (activeInput !== null || button.dataset["state"] === "confirmed") return;

        spent = false;
        // Capture delivers the release even outside the button; `pointermove` decides whether
        // the pointer is still on it.
        button.setPointerCapture(event.pointerId);
        button.dataset["pressed"] = "";
        startHold(event.pointerId, "pointer");
        pointerHold = new AbortController();
        // Any ancestor scrolling moves the button out from under the pointer, so it cancels.
        document.addEventListener(
          "scroll",
          (scroll) => {
            if (scroll.target instanceof Node && scroll.target.contains(button)) {
              cancelHold();
            }
          },
          { capture: true, signal: pointerHold.signal },
        );
      },
      { signal },
    );

    // Sliding off cancels the hold and drains the fill; sliding back on starts over from zero.
    button.addEventListener(
      "pointermove",
      (event) => {
        if (activeInput !== event.pointerId) return;
        const armed = "pressed" in button.dataset;
        const over = isOver(event);

        if (armed && !over) disarm();
        else if (!armed && over && !spent && button.dataset["state"] === "idle") {
          button.dataset["pressed"] = "";
          startHold(event.pointerId, "pointer");
        }
      },
      { signal },
    );

    // Fires after pointerup and pointercancel, even outside the button.
    button.addEventListener(
      "lostpointercapture",
      (event) => {
        if (activeInput === event.pointerId) cancelHold();
      },
      { signal },
    );
    button.addEventListener(
      "contextmenu",
      (event) => {
        if (button.dataset["state"] === "holding") event.preventDefault();
      },
      { signal },
    );
    button.addEventListener(
      "blur",
      () => {
        delete button.dataset["pointerFocus"];
        cancelHold();
      },
      { signal },
    );
    window.addEventListener("blur", cancelHold, { signal });
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) cancelHold();
      },
      { signal },
    );

    button.addEventListener(
      "keydown",
      (event) => {
        delete button.dataset["pointerFocus"];

        if (event.key === "Escape" && button.dataset["state"] === "holding") {
          event.preventDefault();
          event.stopPropagation();
          cancelHold();

          return;
        }

        if (event.key !== " " && event.key !== "Enter") return;

        if (event.metaKey || event.ctrlKey || event.altKey || button.matches(":disabled")) return;

        event.preventDefault();

        if (event.repeat || activeInput !== null || button.dataset["state"] === "confirmed") return;
        startHold(event.key, "keyboard");
      },
      { signal },
    );

    button.addEventListener(
      "keyup",
      (event) => {
        // Space clicks on keyup, even after Escape has cancelled its hold.
        if (event.key === " ") event.preventDefault();

        if (activeInput === event.key) cancelHold();
      },
      { signal },
    );

    button.addEventListener(
      "click",
      (event) => {
        if (event.detail !== 0 || activeInput !== null || button.dataset["state"] === "confirmed")
          return;

        status.textContent = "";
        dialog.returnValue = "";
        dialog.showModal();
        const { overflow, scrollbarGutter } = document.documentElement.style;
        scrollStyle = { overflow, scrollbarGutter };
        document.documentElement.style.scrollbarGutter = "stable";
        document.documentElement.style.overflow = "hidden";
      },
      { signal },
    );

    // The dialog's buttons close it with their value. A <form method="dialog"> would nest inside a
    // surrounding form, and the parser drops a nested form, turning the buttons into submit buttons.
    dialog.addEventListener(
      "click",
      (event) => {
        const choice =
          event.target instanceof Element
            ? event.target.closest<HTMLButtonElement>("button[value]")
            : null;

        if (choice) dialog.close(choice.value);
      },
      { signal },
    );

    dialog.addEventListener(
      "close",
      () => {
        unlockScroll();

        if (dialog.returnValue !== "confirm") {
          status.textContent = "Cancelled";

          return;
        }

        button.dataset["input"] = "virtual";
        confirmHold();
      },
      { signal },
    );

    signal.addEventListener("abort", () => {
      unlockScroll();
      cancelHold();
      clearTimeout(resetTimer);
      reset();
    });
  }

  disconnectedCallback() {
    this.#controller?.abort();
  }
}

if (!customElements.get("hold-to-confirm")) customElements.define("hold-to-confirm", HoldToConfirm);

export {};
