"use client";

import { useCallback, useInsertionEffect, useRef } from "react";

/**
 * SSR-safe fallback for React's `useEffectEvent` on Next.js 15.5.x, whose bundled
 * compiled React (`19.2.0-canary`) does not export `useEffectEvent`.
 * Keeps a stable function identity while always invoking the latest callback.
 */
export function useEffectEvent<Args extends unknown[], Result>(
  callback: (...args: Args) => Result,
): (...args: Args) => Result {
  const callbackRef = useRef(callback);

  useInsertionEffect(() => {
    callbackRef.current = callback;
  });

  return useCallback((...args: Args) => callbackRef.current(...args), []);
}

