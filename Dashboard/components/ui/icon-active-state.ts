"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * DOM contract for controls that stay selected after a click (pressed toggles,
 * selected tabs, checked options, current nav items, open select/popover triggers).
 * Icons inside these elements switch to their filled weight.
 */
const ACTIVE_ANCESTOR_SELECTOR = [
  '[aria-pressed="true"]',
  '[aria-checked="true"]',
  '[aria-selected="true"]',
  '[aria-current]:not([aria-current="false"])',
  '[aria-expanded="true"]',
  '[data-pressed]:not([data-pressed="false"])',
  '[data-checked]:not([data-checked="false"])',
  '[data-active]:not([data-active="false"])',
  '[data-selected="true"]',
  '[data-open]:not([data-open="false"])',
  '[data-popup-open]:not([data-popup-open="false"])',
  '[data-state="on"]',
  '[data-state="active"]',
  '[data-state="open"]',
  '[data-icon-active]:not([data-icon-active="false"])',
].join(", ");

const WATCHED_ATTRIBUTES = [
  "aria-pressed",
  "aria-checked",
  "aria-selected",
  "aria-current",
  "aria-expanded",
  "data-pressed",
  "data-checked",
  "data-active",
  "data-selected",
  "data-open",
  "data-popup-open",
  "data-state",
  "data-icon-active",
];

type ActiveStateListener = (isActive: boolean) => void;

const watchedIcons = new Map<Element, { listener: ActiveStateListener; isActive: boolean }>();
let observer: MutationObserver | null = null;

/** True when the element sits inside a selected, pressed, checked or open control. */
export function isInsideActiveControl(element: Element): boolean {
  return element.closest(ACTIVE_ANCESTOR_SELECTOR) !== null;
}

function refreshWatchedIcons() {
  for (const [element, entry] of watchedIcons) {
    const isActive = isInsideActiveControl(element);

    if (isActive === entry.isActive) continue;

    entry.isActive = isActive;
    entry.listener(isActive);
  }
}

function ensureObserver() {
  if (observer || typeof MutationObserver === "undefined") return;

  observer = new MutationObserver(refreshWatchedIcons);
  observer.observe(document.documentElement, {
    subtree: true,
    attributes: true,
    attributeFilter: WATCHED_ATTRIBUTES,
  });
}

function watchIconActiveState(element: Element, listener: ActiveStateListener): () => void {
  ensureObserver();

  const isActive = isInsideActiveControl(element);
  watchedIcons.set(element, { listener, isActive });
  listener(isActive);

  return () => {
    watchedIcons.delete(element);
  };
}

/**
 * Tracks whether an icon is rendered inside an active/selected control.
 * Returns the state and a ref callback to attach to the icon's root SVG.
 */
export function useActiveIconState(): readonly [boolean, (element: Element | null) => void] {
  const [isActive, setIsActive] = useState(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  const registerElement = useCallback((element: Element | null) => {
    cleanupRef.current?.();
    cleanupRef.current = null;

    if (element) cleanupRef.current = watchIconActiveState(element, setIsActive);
  }, []);

  useEffect(
    () => () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    },
    [],
  );

  return [isActive, registerElement] as const;
}
