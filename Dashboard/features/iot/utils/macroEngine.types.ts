import type { MacroAction, MacroHttpRequestConfig } from "@/features/iot/services/config/types";
import type { MacroSegmentSnapshot } from "./conditionValidation";

export interface MacroInputEvent {
  sourcePin: string;
  expectedState: boolean;
  eventHoldTime: number;
  timestamp: number;
}

export interface MacroEvaluationContext {
  segments: readonly MacroSegmentSnapshot[];
  pinsState: Readonly<Record<string, boolean>>;
  pinsAnalogValue: Readonly<Record<string, number>>;
  pinsPwmResolution?: Readonly<Record<string, number>>;
  /** Recent input edges/gestures observed by the open dashboard runtime. */
  inputEvents?: readonly MacroInputEvent[];
  now?: Date;
}

export interface MacroConditionEvaluationResult {
  passed: boolean;
  fallbackReason?: string;
}

export interface MacroAnalogDispatchAction {
  targetPin: string;
  targetValue: number;
  actionOn: boolean;
}

export interface MacroDigitalDispatchAction {
  targetPin: string;
  actionOn: boolean;
}

export interface MacroBlockedAction {
  action: MacroAction;
  index: number;
  message: string;
}

export interface MacroHttpDispatchAction {
  index: number;
  request: MacroHttpRequestConfig;
}

export interface MacroScheduledDispatchAction {
  index: number;
  action: MacroAction;
}

export interface MacroExecutionPlan {
  digitalActions: MacroDigitalDispatchAction[];
  analogActions: MacroAnalogDispatchAction[];
  httpActions: MacroHttpDispatchAction[];
  /** Dashboard-only delayed, temporary, periodic, effect, and notification actions. */
  scheduledActions?: MacroScheduledDispatchAction[];
  blockedActions: MacroBlockedAction[];
  passedCount: number;
  blockedCount: number;
}
