"use client";

import { useRef, useSyncExternalStore } from "react";
import { CursorSvg } from "./components/cursor-svg";
import { useHardwareCursorListeners } from "./hooks/use-cursor-listeners";

let coarsePointerMql: MediaQueryList | null = null;

function getCoarsePointerMql(): MediaQueryList | null {
  if (typeof window === "undefined") return null;

  if (!coarsePointerMql) {
    coarsePointerMql = window.matchMedia("(pointer: coarse)");
  }

  return coarsePointerMql;
}

const subscribePointerMedia = (callback: () => void) => {
  const mql = getCoarsePointerMql();

  if (!mql) return () => {};

  mql.addEventListener("change", callback);

  return () => mql.removeEventListener("change", callback);
};

const getPointerClientSnapshot = () => getCoarsePointerMql()?.matches ?? false;
const getPointerServerSnapshot = () => false;

const emptySubscribe = () => () => {};
const getMountedClientSnapshot = () => true;
const getMountedServerSnapshot = () => false;

const CURSOR_HIDE_STYLE = (
  <style
    // biome-ignore lint/security/noDangerouslySetInnerHtml: Static CSS rule to hide hardware cursor on fine pointer devices and Chromium scrollbar parts
    dangerouslySetInnerHTML={{
      __html: `
        @media (pointer: fine) {
          html.dashboard-custom-cursor-active,
          html.dashboard-custom-cursor-active body,
          html.dashboard-custom-cursor-active body * {
            cursor: none !important;
          }

          html.dashboard-custom-cursor-active::-webkit-scrollbar,
          html.dashboard-custom-cursor-active::-webkit-scrollbar-thumb,
          html.dashboard-custom-cursor-active::-webkit-scrollbar-track,
          html.dashboard-custom-cursor-active::-webkit-scrollbar-track-piece,
          html.dashboard-custom-cursor-active::-webkit-scrollbar-button,
          html.dashboard-custom-cursor-active::-webkit-scrollbar-corner,
          html.dashboard-custom-cursor-active::-webkit-resizer,
          html.dashboard-custom-cursor-active *::-webkit-scrollbar,
          html.dashboard-custom-cursor-active *::-webkit-scrollbar-thumb,
          html.dashboard-custom-cursor-active *::-webkit-scrollbar-track,
          html.dashboard-custom-cursor-active *::-webkit-scrollbar-track-piece,
          html.dashboard-custom-cursor-active *::-webkit-scrollbar-button,
          html.dashboard-custom-cursor-active *::-webkit-scrollbar-corner,
          html.dashboard-custom-cursor-active *::-webkit-resizer {
            cursor: none !important;
          }

          /* Standard scrollbar properties disable WebKit pseudo styling. Mirror the
             existing thin/accent scrollbar only while the custom cursor is active. */
          @supports selector(::-webkit-scrollbar) {
            html.dashboard-custom-cursor-active .custom-scrollbar {
              scrollbar-color: auto !important;
              scrollbar-width: auto !important;
            }

            html.dashboard-custom-cursor-active .custom-scrollbar::-webkit-scrollbar {
              width: 8px;
              height: 8px;
            }

            html.dashboard-custom-cursor-active .custom-scrollbar::-webkit-scrollbar-thumb {
              background-color: var(--accent3-medium);
              border-radius: 999px;
              cursor: none !important;
            }

            html.dashboard-custom-cursor-active .custom-scrollbar::-webkit-scrollbar-track {
              background-color: transparent;
            }
          }
        }
      `,
    }}
  />
);

/**
 * Custom Kinematic Cursor Component.
 * Implements direct GPU compositor translation without React render tree overhead,
 * achieving true 120/60+ FPS zero-jitter mouse tracking.
 *
 * @returns {React.ReactElement | null} Rendered custom cursor or null on touch devices.
 */
export function CustomCursor({ enabled = true }: { enabled?: boolean } = {}) {
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    getMountedClientSnapshot,
    getMountedServerSnapshot,
  );

  const isCoarsePointer = useSyncExternalStore(
    subscribePointerMedia,
    getPointerClientSnapshot,
    getPointerServerSnapshot,
  );

  const cursorRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);

  const isCursorActive = isMounted && enabled && !isCoarsePointer;

  useHardwareCursorListeners({ cursorRef, innerRef, enabled: isCursorActive });

  if (!isCursorActive) {
    return null;
  }

  return (
    <>
      <CursorSvg ref={cursorRef} innerRef={innerRef} />
      {CURSOR_HIDE_STYLE}
    </>
  );
}
