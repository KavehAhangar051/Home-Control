"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * State that updates at most once per animation frame.
 *
 * Pointer handlers fire faster than the display refreshes (120–240 Hz on phones and
 * trackpads). Feeding every event straight into React state re-renders the whole canvas
 * subtree several times per frame, so interactive drag state is coalesced here: the
 * latest value wins and is committed on the next frame.
 */
export function useRafValue<T>(initial: T): {
  value: T;
  queue: (next: T) => void;
  flush: (next: T) => void;
} {
  const [value, setValue] = useState<T>(initial);
  const frameRef = useRef<number | null>(null);
  const pendingRef = useRef<T>(initial);

  const cancel = useCallback(() => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
  }, []);

  const queue = useCallback((next: T) => {
    pendingRef.current = next;

    if (frameRef.current !== null) {
      return;
    }

    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      setValue(pendingRef.current);
    });
  }, []);

  const flush = useCallback(
    (next: T) => {
      cancel();
      pendingRef.current = next;
      setValue(next);
    },
    [cancel],
  );

  useEffect(() => cancel, [cancel]);

  return { value, queue, flush };
}
