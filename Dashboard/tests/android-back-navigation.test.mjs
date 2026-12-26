import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ANDROID_BACK_PRIORITY,
  createAndroidBackStack,
} from "../lib/capacitor/androidBackNavigation.ts";

describe("Capacitor Android hardware back stack (lib/capacitor/androidBackNavigation.ts)", () => {
  it("closes only the highest-priority open layer first before falling through to lower layers", async () => {
    const stack = createAndroidBackStack();
    const events = [];
    let isPickerOpen = true;
    let isModalOpen = true;
    let isDrawerOpen = true;
    let isDockOpen = true;
    let activeView = "settings";

    stack.register(ANDROID_BACK_PRIORITY.SUB_VIEW, () => {
      if (activeView === "home") return false;
      activeView = "home";
      events.push("sub-view");

      return true;
    });

    stack.register(ANDROID_BACK_PRIORITY.DOCK_PANEL, () => {
      if (!isDockOpen) return false;
      isDockOpen = false;
      events.push("dock");

      return true;
    });

    stack.register(ANDROID_BACK_PRIORITY.DRAWER, () => {
      if (!isDrawerOpen) return false;
      isDrawerOpen = false;
      events.push("drawer");

      return true;
    });

    stack.register(ANDROID_BACK_PRIORITY.MODAL, () => {
      if (!isModalOpen) return false;
      isModalOpen = false;
      events.push("modal");

      return true;
    });

    stack.register(ANDROID_BACK_PRIORITY.PICKER, () => {
      if (!isPickerOpen) return false;
      isPickerOpen = false;
      events.push("picker");

      return true;
    });

    let minimizedCount = 0;
    const fallback = {
      canGoBack: false,
      minimizeApp: () => {
        minimizedCount += 1;
      },
    };

    assert.equal(await stack.dispatch(fallback), "handled");
    assert.equal(await stack.dispatch(fallback), "handled");
    assert.equal(await stack.dispatch(fallback), "handled");
    assert.equal(await stack.dispatch(fallback), "handled");
    assert.equal(await stack.dispatch(fallback), "handled");
    assert.deepEqual(events, ["picker", "modal", "drawer", "dock", "sub-view"]);
    assert.equal(minimizedCount, 0);

    // At root home with no open layers, Back delegates cleanly to native minimize instead of trapping.
    assert.equal(await stack.dispatch(fallback), "minimized");
    assert.equal(minimizedCount, 1);
  });

  it("executes same-priority handlers in LIFO order and cleans up registrations idempotently", async () => {
    const stack = createAndroidBackStack();
    const closed = [];

    const removeFirst = stack.register(ANDROID_BACK_PRIORITY.MODAL, () => {
      closed.push("first");

      return true;
    });

    const removeSecond = stack.register(ANDROID_BACK_PRIORITY.MODAL, () => {
      closed.push("second");

      return true;
    });

    assert.equal(stack.getRegisteredCount(), 2);
    assert.equal(await stack.dispatch({ canGoBack: false }), "handled");
    assert.deepEqual(closed, ["second"]);

    removeSecond();
    removeSecond();
    assert.equal(stack.getRegisteredCount(), 1);

    assert.equal(await stack.dispatch({ canGoBack: false }), "handled");
    assert.deepEqual(closed, ["second", "first"]);

    removeFirst();
    assert.equal(stack.getRegisteredCount(), 0);
  });

  it("uses history back on non-root routes and falls back from minimizeApp to exitApp on error", async () => {
    const stack = createAndroidBackStack();
    let historyCalls = 0;
    let exitCalls = 0;

    assert.equal(
      await stack.dispatch({
        canGoBack: true,
        historyBack: () => {
          historyCalls += 1;
        },
        minimizeApp: () => {
          throw new Error("should not minimize when history back applies");
        },
      }),
      "history",
    );
    assert.equal(historyCalls, 1);

    assert.equal(
      await stack.dispatch({
        canGoBack: false,
        minimizeApp: async () => {
          throw new Error("minimize unavailable");
        },
        exitApp: () => {
          exitCalls += 1;
        },
      }),
      "exited",
    );
    assert.equal(exitCalls, 1);
  });
});
