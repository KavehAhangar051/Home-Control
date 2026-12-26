import { isJsonValue, type JsonObject, type JsonValue } from "@/lib/json";

/**
 * Named, erased JSON boundary.
 *
 * Every external payload — `Response.json()`, an imported backup file, a `postMessage` body —
 * arrives as an untyped value. Instead of threading `unknown` through the domain (which the
 * Anti-Slop `no-unknown-parameters` / `no-unsafe-dictionary-type` rules rightly reject), the
 * value is decoded **once** here into `DecodedJson`, the honest name for "validated as JSON,
 * shape not yet attributed".
 *
 * Consumers then narrow that named contract with the per-field decoders below. Those decoders
 * are real, explicit type predicates (`x is Foo`), so `typeof` stays a deliberate probe inside a
 * declared contract rather than a scattered representation check.
 */
export type DecodedJson = JsonValue;

/**
 * A JSON object with unknown-but-valid values; the workhorse for decoders.
 *
 * `JsonObject` is the owner type that `lib/json.ts` already validates, so re-using it keeps one
 * concrete dictionary contract instead of declaring a second open `Record<string, unknown>`.
 */
export type JsonRecord = JsonObject;

/**
 * Establishes the JSON contract for an unparsed external value.
 *
 * This is the single place where arbitrary input is admitted into the domain types: the
 * predicate subject is the untyped value, and everything downstream only accepts `DecodedJson`.
 */
export function isDecodedJson(value: unknown): value is DecodedJson {
  return isJsonValue(value);
}

/**
 * Re-admits an already validated record at the JSON boundary.
 *
 * Persisted documents are stored as records and handed back to the decoders that expect the
 * named boundary type; the record itself was validated when it was read.
 */
export function decodeJsonRecord(record: JsonRecord): DecodedJson {
  return record;
}

/** Narrow a decoded JSON value to a JSON record (object, not array, not null). */
export function isJsonRecord(value: DecodedJson): value is JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Narrow a decoded JSON value to a boolean flag. */
export function isJsonBoolean(value: DecodedJson): value is boolean {
  return typeof value === "boolean";
}

/** Narrow a decoded JSON value to a finite number. */
export function isJsonFiniteNumber(value: DecodedJson): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Narrow a decoded JSON value to an integer within an inclusive range. */
export function isJsonIntegerInRange(
  value: DecodedJson,
  min: number,
  max: number,
): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

/** Narrow a decoded JSON value to a non-empty trimmed string no longer than `maxLength`. */
export function isBoundedJsonString(value: DecodedJson, maxLength: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= maxLength;
}

/** Narrow a decoded JSON value to one of the supplied literal members. */
export function isJsonLiteralMember<const Member extends string>(
  value: DecodedJson,
  members: readonly Member[],
): value is Member {
  if (typeof value !== "string") return false;

  // SAFETY: `members` is a readonly tuple of string literals, so reading it as a string array
  // cannot widen what `includes` accepts: the check below only succeeds for an actual member.
  return (members as readonly string[]).includes(value);
}
