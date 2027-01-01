import type { IoTStoreState } from "@/features/iot/hooks/store/types";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  type AckResult,
  getCloudflareWorkerUrl,
  isCloudflareEnabled,
  saveConfigToCloudflare,
} from "@/features/iot/services/cloudflare";
import {
  CANONICAL_CONFIG_VERSION,
  createDefaultDeviceInfo,
} from "@/features/iot/services/config/defaults";
import type { EspConfig } from "@/features/iot/services/config/types";
import { AUX_CHIP_CODE_MAP } from "@/features/iot/services/config/types";
import { isAnalogInputType } from "@/features/iot/utils/analogInput";
import { getAnalogMaxDuty, isAnalogOutputType } from "@/features/iot/utils/analogOutput";
import {
  AUX_NODE_NAME_MAX_BYTES,
  isVirtualSegment,
  truncateUtf8String,
} from "@/features/iot/utils/auxNodeUtils";
import { outputDuty, outputState } from "@/features/iot/utils/outputPolarity";
import {
  cancelIdleStorageWrite,
  scheduleIdleStorageWrite,
  yieldToMain,
} from "@/lib/asyncScheduler";
import {
  canBridgeUserEditHardwareConfig,
  getActiveAuthBackend,
  getActiveAuthUserSnapshot,
  reportAuthAuditEvent,
} from "@/lib/authSessionBridge";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { FEATURE_FLAGS } from "@/lib/featureFlags";
import { DEFAULT_DASHBOARD_FONT } from "@/lib/fonts";
import { isJsonString } from "@/lib/json";
import { writeKvSync } from "@/lib/localDb/indexedKv";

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
  hwModules?: IoTStoreState["hwModules"];
  compositeDevices?: IoTStoreState["compositeDevices"];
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
    hwModules: params.hwModules ?? [],
    compositeDevices: params.compositeDevices ?? [],
    ...(params.wifiNetworksConfigured || accessPoint
      ? {
          wifi: {
            ...(params.wifiNetworksConfigured ? { networks: params.wifiNetworks } : {}),
            ...(accessPoint ? { access_point: accessPoint } : {}),
          },
        }
      : {}),
    ...(params.mqttConfig ? { mqtt: params.mqttConfig } : {}),
    worker_url: getCloudflareWorkerUrl(),
  };
}

/**
 * Serializes Auxiliary ESP nodes and active segments into the firmware's canonical
 * `ESP_CFG_V2` text snapshot format. Auxiliary node (`E ...`) records always precede
 * segment (`C n=...` / `S ...`) records so the central ESP32 registers peers first.
 */
const WHITESPACE_RUN_RE = /\s+/g;

export function buildEspCfgV2Text(
  config: Pick<EspConfig, "segments" | "auxNodes" | "hwModules">,
): string {
  const auxNodes = Array.isArray(config.auxNodes) ? config.auxNodes : [];
  const hwModules = Array.isArray(config.hwModules) ? config.hwModules : [];
  const rawSegments = config.segments;
  const rawSegLen = rawSegments ? rawSegments.length : 0;

  let out = `ESP_CFG_V2\nE n=${auxNodes.length}`;

  for (let i = 0; i < auxNodes.length; i++) {
    const node = auxNodes[i];
    if (!node) continue;
    const chipCode = AUX_CHIP_CODE_MAP[node.chipType] ?? 0;
    const rawName = node.name ? node.name.trim() : "";

    const replacedName = rawName
      ? rawName.indexOf(" ") === -1 && rawName.indexOf("\t") === -1 && rawName.indexOf("\n") === -1
        ? rawName
        : rawName.replaceAll(WHITESPACE_RUN_RE, "_")
      : `Node_${node.nodeId}`;

    const safeName = truncateUtf8String(replacedName, AUX_NODE_NAME_MAX_BYTES);

    out += `\nE id=${node.nodeId} mac=${node.mac} cap=${node.pinCapacity} chip=${chipCode} name=${safeName || `Node_${node.nodeId}`}`;
  }

  out += `\nH n=${hwModules.length}`;

  for (let i = 0; i < hwModules.length; i++) {
    const mod = hwModules[i];

    if (!mod || mod.kind !== "shift_register_74hc595") continue;
    out += `\nH id=${mod.moduleId} kind=595 ch=${mod.channelCount} p=${mod.pins.data},${mod.pins.clock},${mod.pins.latch}`;
  }

  let activeCount = 0;
  let segBlock = "";

  for (let i = 0; i < rawSegLen; i++) {
    const seg = rawSegments?.[i];

    if (!seg || seg.type === "placeholder") continue;

    const pin = seg.pin;

    if (pin === undefined || pin === null) continue;

    if (isJsonString(pin)) {
      if (pin.length === 0 || (pin.charCodeAt(0) <= 32 && pin.trim().length === 0)) continue;
    } else if (String(pin).trim().length === 0) {
      continue;
    }

    activeCount += 1;
    const duty =
      isAnalogOutputType(seg.type) && seg.invertOutput === true
        ? outputDuty(seg, seg.analogValue ?? (seg.state ? getAnalogMaxDuty(seg.pwmResolution) : 0))
        : seg.analogValue;
    const state =
      isAnalogOutputType(seg.type) && seg.invertOutput === true && duty !== undefined
        ? duty > 0
        : outputState(seg, Boolean(seg.state));
    let line = `\nS id=${seg.id} type=${seg.type} pin=${pin} state=${state ? 1 : 0}`;

    if (isAnalogOutputType(seg.type)) {
      if (seg.pwmResolution !== undefined) line += ` res=${seg.pwmResolution}`;

      if (seg.pwmFrequency !== undefined) line += ` freq=${seg.pwmFrequency}`;

      if (duty !== undefined) line += ` val=${duty}`;
    } else if (isAnalogInputType(seg.type)) {
      if (seg.adcResolution !== undefined) line += ` res=${seg.adcResolution}`;

      if (seg.adcSampleIntervalMs !== undefined) line += ` int=${seg.adcSampleIntervalMs}`;

      if (seg.adcDeltaThreshold !== undefined) line += ` delta=${seg.adcDeltaThreshold}`;

      if (seg.adcHighThreshold !== undefined) line += ` hi=${seg.adcHighThreshold}`;

      if (seg.adcLowThreshold !== undefined) line += ` lo=${seg.adcLowThreshold}`;
    }

    if (seg.moduleId !== undefined && seg.moduleId >= 1 && seg.moduleChannel !== undefined) {
      line += ` mod=${seg.moduleId} ch=${seg.moduleChannel}`;
    } else if (isVirtualSegment(seg) && seg.nodeId !== undefined && seg.remotePin !== undefined) {
      line += ` virt=1 node=${seg.nodeId} rpin=${seg.remotePin}`;
    }

    segBlock += line;
  }

  return `${out}\nC n=${activeCount}${segBlock}`;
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
 * Synchronously updates the local IndexedDB/OPFS config cache mirror with the current
 * store snapshot so locally committed rule/config edits survive immediate tab switches
 * or reloads even when manual-save mode or offline state defers Cloudflare sync.
 */
export function persistLocalEspConfigSnapshot(): Promise<boolean> {
  if (!FEATURE_FLAGS.configLocalCache || globalThis.window === undefined) {
    return Promise.resolve(false);
  }

  const bridgeUser = getActiveAuthUserSnapshot();

  if (!bridgeUser || !canBridgeUserEditHardwareConfig(bridgeUser)) {
    return Promise.resolve(false);
  }

  const authBackend = getActiveAuthBackend();

  if (authBackend === null) {
    return Promise.resolve(false);
  }

  const signature = JSON.stringify(buildEspConfig(useIoTStore.getState()));
  cancelIdleStorageWrite(STORAGE_KEYS.CACHED_ESP_CONFIG);

  try {
    return writeKvSync(STORAGE_KEYS.CACHED_ESP_CONFIG, signature).catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
}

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
    const bridgeUser = getActiveAuthUserSnapshot();

    if (!bridgeUser || !canBridgeUserEditHardwareConfig(bridgeUser)) {
      const deniedMsg = bridgeUser
        ? "مجوز تغییر پیکربندی سخت‌افزار را نداری."
        : "برای ذخیره پیکربندی، ابتدا وارد حساب شو.";
      reportAuthAuditEvent({
        action: "access.denied",
        target: "config:write",
        allowed: false,
        detail: bridgeUser
          ? "تلاش برای ذخیره پیکربندی سخت‌افزار بدون مجوز"
          : "تلاش برای ذخیره پیکربندی بدون نشست احراز هویت فعال",
      });
      latestState.showToast(deniedMsg, "error");

      return {
        result: { success: false, message: deniedMsg },
        signature,
      };
    }

    const authBackend = getActiveAuthBackend();

    if (authBackend !== "cloudflare" || !checkEnabled()) {
      if (authBackend === null || globalThis.window === undefined) {
        return {
          result: { success: false, message: "برای ذخیره پیکربندی، ابتدا وارد حساب شو." },
          signature,
        };
      }

      cancelIdleStorageWrite(STORAGE_KEYS.CACHED_ESP_CONFIG);

      let persisted = false;

      try {
        persisted = await writeKvSync(STORAGE_KEYS.CACHED_ESP_CONFIG, signature);
      } catch {
        persisted = false;
      }

      const localResult: AckResult = persisted
        ? {
            success: true,
            message: "تنظیمات فقط روی همین دستگاه ذخیره شد؛ با Cloudflare همگام نشده است.",
          }
        : { success: false, message: "ذخیره تنظیمات محلی در حافظه دستگاه ناموفق بود." };

      if (myGeneration === persistGeneration) {
        if (persisted) useIoTStore.getState().resetUnsavedChanges();
        useIoTStore.getState().showToast(localResult.message, persisted ? "success" : "error");
      }

      return { result: localResult, signature };
    }

    if (FEATURE_FLAGS.configLocalCache && globalThis.window !== undefined) {
      cancelIdleStorageWrite(STORAGE_KEYS.CACHED_ESP_CONFIG);

      try {
        void writeKvSync(STORAGE_KEYS.CACHED_ESP_CONFIG, signature);
      } catch {
        // Ignore local cache write errors while continuing remote Cloudflare save.
      }
    }

    const result = await executeSave(snapshotToSave);

    if (result.success) {
      if (myGeneration === persistGeneration) {
        useIoTStore.getState().resetUnsavedChanges();

        if (FEATURE_FLAGS.configLocalCache && globalThis.window !== undefined) {
          scheduleIdleStorageWrite(STORAGE_KEYS.CACHED_ESP_CONFIG, () => signature);
        }

        useIoTStore.getState().showToast(options?.successToast || result.message, "success");
      }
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
