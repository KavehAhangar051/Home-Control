import { useCallback, useSyncExternalStore } from "react";
import type { Segment } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  analogDutyToPercent,
  clampPwmResolution,
  isAnalogOutputSegment,
} from "@/features/iot/utils/analogOutput";
import { isLightingOutputSegment } from "@/features/iot/utils/outputDevice";
import {
  dispatchLightingFrame,
  type LightingFrameEntry,
  persistSettledLightingOutputs,
} from "./hardwareDispatch";
import {
  DEFAULT_FLASHER_CONFIG,
  type FlasherConfig,
  type FlasherEffectId,
  type FlasherStopBehavior,
  MAX_FLASHER_INTERVAL_MS,
  MIN_FLASHER_INTERVAL_MS,
} from "./types";

export interface LivePreviewEntry {
  on: boolean;
  percent: number;
}

export interface LightingEngineSnapshot {
  isRunning: boolean;
  config: FlasherConfig;
  activeSegmentIds: string[];
  remainingSec: number | null;
  stepIndex: number;
  livePreviewById: Record<string, LivePreviewEntry>;
}

interface SavedPinSnapshot {
  segmentId: string;
  pin: string;
  state: boolean;
  percent: number;
}

const SMOOTH_SUBSTEPS = 8;

function clampInterval(ms: number): number {
  if (!Number.isFinite(ms)) return DEFAULT_FLASHER_CONFIG.intervalMs;

  return Math.min(MAX_FLASHER_INTERVAL_MS, Math.max(MIN_FLASHER_INTERVAL_MS, Math.round(ms)));
}

function clampPercentRange(minPercent: number, maxPercent: number): [number, number] {
  const safeMin = Math.min(100, Math.max(0, Math.round(minPercent)));
  const safeMax = Math.min(100, Math.max(0, Math.round(maxPercent)));

  return safeMin <= safeMax ? [safeMin, safeMax] : [safeMax, safeMin];
}

function isSmoothEffect(effectId: FlasherEffectId): boolean {
  return effectId === "breathe" || effectId === "wave";
}

function resolveTickDelayMs(config: FlasherConfig): number {
  if (isSmoothEffect(config.effectId)) {
    return Math.max(120, Math.round(config.intervalMs / 5));
  }

  return clampInterval(config.intervalMs);
}

/** Computes each target lighting segment's target state and % brightness for the given effect tick. */
function computeFlasherFrameEntries(params: {
  effectId: FlasherEffectId;
  segments: Segment[];
  tickIndex: number;
  minPercent: number;
  maxPercent: number;
  prevRandomByPin: Map<string, boolean>;
}): LightingFrameEntry[] {
  const { effectId, segments, tickIndex, minPercent, maxPercent, prevRandomByPin } = params;
  const count = segments.length;

  if (count === 0) return [];

  const [lowPct, highPct] = clampPercentRange(minPercent, maxPercent);
  const spanPct = highPct - lowPct;

  return segments.map((segment, index) => {
    if (effectId === "sync") {
      const on = tickIndex % 2 === 0;

      return { segment, state: on, percent: on ? highPct : 0 };
    }

    if (effectId === "chase") {
      const activeIdx = count === 1 ? -1 : tickIndex % count;
      const on = count === 1 ? tickIndex % 2 === 0 : index === activeIdx;

      return { segment, state: on, percent: on ? highPct : 0 };
    }

    if (effectId === "pingpong") {
      if (count === 1) {
        const on = tickIndex % 2 === 0;

        return { segment, state: on, percent: on ? highPct : 0 };
      }

      const period = count * 2 - 2;
      const pos = tickIndex % period;
      const activeIdx = pos < count ? pos : period - pos;
      const on = index === activeIdx;

      return { segment, state: on, percent: on ? highPct : 0 };
    }

    if (effectId === "alternate") {
      if (count === 1) {
        const on = tickIndex % 2 === 0;

        return { segment, state: on, percent: on ? highPct : 0 };
      }

      const flip = tickIndex % 2 === 0;
      const on = flip ? index % 2 === 0 : index % 2 === 1;

      return { segment, state: on, percent: on ? highPct : 0 };
    }

    if (effectId === "breathe") {
      const cyclePos = (tickIndex % (SMOOTH_SUBSTEPS * 2)) / SMOOTH_SUBSTEPS;
      const wave = cyclePos <= 1 ? cyclePos : 2 - cyclePos;
      const percent = Math.round(lowPct + spanPct * wave);
      const on = isAnalogOutputSegment(segment) ? percent > 0 : wave >= 0.5;

      return { segment, state: on, percent: isAnalogOutputSegment(segment) ? percent : on ? 100 : 0 };
    }

    if (effectId === "wave") {
      const phase = (tickIndex / SMOOTH_SUBSTEPS) * Math.PI * 2 + (index / count) * Math.PI * 2;
      const norm = (Math.sin(phase) + 1) / 2;
      const percent = Math.round(lowPct + spanPct * norm);
      const on = isAnalogOutputSegment(segment) ? percent > 0 : norm >= 0.5;

      return { segment, state: on, percent: isAnalogOutputSegment(segment) ? percent : on ? 100 : 0 };
    }

    if (effectId === "strobe") {
      const on = tickIndex % 3 === 0;

      return { segment, state: on, percent: on ? highPct : 0 };
    }

    // "random"
    const previous = prevRandomByPin.get(segment.id) ?? false;
    const toggleChance = count === 1 ? !previous : Math.random() >= 0.45;
    prevRandomByPin.set(segment.id, toggleChance);

    const randomPct = toggleChance
      ? Math.round(lowPct + spanPct * (0.35 + Math.random() * 0.65))
      : 0;

    return { segment, state: toggleChance, percent: randomPct };
  });
}

class LightingEngineController {
  private snapshot: LightingEngineSnapshot = {
    isRunning: false,
    config: DEFAULT_FLASHER_CONFIG,
    activeSegmentIds: [],
    remainingSec: null,
    stepIndex: 0,
    livePreviewById: {},
  };

  private listeners = new Set<() => void>();
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private savedBeforeStart: SavedPinSnapshot[] = [];
  private prevAnalogDuty = new Map<string, number>();
  private prevDigitalState = new Map<string, boolean>();
  private prevRandomByPin = new Map<string, boolean>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): LightingEngineSnapshot => this.snapshot;

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private clearTimers(): void {
    if (this.tickTimer !== null) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }

    if (this.countdownTimer !== null) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  }

  private resolveTargetSegments(selectedIds: string[]): Segment[] {
    const store = useIoTStore.getState();
    const lightingById = new Map<string, Segment>();

    for (const segment of store.segments) {
      if (isLightingOutputSegment(segment)) {
        lightingById.set(segment.id, segment);
      }
    }

    const targetSegments: Segment[] = [];

    for (const id of selectedIds) {
      const segment = lightingById.get(id);

      if (segment) targetSegments.push(segment);
    }

    return targetSegments;
  }

  private captureInitialPinStates(segments: Segment[]): void {
    const store = useIoTStore.getState();

    this.savedBeforeStart = segments.map((segment) => {
      const pin = segment.pin;
      const isOn = Boolean(store.pinsState[pin]);
      const resolution = clampPwmResolution(store.pinsPwmResolution[pin] ?? segment.pwmResolution);

      const percent = isAnalogOutputSegment(segment)
        ? analogDutyToPercent(store.pinsAnalogValue[pin] ?? 0, resolution)
        : isOn
          ? 100
          : 0;

      return { segmentId: segment.id, pin, state: isOn, percent };
    });
  }

  private executeTick(nextStep: number): void {
    const targetSegments = this.resolveTargetSegments(this.snapshot.activeSegmentIds);

    if (targetSegments.length === 0) {
      this.stop("keep");

      return;
    }

    const entries = computeFlasherFrameEntries({
      effectId: this.snapshot.config.effectId,
      segments: targetSegments,
      tickIndex: nextStep,
      minPercent: this.snapshot.config.minPercent,
      maxPercent: this.snapshot.config.maxPercent,
      prevRandomByPin: this.prevRandomByPin,
    });

    dispatchLightingFrame(entries, this.prevAnalogDuty, this.prevDigitalState);

    const preview: Record<string, LivePreviewEntry> = {};

    for (const entry of entries) {
      preview[entry.segment.id] = {
        on: entry.state,
        percent: entry.state ? entry.percent : 0,
      };
    }

    this.snapshot = {
      ...this.snapshot,
      stepIndex: nextStep,
      livePreviewById: preview,
    };
    this.emit();
  }

  private scheduleTimers(): void {
    this.clearTimers();

    const delayMs = resolveTickDelayMs(this.snapshot.config);

    this.tickTimer = setInterval(() => {
      if (!this.snapshot.isRunning) return;
      this.executeTick(this.snapshot.stepIndex + 1);
    }, delayMs);

    if (this.snapshot.remainingSec !== null && this.snapshot.remainingSec > 0) {
      this.countdownTimer = setInterval(() => {
        if (!this.snapshot.isRunning || this.snapshot.remainingSec === null) return;

        const nextRemaining = this.snapshot.remainingSec - 1;

        if (nextRemaining <= 0) {
          this.stop();

          return;
        }

        this.snapshot = { ...this.snapshot, remainingSec: nextRemaining };
        this.emit();
      }, 1000);
    }
  }

  updateConfig(partial: Partial<FlasherConfig>): void {
    const merged: FlasherConfig = {
      ...this.snapshot.config,
      ...partial,
      intervalMs:
        partial.intervalMs !== undefined
          ? clampInterval(partial.intervalMs)
          : this.snapshot.config.intervalMs,
    };

    const [minPercent, maxPercent] = clampPercentRange(merged.minPercent, merged.maxPercent);
    merged.minPercent = minPercent;
    merged.maxPercent = maxPercent;

    const timingChanged =
      merged.intervalMs !== this.snapshot.config.intervalMs ||
      merged.effectId !== this.snapshot.config.effectId ||
      merged.durationSec !== this.snapshot.config.durationSec;

    let nextActiveIds = this.snapshot.activeSegmentIds;

    if (this.snapshot.isRunning && partial.selectedSegmentIds) {
      const validNext = this.resolveTargetSegments(merged.selectedSegmentIds);

      if (validNext.length === 0) {
        this.snapshot = { ...this.snapshot, config: merged };
        this.stop();

        return;
      }

      nextActiveIds = validNext.map((s) => s.id);
    }

    const nextRemaining =
      this.snapshot.isRunning && partial.durationSec !== undefined
        ? merged.durationSec > 0
          ? merged.durationSec
          : null
        : this.snapshot.remainingSec;

    this.snapshot = {
      ...this.snapshot,
      config: merged,
      activeSegmentIds: nextActiveIds,
      remainingSec: nextRemaining,
    };

    if (this.snapshot.isRunning && timingChanged) {
      this.scheduleTimers();
    }

    this.emit();
  }

  start(overrideConfig?: Partial<FlasherConfig>): boolean {
    if (overrideConfig) {
      this.updateConfig({ ...overrideConfig });
    }

    const targetSegments = this.resolveTargetSegments(this.snapshot.config.selectedSegmentIds);

    if (targetSegments.length === 0) {
      useIoTStore
        .getState()
        .showToast("حداقل یک تجهیز روشنایی را برای رقص نور انتخاب کنید.", "warning");

      return false;
    }

    this.clearTimers();
    this.prevAnalogDuty.clear();
    this.prevDigitalState.clear();
    this.prevRandomByPin.clear();
    this.captureInitialPinStates(targetSegments);

    const durationSec = this.snapshot.config.durationSec;

    this.snapshot = {
      ...this.snapshot,
      isRunning: true,
      activeSegmentIds: targetSegments.map((s) => s.id),
      remainingSec: durationSec > 0 ? durationSec : null,
      stepIndex: 0,
      livePreviewById: {},
    };

    this.executeTick(0);
    this.scheduleTimers();

    return true;
  }

  stop(overrideBehavior?: FlasherStopBehavior): void {
    const wasRunning = this.snapshot.isRunning;

    this.clearTimers();

    const activeIds = new Set(this.snapshot.activeSegmentIds);
    const affectedSegments = this.resolveTargetSegments([...activeIds]);
    const behavior = overrideBehavior ?? this.snapshot.config.stopBehavior;

    this.snapshot = {
      ...this.snapshot,
      isRunning: false,
      activeSegmentIds: [],
      remainingSec: null,
      livePreviewById: {},
    };
    this.emit();

    if (!wasRunning || affectedSegments.length === 0) return;

    if (behavior === "off") {
      const offEntries: LightingFrameEntry[] = affectedSegments.map((segment) => ({
        segment,
        state: false,
        percent: 0,
      }));

      this.prevAnalogDuty.clear();
      this.prevDigitalState.clear();
      dispatchLightingFrame(offEntries, this.prevAnalogDuty, this.prevDigitalState);
    } else if (behavior === "restore" && this.savedBeforeStart.length > 0) {
      const savedById = new Map(this.savedBeforeStart.map((item) => [item.segmentId, item]));

      const restoreEntries: LightingFrameEntry[] = affectedSegments.map((segment) => {
        const saved = savedById.get(segment.id);

        return {
          segment,
          state: saved?.state ?? false,
          percent: saved?.percent ?? 0,
        };
      });

      this.prevAnalogDuty.clear();
      this.prevDigitalState.clear();
      dispatchLightingFrame(restoreEntries, this.prevAnalogDuty, this.prevDigitalState);
    }

    this.savedBeforeStart = [];
    void persistSettledLightingOutputs(affectedSegments);
  }

  toggleSingleSegment(segmentId: string): boolean {
    const isAlreadySoloRunning =
      this.snapshot.isRunning &&
      this.snapshot.activeSegmentIds.length === 1 &&
      this.snapshot.activeSegmentIds[0] === segmentId;

    if (isAlreadySoloRunning) {
      this.stop();

      return false;
    }

    return this.start({
      selectedSegmentIds: [segmentId],
      effectId: isAnalogOutputSegment(this.resolveTargetSegments([segmentId])[0])
        ? "breathe"
        : "sync",
    });
  }
}

const lightingEngine = new LightingEngineController();

export function useLightingEngineSnapshot(): LightingEngineSnapshot {
  return useSyncExternalStore(
    lightingEngine.subscribe,
    lightingEngine.getSnapshot,
    lightingEngine.getSnapshot,
  );
}

/**
 * Primitive boolean subscription so individual segment cards only re-render when
 * their own flashing participation flips on/off, never on per-tick frames.
 */
export function useIsSegmentFlashing(segmentId: string): boolean {
  const getIsFlashing = useCallback((): boolean => {
    const snap = lightingEngine.getSnapshot();

    return snap.isRunning && snap.activeSegmentIds.includes(segmentId);
  }, [segmentId]);

  return useSyncExternalStore(lightingEngine.subscribe, getIsFlashing, () => false);
}

export function startFlasher(config?: Partial<FlasherConfig>): boolean {
  return lightingEngine.start(config);
}

export function stopFlasher(overrideBehavior?: FlasherStopBehavior): void {
  lightingEngine.stop(overrideBehavior);
}

export function updateFlasherConfig(partial: Partial<FlasherConfig>): void {
  lightingEngine.updateConfig(partial);
}

export function toggleSingleSegmentFlasher(segmentId: string): boolean {
  return lightingEngine.toggleSingleSegment(segmentId);
}

export function isSegmentActiveInFlasher(segmentId: string): boolean {
  const snap = lightingEngine.getSnapshot();

  return snap.isRunning && snap.activeSegmentIds.includes(segmentId);
}

/** Keeps saved Flasher selection clean when lighting segments are added or deleted. */
export function syncSelectedLightingSegments(lightingSegments: Segment[]): string[] {
  const validIds = new Set(lightingSegments.map((s) => s.id));
  const current = lightingEngine.getSnapshot();
  const filtered = current.config.selectedSegmentIds.filter((id) => validIds.has(id));
  const activeRemaining = current.activeSegmentIds.filter((id) => validIds.has(id));

  if (current.isRunning && activeRemaining.length === 0) {
    lightingEngine.stop("keep");
  }

  return filtered;
}
