import type { Segment } from "../hooks/store/types";

export function isReadOnlyInputType(type?: string): boolean {
  return type === "analog_input" || type === "sensor" || type === "temperature" || type === "humidity" || type === "input";
}
export function isReadOnlyInputSegment(segment?: Pick<Segment, "type"> | null): boolean {
  return isReadOnlyInputType(segment?.type);
}
export function isAnalogInputSegment(segment?: Pick<Segment, "type"> | null): boolean {
  return segment?.type === "analog_input";
}
export function isAnalogOutputSegment(segment?: Pick<Segment, "type"> | null): boolean {
  return segment?.type === "analog_output" || segment?.type === "dimmer" || segment?.type === "pwm";
}
export function isLightingOutputSegment(segment?: Pick<Segment, "type" | "category"> | null): boolean {
  return segment?.type === "light" || segment?.type === "dimmer" || segment?.category === "light";
}
export function isOutputSegmentType(type?: string): boolean {
  return !isReadOnlyInputType(type);
}
export function isControllableMacroOutput(segment?: Pick<Segment, "type"> | null): boolean {
  return isOutputSegmentType(segment?.type);
}
export function clampAdcResolution(bits?: number): number {
  return Math.max(8, Math.min(12, Math.round(bits ?? 12)));
}
export function clampPwmResolution(bits?: number): number {
  return Math.max(8, Math.min(16, Math.round(bits ?? 8)));
}
export function getAdcMaxValue(bits?: number): number {
  return (1 << clampAdcResolution(bits)) - 1;
}
export function getAnalogMaxDuty(bits?: number): number {
  return (1 << clampPwmResolution(bits)) - 1;
}
export function analogDutyToPercent(duty: number, bits?: number): number {
  const max = getAnalogMaxDuty(bits);
  if (max <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((duty / max) * 100)));
}
export function percentToAnalogDuty(percent: number, bits?: number): number {
  const max = getAnalogMaxDuty(bits);
  return Math.round((Math.max(0, Math.min(100, percent)) / 100) * max);
}
export function formatSegmentPinLabel(pin: number | string): string {
  return `GPIO ${pin}`;
}
export function validateEsp32Pin(pin: number | string): boolean {
  const n = typeof pin === "number" ? pin : Number(String(pin).replace(/^D/i, ""));
  return Number.isInteger(n) && n >= 0 && n <= 39;
}
export function resolveSegmentGroup(segmentOrGroup: string | Pick<Segment, "group"> | undefined): string {
  if (!segmentOrGroup) return "عمومی";
  if (typeof segmentOrGroup === "string") return segmentOrGroup || "عمومی";
  return segmentOrGroup.group || "عمومی";
}
export function getCompositeDeviceMemberIds(device: { memberIds?: string[] }): string[] {
  return device.memberIds ?? [];
}
export function segmentRuleScope(segmentId?: string): string {
  return segmentId ? `segment:${segmentId}` : "global";
}
