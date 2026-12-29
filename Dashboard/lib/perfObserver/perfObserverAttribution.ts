/**
 * @file lib/perfObserver/perfObserverAttribution.ts
 * @description Pure entry guards, snapshot initialization, LoAF script
 * attribution and diagnostics auto-enable helpers. Not re-exported from the
 * public barrel.
 */

import { FrameBudgetTracker } from "@/lib/frameBudget";
import { isJsonBoolean, isJsonNumber } from "@/lib/json";
import { readKvSync } from "@/lib/localDb/indexedKv";
import { getPerfumeSnapshot } from "@/lib/perfumeMonitor";
import type {
  DashboardLoafAttribution,
  DashboardLoafScriptAttribution,
  DashboardPerfSnapshot,
  LayoutShiftEntry,
  LongAnimationFrameScriptEntry,
  LongAnimationFrameEntry,
  EventTimingEntry,
} from "./perfObserverTypes";

export const DIAGNOSTICS_STORAGE_KEY = "dashboard_perf_diagnostics";

export function isLayoutShiftEntry(entry: PerformanceEntry): entry is LayoutShiftEntry {
  return (
    entry.entryType === "layout-shift" &&
    "value" in entry &&
    isJsonNumber(entry.value) &&
    "hadRecentInput" in entry &&
    isJsonBoolean(entry.hadRecentInput)
  );
}

export function isEventTimingEntry(entry: PerformanceEntry): entry is EventTimingEntry {
  return (
    entry.entryType === "event" && "interactionId" in entry && isJsonNumber(entry.interactionId)
  );
}

export function isLongAnimationFrameEntry(entry: PerformanceEntry): entry is LongAnimationFrameEntry {
  return (
    entry.entryType === "long-animation-frame" &&
    (!("blockingDuration" in entry) || isJsonNumber(entry.blockingDuration))
  );
}

export function createInitialSnapshot(supportedTypes: string[]): DashboardPerfSnapshot {
  return {
    lcpMs: null,
    cls: 0,
    inpWorstMs: null,
    inpWorstAttribution: null,
    interactionCount: 0,
    loafCount: 0,
    longTaskCount: 0,
    longTaskWorstMs: null,
    longTaskTotalBlockingMs: 0,
    loafWorstMs: null,
    loafWorstAttribution: null,
    loafTotalBlockingMs: 0,
    frameBudget: new FrameBudgetTracker().getSnapshot(),
    perfume: getPerfumeSnapshot(),
    supportedTypes,
    updatedAt: Date.now(),
  };
}

export function roundDuration(value: number): number {
  return Math.round(Math.max(0, value) * 10) / 10;
}

function getScriptPath(sourceURL?: string): string | null {
  if (!sourceURL) return null;

  const qIdx = sourceURL.indexOf("?");
  const hIdx = sourceURL.indexOf("#");

  let cut = sourceURL.length;

  if (qIdx >= 0 && qIdx < cut) cut = qIdx;

  if (hIdx >= 0 && hIdx < cut) cut = hIdx;

  if (cut > 240) cut = 240;

  return cut > 0 ? sourceURL.slice(0, cut) : null;
}

function mapLoafScript(script: LongAnimationFrameScriptEntry): DashboardLoafScriptAttribution {
  return {
    durationMs: roundDuration(script.duration),
    forcedStyleAndLayoutMs: roundDuration(script.forcedStyleAndLayoutDuration ?? 0),
    invoker: script.invoker ?? null,
    invokerType: script.invokerType ?? null,
    sourceURL: getScriptPath(script.sourceURL),
    sourceFunctionName: script.sourceFunctionName || null,
    windowAttribution: script.windowAttribution ?? null,
  };
}

export function getLoafAttribution(entry: LongAnimationFrameEntry): DashboardLoafAttribution {
  const endTime = entry.startTime + entry.duration;
  const renderStartMs = Number.isFinite(entry.renderStart) ? (entry.renderStart ?? 0) : null;

  const styleAndLayoutStartMs = Number.isFinite(entry.styleAndLayoutStart)
    ? (entry.styleAndLayoutStart ?? 0)
    : null;

  const firstUIEventTimestamp = Number.isFinite(entry.firstUIEventTimestamp)
    ? (entry.firstUIEventTimestamp ?? 0)
    : 0;

  const workDuration = renderStartMs === null ? entry.duration : renderStartMs - entry.startTime;
  const renderDuration = renderStartMs === null ? 0 : endTime - renderStartMs;

  const preLayoutDuration =
    renderStartMs === null || styleAndLayoutStartMs === null
      ? 0
      : styleAndLayoutStartMs - renderStartMs;

  const styleAndLayoutDuration =
    styleAndLayoutStartMs === null ? 0 : endTime - styleAndLayoutStartMs;

  // Single-pass top-3 selection avoids array copy + full sort on every Long Animation Frame
  const scripts: DashboardLoafScriptAttribution[] = [];

  if (Array.isArray(entry.scripts) && entry.scripts.length > 0) {
    let top0: LongAnimationFrameScriptEntry | null = null;
    let top1: LongAnimationFrameScriptEntry | null = null;
    let top2: LongAnimationFrameScriptEntry | null = null;

    for (let i = 0; i < entry.scripts.length; i++) {
      const candidate = entry.scripts[i];

      if (!Number.isFinite(candidate.duration)) continue;

      if (top0 === null || candidate.duration > top0.duration) {
        top2 = top1;
        top1 = top0;
        top0 = candidate;
      } else if (top1 === null || candidate.duration > top1.duration) {
        top2 = top1;
        top1 = candidate;
      } else if (top2 === null || candidate.duration > top2.duration) {
        top2 = candidate;
      }
    }

    if (top0 !== null) scripts.push(mapLoafScript(top0));

    if (top1 !== null) scripts.push(mapLoafScript(top1));

    if (top2 !== null) scripts.push(mapLoafScript(top2));
  }

  return {
    durationMs: roundDuration(entry.duration),
    blockingDurationMs: roundDuration(entry.blockingDuration ?? Math.max(0, entry.duration - 50)),
    workDurationMs: roundDuration(workDuration),
    renderDurationMs: roundDuration(renderDuration),
    preLayoutDurationMs: roundDuration(preLayoutDuration),
    styleAndLayoutDurationMs: roundDuration(styleAndLayoutDuration),
    firstUIEventTimestampMs:
      firstUIEventTimestamp > 0 ? roundDuration(firstUIEventTimestamp) : null,
    scripts,
  };
}

export function shouldAutoEnablePerfObservers(): boolean {
  if (process.env.NODE_ENV !== "production") return true;

  try {
    if (window.location.search.includes("diagnostics=1")) return true;

    if (readKvSync(DIAGNOSTICS_STORAGE_KEY) === "1") return true;
  } catch {
    // Ignore storage access failures in restricted environments.
  }

  return false;
}

