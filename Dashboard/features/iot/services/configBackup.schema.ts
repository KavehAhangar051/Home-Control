import * as v from "valibot";
import { isJsonObject, type JsonObject, type JsonValue } from "@/lib/json";
import { type CloudflareRawPayload, deserializeFromCloudflare } from "./cloudflare/mappers";
import { parseBackupConnection, parseBackupPreferences } from "./configBackup.preferences";
import { isWorkflowStudioState } from "./configBackup.workflows";
import {
  parseBackupCanvasWorkspace,
  parseBackupSpatialWorkspace,
  parseBackupTrellisWorkspace,
} from "./configBackup.workspaces";
import {
  type DashboardBackupBundle,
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
    const hasSegments = Array.isArray(raw["segments"]);
    const hasDefinitions = Array.isArray(raw["segments_definition"]);
    const hasPreferences = isJsonObject(raw["preferences"]);
    const hasLayout = isJsonObject(raw["layout"]);

    return hasSegments || hasDefinitions || hasPreferences || hasLayout;
  }, "فایل انتخاب‌شده شامل پیکربندی معتبر داشبورد نیست."),
);

/**
 * Validates and normalizes an imported JSON object via Valibot envelope schemas.
 * Accepts full dashboard backup bundles from schemas v1 through v4, or a
 * standalone `EspConfig` / `CloudflareSerializedConfig` file.
 */
export function parseDashboardBackupPayload(raw: JsonValue): DashboardBackupBundle {
  const topObject = v.safeParse(JsonObjectSchema, raw);

  if (!topObject.success) {
    throw new Error("ساختار فایل JSON معتبر نیست.");
  }

  const versioned = v.safeParse(VersionedBackupEnvelopeSchema, raw);

  if (versioned.success) {
    const envelope = versioned.output;
    const exportedAt = envelope.exportedAt ?? new Date().toISOString();
    // SAFETY: The envelope schema validated espConfig from an external JsonValue payload; the Cloudflare mapper normalizes domain fields.
    const normalizedConfig = deserializeFromCloudflare(envelope.espConfig as CloudflareRawPayload);

    return {
      schema: DASHBOARD_BACKUP_SCHEMA,
      exportedAt,
      espConfig: normalizedConfig,
      preferences: envelope.preferences ? parseBackupPreferences(envelope.preferences) : undefined,
      connection: envelope.connection ? parseBackupConnection(envelope.connection) : undefined,
      trellisWorkspace: envelope.trellisWorkspace
        ? parseBackupTrellisWorkspace(envelope.trellisWorkspace)
        : undefined,
      canvasWorkspace: envelope.canvasWorkspace
        ? parseBackupCanvasWorkspace(envelope.canvasWorkspace)
        : undefined,
      spatialWorkspace: envelope.spatialWorkspace
        ? parseBackupSpatialWorkspace(envelope.spatialWorkspace)
        : undefined,
      workflows:
        envelope.workflows !== undefined && isWorkflowStudioState(envelope.workflows)
          ? envelope.workflows
          : undefined,
    };
  }

  const standalone = v.safeParse(StandaloneConfigRootSchema, raw);

  if (!standalone.success) {
    throw new Error("فایل انتخاب‌شده شامل پیکربندی معتبر داشبورد نیست.");
  }

  return {
    schema: DASHBOARD_BACKUP_SCHEMA,
    exportedAt: new Date().toISOString(),
    // SAFETY: The standalone schema verified a config root; the mapper normalizes domain fields.
    espConfig: deserializeFromCloudflare(standalone.output as CloudflareRawPayload),
  };
}
