/**
 * @file features/iot/components/workflows/workflowGraphEvaluator/workflowScheduleParser.ts
 * @description Parses schedule trigger time and weekday metadata for compiled workflow nodes.
 */

import type { WorkflowNode } from "../workflowTypes";

export interface ParsedScheduleMetadata {
  valid: boolean;
  hour: number;
  minute: number;
  dayMask: number;
  fallbackDays: number[] | null;
}

export function parseScheduleMetadata(node: WorkflowNode): ParsedScheduleMetadata {
  const scheduleTime = node.scheduleTime;

  if (!scheduleTime) {
    return { valid: false, hour: -1, minute: -1, dayMask: 0, fallbackDays: null };
  }

  const colonIdx = scheduleTime.indexOf(":");

  if (
    colonIdx <= 0 ||
    colonIdx === scheduleTime.length - 1 ||
    scheduleTime.indexOf(":", colonIdx + 1) !== -1
  ) {
    return { valid: false, hour: -1, minute: -1, dayMask: 0, fallbackDays: null };
  }

  const hour = Number(scheduleTime.slice(0, colonIdx));
  const minute = Number(scheduleTime.slice(colonIdx + 1));

  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    return { valid: false, hour: -1, minute: -1, dayMask: 0, fallbackDays: null };
  }

  const scheduleDays = node.scheduleDays;

  if (!scheduleDays || scheduleDays.length === 0) {
    return { valid: true, hour, minute, dayMask: 0x7f, fallbackDays: null };
  }

  let dayMask = 0;

  for (let i = 0; i < scheduleDays.length; i++) {
    const day = scheduleDays[i];

    if (day !== undefined && day >= 0 && day <= 6 && (day | 0) === day) {
      dayMask |= 1 << day;
    } else {
      return { valid: true, hour, minute, dayMask: 0, fallbackDays: scheduleDays };
    }
  }

  return { valid: true, hour, minute, dayMask, fallbackDays: null };
}
