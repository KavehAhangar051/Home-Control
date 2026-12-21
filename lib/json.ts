export type JsonValue = string | number | boolean | null | JsonObject | JsonArray;
export interface JsonObject {
  [key: string]: JsonValue;
}
export type JsonArray = JsonValue[];

export function isJsonBoolean(v: unknown): v is boolean {
  return typeof v === "boolean";
}
export function isJsonNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}
export function isJsonString(v: unknown): v is string {
  return typeof v === "string";
}
export function isJsonObject(v: unknown): v is JsonObject {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
export function isJsonValue(v: unknown): v is JsonValue {
  if (v === null || isJsonBoolean(v) || isJsonNumber(v) || isJsonString(v)) return true;
  if (Array.isArray(v)) return v.every(isJsonValue);
  if (isJsonObject(v)) return Object.values(v).every(isJsonValue);
  return false;
}
