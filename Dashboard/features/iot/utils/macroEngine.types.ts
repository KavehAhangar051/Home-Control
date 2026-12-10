import type { MacroAction, MacroHttpRequestConfig } from "@/features/iot/services/config/types";
import type { MacroSegmentSnapshot } from "./conditionValidation";

export interface MacroEvaluationContext {
  segments: readonly MacroSegmentSnapshot[];
  pinsState: Readonly<Record<string, boolean>>;
  pinsAnalogValue: Readonly<Record<string, number>>;
  pinsPwmResolution?: Readonly<Record<string, number>>;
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

export interface MacroExecutionPlan {
  digitalActions: MacroDigitalDispatchAction[];
  analogActions: MacroAnalogDispatchAction[];
  httpActions: MacroHttpDispatchAction[];
  blockedActions: MacroBlockedAction[];
  passedCount: number;
  blockedCount: number;
}
