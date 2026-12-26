import type { EspConfig } from "@/features/iot";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { readKvSync, removeKv, writeKvSync } from "@/lib/localDb/indexedKv";

export interface PendingLocalMigrationConfig {
  version: 1;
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

function isPendingLocalMigrationConfig(value: unknown): value is PendingLocalMigrationConfig {
  if (!value || typeof value !== "object") return false;

  // SAFETY: The non-null object check above narrows the migration envelope; each consumed field is validated below.
  const candidate = value as Partial<PendingLocalMigrationConfig>;

  return (
    candidate.version === 1 &&
    typeof candidate.stagedAt === "number" &&
    Number.isFinite(candidate.stagedAt) &&
    typeof candidate.sourceWorkspaceName === "string" &&
    Boolean(candidate.config && typeof candidate.config === "object")
  );
}

export async function stagePendingLocalMigrationConfig(
  config: EspConfig,
  sourceWorkspaceName: string,
): Promise<PendingLocalMigrationConfig | null> {
  if (typeof window === "undefined") return null;

  const payload: PendingLocalMigrationConfig = {
    version: 1,
    stagedAt: Date.now(),
    sourceWorkspaceName: sourceWorkspaceName.trim() || "خانه هوشمند",
    config,
  };

  try {
    writeKvSync(STORAGE_KEYS.PENDING_LOCAL_MIGRATION_CONFIG, JSON.stringify(payload));

    return payload;
  } catch {
    return null;
  }
}

export function readPendingLocalMigrationConfig(): PendingLocalMigrationConfig | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = readKvSync(STORAGE_KEYS.PENDING_LOCAL_MIGRATION_CONFIG);

    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);

    return isPendingLocalMigrationConfig(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function clearPendingLocalMigrationConfig(): Promise<void> {
  if (typeof window === "undefined") return;

  await removeKv(STORAGE_KEYS.PENDING_LOCAL_MIGRATION_CONFIG).catch(() => undefined);
}

export function summarizeLocalMigrationConfig(config: EspConfig): LocalMigrationSummary {
  const segmentsCount = Array.isArray(config.segments) ? config.segments.length : 0;

  const compositeDevicesCount = Array.isArray(config.compositeDevices)
    ? config.compositeDevices.length
    : 0;

  const auxNodesCount = Array.isArray(config.auxNodes) ? config.auxNodes.length : 0;
  const automationsCount = Array.isArray(config.automations) ? config.automations.length : 0;
  const macrosCount = Array.isArray(config.macros) ? config.macros.length : 0;

  const voiceCommandsCount = Array.isArray(config.voiceCommands) ? config.voiceCommands.length : 0;

  const hasNetworkConfig = Boolean(
    config.mqtt?.broker_ws_url ||
      config.wifi?.access_point?.ssid ||
      (Array.isArray(config.wifi?.networks) && config.wifi.networks.length > 0),
  );

  return {
    segmentsCount,
    compositeDevicesCount,
    auxNodesCount,
    automationsCount,
    macrosCount,
    voiceCommandsCount,
    hasNetworkConfig,
  };
}

export function serializePendingMigrationBackup(pending: PendingLocalMigrationConfig): string {
  return JSON.stringify(pending, null, 2);
}
