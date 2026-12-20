import type { EspConfig } from "@/features/iot";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { isJsonNumber, isJsonObject, isJsonString } from "@/lib/json";
import { readKvSync, removeKv, writeKvSync } from "@/lib/localDb/indexedKv";

export const LOCAL_MIGRATION_SCHEMA_VERSION = 1 as const;

export interface PendingLocalMigrationConfig {
  version: typeof LOCAL_MIGRATION_SCHEMA_VERSION;
  stagedAt: number;
  sourceWorkspaceName: string;
  config: EspConfig;
}

export interface LocalMigrationSummary {
  segmentsCount: number;
  compositeDevicesCount: number;
  auxNodesCount: number;
  automationsCount: number;
  macrosCount: number;
  voiceCommandsCount: number;
  hasNetworkConfig: boolean;
}

function asArrayLength(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

/** Counts meaningful hardware/automation entries in a candidate local EspConfig snapshot. */
export function summarizeLocalMigrationConfig(config: EspConfig): LocalMigrationSummary {
  const segmentsCount = Array.isArray(config.segments)
    ? config.segments.filter((segment) => segment && segment.type !== "placeholder").length
    : 0;
  const compositeDevicesCount = asArrayLength(config.compositeDevices);
  const auxNodesCount = asArrayLength(config.auxNodes);
  const automationsCount = asArrayLength(config.automations);
  const macrosCount = asArrayLength(config.macros);
  const voiceCommandsCount = asArrayLength(config.voiceCommands);
  const hasWifiNetworks = Boolean(
    config.wifi?.networks && Array.isArray(config.wifi.networks) && config.wifi.networks.length > 0,
  );
  const hasWifiAp = Boolean(config.wifi?.access_point?.ssid?.trim());
  const hasMqtt = Boolean(config.mqtt?.broker_ws_url?.trim() || config.mqtt?.broker_host?.trim());

  return {
    segmentsCount,
    compositeDevicesCount,
    auxNodesCount,
    automationsCount,
    macrosCount,
    voiceCommandsCount,
    hasNetworkConfig: hasWifiNetworks || hasWifiAp || hasMqtt,
  };
}

/** Returns true only when the snapshot contains real user-configured data worth staging. */
export function hasMeaningfulLocalConfig(config: EspConfig | null | undefined): boolean {
  if (!config) return false;

  const summary = summarizeLocalMigrationConfig(config);

  return (
    summary.segmentsCount > 0 ||
    summary.compositeDevicesCount > 0 ||
    summary.auxNodesCount > 0 ||
    summary.automationsCount > 0 ||
    summary.macrosCount > 0 ||
    summary.voiceCommandsCount > 0 ||
    summary.hasNetworkConfig
  );
}

/** Parses a raw serialized staging payload from KV storage and validates its envelope. */
export function parsePendingLocalMigrationConfig(
  rawText: string | null | undefined,
): PendingLocalMigrationConfig | null {
  if (!rawText) return null;

  try {
    const parsed: unknown = JSON.parse(rawText);

    if (
      !isJsonObject(parsed) ||
      parsed.version !== LOCAL_MIGRATION_SCHEMA_VERSION ||
      !isJsonNumber(parsed.stagedAt) ||
      !Number.isFinite(parsed.stagedAt) ||
      !isJsonString(parsed.sourceWorkspaceName) ||
      !isJsonObject(parsed.config)
    ) {
      return null;
    }

    // SAFETY: parsed.config is verified as a JSON object and passed through meaningfulness check below.
    const config = parsed.config as unknown as EspConfig;

    if (!Array.isArray(config.segments) || !Array.isArray(config.automations)) {
      return null;
    }

    if (!hasMeaningfulLocalConfig(config)) {
      return null;
    }

    return {
      version: LOCAL_MIGRATION_SCHEMA_VERSION,
      stagedAt: parsed.stagedAt,
      sourceWorkspaceName: parsed.sourceWorkspaceName.trim() || "خانه هوشمند",
      config,
    };
  } catch {
    return null;
  }
}

/**
 * Stages a non-empty local EspConfig into the dedicated migration key before switching accounts.
 * Returns true if a snapshot was persisted; skips empty configs cleanly.
 */
export async function stagePendingLocalMigrationConfig(
  config: EspConfig,
  sourceWorkspaceName: string,
): Promise<boolean> {
  if (typeof window === "undefined" || !hasMeaningfulLocalConfig(config)) {
    return false;
  }

  const envelope: PendingLocalMigrationConfig = {
    version: LOCAL_MIGRATION_SCHEMA_VERSION,
    stagedAt: Date.now(),
    sourceWorkspaceName: sourceWorkspaceName.trim() || "خانه هوشمند",
    config,
  };

  try {
    return await writeKvSync(STORAGE_KEYS.PENDING_LOCAL_MIGRATION_CONFIG, JSON.stringify(envelope));
  } catch {
    return false;
  }
}

export function readPendingLocalMigrationConfig(): PendingLocalMigrationConfig | null {
  if (typeof window === "undefined") return null;

  try {
    return parsePendingLocalMigrationConfig(
      readKvSync(STORAGE_KEYS.PENDING_LOCAL_MIGRATION_CONFIG),
    );
  } catch {
    return null;
  }
}

export async function clearPendingLocalMigrationConfig(): Promise<void> {
  if (typeof window === "undefined") return;

  try {
    await removeKv(STORAGE_KEYS.PENDING_LOCAL_MIGRATION_CONFIG);
  } catch {
    // Ignore storage removal errors in restricted WebViews.
  }
}

/** Builds a downloadable JSON backup payload for a staged local configuration. */
export function serializePendingMigrationBackup(pending: PendingLocalMigrationConfig): string {
  return JSON.stringify(
    {
      format: "home-control-local-migration-backup",
      version: LOCAL_MIGRATION_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      stagedAt: pending.stagedAt,
      sourceWorkspaceName: pending.sourceWorkspaceName,
      espConfig: pending.config,
    },
    null,
    2,
  );
}
