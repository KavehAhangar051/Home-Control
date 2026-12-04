/**
 * @file features/dashboard/components/layout/preloadWorkspaceSection.ts
 * @description Intent-triggered preloader for the non-home WorkspaceSection chunk.
 */

export function createRetryablePreloader<T>(load: () => Promise<T>): () => Promise<T> {
  let cachedPromise: Promise<T> | null = null;

  return () => {
    if (cachedPromise) return cachedPromise;

    const pendingPromise = load();
    cachedPromise = pendingPromise;

    // Keep successful loads cached, but evict a rejected promise so a later
    // hover/focus or navigation can initiate a fresh chunk request.
    void pendingPromise.catch(() => {
      if (cachedPromise === pendingPromise) {
        cachedPromise = null;
      }
    });

    return pendingPromise;
  };
}

const preloadWorkspaceSectionOnce = createRetryablePreloader(() =>
  import("./WorkspaceSection"),
);

export function preloadWorkspaceSection(): void {
  void preloadWorkspaceSectionOnce().catch((cause: unknown) => {
    console.warn("[WorkspacePreload] Could not preload workspace section:", cause);
  });
}
