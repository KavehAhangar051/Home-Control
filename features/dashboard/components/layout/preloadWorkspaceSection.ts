/**
 * @file features/dashboard/components/layout/preloadWorkspaceSection.ts
 * @description Intent-triggered preloader for the non-home WorkspaceSection chunk.
 */

import { scheduleIdleWork } from "@/lib/capabilityProbe";
import { isAndroidNativePlatform } from "@/lib/capacitor/runtime";

/** The namespace shape every dynamic `import()` resolves to. */
export type ModuleNamespace = object;

export function createRetryablePreloader(
  load: () => Promise<ModuleNamespace>,
): () => Promise<ModuleNamespace> {
  let cachedPromise: Promise<ModuleNamespace> | null = null;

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

const preloadVoiceQuickButtonOnce = createRetryablePreloader(
  () => import("@/features/settings/public/AndroidVoiceButton"),
);

/**
 * Pre-warms the Android-only quick voice button chunk so it can appear and start
 * recording as soon as the dashboard is interactive instead of waiting on a cold chunk load.
 */
export function preloadVoiceQuickButton(): void {
  if (!isAndroidNativePlatform()) {
    return;
  }

  runQuietPreload("voice quick button", preloadVoiceQuickButtonOnce);
}

const preloadEasySetupOnce = createRetryablePreloader(
  () => import("@/features/easy-setup/public/EasySetupWorkspace"),
);

export type PreloadableWorkspaceView =
  | "easy_setup"
  | "modules"
  | "lighting"
  | "automations"
  | "settings";

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

declare global {
  interface Navigator {
    /** Present in Chromium/Safari; absent in Firefox, hence the optional member. */
    readonly connection?: NetworkInformationLike;
  }
}

/**
 * Skips speculative background chunk prefetching when offline, on Save-Data,
 * or on very constrained 2G links so explicit user requests keep full priority.
 */
export function canPrefetchOnCurrentNetwork(): boolean {
  if (typeof navigator === "undefined") return true;

  if (navigator.onLine === false) return false;

  const connection = navigator.connection;

  if (!connection) return true;

  if (connection.saveData) return false;

  if (connection.effectiveType === "slow-2g" || connection.effectiveType === "2g") return false;

  return true;
}

function runQuietPreload(label: string, load: () => Promise<ModuleNamespace>): void {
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

  if (view === "easy_setup") {
    runQuietPreload("easy setup workspace", preloadEasySetupOnce);
  } else if (view === "modules") {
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
function preloadFrequentWorkspaceSections(): void {
  if (!canPrefetchOnCurrentNetwork()) return;

  preloadWorkspaceSection();
  runQuietPreload("segment list", preloadSegmentListOnce);
  runQuietPreload("layout settings", preloadLayoutSectionOnce);
  runQuietPreload("automation context", preloadAutomationContextOnce);
  runQuietPreload("automation list", preloadAutomationListOnce);
  runQuietPreload("lighting workspace", preloadLightingWorkspaceOnce);
  preloadVoiceQuickButton();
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

    idleCancel = scheduleIdleWork(run, { idleTimeoutMs: 2000, fallbackDelayMs: 120 });
  }, settleDelayMs);

  return () => {
    window.clearTimeout(timer);
    idleCancel?.();
  };
}
