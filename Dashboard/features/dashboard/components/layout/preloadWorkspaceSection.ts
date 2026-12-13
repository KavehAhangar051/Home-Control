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

const preloadWorkspaceSectionOnce = createRetryablePreloader(() => import("./WorkspaceSection"));
const preloadSegmentListOnce = createRetryablePreloader(
  () => import("@/features/iot/public/SegmentList"),
);
const preloadAddSegmentFormOnce = createRetryablePreloader(
  () => import("@/features/iot/public/AddSegmentForm"),
);
const preloadLightingWorkspaceOnce = createRetryablePreloader(
  () => import("@/features/lighting/public/LightingWorkspace"),
);
const preloadAutomationContextOnce = createRetryablePreloader(
  () => import("@/features/iot/public/AutomationContext"),
);
const preloadAutomationListOnce = createRetryablePreloader(
  () => import("@/features/iot/public/AutomationList"),
);
const preloadAutomationFormOnce = createRetryablePreloader(
  () => import("@/features/iot/public/AutomationForm"),
);
const preloadLayoutSectionOnce = createRetryablePreloader(
  () => import("@/features/settings/public/LayoutSection"),
);

export type PreloadableWorkspaceView = "modules" | "lighting" | "automations" | "settings";

function runQuietPreload(label: string, load: () => Promise<unknown>): void {
  void load().catch((cause: unknown) => {
    console.warn(`[WorkspacePreload] Could not preload ${label}:`, cause);
  });
}

export function preloadWorkspaceSection(): void {
  runQuietPreload("workspace section", preloadWorkspaceSectionOnce);
}

/**
 * Warms both the WorkspaceSection shell and the primary lazy chunk(s) for a target view
 * on tab pointerdown/focus or idle time so switching tabs renders immediately.
 */
export function preloadWorkspaceSectionView(view: PreloadableWorkspaceView): void {
  preloadWorkspaceSection();

  if (view === "modules") {
    runQuietPreload("segment list", preloadSegmentListOnce);
    runQuietPreload("add segment form", preloadAddSegmentFormOnce);
  } else if (view === "lighting") {
    runQuietPreload("lighting workspace", preloadLightingWorkspaceOnce);
  } else if (view === "automations") {
    runQuietPreload("automation context", preloadAutomationContextOnce);
    runQuietPreload("automation list", preloadAutomationListOnce);
    runQuietPreload("automation form", preloadAutomationFormOnce);
  } else if (view === "settings") {
    runQuietPreload("layout settings", preloadLayoutSectionOnce);
  }
}
