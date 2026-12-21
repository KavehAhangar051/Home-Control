import * as v from "valibot";

/**
 * Canonical local KV / `localStorage` key registry.
 * Centralizes persistence keys so features never guess or duplicate key strings.
 */
export const STORAGE_KEYS = {
  VOICE_COMMANDS: "home-control-voice-commands-v1",
  SEGMENT_RULES: "home-control-segment-rules-v1",
  BOARD_WORKFLOW_DRAFTS: "home-control-board-workflow-drafts-v1",
  AUTOMATION_CANVAS_SESSION: "home-control-automation-canvas-session-v1",
  EASY_SETUP_SESSION: "home-control-easy-setup-session-v1",
  EASY_SETUP_LAYOUT: "home-control-easy-setup-layout-v1",
  EASY_SETUP_FRAMES: "home-control-easy-setup-frames-v1",
  EASY_SETUP_CUSTOM_GROUPS: "home-control-easy-setup-custom-groups-v1",
  CANVAS_SEGMENT_SHAPES: "home-control-canvas-segment-shapes-v1",
  PREFERENCES: "home-control-preferences-v1",
  PREFERENCES_MIRROR: "home-control-preferences-sync-v1",
  AUTH_VAULT: "home-control-auth-vault-v1",
  REMOTE_AUTH_VAULT: "home-control-remote-auth-vault-v1",
  CACHED_ESP_CONFIG: "cached_esp_config",
  PENDING_LOCAL_MIGRATION_CONFIG: "home-control-pending-local-migration-config-v1",
  WORKFLOWS: "iot_workflows_studio_v1",
  MQTT_BROKER_URL: "mqtt_broker_url",
  MQTT_BASE_TOPIC: "mqtt_base_topic",
  MQTT_QOS: "mqtt_qos",
  CLOUDFLARE_WORKER_URL: "cloudflare_worker_url",
  DISPLAY_MODE: "workspace_display_mode",
  LOCAL_WS_HOST: "home-control:local-ws-host",
  MUSIC_CACHED_TRACK: "music_cached_track",
  DASHBOARD_FONT: "dashboard_font_family",
  PERMISSIONS_CONSENT: "hc_permissions_consent_v1",
  PERF_DIAGNOSTICS: "dashboard_perf_diagnostics",
  EMOJI_RECENT: "reui-emoji-picker-recent",
  EMOJI_SKIN_TONE: "reui-emoji-picker-skin-tone",
  MOTION_BOOT: "home-control:motion-boot",
} as const;

export const STORAGE_PREFIXES = {
  CANVAS: "iot_canvas_",
  SPATIAL: "iot_spatial_",
  TRELLIS_LEGACY: "trellis_",
  TRELLIS: "iot_trellis_",
} as const;

export type MqttQosLevel = 0 | 1 | 2;

export interface StoredMqttSettingsSnapshot {
  brokerUrl: string | null;
  baseTopic: string | null;
  qos: MqttQosLevel | null;
}

const storedCachedTrackSchema = v.object({
  source: v.pipe(v.string(), v.minLength(1)),
  track: v.object({
    url: v.pipe(v.string(), v.minLength(1)),
    title: v.string(),
    creator: v.string(),
    isLocal: v.optional(v.boolean(), false),
  }),
});

export interface StoredCachedTrackPayload {
  source: string;
  track: {
    url: string;
    title: string;
    creator: string;
    isLocal: boolean;
  };
}

/**
 * Parses a raw persisted MQTT QoS string (`"0"`, `"1"`, or `"2"`).
 * Rejects fractional, negative, out-of-range, and non-numeric values.
 */
export function parseStoredMqttQos(raw: string | null | undefined): MqttQosLevel | null {
  if (!raw) return null;

  const trimmed = raw.trim();

  if (trimmed === "0") return 0;

  if (trimmed === "1") return 1;

  if (trimmed === "2") return 2;

  return null;
}

/**
 * Reads and normalizes MQTT broker settings from a synchronous `Storage` adapter.
 * Trims empty strings to `null` and drops invalid QoS values so callers can safely fall back.
 */
export function readStoredMqttSettings(
  storage: Pick<Storage, "getItem"> | null | undefined,
): StoredMqttSettingsSnapshot {
  if (!storage) {
    return { brokerUrl: null, baseTopic: null, qos: null };
  }

  const rawBrokerUrl = storage.getItem(STORAGE_KEYS.MQTT_BROKER_URL)?.trim() ?? "";
  const rawBaseTopic = storage.getItem(STORAGE_KEYS.MQTT_BASE_TOPIC)?.trim() ?? "";
  const qos = parseStoredMqttQos(storage.getItem(STORAGE_KEYS.MQTT_QOS));

  return {
    brokerUrl: rawBrokerUrl.length > 0 ? rawBrokerUrl : null,
    baseTopic: rawBaseTopic.length > 0 ? rawBaseTopic : null,
    qos,
  };
}

/**
 * Validates and normalizes a remembered ESP32 local WebSocket host/IP before storage or probe.
 * Rejects empty strings, `0.0.0.0`, whitespace, schemes, and path/query separators.
 */
export function parseStoredLocalWsHost(raw: string | null | undefined): string | null {
  if (!raw) return null;

  const host = raw.trim();

  if (!host || host === "0.0.0.0") return null;

  if (/[\s/?#@:\\]/.test(host)) return null;

  return host;
}

/**
 * Parses and validates the persisted ambient music selection JSON.
 * Returns `null` for malformed JSON, legacy incomplete records, or local-only blob tracks.
 */
export function parseStoredCachedTrack(
  raw: string | null | undefined,
): StoredCachedTrackPayload | null {
  if (!raw) return null;

  try {
    const parsed = v.safeParse(storedCachedTrackSchema, JSON.parse(raw));

    if (!parsed.success) return null;

    return parsed.output;
  } catch {
    return null;
  }
}

/**
 * Parses the early-boot motion flag written to `localStorage` (`"0"` / `"1"`).
 */
export function parseMotionBootFlag(raw: string | null | undefined): boolean | null {
  if (raw === "0") return false;

  if (raw === "1") return true;

  return null;
}
