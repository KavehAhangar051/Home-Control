"use client";

/**
 * @file lib/perfObserver.ts
 * @description Public entry point for dashboard performance telemetry.
 * Re-exports the observer hook and its snapshot types behind one stable
 * import path.
 */

export { usePerfObserver } from "./perfObserver/perfObserverHook";
export type {
  DashboardInteractionAttribution,
  DashboardLoafAttribution,
  DashboardLoafScriptAttribution,
  DashboardPerfHandle,
  DashboardPerfSnapshot,
  R3fProbeSnapshot,
} from "./perfObserver/perfObserverTypes";
