import { scheduleIdleStorageWrite, yieldToMain } from "@/lib/asyncScheduler";
import { FEATURE_FLAGS } from "@/lib/featureFlags";
import type { IoTStoreState } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  type AckResult,
  getCloudflareWorkerUrl,
  isCloudflareEnabled,
  saveConfigToCloudflare,
} from "@/features/iot/services/cloudflareService";
import {
  CANONICAL_CONFIG_VERSION,
  createDefaultDeviceInfo,
} from "@/features/iot/services/config/defaults";
import { AUX_CHIP_CODE_MAP } from "@/features/iot/services/config/types";
import { DEFAULT_DASHBOARD_FONT } from "@/lib/fonts";
import type { EspConfig } from "@/features/iot/services/esp32Config";
import { isAnalogInputType } from "@/features/iot/utils/analogInput";
import { isAnalogOutputType } from "@/features/iot/utils/analogOutput";
import {
  AUX_NODE_NAME_MAX_BYTES,
  isVirtualSegment,
  truncateUtf8String,
} from "@/features/iot/utils/auxNodeUtils";

export type EspConfigBuildSource = Pick<
  IoTStoreState,
  | "segments"
  | "automations"
  | "macros"
  | "voiceCommands"
  | "wifiNetworks"
  | "wifiNetworksConfigured"
  | "wifiApConfig"
  | "mqttConfig"
> & {
  auxNodes?: IoTStoreState["auxNodes"];
};

export function buildEspConfig(params: EspConfigBuildSource): EspConfig {
  const apConfig = params.wifiApConfig;
  const apIsCleared = apConfig && !apConfig.ssid.trim() && !apConfig.password;

  const apIsValid =
    apConfig &&
    apConfig.ssid.trim().length > 0 &&
    apConfig.ssid.length <= 32 &&
    apConfig.password.length >= 8 &&
    apConfig.password.length <= 63;

  const accessPoint = apIsCleared || apIsValid ? apConfig : undefined;

  return {
    version: CANONICAL_CONFIG_VERSION,
    device: createDefaultDeviceInfo(),
    // Legacy schema placeholders only. Personal appearance/layout is stored in
    // this browser and is deliberately excluded from shared Cloudflare config.
    preferences: {
      theme_mode: "dark",
      accent_color_3: "#E5E7EB",
      accent_color_4: "#3B82F6",
      font_family: DEFAULT_DASHBOARD_FONT,
      animations_enabled: true,
      animations_fps: 60,
      header_animation: "fade",
      header_title: "Home-Control",
      manual_save_mode: false,
      dark_blackness: 70,
      light_whiteness: 70,
    },
    layout: {
      groups_order: [],
      groups_cols: 1,
      group_configs: {},
    },
    segments: params.segments,
    automations: params.automations,
    macros: params.macros,
    voiceCommands: params.voiceCommands,
    auxNodes: params.auxNodes ?? [],
    wifi:
      params.wifiNetworksConfigured || accessPoint
        ? {
            networks: params.wifiNetworksConfigured ? params.wifiNetworks : undefined,
            access_point: accessPoint || undefined,
          }
        : undefined,
    mqtt: params.mqttConfig || undefined,
    worker_url: getCloudflareWorkerUrl(),
  };
}

/**
 * Serializes Auxiliary ESP nodes and active segments into the firmware's canonical
 * `ESP_CFG_V2` text snapshot format. Auxiliary node (`E ...`) records always precede
 * segment (`C n=...` / `S ...`) records so the central ESP32 registers peers first.
 */
export function buildEspCfgV2Text(config: Pick<EspConfig, "segments" | "auxNodes">): string {
  const auxNodes = Array.isArray(config.auxNodes) ? config.auxNodes : [];

  const activeSegments = (config.segments || []).filter(
    (segment) => segment.type !== "placeholder" && String(segment.pin ?? "").trim() !== "",
  );

  const lines: string[] = ["ESP_CFG_V2"];

  lines.push(`E n=${auxNodes.length}`);

  for (const node of auxNodes) {
    const chipCode = AUX_CHIP_CODE_MAP[node.chipType] ?? 0;

    const safeName = truncateUtf8String(
      (node.name || `Node_${node.nodeId}`).trim().replaceAll(/\s+/g, "_"),
      AUX_NODE_NAME_MAX_BYTES,
    );

    lines.push(
      `E id=${node.nodeId} mac=${node.mac} cap=${node.pinCapacity} chip=${chipCode} name=${safeName || `Node_${node.nodeId}`}`,
    );
  }

  lines.push(`C n=${activeSegments.length}`);

  for (const seg of activeSegments) {
    const stateVal = seg.state ? 1 : 0;
    const parts = ["S", `id=${seg.id}`, `type=${seg.type}`, `pin=${seg.pin}`, `state=${stateVal}`];

    if (isAnalogOutputType(seg.type)) {
      if (seg.pwmResolution !== undefined) parts.push(`res=${seg.pwmResolution}`);

      if (seg.pwmFrequency !== undefined) parts.push(`freq=${seg.pwmFrequency}`);

      if (seg.analogValue !== undefined) parts.push(`val=${seg.analogValue}`);
    } else if (isAnalogInputType(seg.type)) {
      if (seg.adcResolution !== undefined) parts.push(`res=${seg.adcResolution}`);

      if (seg.adcSampleIntervalMs !== undefined) parts.push(`int=${seg.adcSampleIntervalMs}`);

      if (seg.adcDeltaThreshold !== undefined) parts.push(`delta=${seg.adcDeltaThreshold}`);

      if (seg.adcHighThreshold !== undefined) parts.push(`hi=${seg.adcHighThreshold}`);

      if (seg.adcLowThreshold !== undefined) parts.push(`lo=${seg.adcLowThreshold}`);
    }

    if (isVirtualSegment(seg) && seg.nodeId !== undefined && seg.remotePin !== undefined) {
      parts.push("virt=1", `node=${seg.nodeId}`, `rpin=${seg.remotePin}`);
    }

    lines.push(parts.join(" "));
  }

  return lines.join("\n");
}

export interface PersistStoreConfigOptions {
  overrides?: Partial<EspConfigBuildSource>;
  successToast?: string;
  errorToast?: string;
  saveFn?: (config: EspConfig) => Promise<AckResult>;
  isEnabledFn?: () => boolean;
}

let persistGeneration = 0;
let configSaveQueue: Promise<void> = Promise.resolve();

/**
 * Serialized, monotonic configuration persistence operation (DDIA lost-update guard):
 * Builds the canonical EspConfig from the freshest store snapshot at execution time,
 * serializes overlapping HTTP writes so out-of-order responses never overwrite newer KV state,
 * and only clears `unsavedChangesCount` when no newer save request superseded the write.
 */
export async function persistStoreConfigToCloudflare(
  options?: PersistStoreConfigOptions,
): Promise<{ result: AckResult; signature: string }> {
  const myGeneration = ++persistGeneration;
  const checkEnabled = options?.isEnabledFn ?? isCloudflareEnabled;
  const executeSave = options?.saveFn ?? saveConfigToCloudflare;

  const runPersist = async (): Promise<{ result: AckResult; signature: string }> => {
    const latestState = useIoTStore.getState();

    const snapshotToSave = buildEspConfig({
      ...latestState,
      ...options?.overrides,
    });

    await yieldToMain();
    const signature = JSON.stringify(snapshotToSave);

    if (!checkEnabled()) {
      return {
        result: { success: false, message: "اتصال کلودفلر غیرفعال است." },
        signature,
      };
    }

    const result = await executeSave(snapshotToSave);

    if (result.success) {
      if (myGeneration === persistGeneration) {
        useIoTStore.getState().resetUnsavedChanges();

        if (FEATURE_FLAGS.configLocalCache && globalThis.window !== undefined) {
          scheduleIdleStorageWrite("cached_esp_config", () => signature);
        }
      }

      useIoTStore.getState().showToast(options?.successToast || result.message, "success");
    } else if (myGeneration === persistGeneration) {
      useIoTStore.getState().showToast(options?.errorToast || result.message, "error");
    }

    return { result, signature };
  };

  const queuedPromise = configSaveQueue.then(runPersist, runPersist);
  configSaveQueue = queuedPromise.then(
    () => undefined,
    () => undefined,
  );

  return queuedPromise;
}
