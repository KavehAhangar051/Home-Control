export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | JsonObject;

export interface JsonObject {
  [key: string]: JsonValue;
}

/** Validates a value at an external JSON boundary before domain parsing. */
export function isJsonValue(value: unknown): value is JsonValue {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  ) {
    return true;
  }

  if (Array.isArray(value)) return value.every(isJsonValue);

  if (typeof value === "object") return Object.values(value).every(isJsonValue);

  return false;
}

export function isJsonString(value: JsonValue | undefined): value is string;
export function isJsonString(value: unknown): value is string;
export function isJsonString(value: unknown): value is string {
  return typeof value === "string";
}

export function isJsonNumber(value: JsonValue | undefined): value is number;
export function isJsonNumber(value: unknown): value is number;
export function isJsonNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function isJsonBoolean(value: JsonValue | undefined): value is boolean;
export function isJsonBoolean(value: unknown): value is boolean;
export function isJsonBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

export function isJsonObject(value: JsonValue | undefined): value is JsonObject;
export function isJsonObject(value: unknown): value is JsonObject;
export function isJsonObject(value: unknown): value is JsonObject {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.values(value).every(isJsonValue)
  );
}
