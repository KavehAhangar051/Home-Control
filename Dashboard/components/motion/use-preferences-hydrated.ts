"use client";

import { useEffect, useState } from "react";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";

/**
 * Reactive flag for whether the persisted preferences store has rehydrated
 * from `localStorage`. Zustand's `persist` middleware hydrates synchronously
 * for sync storage, but this stays correct if hydration ever runs async.
 *
 * The saved dashboard animation setting is the single app-wide motion
 * authority; before it is known (this flag is `false`) the OS
 * `prefers-reduced-motion` preference is the fallback, per the project's
 * motion-design skill override.
 */
export function usePreferencesHydrated(): boolean {
  const [hydrated, setHydrated] = useState(() => usePreferencesStore.persist.hasHydrated());

  useEffect(() => {
    if (usePreferencesStore.persist.hasHydrated()) {
      setHydrated(true);

      return;
    }

    const unsubscribe = usePreferencesStore.persist.onFinishHydration(() => {
      setHydrated(true);
    });

    return unsubscribe;
  }, []);

  return hydrated;
}
