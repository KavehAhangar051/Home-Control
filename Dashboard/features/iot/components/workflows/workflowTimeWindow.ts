import { parseClockTimeMinutes } from "@/features/iot/utils/conditionValidation";
import type { WorkflowTimeWindow } from "./workflowTypes";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Compile once per graph, then evaluate against the rule's zone rather than the browser zone. */
export function compileWorkflowTimeWindow(
  window: WorkflowTimeWindow,
): ((now: Date) => boolean) | null {
  if (!window || typeof window.timeZone !== "string" || !window.timeZone.trim()) return null;
  const start = parseClockTimeMinutes(window.startTime);
  const end = parseClockTimeMinutes(window.endTime);
  const days = window.days;
  if (
    start === null ||
    end === null ||
    (window.mode !== "inside" && window.mode !== "outside") ||
    (days !== undefined &&
      (!Array.isArray(days) || days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)))
  )
    return null;
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: window.timeZone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
  } catch {
    return null;
  }
  return (now) => {
    if (!Number.isFinite(now.getTime())) return false;
    const parts = formatter.formatToParts(now);
    const day = WEEKDAYS.indexOf(parts.find((part) => part.type === "weekday")?.value ?? "");
    const hour = Number(parts.find((part) => part.type === "hour")?.value);
    const minute = Number(parts.find((part) => part.type === "minute")?.value);
    if (day < 0 || !Number.isInteger(hour) || !Number.isInteger(minute)) return false;
    const clock = hour * 60 + minute;
    const inClockWindow =
      start <= end ? clock >= start && clock <= end : clock >= start || clock <= end;
    const inside = (!days?.length || days.includes(day)) && inClockWindow;
    return window.mode === "outside" ? !inside : inside;
  };
}
