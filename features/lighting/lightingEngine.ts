import { useCallback, useSyncExternalStore } from "react";
import type { Segment } from "@/features/iot";
import {
  analogDutyToPercent,
  clampPwmResolution,
  isAnalogOutputSegment,
  isLightingOutputSegment,
  useIoTStore,
} from "@/features/iot";
import { DASHBOARD_EVENTS } from "@/lib/contracts/dashboardEvents";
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
const TWO_PI = Math.PI * 2;
const RETURN_FALSE = () => false;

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
  const entries: LightingFrameEntry[] = [];

  switch (effectId) {
    case "sync": {
      const on = tickIndex % 2 === 0;
      const percent = on ? highPct : 0;

      for (let i = 0; i < count; i += 1) {
        const segment = segments[i];
        if (segment) entries.push({ segment, state: on, percent });
      }

      return entries;
    }

    case "chase": {
      if (count === 1) {
        const on = tickIndex % 2 === 0;
        const first = segments[0];
        if (first) entries.push({ segment: first, state: on, percent: on ? highPct : 0 });

        return entries;
      }

      const activeIdx = tickIndex % count;

      for (let i = 0; i < count; i += 1) {
        const segment = segments[i];
        if (!segment) continue;
        const on = i === activeIdx;
        entries.push({ segment, state: on, percent: on ? highPct : 0 });
      }

      return entries;
    }

    case "pingpong": {
      if (count === 1) {
        const on = tickIndex % 2 === 0;
        const first = segments[0];
        if (first) entries.push({ segment: first, state: on, percent: on ? highPct : 0 });

        return entries;
      }

      const period = count * 2 - 2;
      const pos = tickIndex % period;
      const activeIdx = pos < count ? pos : period - pos;

      for (let i = 0; i < count; i += 1) {
        const segment = segments[i];
        if (!segment) continue;
        const on = i === activeIdx;
        entries.push({ segment, state: on, percent: on ? highPct : 0 });
      }

      return entries;
    }

    case "alternate": {
      if (count === 1) {
        const on = tickIndex % 2 === 0;
        const first = segments[0];
        if (first) entries.push({ segment: first, state: on, percent: on ? highPct : 0 });

        return entries;
      }

      const flipParity = tickIndex % 2 === 0 ? 0 : 1;

      for (let i = 0; i < count; i += 1) {
        const segment = segments[i];
        if (!segment) continue;
        const on = i % 2 === flipParity;
        entries.push({ segment, state: on, percent: on ? highPct : 0 });
      }

      return entries;
    }

    case "breathe": {
      const cyclePos = (tickIndex % (SMOOTH_SUBSTEPS * 2)) / SMOOTH_SUBSTEPS;
      const wave = cyclePos <= 1 ? cyclePos : 2 - cyclePos;
      const analogPercent = Math.round(lowPct + spanPct * wave);
      const analogOn = analogPercent > 0;
      const digitalOn = wave >= 0.5;
      const digitalPercent = digitalOn ? 100 : 0;

      for (let i = 0; i < count; i += 1) {
        const segment = segments[i];
        if (!segment) continue;

        if (isAnalogOutputSegment(segment)) {
          entries.push({ segment, state: analogOn, percent: analogPercent });
        } else {
          entries.push({ segment, state: digitalOn, percent: digitalPercent });
        }
      }

      return entries;
    }

    case "wave": {
      const basePhase = (tickIndex / SMOOTH_SUBSTEPS) * TWO_PI;
      const phaseStep = TWO_PI / count;

      for (let i = 0; i < count; i += 1) {
        const segment = segments[i];
        if (!segment) continue;
        const norm = (Math.sin(basePhase + i * phaseStep) + 1) * 0.5;
        const percent = Math.round(lowPct + spanPct * norm);

        if (isAnalogOutputSegment(segment)) {
          entries.push({ segment, state: percent > 0, percent });
        } else {
          const on = norm >= 0.5;
          entries.push({ segment, state: on, percent: on ? 100 : 0 });
        }
      }

      return entries;
    }

    case "strobe": {
      const on = tickIndex % 3 === 0;
      const percent = on ? highPct : 0;

      for (let i = 0; i < count; i += 1) {
        const segment = segments[i];
        if (segment) entries.push({ segment, state: on, percent });
      }

      return entries;
    }

    default: {
      for (let i = 0; i < count; i += 1) {
        const segment = segments[i];
        if (!segment) continue;
        const previous = prevRandomByPin.get(segment.id) ?? false;
        const toggleChance = count === 1 ? !previous : Math.random() >= 0.45;
        prevRandomByPin.set(segment.id, toggleChance);

        const randomPct = toggleChance
          ? Math.round(lowPct + spanPct * (0.35 + Math.random() * 0.65))
          : 0;

        entries.push({ segment, state: toggleChance, percent: randomPct });
      }

      return entries;
    }
  }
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
  private activeSegmentIdSet = new Set<string>();
  private cachedSegmentsRef: Segment[] | null = null;
  private cachedLightingById = new Map<string, Segment>();
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private savedBeforeStart: SavedPinSnapshot[] = [];
  private prevAnalogDuty = new Map<string, number>();
  private prevDigitalState = new Map<string, boolean>();
  private prevRandomByPin = new Map<string, boolean>();
  private isPagePaused = false;
  private previewSurfaceActive = false;
  private visibilityAttached = false;

  private isDocumentHidden(): boolean {
    if (typeof document === "undefined") return false;

    return document.hidden || document.documentElement.dataset["pageHidden"] === "true";
  }

  private handleVisibilityChange = (): void => {
    if (!this.snapshot.isRunning) return;

    const hidden = this.isDocumentHidden();

    if (hidden) {
      if (!this.isPagePaused) {
        this.isPagePaused = true;
        this.clearTimers();
      }
    } else if (this.isPagePaused) {
      this.isPagePaused = false;
      this.scheduleTimers();
    }
  };

  private attachVisibilityListeners(): void {
    if (this.visibilityAttached || typeof document === "undefined") return;
    this.visibilityAttached = true;
    document.addEventListener("visibilitychange", this.handleVisibilityChange);
    document.addEventListener(DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE, this.handleVisibilityChange);
  }

  private detachVisibilityListeners(): void {
    if (!this.visibilityAttached || typeof document === "undefined") return;
    this.visibilityAttached = false;
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    document.removeEventListener(
      DASHBOARD_EVENTS.PAGE_VISIBILITY_CHANGE,
      this.handleVisibilityChange,
    );
  }

  setPreviewSurfaceActive(active: boolean): void {
    if (this.previewSurfaceActive === active) return;
    this.previewSurfaceActive = active;

    if (active && this.snapshot.isRunning) {
      this.emit();
    }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): LightingEngineSnapshot => this.snapshot;

  isSegmentActive(segmentId: string): boolean {
    return this.snapshot.isRunning && this.activeSegmentIdSet.has(segmentId);
  }

  private setActiveSegmentIds(ids: string[]): void {
    this.activeSegmentIdSet.clear();

    for (let i = 0; i < ids.length; i += 1) {
      const id = ids[i];
      if (id !== undefined) this.activeSegmentIdSet.add(id);
    }
  }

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
    const storeSegments = useIoTStore.getState().segments;

    if (this.cachedSegmentsRef !== storeSegments) {
      this.cachedSegmentsRef = storeSegments;
      this.cachedLightingById.clear();

      for (let i = 0; i < storeSegments.length; i += 1) {
        const segment = storeSegments[i];

        if (segment && isLightingOutputSegment(segment)) {
          this.cachedLightingById.set(segment.id, segment);
        }
      }
    }

    const targetSegments: Segment[] = [];

    for (let i = 0; i < selectedIds.length; i += 1) {
      const id = selectedIds[i];
      if (id === undefined) continue;
      const segment = this.cachedLightingById.get(id);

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

    dispatchLightingFrame(entries, this.prevAnalogDuty, this.prevDigitalState, "scene");

    if (!this.previewSurfaceActive || this.isDocumentHidden()) {
      // Advance internal step without rebuilding livePreviewById or waking React UI off-tab.
      this.snapshot.stepIndex = nextStep;

      return;
    }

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

    if (this.isDocumentHidden()) {
      this.isPagePaused = true;

      return;
    }

    this.isPagePaused = false;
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
      this.setActiveSegmentIds(nextActiveIds);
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
        .showToast("حداقل یک تجهیز روشنایی را برای رقص نور انتخاب کن.", "warning");

      return false;
    }

    this.clearTimers();
    this.prevAnalogDuty.clear();
    this.prevDigitalState.clear();
    this.prevRandomByPin.clear();
    this.captureInitialPinStates(targetSegments);

    const durationSec = this.snapshot.config.durationSec;
    const activeIds = targetSegments.map((s) => s.id);
    this.setActiveSegmentIds(activeIds);

    this.snapshot = {
      ...this.snapshot,
      isRunning: true,
      activeSegmentIds: activeIds,
      remainingSec: durationSec > 0 ? durationSec : null,
      stepIndex: 0,
      livePreviewById: {},
    };

    this.executeTick(0);
    this.attachVisibilityListeners();
    this.scheduleTimers();

    return true;
  }

  stop(overrideBehavior?: FlasherStopBehavior): void {
    const wasRunning = this.snapshot.isRunning;

    this.clearTimers();
    this.detachVisibilityListeners();
    this.isPagePaused = false;

    const affectedSegments = this.resolveTargetSegments(this.snapshot.activeSegmentIds);
    const behavior = overrideBehavior ?? this.snapshot.config.stopBehavior;

    this.activeSegmentIdSet.clear();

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
      dispatchLightingFrame(offEntries, this.prevAnalogDuty, this.prevDigitalState, "scene");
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
      dispatchLightingFrame(restoreEntries, this.prevAnalogDuty, this.prevDigitalState, "scene");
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

const getEngineIsRunning = (): boolean => lightingEngine.getSnapshot().isRunning;

export function useLightingEngineIsRunning(): boolean {
  return useSyncExternalStore(lightingEngine.subscribe, getEngineIsRunning, RETURN_FALSE);
}

export const setLightingPreviewActive = lightingEngine.setPreviewSurfaceActive.bind(lightingEngine);

/**
 * Primitive boolean subscription so individual segment cards only re-render when
 * their own flashing participation flips on/off, never on per-tick frames.
 */
export function useIsSegmentFlashing(segmentId: string): boolean {
  const getIsFlashing = useCallback(
    (): boolean => lightingEngine.isSegmentActive(segmentId),
    [segmentId],
  );

  return useSyncExternalStore(lightingEngine.subscribe, getIsFlashing, RETURN_FALSE);
}

export const startFlasher = lightingEngine.start.bind(lightingEngine);

export const stopFlasher = lightingEngine.stop.bind(lightingEngine);

export const updateFlasherConfig = lightingEngine.updateConfig.bind(lightingEngine);

export const toggleSingleSegmentFlasher = lightingEngine.toggleSingleSegment.bind(lightingEngine);

export const isSegmentActiveInFlasher = lightingEngine.isSegmentActive.bind(lightingEngine);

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
