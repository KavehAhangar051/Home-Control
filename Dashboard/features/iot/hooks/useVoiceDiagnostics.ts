/**
 * Local, opt-in diagnostics for the Android voice path.
 *
 * - Accuracy samples keep only short rejected transcript summaries on this device so real
 *   device names and aliases can be reviewed later. Recording is off by default.
 * - Baseline runs collect real wake/command latency, dropped frames and skipped VAD chunks
 *   on this device. Nothing is uploaded.
 */

import { useSyncExternalStore } from "react";
import type { TinyAsrSimulationStatus } from "@/lib/capacitor/tinyasr-simulation";

export interface VoiceAccuracySample {
  text: string;
  reasonCode: string;
  source: "native" | "bridge";
  atMs: number;
}

export interface VoiceBaselineState {
  active: boolean;
  startedAtMs: number;
  endedAtMs: number | null;
  wakeLatencyMs: number[];
  commandLatencyMs: number[];
  framesDropped: number;
  vadChunksSkipped: number;
  executedCount: number;
  rejectedCount: number;
}

export interface VoiceDiagnosticsSnapshot {
  optIn: boolean;
  samples: VoiceAccuracySample[];
  baseline: VoiceBaselineState | null;
}

export interface VoiceBaselineSummary {
  durationMs: number;
  wakeCount: number;
  commandCount: number;
  wakeP50Ms: number | null;
  wakeP95Ms: number | null;
  commandP50Ms: number | null;
  commandP95Ms: number | null;
  framesDropped: number;
  vadChunksSkipped: number;
  executedCount: number;
  rejectedCount: number;
}

const OPT_IN_KEY = "hc_voice_diagnostics_opt_in";
const SAMPLES_KEY = "hc_voice_accuracy_samples_v1";
const BASELINE_KEY = "hc_voice_baseline_v1";
const MAX_SAMPLES = 30;
const MAX_LATENCY_SAMPLES = 200;
const MAX_TEXT_LENGTH = 120;
// Baseline updates can arrive many times per second during standby; cap disk writes and UI
// notifications together so a battery run does not add main-thread work.
const BASELINE_WRITE_INTERVAL_MS = 10_000;

const EMPTY_SNAPSHOT: VoiceDiagnosticsSnapshot = { optIn: false, samples: [], baseline: null };

let cachedSnapshot: VoiceDiagnosticsSnapshot | null = null;
let lastBaselineWriteAt = 0;
const listeners = new Set<() => void>();

const seenNativeKeys: string[] = [];
const seenNativeSet = new Set<string>();

// Latest native sample counters, used only to seed a newly started baseline run.
let latestWakeSamples = 0;
let latestCommandSamples = 0;
let baselineWakeSamplesSeen = 0;
let baselineCommandSamplesSeen = 0;

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = storage()?.getItem(key);

    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    storage()?.setItem(key, JSON.stringify(value));
  } catch {
    // Storage failure must never affect the voice pipeline.
  }
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function positiveNumber(value: unknown): number | null {
  const number = finiteNumber(value);

  return number !== null && number > 0 ? number : null;
}

function nonNegativeNumber(value: unknown): number | null {
  const number = finiteNumber(value);

  return number !== null && number >= 0 ? number : null;
}

function sanitizeLatencies(input: unknown): number[] {
  return Array.isArray(input)
    ? input
        .map(positiveNumber)
        .filter((item): item is number => item !== null)
        .slice(-MAX_LATENCY_SAMPLES)
    : [];
}

function sanitizeBaseline(raw: unknown): VoiceBaselineState | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const value = raw as Partial<VoiceBaselineState>;
  const startedAtMs = positiveNumber(value.startedAtMs);

  if (startedAtMs === null) {
    return null;
  }

  const endedAtMs = positiveNumber(value.endedAtMs);

  return {
    active: value.active === true && endedAtMs === null,
    startedAtMs,
    endedAtMs,
    wakeLatencyMs: sanitizeLatencies(value.wakeLatencyMs),
    commandLatencyMs: sanitizeLatencies(value.commandLatencyMs),
    framesDropped: nonNegativeNumber(value.framesDropped) ?? 0,
    vadChunksSkipped: nonNegativeNumber(value.vadChunksSkipped) ?? 0,
    executedCount: nonNegativeNumber(value.executedCount) ?? 0,
    rejectedCount: nonNegativeNumber(value.rejectedCount) ?? 0,
  };
}

function sanitizeSamples(raw: unknown): VoiceAccuracySample[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .filter(
      (item): item is VoiceAccuracySample =>
        Boolean(item) &&
        typeof item.text === "string" &&
        typeof item.reasonCode === "string" &&
        (item.source === "native" || item.source === "bridge"),
    )
    .map((item) => ({
      text: item.text.slice(0, MAX_TEXT_LENGTH),
      reasonCode: item.reasonCode.slice(0, 60),
      source: item.source,
      atMs: Number(item.atMs) || 0,
    }))
    .filter((item) => item.text.trim().length > 0)
    .slice(0, MAX_SAMPLES);
}

function loadSnapshot(): VoiceDiagnosticsSnapshot {
  if (cachedSnapshot) {
    return cachedSnapshot;
  }

  let optIn = false;

  try {
    optIn = storage()?.getItem(OPT_IN_KEY) === "true";
  } catch {
    optIn = false;
  }

  cachedSnapshot = {
    optIn,
    samples: sanitizeSamples(readJson<unknown>(SAMPLES_KEY, [])),
    baseline: sanitizeBaseline(readJson<unknown>(BASELINE_KEY, null)),
  };

  return cachedSnapshot;
}

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

/** Reactive view of the local voice diagnostics. */
export function useVoiceDiagnostics(): VoiceDiagnosticsSnapshot {
  return useSyncExternalStore(subscribe, loadSnapshot, () => EMPTY_SNAPSHOT);
}

export function setVoiceDiagnosticsOptIn(enabled: boolean): void {
  const current = loadSnapshot();

  if (current.optIn === enabled) {
    return;
  }

  cachedSnapshot = { ...current, optIn: enabled };

  try {
    storage()?.setItem(OPT_IN_KEY, String(enabled));
  } catch {
    // Best effort.
  }

  if (!enabled) {
    seenNativeKeys.length = 0;
    seenNativeSet.clear();
  }

  emit();
}

/**
 * Stores a new baseline state in memory. Disk writes and React notifications are shared
 * and throttled unless `force` is set (start, stop, clear).
 */
function setBaselineState(baseline: VoiceBaselineState | null, force: boolean): void {
  const now = Date.now();

  cachedSnapshot = { ...loadSnapshot(), baseline };

  if (!force && now - lastBaselineWriteAt < BASELINE_WRITE_INTERVAL_MS) {
    return;
  }

  lastBaselineWriteAt = now;
  writeJson(BASELINE_KEY, baseline);
  emit();
}

export function recordVoiceAccuracySample(
  text: string,
  reasonCode: string,
  source: VoiceAccuracySample["source"],
): void {
  const current = loadSnapshot();

  if (!current.optIn) {
    return;
  }

  const cleanText = text.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT_LENGTH);

  if (!cleanText) {
    return;
  }

  const sample: VoiceAccuracySample = {
    text: cleanText,
    reasonCode: (reasonCode || "unknown").slice(0, 60),
    source,
    atMs: Date.now(),
  };

  const samples = [
    sample,
    ...current.samples.filter(
      (item) => !(item.text === sample.text && item.reasonCode === sample.reasonCode),
    ),
  ].slice(0, MAX_SAMPLES);

  cachedSnapshot = { ...current, samples };
  writeJson(SAMPLES_KEY, samples);
  emit();
}

export function clearVoiceAccuracySamples(): void {
  const current = loadSnapshot();

  if (current.samples.length === 0) {
    return;
  }

  cachedSnapshot = { ...current, samples: [] };
  writeJson(SAMPLES_KEY, []);
  emit();
}

export function startVoiceBaseline(): void {
  const current = loadSnapshot();

  if (current.baseline?.active) {
    return;
  }

  baselineWakeSamplesSeen = latestWakeSamples;
  baselineCommandSamplesSeen = latestCommandSamples;

  setBaselineState(
    {
      active: true,
      startedAtMs: Date.now(),
      endedAtMs: null,
      wakeLatencyMs: [],
      commandLatencyMs: [],
      framesDropped: 0,
      vadChunksSkipped: 0,
      executedCount: 0,
      rejectedCount: 0,
    },
    true,
  );
}

export function stopVoiceBaseline(): void {
  const current = loadSnapshot();

  if (!current.baseline?.active) {
    return;
  }

  setBaselineState(
    {
      ...current.baseline,
      active: false,
      endedAtMs: Date.now(),
    },
    true,
  );
}

export function clearVoiceBaseline(): void {
  if (!loadSnapshot().baseline) {
    return;
  }

  setBaselineState(null, true);
}

export function recordVoiceOutcomeForDiagnostics(outcome: string): void {
  const baseline = loadSnapshot().baseline;

  if (!baseline?.active) {
    return;
  }

  if (outcome === "executed") {
    setBaselineState({ ...baseline, executedCount: baseline.executedCount + 1 }, false);
  } else if (outcome === "rejected") {
    setBaselineState({ ...baseline, rejectedCount: baseline.rejectedCount + 1 }, false);
  }
}

function isNewNativeRejection(timestampNs: number, reasonCode: string): boolean {
  const key = `${timestampNs}:${reasonCode}`;

  if (seenNativeSet.has(key)) {
    return false;
  }

  seenNativeSet.add(key);
  seenNativeKeys.push(key);

  if (seenNativeKeys.length > 200) {
    const oldest = seenNativeKeys.shift();

    if (oldest) {
      seenNativeSet.delete(oldest);
    }
  }

  return true;
}

/** Samples status latency counters and native rejection summaries. Never runs global timers. */
export function recordVoiceDiagnosticsStatus(status: TinyAsrSimulationStatus | null): void {
  if (!status) {
    return;
  }

  const wakeSamples = nonNegativeNumber(status.wakeLatencySamples);
  const commandSamples = nonNegativeNumber(status.commandLatencySamples);

  if (wakeSamples !== null) {
    latestWakeSamples = wakeSamples;
  }

  if (commandSamples !== null) {
    latestCommandSamples = commandSamples;
  }

  // Rejections are marked seen even while opt-in is off, so enabling the switch never
  // backfills transcripts captured before the user opted in.
  if (status.partial !== true && Array.isArray(status.recentRejections)) {
    for (const rejection of status.recentRejections) {
      if (
        rejection &&
        typeof rejection.finalTranscript === "string" &&
        typeof rejection.reasonCode === "string" &&
        isNewNativeRejection(rejection.timestampNs, rejection.reasonCode)
      ) {
        recordVoiceAccuracySample(rejection.finalTranscript, rejection.reasonCode, "native");
      }
    }
  }

  const baseline = loadSnapshot().baseline;

  if (!baseline?.active) {
    return;
  }

  const wakeLatency = positiveNumber(status.lastWakeLatencyMs);
  const commandLatency = positiveNumber(status.lastCommandLatencyMs);
  const next: VoiceBaselineState = { ...baseline };
  let changed = false;

  if (wakeSamples !== null && wakeSamples !== baselineWakeSamplesSeen) {
    if (wakeSamples > baselineWakeSamplesSeen && wakeLatency !== null) {
      next.wakeLatencyMs = [...baseline.wakeLatencyMs, wakeLatency].slice(-MAX_LATENCY_SAMPLES);
      changed = true;
    }

    baselineWakeSamplesSeen = wakeSamples;
  }

  if (commandSamples !== null && commandSamples !== baselineCommandSamplesSeen) {
    if (commandSamples > baselineCommandSamplesSeen && commandLatency !== null) {
      next.commandLatencyMs = [...baseline.commandLatencyMs, commandLatency].slice(
        -MAX_LATENCY_SAMPLES,
      );
      changed = true;
    }

    baselineCommandSamplesSeen = commandSamples;
  }

  const framesDropped = Math.max(
    baseline.framesDropped,
    nonNegativeNumber(status.framesDropped) ?? 0,
  );
  const vadChunksSkipped = Math.max(
    baseline.vadChunksSkipped,
    nonNegativeNumber(status.vadChunksSkipped) ?? 0,
  );

  if (framesDropped !== baseline.framesDropped || vadChunksSkipped !== baseline.vadChunksSkipped) {
    next.framesDropped = framesDropped;
    next.vadChunksSkipped = vadChunksSkipped;
    changed = true;
  }

  if (changed) {
    setBaselineState(next, false);
  }
}

function percentile(sorted: readonly number[], fraction: number): number | null {
  if (sorted.length === 0) {
    return null;
  }

  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * fraction) - 1));

  return sorted[index] ?? null;
}

export function summarizeVoiceBaseline(
  baseline: VoiceBaselineState | null,
): VoiceBaselineSummary | null {
  if (!baseline) {
    return null;
  }

  const wake = [...baseline.wakeLatencyMs].sort((a, b) => a - b);
  const command = [...baseline.commandLatencyMs].sort((a, b) => a - b);
  const endedAtMs = baseline.endedAtMs ?? Date.now();

  return {
    durationMs: Math.max(0, endedAtMs - baseline.startedAtMs),
    wakeCount: wake.length,
    commandCount: command.length,
    wakeP50Ms: percentile(wake, 0.5),
    wakeP95Ms: percentile(wake, 0.95),
    commandP50Ms: percentile(command, 0.5),
    commandP95Ms: percentile(command, 0.95),
    framesDropped: baseline.framesDropped,
    vadChunksSkipped: baseline.vadChunksSkipped,
    executedCount: baseline.executedCount,
    rejectedCount: baseline.rejectedCount,
  };
}

export function formatVoiceDiagnosticsText(snapshot: VoiceDiagnosticsSnapshot): string {
  const summary = summarizeVoiceBaseline(snapshot.baseline);
  const lines: string[] = ["اندازه‌گیری فرمان صوتی (دادهٔ همین گوشی)"];

  if (summary) {
    lines.push(`مدت: ${(summary.durationMs / 60000).toFixed(1)} دقیقه`);
    lines.push(
      `بیدارشدن: ${summary.wakeCount} نمونه، میانه ${summary.wakeP50Ms ?? "—"} ms، ۹۵٪ ${summary.wakeP95Ms ?? "—"} ms`,
    );
    lines.push(
      `فرمان: ${summary.commandCount} نمونه، میانه ${summary.commandP50Ms ?? "—"} ms، ۹۵٪ ${summary.commandP95Ms ?? "—"} ms`,
    );
    lines.push(
      `بخش‌های حذف‌شده: ${summary.framesDropped}، بخش‌های ردشدهٔ VAD: ${summary.vadChunksSkipped}`,
    );
    lines.push(
      `فرمان‌های اجراشده در برنامه: ${summary.executedCount}، ردشده: ${summary.rejectedCount}`,
    );
  } else {
    lines.push("اندازه‌گیری هنوز شروع نشده است.");
  }

  if (snapshot.samples.length > 0) {
    lines.push("");
    lines.push(`نمونه‌های ردشده برای بهبود دقت (${snapshot.samples.length}):`);

    for (const sample of snapshot.samples) {
      lines.push(`- ${sample.text} [${sample.reasonCode}] (${sample.source})`);
    }
  }

  return lines.join("\n");
}
