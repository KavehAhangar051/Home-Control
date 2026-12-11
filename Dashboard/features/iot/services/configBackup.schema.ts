import * as v from "valibot";
import { isJsonObject, type JsonObject, type JsonValue } from "@/lib/json";
import {
  DASHBOARD_BACKUP_SCHEMA,
  LEGACY_DASHBOARD_BACKUP_SCHEMA,
  LEGACY_V2_DASHBOARD_BACKUP_SCHEMA,
  PREVIOUS_DASHBOARD_BACKUP_SCHEMA,
} from "./configBackup.types";

const BACKUP_SCHEMA_VERSIONS = [
  DASHBOARD_BACKUP_SCHEMA,
  PREVIOUS_DASHBOARD_BACKUP_SCHEMA,
  LEGACY_V2_DASHBOARD_BACKUP_SCHEMA,
  LEGACY_DASHBOARD_BACKUP_SCHEMA,
] as const;

const JsonObjectSchema = v.custom<JsonObject>(
  (val) => isJsonObject(val),
  "Expected a plain JSON object",
);

const VersionedBackupEnvelopeSchema = v.intersect([
  JsonObjectSchema,
  v.looseObject({
    schema: v.picklist(BACKUP_SCHEMA_VERSIONS),
    exportedAt: v.optional(v.string()),
    espConfig: JsonObjectSchema,
    preferences: v.optional(JsonObjectSchema),
    connection: v.optional(JsonObjectSchema),
    trellisWorkspace: v.optional(JsonObjectSchema),
    canvasWorkspace: v.optional(JsonObjectSchema),
    spatialWorkspace: v.optional(JsonObjectSchema),
    workflows: v.optional(JsonObjectSchema),
  }),
]);

const StandaloneConfigRootSchema = v.pipe(
  JsonObjectSchema,
  v.check((raw) => {
    const hasSegments = Array.isArray(raw.segments);
    const hasDefinitions = Array.isArray(raw.segments_definition);
    const hasPreferences = isJsonObject(raw.preferences);
    const hasLayout = isJsonObject(raw.layout);

    return hasSegments || hasDefinitions || hasPreferences || hasLayout;
  }, "فایل انتخاب‌شده شامل پیکربندی معتبر داشبورد نیست."),
);

type ValidatedBackupEnvelope =
  | {
      kind: "bundle";
      exportedAt: string;
      espConfig: JsonObject;
      preferences?: JsonObject;
      connection?: JsonObject;
      trellisWorkspace?: JsonObject;
      canvasWorkspace?: JsonObject;
      spatialWorkspace?: JsonObject;
      workflows?: JsonObject;
    }
  | {
      kind: "standalone";
      espConfig: JsonObject;
    };

/**
 * Validates raw backup JSON against Valibot envelope schemas (`home-control-backup-v1..v4`
 * or a standalone `EspConfig` / `CloudflareSerializedConfig` object).
 */
export function parseValidatedBackupEnvelope(raw: JsonValue): ValidatedBackupEnvelope {
  const topObject = v.safeParse(JsonObjectSchema, raw);

  if (!topObject.success) {
    throw new Error("ساختار فایل JSON معتبر نیست.");
  }

  const versioned = v.safeParse(VersionedBackupEnvelopeSchema, raw);

  if (versioned.success) {
    const out = versioned.output;

    return {
      kind: "bundle",
      exportedAt: out.exportedAt ?? new Date().toISOString(),
      espConfig: out.espConfig,
      preferences: out.preferences,
      connection: out.connection,
      trellisWorkspace: out.trellisWorkspace,
      canvasWorkspace: out.canvasWorkspace,
      spatialWorkspace: out.spatialWorkspace,
      workflows: out.workflows,
    };
  }

  const standalone = v.safeParse(StandaloneConfigRootSchema, raw);

  if (!standalone.success) {
    throw new Error("فایل انتخاب‌شده شامل پیکربندی معتبر داشبورد نیست.");
  }

  return {
    kind: "standalone",
    espConfig: standalone.output,
  };
}
