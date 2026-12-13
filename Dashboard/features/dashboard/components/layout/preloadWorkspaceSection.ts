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

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

/**
 * Skips speculative background chunk prefetching when offline, on Save-Data,
 * or on very constrained 2G links so explicit user requests keep full priority.
 */
export function canPrefetchOnCurrentNetwork(): boolean {
  if (typeof navigator === "undefined") return true;
  if (navigator.onLine === false) return false;

  const connection = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;

  if (!connection) return true;
  if (connection.saveData) return false;
  if (connection.effectiveType === "slow-2g" || connection.effectiveType === "2g") return false;

  return true;
}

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

let frequentPrefetchStarted = false;

/**
 * Speculatively prefetches the WorkspaceSection shell and its most-used views
 * (Modules, Settings, Automations, Lighting) when network conditions allow.
 */
export function preloadFrequentWorkspaceSections(): void {
  if (!canPrefetchOnCurrentNetwork()) return;

  preloadWorkspaceSection();
  runQuietPreload("segment list", preloadSegmentListOnce);
  runQuietPreload("layout settings", preloadLayoutSectionOnce);
  runQuietPreload("automation context", preloadAutomationContextOnce);
  runQuietPreload("automation list", preloadAutomationListOnce);
  runQuietPreload("lighting workspace", preloadLightingWorkspaceOnce);
}

/**
 * Schedules a one-time idle prefetch after initial dashboard mount settles
 * so first clicks on sidebar or dock destinations render with zero chunk wait.
 */
export function scheduleFrequentWorkspacePrefetch(settleDelayMs = 1600): () => void {
  if (frequentPrefetchStarted || typeof window === "undefined") {
    return () => {};
  }

  let idleCancel: (() => void) | null = null;

  const timer = window.setTimeout(() => {
    if (frequentPrefetchStarted) return;

    const run = () => {
      if (frequentPrefetchStarted) return;
      frequentPrefetchStarted = true;
      preloadFrequentWorkspaceSections();
    };

    if (typeof window.requestIdleCallback === "function") {
      const idleId = window.requestIdleCallback(run, { timeout: 2000 });
      idleCancel = () => window.cancelIdleCallback(idleId);
    } else {
      const fallbackTimer = window.setTimeout(run, 120);
      idleCancel = () => window.clearTimeout(fallbackTimer);
    }
  }, settleDelayMs);

  return () => {
    window.clearTimeout(timer);
    idleCancel?.();
  };
}
