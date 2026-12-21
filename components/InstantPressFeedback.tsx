"use client";

import { useEffect } from "react";

const INTERACTIVE_SELECTOR = [
  "button",
  "a[href]",
  "summary",
  '[role="button"]',
  '[role="switch"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="menuitemcheckbox"]',
  '[role="menuitemradio"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="option"]',
  'input[type="submit"]',
  'input[type="button"]',
  'input[type="reset"]',
].join(",");

const BLOCKED_SELECTOR =
  ':disabled, [aria-disabled="true"], [aria-disabled="true"] *, [inert], [inert] *, [draggable="true"], [draggable="true"] *, [data-dragging="true"], [data-dragging="true"] *';

const TOUCH_MOVE_CANCEL_SQ = 10 * 10;
const MIN_PRESS_FEEDBACK_MS = 65;
const PRESS_ATTR = "data-instant-press";
const PASSIVE_CAPTURE: AddEventListenerOptions = { capture: true, passive: true };

function resolveInteractiveTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;

  const interactive = target.closest<HTMLElement>(INTERACTIVE_SELECTOR);
  if (!interactive || interactive.matches(BLOCKED_SELECTOR)) return null;

  return interactive;
}

function isKeyboardActivationTarget(element: HTMLElement, key: string): boolean {
  if (key === "Enter") return true;
  if (key !== " ") return false;

  const tag = element.tagName;
  return tag !== "INPUT" && tag !== "TEXTAREA" && !element.isContentEditable;
}

/**
 * Provides zero-delay frame-0 press feedback across touch mobile, Capacitor WebViews,
 * and desktop by tagging only the innermost interactive element via a single delegated
 * passive listener — avoiding mobile `:active` tap delays and costly CSS `:has()` rules.
 */
export default function InstantPressFeedback() {
  useEffect(() => {
    let activeElement: HTMLElement | null = null;
    let activePointerId: number | null = null;
    let activePointerType: string | null = null;
    let activeKey: string | null = null;
    let startX = 0;
    let startY = 0;
    let pressedAt = 0;
    let releaseTimer: number | null = null;

    const cancelReleaseTimer = () => {
      if (releaseTimer !== null) {
        window.clearTimeout(releaseTimer);
        releaseTimer = null;
      }
    };

    const clearImmediate = () => {
      cancelReleaseTimer();

      if (activeElement) {
        activeElement.removeAttribute(PRESS_ATTR);
        activeElement = null;
      }

      activePointerId = null;
      activePointerType = null;
      activeKey = null;
    };

    const releaseWithMinimumPulse = () => {
      const target = activeElement;
      if (!target) return;

      activePointerId = null;
      activePointerType = null;
      activeKey = null;

      const elapsed = performance.now() - pressedAt;
      const remaining = MIN_PRESS_FEEDBACK_MS - elapsed;

      if (remaining <= 0) {
        clearImmediate();
        return;
      }

      cancelReleaseTimer();
      releaseTimer = window.setTimeout(() => {
        releaseTimer = null;

        if (activeElement === target) {
          target.removeAttribute(PRESS_ATTR);
          activeElement = null;
        }
      }, remaining);
    };

    const activateElement = (element: HTMLElement) => {
      if (activeElement && activeElement !== element) {
        activeElement.removeAttribute(PRESS_ATTR);
      }

      cancelReleaseTimer();
      activeElement = element;
      pressedAt = performance.now();
      element.setAttribute(PRESS_ATTR, "true");
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (!event.isPrimary) return;

      const interactive = resolveInteractiveTarget(event.target);
      if (!interactive) {
        clearImmediate();
        return;
      }

      activePointerId = event.pointerId;
      activePointerType = event.pointerType;
      activeKey = null;
      startX = event.clientX;
      startY = event.clientY;
      activateElement(interactive);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (activePointerId === null || event.pointerId !== activePointerId) return;
      if (activePointerType !== "touch") return;

      const dx = event.clientX - startX;
      const dy = event.clientY - startY;

      if (dx * dx + dy * dy > TOUCH_MOVE_CANCEL_SQ) {
        clearImmediate();
      }
    };

    const onPointerUp = (event: PointerEvent) => {
      if (activePointerId === null || event.pointerId !== activePointerId) return;
      releaseWithMinimumPulse();
    };

    const onPointerCancel = (event: PointerEvent) => {
      if (activePointerId !== null && event.pointerId !== activePointerId) return;
      clearImmediate();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || (event.key !== "Enter" && event.key !== " ")) return;

      const interactive = resolveInteractiveTarget(event.target);
      if (!interactive || !isKeyboardActivationTarget(interactive, event.key)) return;

      activePointerId = null;
      activePointerType = null;
      activeKey = event.key;
      activateElement(interactive);
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (activeKey === null || event.key !== activeKey) return;
      releaseWithMinimumPulse();
    };

    const onScroll = () => {
      if (activePointerType === "touch" || activeElement !== null) {
        clearImmediate();
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) clearImmediate();
    };

    document.addEventListener("pointerdown", onPointerDown, PASSIVE_CAPTURE);
    document.addEventListener("pointermove", onPointerMove, PASSIVE_CAPTURE);
    document.addEventListener("pointerup", onPointerUp, PASSIVE_CAPTURE);
    document.addEventListener("pointercancel", onPointerCancel, PASSIVE_CAPTURE);
    document.addEventListener("keydown", onKeyDown, PASSIVE_CAPTURE);
    document.addEventListener("keyup", onKeyUp, PASSIVE_CAPTURE);
    document.addEventListener("scroll", onScroll, PASSIVE_CAPTURE);
    window.addEventListener("blur", clearImmediate);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      clearImmediate();
      document.removeEventListener("pointerdown", onPointerDown, PASSIVE_CAPTURE);
      document.removeEventListener("pointermove", onPointerMove, PASSIVE_CAPTURE);
      document.removeEventListener("pointerup", onPointerUp, PASSIVE_CAPTURE);
      document.removeEventListener("pointercancel", onPointerCancel, PASSIVE_CAPTURE);
      document.removeEventListener("keydown", onKeyDown, PASSIVE_CAPTURE);
      document.removeEventListener("keyup", onKeyUp, PASSIVE_CAPTURE);
      document.removeEventListener("scroll", onScroll, PASSIVE_CAPTURE);
      window.removeEventListener("blur", clearImmediate);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return null;
}
