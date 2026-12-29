/**
 * @file lib/perfObserver/perfObserverTypes.ts
 * @description Public snapshot/handle types and internal PerformanceEntry
 * shapes used by the dashboard performance observer.
 */

import type { FrameBudgetSnapshot } from "@/lib/frameBudget";
import type { PerfumeSnapshot } from "@/lib/perfumeMonitor";

export interface DashboardPerfSnapshot {
  /** Largest Contentful Paint (ms) if reported by the browser. */
  lcpMs: number | null;
  /** Maximum CLS session-window score observed in this document. */
  cls: number;
  /** Worst observed interaction-group latency; an in-session approximation, not field INP. */
  inpWorstMs: number | null;
  /** Event Timing breakdown for the interaction currently setting inpWorstMs. */
  inpWorstAttribution: DashboardInteractionAttribution | null;
  /** Total count of observed interaction events with duration > 0. */
  interactionCount: number;
  /** Count of Long Animation Frames (> 50ms) reported by the browser. */
  loafCount: number;
  /** Count of Long Tasks (> 50ms) reported by browsers supporting the Long Tasks API. */
  longTaskCount: number;
  /** Worst observed Long Task duration (ms). */
  longTaskWorstMs: number | null;
  /** Sum of each Long Task duration beyond its first 50ms (not the official TBT metric). */
  longTaskTotalBlockingMs: number;
  /** Worst Long Animation Frame duration (ms). */
  loafWorstMs: number | null;
  /** Timing and script attribution for the worst observed Long Animation Frame. */
  loafWorstAttribution: DashboardLoafAttribution | null;
  /** Total Long Animation Frame blocking duration (ms). */
  loafTotalBlockingMs: number;
  /** Rolling requestAnimationFrame cadence and missed-frame data. */
  frameBudget: FrameBudgetSnapshot;
  /** Real User Monitoring marks snapshot. */
  perfume: PerfumeSnapshot;
  /** Supported PerformanceObserver entry types active in this session. */
  supportedTypes: string[];
  /** Timestamp (ms since epoch) of the most recent metric update. */
  updatedAt: number;
}

export interface DashboardInteractionAttribution {
  durationMs: number;
  inputDelayMs: number;
  processingDurationMs: number;
  presentationDelayMs: number;
}

export interface DashboardLoafScriptAttribution {
  durationMs: number;
  forcedStyleAndLayoutMs: number;
  invoker: string | null;
  invokerType: string | null;
  sourceURL: string | null;
  sourceFunctionName: string | null;
  windowAttribution: string | null;
}

export interface DashboardLoafAttribution {
  durationMs: number;
  blockingDurationMs: number;
  workDurationMs: number;
  renderDurationMs: number;
  preLayoutDurationMs: number;
  styleAndLayoutDurationMs: number;
  firstUIEventTimestampMs: number | null;
  scripts: DashboardLoafScriptAttribution[];
}

export interface R3fProbeSnapshot {
  ok: boolean;
  renderer: string | null;
  timestamp: number;
}

export interface DashboardPerfHandle {
  getReport: () => DashboardPerfSnapshot;
  reset: () => void;
  startMark: (name: string) => void;
  endMark: (name: string) => void;
  runPerfumeProbe: () => Promise<void>;
  probeR3f: () => Promise<R3fProbeSnapshot>;
}

declare global {
  interface Window {
    __dashboardPerf?: DashboardPerfHandle;
  }
}

export interface LayoutShiftEntry extends PerformanceEntry {
  value: number;
  hadRecentInput: boolean;
}

export interface LongAnimationFrameScriptEntry {
  duration: number;
  forcedStyleAndLayoutDuration?: number;
  invoker?: string;
  invokerType?: string;
  sourceURL?: string;
  sourceFunctionName?: string;
  windowAttribution?: string;
}

export interface LongAnimationFrameEntry extends PerformanceEntry {
  blockingDuration?: number;
  firstUIEventTimestamp?: number;
  renderStart?: number;
  styleAndLayoutStart?: number;
  scripts?: readonly LongAnimationFrameScriptEntry[];
}

export interface EventPerformanceObserverInit extends PerformanceObserverInit {
  durationThreshold: number;
}

export interface EventTimingEntry extends PerformanceEntry {
  interactionId?: number;
  processingStart?: number;
  processingEnd?: number;
}
