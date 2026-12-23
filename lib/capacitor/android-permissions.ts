import { registerPlugin } from "@capacitor/core";
import { isAndroidNativePlatform } from "./runtime";

export type AndroidPermissionAlias = "notifications" | "microphone";

export type AndroidPermissionStatus = "granted" | "prompt" | "denied" | "unsupported";

export interface AndroidDeviceInfo {
  androidApiLevel: number;
  androidVersion: string;
  manufacturer: string;
  model: string;
  packageName?: string;
  installerPackageName?: string;
  is64BitRuntime?: boolean;
  processAbi?: string;
  webViewPackageName?: string;
  webViewVersion?: string;
  supportedAbis: string[];
  totalMemoryBytes: number;
  availableMemoryBytes: number;
  lowMemory: boolean;
  lowRamDevice: boolean;
}

export type AndroidSpeechEngineStatus = "unloaded" | "loading" | "ready";

export type AndroidSpeechEngine = "vosk" | "sherpa";

export interface AndroidSherpaModelsState {
  activeEngine: AndroidSpeechEngine;
  /** Absent on Stage 2A APKs, where Sherpa selection only saved a preference. */
  supportsRecognition?: boolean;
  models: Array<{
    id: string;
    name: string;
    kind: "nemo_transducer" | "nemo_ctc";
    sizeBytes: number;
    active: boolean;
  }>;
}

export function hasAndroidLocalSpeechModel(
  hasVosk: boolean,
  sherpa: AndroidSherpaModelsState | null,
): boolean {
  return (
    hasVosk ||
    Boolean(
      sherpa?.supportsRecognition &&
        sherpa.activeEngine === "sherpa" &&
        sherpa.models.some((model) => model.active),
    )
  );
}

/** Older recognition-capable APKs select the model without switching the engine.
 * Only repair that split after an explicit activation, never on read or cancellation. */
export function needsSherpaEngineSwitch(
  state: AndroidSherpaModelsState,
  hasActiveVosk: boolean,
): boolean {
  return (
    !hasActiveVosk &&
    state.supportsRecognition === true &&
    state.activeEngine === "vosk" &&
    state.models.some((model) => model.active)
  );
}

type SherpaImportResult = AndroidSherpaModelsState | { cancelled: true };

export interface AndroidSileroVadState {
  /** Older APKs do not report verified model versions. */
  version?: string;
  recommendedVersion?: string;
  installed: boolean;
  source: "user" | "asset" | "none";
  sizeBytes: number;
}

export interface AndroidSpeechModel {
  id: string;
  name: string;
  language: string;
  sizeBytes: number;
  installedAt: number;
}

export interface AndroidSpeechModelStateEvent {
  status: AndroidSpeechEngineStatus;
  activeModelId: string;
  loadDurationMs: number;
}

export interface AndroidSpeechModelsState {
  models: AndroidSpeechModel[];
  activeModelId: string;
  engineStatus?: AndroidSpeechEngineStatus;
  loadDurationMs?: number;
}

export interface AndroidSpeechModelImportResult {
  cancelled: boolean;
  id?: string;
  name?: string;
  language?: string;
  sizeBytes?: number;
  installedAt?: number;
}

export interface AndroidLocalNetworkInfo {
  isWifi: boolean;
  hasInternet: boolean;
  ipv4: string;
  prefixLength: number;
  gateway: string;
}

export interface AndroidDiscoveredEspHost {
  host: string;
  port: number;
  serviceName: string;
}

export type AndroidAlwaysOnVoiceSensitivity = "quiet" | "balanced" | "noisy";

export type AndroidAlwaysOnVoiceStatus =
  "stopped" | "starting" | "listening" | "paused" | "battery_paused" | "error";

export interface AndroidAlwaysOnVoiceConfig {
  continueWhenAppClosed?: boolean;
  nativePlan?: {
    host: string;
    expiresAt: number;
    routes: Array<{
      phrase: string;
      actions: Array<{ pin: string; state: boolean; timer?: number }>;
    }>;
  };
  automatic?: boolean;
  grammarBiasEnabled?: boolean;
  grammarPhrases?: string[];
  sensitivity?: AndroidAlwaysOnVoiceSensitivity;
  wakeWordLabel?: string;
  lowBatteryGuardEnabled?: boolean;
  conversationGuardEnabled?: boolean;
}

export interface AndroidAlwaysOnVoiceState {
  userStopped?: boolean;
  supportsClosedCommands?: boolean;
  running: boolean;
  status: AndroidAlwaysOnVoiceStatus;
  hasActiveModel: boolean;
  batteryOptimizationIgnored: boolean;
  manufacturer?: string;
  oemOptimizationRecommended?: boolean;
}

export interface AndroidAlwaysOnTranscriptEvent {
  transcript: string;
  alternatives?: string[];
  timestamp: number;
}

export interface AndroidAlwaysOnStateEvent {
  userStopped?: boolean;
  running: boolean;
  status: AndroidAlwaysOnVoiceStatus;
  error?: string;
}

interface AndroidRuntimePermissionsPlugin {
  getDeviceInfo(): Promise<AndroidDeviceInfo>;
  getLocalNetworkInfo(): Promise<AndroidLocalNetworkInfo>;
  discoverLocalEspHosts(options?: {
    timeoutMs?: number;
  }): Promise<{ hosts: AndroidDiscoveredEspHost[] }>;
  addListener(
    eventName: "networkChanged",
    listenerFunc: (info: AndroidLocalNetworkInfo) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  checkPermissions(): Promise<Record<AndroidPermissionAlias, string>>;
  requestPermission(options: { alias: AndroidPermissionAlias }): Promise<{ status: string }>;
  isIgnoringBatteryOptimizations(): Promise<{ ignored: boolean }>;
  requestBatteryOptimizationExemption(): Promise<{ opened: boolean; ignored: boolean }>;
  openOemBackgroundSettings(): Promise<{ opened: boolean }>;
  showNotification(options: { title: string; body: string }): Promise<void>;
  openExternalUrl(options: { url: string }): Promise<void>;
  openAppSettings(): Promise<{ opened: boolean }>;
}

export const AndroidRuntimePermissions = registerPlugin<AndroidRuntimePermissionsPlugin>(
  "AndroidRuntimePermissions",
);

export function isAndroidNativeRuntime(): boolean {
  return isAndroidNativePlatform();
}

function normalizePermissionStatus(status?: string): AndroidPermissionStatus {
  const normalized = status?.toLowerCase();

  if (normalized === "granted") return "granted";

  if (normalized === "denied") return "denied";

  if (normalized === "prompt" || normalized === "prompt_with_rationale") return "prompt";

  return "unsupported";
}

const UNSUPPORTED_PERMISSION_STATUSES: Record<AndroidPermissionAlias, AndroidPermissionStatus> = {
  notifications: "unsupported",
  microphone: "unsupported",
};

export async function checkAndroidPermissions(): Promise<
  Record<AndroidPermissionAlias, AndroidPermissionStatus>
> {
  if (!isAndroidNativeRuntime()) return UNSUPPORTED_PERMISSION_STATUSES;

  try {
    const statuses = await AndroidRuntimePermissions.checkPermissions();

    return {
      notifications: normalizePermissionStatus(statuses.notifications),
      microphone: normalizePermissionStatus(statuses.microphone),
    };
  } catch {
    return UNSUPPORTED_PERMISSION_STATUSES;
  }
}

export async function requestAndroidPermission(
  alias: AndroidPermissionAlias,
): Promise<AndroidPermissionStatus> {
  if (!isAndroidNativeRuntime()) return "unsupported";

  try {
    const result = await AndroidRuntimePermissions.requestPermission({ alias });

    return normalizePermissionStatus(result.status);
  } catch {
    return "unsupported";
  }
}

export async function showAndroidNotification(title: string, body: string): Promise<void> {
  if (!isAndroidNativeRuntime()) return;

  await AndroidRuntimePermissions.showNotification({ title, body });
}

export async function openAndroidAppSettings(): Promise<boolean> {
  if (!isAndroidNativeRuntime()) return false;

  try {
    const result = await AndroidRuntimePermissions.openAppSettings();

    return result.opened;
  } catch {
    return false;
  }
}

// Legacy Android voice (Vosk, Sherpa, Silero, always-on) was removed natively in Phase 8A.
// These exports keep their signatures for the Web/iOS UIs (removed in Phase 8B) but never call the native bridge.
// Reads return disabled defaults; mutations throw "legacy_voice_removed".

export async function getAndroidSherpaModelsState(): Promise<AndroidSherpaModelsState> {
  return { activeEngine: "vosk", models: [], supportsRecognition: false };
}

export async function pickAndroidSherpaModel(
  _options: { activate?: boolean } = {},
): Promise<SherpaImportResult> {
  return { cancelled: true };
}

export async function pickAndroidSherpaModelFolder(
  _options: { activate?: boolean } = {},
): Promise<SherpaImportResult> {
  return { cancelled: true };
}

export async function setAndroidActiveSherpaModel(
  _modelId: string,
): Promise<AndroidSherpaModelsState> {
  throw new Error("legacy_voice_removed");
}

export async function deleteAndroidSherpaModel(
  _modelId: string,
): Promise<AndroidSherpaModelsState> {
  throw new Error("legacy_voice_removed");
}

export async function setAndroidSpeechEngine(
  _engine: AndroidSpeechEngine,
): Promise<AndroidSherpaModelsState> {
  throw new Error("legacy_voice_removed");
}

export async function getAndroidSileroVadState(): Promise<AndroidSileroVadState> {
  return { installed: false, source: "none", sizeBytes: 0 };
}

export async function pickAndroidSileroVadModel(): Promise<AndroidSileroVadState | null> {
  return null;
}

export async function deleteAndroidSileroVadModel(): Promise<AndroidSileroVadState> {
  return { installed: false, source: "none", sizeBytes: 0 };
}

export async function getAndroidSpeechModels(): Promise<AndroidSpeechModelsState> {
  return { models: [], activeModelId: "" };
}

export async function pickAndroidSpeechModel(_options?: {
  activate?: boolean;
}): Promise<AndroidSpeechModelImportResult> {
  return { cancelled: true };
}

export async function pickAndroidSpeechModelFolder(_options?: {
  activate?: boolean;
}): Promise<AndroidSpeechModelImportResult> {
  return { cancelled: true };
}

export async function setAndroidActiveSpeechModel(_modelId: string | null): Promise<void> {
  throw new Error("legacy_voice_removed");
}

export async function warmupAndroidSpeechModel(_options?: {
  force?: boolean;
  useGrammarBias?: boolean;
  grammarPhrases?: string[];
}): Promise<AndroidSpeechModelStateEvent | null> {
  return null;
}

export async function deleteAndroidSpeechModel(
  _modelId: string,
): Promise<AndroidSpeechModelsState> {
  throw new Error("legacy_voice_removed");
}

const DEFAULT_ALWAYS_ON_STATE: AndroidAlwaysOnVoiceState = {
  running: false,
  status: "stopped",
  hasActiveModel: false,
  batteryOptimizationIgnored: true,
};

export async function getAndroidAlwaysOnVoiceState(): Promise<AndroidAlwaysOnVoiceState> {
  return DEFAULT_ALWAYS_ON_STATE;
}

export async function startAndroidAlwaysOnVoice(
  _options?: AndroidAlwaysOnVoiceConfig,
): Promise<{ started: boolean; running: boolean; status: AndroidAlwaysOnVoiceStatus }> {
  throw new Error("legacy_voice_removed");
}

export async function stopAndroidAlwaysOnVoice(): Promise<void> {}

export async function updateAndroidAlwaysOnVoiceConfig(
  _options: AndroidAlwaysOnVoiceConfig,
): Promise<void> {}

export async function requestAndroidBatteryOptimizationExemption(): Promise<{
  opened: boolean;
  ignored: boolean;
}> {
  if (!isAndroidNativeRuntime()) return { opened: false, ignored: true };

  return AndroidRuntimePermissions.requestBatteryOptimizationExemption();
}

export async function openAndroidOemBackgroundSettings(): Promise<boolean> {
  if (!isAndroidNativeRuntime()) return false;

  try {
    const result = await AndroidRuntimePermissions.openOemBackgroundSettings();

    return result.opened;
  } catch {
    return openAndroidAppSettings();
  }
}
