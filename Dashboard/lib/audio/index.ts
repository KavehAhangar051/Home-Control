import { isJsonString } from "@/lib/json";
import { debugLog } from "@/lib/debug";
import { audioContextManager } from "./context";
import { SoundManager } from "./SoundManager";

export const soundManager = new SoundManager();
audioContextManager.setCanAutoSuspend(() => !soundManager.isAmbientPlaying);

audioContextManager.setCanAutoSuspend(() => !soundManager.isAmbientPlaying);

audioContextManager.setCanAutoSuspend(() => !soundManager.isAmbientPlaying);

audioContextManager.setCanAutoSuspend(() => !soundManager.isAmbientPlaying);

// UI sounds may react to clicks, but ambient music is never auto-started.
// Only AudioSection's explicit playback control can call toggleAmbient/startAmbient.
if (typeof window !== "undefined") {
  let unlockListenersAttached = false;

  const detachUnlockListeners = () => {
    if (!unlockListenersAttached) return;
    unlockListenersAttached = false;
    window.removeEventListener("pointerdown", handleGestureUnlock, true);
    window.removeEventListener("touchstart", handleGestureUnlock, true);
    window.removeEventListener("keydown", handleGestureUnlock, true);
  };

  const attachUnlockListeners = () => {
    if (unlockListenersAttached) return;
    unlockListenersAttached = true;
    window.addEventListener("pointerdown", handleGestureUnlock, { capture: true, passive: true });
    window.addEventListener("touchstart", handleGestureUnlock, { capture: true, passive: true });
    window.addEventListener("keydown", handleGestureUnlock, { capture: true, passive: true });
  };

  function handleGestureUnlock() {
    audioContextManager.unlock();

    if (audioContextManager.isUnlockedAndPrimed()) {
      detachUnlockListeners();
    }
  }

  attachUnlockListeners();
  audioContextManager.setOnSuspend(attachUnlockListeners);

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        audioContextManager.markNeedsReprime();
        attachUnlockListeners();
      } else if (!soundManager.isAmbientPlaying) {
        audioContextManager.suspend();
      }
    });
  }

  window.addEventListener(
    "click",
    (event) => {
      const target = event.target;

      if (!(target instanceof Element)) return;

      const interactive = target.closest("button, [role='button'], a");

      if (!interactive) return;

      const isToggle =
        interactive.classList.contains("switch-toggle") || interactive.closest(".switch-toggle");

      if (!isToggle) soundManager.playClick();
    },
    { capture: true },
  );

  window.addEventListener("unhandledrejection", (event) => {
    debugLog.error("Runtime", "Unhandled promise rejection.", event.reason);
  });

  window.addEventListener("error", (event) => {
    if (isJsonString(event.message) && event.message.startsWith("ResizeObserver loop")) {
      return;
    }

    if (!event.message && !event.error) {
      return;
    }

    const serializedError =
      event.error instanceof Error
        ? { name: event.error.name, message: event.error.message, stack: event.error.stack }
        : event.error;

    debugLog.error("Runtime", "Uncaught browser error.", {
      message: event.message,
      filename: event.filename,
      line: event.lineno,
      column: event.colno,
      error: serializedError,
    });
  });
}
