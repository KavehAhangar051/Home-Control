"use client";

import React from "react";
import { useShallow } from "zustand/react/shallow";
import type { Segment } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  adcValueToPercent,
  clampAdcResolution,
  getAdcMaxValue,
  isAnalogInputSegment,
} from "@/features/iot/utils/analogInput";
import { createWorkflowGraphEvaluator, evaluateWorkflowGraph } from "./workflowEngine";
import {
  buildWorkflowNodeMap,
  collectTriggerNodeIds,
  createWorkflowPinsStateSelector,
  dispatchPendingWorkflowActions,
  pruneStaleTimerLatches,
  scheduleUnlatchedTimers,
} from "./workflowRuntimeHelpers";
import type { WorkflowDefinition, WorkflowNode } from "./workflowTypes";

export interface UseWorkflowRuntimeOptions {
  activeWorkflow: WorkflowDefinition | null;
  segments: Segment[];
  dispatchPinState: (
    pin: string,
    state: boolean,
    origin: import("@/lib/iot/types").CommandOrigin,
    preventMqtt?: boolean,
  ) => void;
  showToast?: (msg: string, type: "success" | "error") => void;
}

interface ScopedState<T> {
  workflowId: string | null;
  value: T;
}

const EMPTY_PULSE_IDS = new Set<string>();
const EMPTY_TIMER_OUTPUTS = new Map<string, boolean>();
const EMPTY_TIMER_COUNTDOWNS = new Map<string, number>();

const EMPTY_EVALUATION = {
  conditionMatches: undefined,
  hasConditionPulse: false,
  nodeOutputs: new Map<string, boolean>(),
  activeEdgeIds: new Set<string>(),
  pendingActions: [],
  triggeredTimerIds: [],
};

const SCHEDULE_TICK_INTERVAL_MS = 30_000;
const MANUAL_PULSE_DURATION_MS = 1_500;
const DELAY_OUTPUT_PULSE_MS = 1_200;
const TIMER_TICK_INTERVAL_MS = 1_000;
const DEFAULT_TIMER_SECONDS = 5;

interface ActiveTimerEntry {
  ownerWorkflowId: string | null;
  deadlineAt: number;
  mode: "delay" | "hold";
}

function collectWorkflowReferencedPins(
  nodes: readonly WorkflowNode[] | undefined,
  segments: readonly Segment[],
): string[] {
  if (!nodes || nodes.length === 0 || segments.length === 0) return [];

  let segmentById: Map<string, Segment> | null = null;
  const pins = new Set<string>();

  const getSegmentById = (): Map<string, Segment> => {
    if (!segmentById) {
      segmentById = new Map<string, Segment>();

      for (let i = 0; i < segments.length; i += 1) {
        const seg = segments[i];
        if (seg) segmentById.set(seg.id, seg);
      }
    }

    return segmentById;
  };

  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (!node) continue;

    if (node.kind === "segment" && node.segmentId) {
      const pin = getSegmentById().get(node.segmentId)?.pin;

      if (pin) pins.add(pin);
    } else if (node.kind === "group") {
      if (node.memberSegmentIds && node.memberSegmentIds.length > 0) {
        const lookup = getSegmentById();

        for (let j = 0; j < node.memberSegmentIds.length; j += 1) {
          const memberId = node.memberSegmentIds[j];
          const pin = memberId !== undefined ? lookup.get(memberId)?.pin : undefined;

          if (pin) pins.add(pin);
        }
      } else if (node.groupName) {
        for (let j = 0; j < segments.length; j += 1) {
          const seg = segments[j];

          if (seg && seg.pin && seg.group === node.groupName) {
            pins.add(seg.pin);
          }
        }
      }
    }
  }

  return Array.from(pins);
}

/**
 * Deep workflow runtime evaluation & timer orchestration hook.
 * Encapsulates live DAG evaluation, schedule ticks, consolidated countdown timers (`delay` and `hold`),
 * manual pulse triggers, test execution, and deduplicated hardware pin action dispatch.
 */
export function useWorkflowRuntime({
  activeWorkflow,
  segments,
  dispatchPinState,
  showToast,
}: UseWorkflowRuntimeOptions) {
  const activeWorkflowId = activeWorkflow?.id ?? null;

  const [manualPulseState, setManualPulseState] = React.useState<ScopedState<Set<string>>>(() => ({
    workflowId: null,
    value: new Set(),
  }));

  const [timerOutputsState, setTimerOutputsState] = React.useState<
    ScopedState<Map<string, boolean>>
  >(() => ({
    workflowId: null,
    value: new Map(),
  }));

  const [timerCountdownsState, setTimerCountdownsState] = React.useState<
    ScopedState<Map<string, number>>
  >(() => ({
    workflowId: null,
    value: new Map(),
  }));

  const [scheduleNow, setScheduleNow] = React.useState<Date>(() => new Date());
  const isPageVisible = useIoTStore((state) => state.isPageVisible);

  const manualPulseIds =
    manualPulseState.workflowId === activeWorkflowId ? manualPulseState.value : EMPTY_PULSE_IDS;

  const timerOutputs =
    timerOutputsState.workflowId === activeWorkflowId
      ? timerOutputsState.value
      : EMPTY_TIMER_OUTPUTS;

  const timerCountdowns =
    timerCountdownsState.workflowId === activeWorkflowId
      ? timerCountdownsState.value
      : EMPTY_TIMER_COUNTDOWNS;

  const activeTimerEntriesRef = React.useRef<Map<string, ActiveTimerEntry>>(new Map());
  const sharedTimerIntervalRef = React.useRef<number | null>(null);
  const sharedTimerDeadlineTimeoutRef = React.useRef<number | null>(null);
  const activeTimeoutsRef = React.useRef<Set<number>>(new Set());
  const latchedTimerInputsRef = React.useRef<Set<string>>(new Set());
  const activeToggleNodesRef = React.useRef<Set<string>>(new Set());
  const lastDispatchedSignatureRef = React.useRef("");
  const activeWorkflowIdRef = React.useRef<string | null>(activeWorkflowId);

  React.useEffect(() => {
    activeWorkflowIdRef.current = activeWorkflowId;
  }, [activeWorkflowId]);

  const clearRuntimeResources = React.useCallback(() => {
    if (sharedTimerIntervalRef.current !== null) {
      globalThis.window?.clearInterval(sharedTimerIntervalRef.current);
      sharedTimerIntervalRef.current = null;
    }

    if (sharedTimerDeadlineTimeoutRef.current !== null) {
      globalThis.window?.clearTimeout(sharedTimerDeadlineTimeoutRef.current);
      sharedTimerDeadlineTimeoutRef.current = null;
    }

    activeTimerEntriesRef.current.clear();

    for (const timeoutId of activeTimeoutsRef.current) {
      globalThis.window?.clearTimeout(timeoutId);
    }

    activeTimeoutsRef.current.clear();
    latchedTimerInputsRef.current.clear();
    activeToggleNodesRef.current.clear();
    lastDispatchedSignatureRef.current = "";
  }, []);

  React.useEffect(() => {
    void activeWorkflowId;
    clearRuntimeResources();

    return () => {
      clearRuntimeResources();
    };
  }, [activeWorkflowId, clearRuntimeResources]);

  const hasTimeWindow =
    activeWorkflow?.nodes.some(
      (node) => node.kind === "logic_and" && node.timeWindow !== undefined,
    ) ?? false;
  const hasScheduleNode = Boolean(
    activeWorkflow?.enabled &&
      (hasTimeWindow || activeWorkflow.nodes.some((n) => n.kind === "trigger_schedule")),
  );

  React.useEffect(() => {
    if (!hasScheduleNode || !isPageVisible || globalThis.window === undefined) return;

    const intervalId = globalThis.window.setInterval(() => {
      setScheduleNow(new Date());
    }, SCHEDULE_TICK_INTERVAL_MS);

    return () => globalThis.window.clearInterval(intervalId);
  }, [hasScheduleNode, isPageVisible]);

  // Subscribe only to pins used by this workflow. The selector reuses its previous
  // snapshot when unrelated pin or store values change, preventing Studio-wide rerenders.
  const referencedPins = React.useMemo(
    () => collectWorkflowReferencedPins(activeWorkflow?.nodes, segments),
    [activeWorkflow?.nodes, segments],
  );

  const selectScopedPinsState = React.useMemo(
    () => createWorkflowPinsStateSelector(referencedPins),
    [referencedPins],
  );

  const scopedPinsState = useIoTStore(selectScopedPinsState);

  const workflowNodes = activeWorkflow?.nodes;
  const { percentConditionPins, rawConditionPins } = React.useMemo(() => {
    const percentIds = new Set<string>();
    const rawIds = new Set<string>();
    for (const node of workflowNodes ?? []) {
      if (
        node.kind !== "segment" ||
        !node.segmentId ||
        (!node.analogInputCondition && !node.adcGuard)
      )
        continue;
      const raw = node.adcGuard
        ? node.adcGuard.unit === "raw"
        : node.analogInputCondition?.operator === "between_raw";
      const ids = raw ? rawIds : percentIds;
      ids.add(node.segmentId);
    }
    const analogSegments = segments.filter(
      (segment) => isAnalogInputSegment(segment) && segment.pin,
    );
    return {
      percentConditionPins: analogSegments.filter((segment) => percentIds.has(segment.id)),
      rawConditionPins: analogSegments.filter((segment) => rawIds.has(segment.id)),
    };
  }, [workflowNodes, segments]);
  const analogInputPercent = useIoTStore(
    useShallow((state) => {
      const values: Record<string, number> = {};
      for (const segment of percentConditionPins) {
        const pin = segment.pin;
        const sample = state.pinsAnalogValue[pin];
        const resolution = state.pinsPwmResolution[pin] ?? segment.adcResolution;
        if (
          Object.hasOwn(state.pinsAnalogValue, pin) &&
          sample !== undefined &&
          Number.isFinite(sample) &&
          sample >= 0 &&
          sample <= getAdcMaxValue(resolution)
        ) {
          values[pin] = adcValueToPercent(sample, resolution);
        }
      }
      return values;
    }),
  );
  const analogInputRaw = useIoTStore(
    useShallow((state) => {
      const values: Record<string, number> = {};
      for (const segment of rawConditionPins) {
        const pin = segment.pin;
        const resolution = clampAdcResolution(
          state.pinsPwmResolution[pin] ?? segment.adcResolution,
        );
        const sample = state.pinsAnalogValue[pin];
        if (
          Object.hasOwn(state.pinsAnalogValue, pin) &&
          sample !== undefined &&
          Number.isInteger(sample) &&
          sample >= 0 &&
          sample <= getAdcMaxValue(resolution)
        ) {
          values[`${pin}:${resolution}`] = sample;
        }
      }
      return values;
    }),
  );
  const workflowEdges = activeWorkflow?.edges;

  const evaluateActiveWorkflow = React.useMemo(() => {
    if (!workflowNodes || !workflowEdges) return null;

    return createWorkflowGraphEvaluator(workflowNodes, workflowEdges, segments);
  }, [workflowNodes, workflowEdges, segments]);

  const conditionWorkflowEnabled = activeWorkflow?.enabled;
  const conditionHistory = React.useRef<{
    evaluator: typeof evaluateActiveWorkflow;
    workflowId: typeof activeWorkflowId;
    enabled: typeof conditionWorkflowEnabled;
    matches: ReadonlyMap<string, boolean> | undefined;
  } | null>(null);

  const [conditionPulseTick, clearConditionPulse] = React.useReducer((tick: number) => tick + 1, 0);

  const evaluation = React.useMemo(() => {
    void conditionPulseTick;
    if (!evaluateActiveWorkflow) return EMPTY_EVALUATION;

    const prevConditionMatches =
      conditionHistory.current?.evaluator === evaluateActiveWorkflow &&
      conditionHistory.current.workflowId === activeWorkflowId &&
      conditionHistory.current.enabled === conditionWorkflowEnabled
        ? conditionHistory.current.matches
        : undefined;

    return evaluateActiveWorkflow({
      pinsState: scopedPinsState,
      analogInputPercent,
      analogInputRaw,
      ...(prevConditionMatches !== undefined
        ? { previousConditionMatches: prevConditionMatches }
        : {}),
      manualPulseNodeIds: manualPulseIds,
      timerOutputs,
      nowDate: hasTimeWindow ? new Date() : scheduleNow,
    });
  }, [
    evaluateActiveWorkflow,
    conditionPulseTick,
    conditionWorkflowEnabled,
    activeWorkflowId,
    scopedPinsState,
    analogInputPercent,
    analogInputRaw,
    manualPulseIds,
    timerOutputs,
    scheduleNow,
    hasTimeWindow,
  ]);

  React.useEffect(() => {
    conditionHistory.current = {
      evaluator: evaluateActiveWorkflow,
      workflowId: activeWorkflowId,
      enabled: conditionWorkflowEnabled,
      matches: evaluation.conditionMatches,
    };
  }, [activeWorkflowId, conditionWorkflowEnabled, evaluateActiveWorkflow, evaluation]);

  React.useEffect(() => {
    if (!evaluation.hasConditionPulse) return;

    const timer = globalThis.setTimeout(clearConditionPulse, 0);
    return () => globalThis.clearTimeout(timer);
  }, [evaluation]);

  const scheduleTimeout = React.useCallback((fn: () => void, delayMs: number) => {
    if (globalThis.window === undefined) return;

    const timeoutId = globalThis.window.setTimeout(() => {
      activeTimeoutsRef.current.delete(timeoutId);
      fn();
    }, delayMs);

    activeTimeoutsRef.current.add(timeoutId);
  }, []);

  const schedulePulseClear = React.useCallback(
    (ownerWorkflowId: string | null, nodeIds: Iterable<string>) => {
      const idsToClear = Array.from(nodeIds);
      scheduleTimeout(() => {
        if (activeWorkflowIdRef.current !== ownerWorkflowId) return;

        setManualPulseState((prev) => {
          const base = prev.workflowId === ownerWorkflowId ? prev.value : new Set<string>();
          const next = new Set(base);

          for (const id of idsToClear) {
            next.delete(id);
          }

          return { workflowId: ownerWorkflowId, value: next };
        });
      }, MANUAL_PULSE_DURATION_MS);
    },
    [scheduleTimeout],
  );

  const updateScopedMap = React.useCallback(
    <V>(
      setter: React.Dispatch<React.SetStateAction<ScopedState<Map<string, V>>>>,
      ownerWorkflowId: string | null,
      mutate: (next: Map<string, V>) => void,
    ) => {
      setter((prev) => {
        const base = prev.workflowId === ownerWorkflowId ? prev.value : new Map<string, V>();
        const next = new Map(base);
        mutate(next);

        return { workflowId: ownerWorkflowId, value: next };
      });
    },
    [],
  );

  const ensureSharedTimerTicker = React.useCallback(
    (reconcileImmediately = false) => {
      const browserWindow = globalThis.window;

      if (!browserWindow) return;

      const entries = activeTimerEntriesRef.current;

      if (entries.size === 0) {
        if (sharedTimerIntervalRef.current !== null) {
          browserWindow.clearInterval(sharedTimerIntervalRef.current);
          sharedTimerIntervalRef.current = null;
        }

        if (sharedTimerDeadlineTimeoutRef.current !== null) {
          browserWindow.clearTimeout(sharedTimerDeadlineTimeoutRef.current);
          sharedTimerDeadlineTimeoutRef.current = null;
        }

        return;
      }

      const tick = () => {
        const currentWorkflowId = activeWorkflowIdRef.current;
        const nowMs = Date.now();
        const countdownUpdates: Array<{ nodeId: string; remaining: number | null }> = [];
        const outputUpdates: Array<{ nodeId: string; value: boolean }> = [];
        const completedDelayIds: string[] = [];

        for (const [nodeId, entry] of entries) {
          if (entry.ownerWorkflowId !== currentWorkflowId) {
            entries.delete(nodeId);
            continue;
          }

          const remaining = Math.max(0, Math.ceil((entry.deadlineAt - nowMs) / 1000));

          if (remaining > 0) {
            if (isPageVisible) {
              countdownUpdates.push({ nodeId, remaining });
            }
          } else {
            entries.delete(nodeId);
            countdownUpdates.push({ nodeId, remaining: null });
            outputUpdates.push({ nodeId, value: entry.mode === "delay" });

            if (entry.mode === "delay") {
              completedDelayIds.push(nodeId);
            }
          }
        }

        if (entries.size === 0) {
          if (sharedTimerIntervalRef.current !== null) {
            browserWindow.clearInterval(sharedTimerIntervalRef.current);
            sharedTimerIntervalRef.current = null;
          }

          if (sharedTimerDeadlineTimeoutRef.current !== null) {
            browserWindow.clearTimeout(sharedTimerDeadlineTimeoutRef.current);
            sharedTimerDeadlineTimeoutRef.current = null;
          }
        }

        if (countdownUpdates.length > 0) {
          setTimerCountdownsState((prev) => {
            const base =
              prev.workflowId === currentWorkflowId ? prev.value : EMPTY_TIMER_COUNTDOWNS;

            let changed = prev.workflowId !== currentWorkflowId;

            if (!changed) {
              for (let i = 0; i < countdownUpdates.length; i += 1) {
                const update = countdownUpdates[i];
                if (!update) continue;

                if (update.remaining === null) {
                  if (base.has(update.nodeId)) {
                    changed = true;
                    break;
                  }
                } else if (base.get(update.nodeId) !== update.remaining) {
                  changed = true;
                  break;
                }
              }
            }

            if (!changed) return prev;

            const next = new Map(base);

            for (let i = 0; i < countdownUpdates.length; i += 1) {
              const update = countdownUpdates[i];
              if (!update) continue;

              if (update.remaining === null) {
                next.delete(update.nodeId);
              } else {
                next.set(update.nodeId, update.remaining);
              }
            }

            return { workflowId: currentWorkflowId, value: next };
          });
        }

        if (outputUpdates.length > 0) {
          updateScopedMap(setTimerOutputsState, currentWorkflowId, (next) => {
            for (let i = 0; i < outputUpdates.length; i++) {
              const update = outputUpdates[i];
              if (update) next.set(update.nodeId, update.value);
            }
          });
        }

        if (completedDelayIds.length > 0) {
          scheduleTimeout(() => {
            if (activeWorkflowIdRef.current !== currentWorkflowId) return;

            updateScopedMap(setTimerOutputsState, currentWorkflowId, (next) => {
              for (let i = 0; i < completedDelayIds.length; i++) {
                const id = completedDelayIds[i];
                if (id !== undefined) next.delete(id);
              }
            });
          }, DELAY_OUTPUT_PULSE_MS);
        }
      };

      if (isPageVisible) {
        if (sharedTimerDeadlineTimeoutRef.current !== null) {
          browserWindow.clearTimeout(sharedTimerDeadlineTimeoutRef.current);
          sharedTimerDeadlineTimeoutRef.current = null;
        }

        if (sharedTimerIntervalRef.current !== null) return;

        if (reconcileImmediately) {
          // Reconcile elapsed wall-clock time immediately after returning from the background.
          tick();
        }

        if (entries.size > 0) {
          sharedTimerIntervalRef.current = browserWindow.setInterval(tick, TIMER_TICK_INTERVAL_MS);
        }

        return;
      }

      if (sharedTimerIntervalRef.current !== null) {
        browserWindow.clearInterval(sharedTimerIntervalRef.current);
        sharedTimerIntervalRef.current = null;
      }

      if (sharedTimerDeadlineTimeoutRef.current !== null) {
        browserWindow.clearTimeout(sharedTimerDeadlineTimeoutRef.current);
        sharedTimerDeadlineTimeoutRef.current = null;
      }

      let nextDeadline = Number.POSITIVE_INFINITY;

      for (const entry of entries.values()) {
        if (entry.ownerWorkflowId === activeWorkflowIdRef.current) {
          nextDeadline = Math.min(nextDeadline, entry.deadlineAt);
        }
      }

      if (Number.isFinite(nextDeadline)) {
        sharedTimerDeadlineTimeoutRef.current = browserWindow.setTimeout(
          () => {
            sharedTimerDeadlineTimeoutRef.current = null;
            tick();
            ensureSharedTimerTicker();
          },
          Math.max(0, nextDeadline - Date.now()),
        );
      }
    },
    [isPageVisible, scheduleTimeout, updateScopedMap],
  );

  React.useEffect(() => {
    if (isPageVisible) {
      setScheduleNow(new Date());
      ensureSharedTimerTicker(true);
    } else {
      ensureSharedTimerTicker();
    }
  }, [ensureSharedTimerTicker, isPageVisible]);

  const startTimerNode = React.useCallback(
    (node: WorkflowNode) => {
      if (activeTimerEntriesRef.current.has(node.id) || globalThis.window === undefined) return;

      const ownerWorkflowId = activeWorkflowIdRef.current;
      const duration = Math.max(1, node.timerSeconds ?? DEFAULT_TIMER_SECONDS);
      const mode = node.timerMode ?? "delay";

      if (mode === "hold") {
        updateScopedMap(setTimerOutputsState, ownerWorkflowId, (next) => {
          next.set(node.id, true);
        });
      }

      updateScopedMap(setTimerCountdownsState, ownerWorkflowId, (next) => {
        next.set(node.id, duration);
      });

      activeTimerEntriesRef.current.set(node.id, {
        ownerWorkflowId,
        deadlineAt: Date.now() + duration * 1000,
        mode,
      });

      ensureSharedTimerTicker();
    },
    [ensureSharedTimerTicker, updateScopedMap],
  );

  React.useEffect(() => {
    if (!activeWorkflow) return;

    const isPulsed = manualPulseIds.size > 0;

    if (!activeWorkflow.enabled && !isPulsed) {
      lastDispatchedSignatureRef.current = "";
      activeToggleNodesRef.current.clear();
      latchedTimerInputsRef.current.clear();

      return;
    }

    // Rising-edge timer latch: prevent continuous input from re-triggering delay loops
    pruneStaleTimerLatches(latchedTimerInputsRef.current, evaluation.triggeredTimerIds);

    scheduleUnlatchedTimers(
      evaluation.triggeredTimerIds,
      activeWorkflow.nodes,
      latchedTimerInputsRef.current,
      scheduleTimeout,
      startTimerNode,
    );

    dispatchPendingWorkflowActions(
      evaluation.pendingActions,
      activeToggleNodesRef,
      lastDispatchedSignatureRef,
      scopedPinsState,
      dispatchPinState,
    );
  }, [
    activeWorkflow,
    dispatchPinState,
    evaluation.pendingActions,
    evaluation.triggeredTimerIds,
    manualPulseIds.size,
    scopedPinsState,
    scheduleTimeout,
    startTimerNode,
  ]);

  const handleTriggerManualPulse = React.useCallback(
    (nodeId: string) => {
      const ownerWorkflowId = activeWorkflowIdRef.current;

      setManualPulseState((prev) => {
        const base = prev.workflowId === ownerWorkflowId ? prev.value : new Set<string>();
        const next = new Set(base);
        next.add(nodeId);

        return { workflowId: ownerWorkflowId, value: next };
      });

      schedulePulseClear(ownerWorkflowId, [nodeId]);
    },
    [schedulePulseClear],
  );

  const handleRunTest = React.useCallback(() => {
    if (!activeWorkflow) return;

    const ownerWorkflowId = activeWorkflow.id;
    const now = new Date();
    setScheduleNow(now);

    const triggerIds = collectTriggerNodeIds(activeWorkflow.nodes);

    if (triggerIds.size > 0) {
      setManualPulseState({ workflowId: ownerWorkflowId, value: triggerIds });
      schedulePulseClear(ownerWorkflowId, triggerIds);
      showToast?.("گردش کار ارزیابی و اجرا شد.", "success");

      return;
    }

    const prevConditionMatches =
      conditionHistory.current?.evaluator === evaluateActiveWorkflow &&
      conditionHistory.current.workflowId === activeWorkflowId &&
      conditionHistory.current.enabled === conditionWorkflowEnabled
        ? conditionHistory.current.matches
        : undefined;

    const summary = evaluateWorkflowGraph({
      workflow: activeWorkflow,
      segments,
      pinsState: scopedPinsState,
      analogInputPercent,
      analogInputRaw,
      ...(prevConditionMatches !== undefined
        ? { previousConditionMatches: prevConditionMatches }
        : {}),
      manualPulseNodeIds: triggerIds,
      timerOutputs,
      nowDate: now,
    });

    if (summary.triggeredTimerIds.length > 0) {
      const nodeById = buildWorkflowNodeMap(activeWorkflow.nodes);

      for (const timerId of summary.triggeredTimerIds) {
        const node = nodeById.get(timerId);

        if (node) startTimerNode(node);
      }
    }

    for (const act of summary.pendingActions) {
      if (Boolean(scopedPinsState[act.targetPin]) !== act.actionOn) {
        dispatchPinState(act.targetPin, act.actionOn, "workflow");
      }
    }

    showToast?.("گردش کار ارزیابی و اجرا شد.", "success");
  }, [
    activeWorkflow,
    dispatchPinState,
    scopedPinsState,
    analogInputPercent,
    analogInputRaw,
    evaluateActiveWorkflow,
    activeWorkflowId,
    conditionWorkflowEnabled,
    schedulePulseClear,
    segments,
    showToast,
    startTimerNode,
    timerOutputs,
  ]);

  return {
    evaluation,
    timerCountdowns,
    pinsState: scopedPinsState,
    handleTriggerManualPulse,
    handleRunTest,
  };
}
