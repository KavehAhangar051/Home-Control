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
  | "stopped"
  | "starting"
  | "listening"
  | "paused"
  | "battery_paused"
  | "error";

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
  addListener(
    eventName: "speechRecognitionPartialResult" | "speechRecognitionResult",
    listenerFunc: (event: {
      transcript: string;
      alternatives?: string[];
      sessionId: number;
    }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: "speechRecognitionError",
    listenerFunc: (event: { code: number; error: string; sessionId: number }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: "speechModelStateChanged",
    listenerFunc: (event: AndroidSpeechModelStateEvent) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: "alwaysOnVoiceTranscript",
    listenerFunc: (event: AndroidAlwaysOnTranscriptEvent) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: "alwaysOnVoiceStateChanged",
    listenerFunc: (event: AndroidAlwaysOnStateEvent) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  checkPermissions(): Promise<Record<AndroidPermissionAlias, string>>;
  requestPermission(options: { alias: AndroidPermissionAlias }): Promise<{ status: string }>;
  isSpeechRecognitionAvailable(): Promise<{ available: boolean }>;
  getSherpaModelsState(): Promise<AndroidSherpaModelsState>;
  pickSherpaModel(options: { activate?: boolean }): Promise<SherpaImportResult>;
  pickSherpaModelFolder(options: { activate?: boolean }): Promise<SherpaImportResult>;
  setActiveSherpaModel(options: { modelId: string }): Promise<AndroidSherpaModelsState>;
  deleteSherpaModel(options: { modelId: string }): Promise<AndroidSherpaModelsState>;
  setSpeechEngine(options: { engine: AndroidSpeechEngine }): Promise<AndroidSherpaModelsState>;
  getSileroVadState(): Promise<AndroidSileroVadState>;
  pickSileroVadModel(): Promise<
    { cancelled: true } | (AndroidSileroVadState & { cancelled: false })
  >;
  deleteSileroVadModel(): Promise<AndroidSileroVadState>;
  getSpeechModels(): Promise<AndroidSpeechModelsState>;
  warmupSpeechModel(options?: {
    force?: boolean;
    useGrammarBias?: boolean;
    grammarPhrases?: string[];
  }): Promise<AndroidSpeechModelStateEvent>;
  pickSpeechModel(options?: { activate?: boolean }): Promise<AndroidSpeechModelImportResult>;
  pickSpeechModelFolder(options?: { activate?: boolean }): Promise<AndroidSpeechModelImportResult>;
  setActiveSpeechModel(options: { modelId: string }): Promise<{ activeModelId: string }>;
  deleteSpeechModel(options: { modelId: string }): Promise<AndroidSpeechModelsState>;
  startSpeechRecognition(options: {
    language: string;
    sessionId: number;
    contextualPhrases?: string[];
    grammarPhrases?: string[];
    useGrammarBias?: boolean;
  }): Promise<{ started: boolean; sessionId: number }>;
  stopSpeechRecognition(): Promise<{ transcript: string; alternatives?: string[] }>;
  cancelSpeechRecognition(): Promise<{ cancelled: boolean }>;
  startAlwaysOnVoice(
    options?: AndroidAlwaysOnVoiceConfig,
  ): Promise<{ started: boolean; running: boolean; status: AndroidAlwaysOnVoiceStatus }>;
  stopAlwaysOnVoice(): Promise<{ stopped: boolean; running: boolean }>;
  getAlwaysOnVoiceState(): Promise<AndroidAlwaysOnVoiceState>;
  updateAlwaysOnVoiceConfig(options: AndroidAlwaysOnVoiceConfig): Promise<{ updated: boolean }>;
  drainPendingAlwaysOnTranscripts(): Promise<{ events: AndroidAlwaysOnTranscriptEvent[] }>;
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

function requireAndroidSpeechRuntime() {
  if (!isAndroidNativeRuntime()) {
    throw new Error("مدیریت مدل گفتار فقط در اپ اندروید در دسترس است.");
  }
}

export async function getAndroidSherpaModelsState(): Promise<AndroidSherpaModelsState> {
  if (!isAndroidNativeRuntime()) return { activeEngine: "vosk", models: [] };

  return AndroidRuntimePermissions.getSherpaModelsState();
}

export async function pickAndroidSherpaModel(options: { activate?: boolean } = {}) {
  requireAndroidSpeechRuntime();
  const result = await AndroidRuntimePermissions.pickSherpaModel(options);

  return "cancelled" in result ? null : result;
}

export async function pickAndroidSherpaModelFolder(options: { activate?: boolean } = {}) {
  requireAndroidSpeechRuntime();
  const result = await AndroidRuntimePermissions.pickSherpaModelFolder(options);

  return "cancelled" in result ? null : result;
}

export async function setAndroidActiveSherpaModel(modelId: string) {
  requireAndroidSpeechRuntime();

  return AndroidRuntimePermissions.setActiveSherpaModel({ modelId });
}

export async function deleteAndroidSherpaModel(modelId: string) {
  requireAndroidSpeechRuntime();

  return AndroidRuntimePermissions.deleteSherpaModel({ modelId });
}

export async function setAndroidSpeechEngine(engine: AndroidSpeechEngine) {
  requireAndroidSpeechRuntime();

  return AndroidRuntimePermissions.setSpeechEngine({ engine });
}

export async function getAndroidSileroVadState(): Promise<AndroidSileroVadState> {
  if (!isAndroidNativeRuntime()) return { installed: false, source: "none", sizeBytes: 0 };

  return AndroidRuntimePermissions.getSileroVadState();
}

export async function pickAndroidSileroVadModel(): Promise<AndroidSileroVadState | null> {
  if (!isAndroidNativeRuntime()) return null;
  const result = await AndroidRuntimePermissions.pickSileroVadModel();

  return result.cancelled ? null : result;
}

export async function deleteAndroidSileroVadModel(): Promise<AndroidSileroVadState> {
  if (!isAndroidNativeRuntime()) return { installed: false, source: "none", sizeBytes: 0 };

  return AndroidRuntimePermissions.deleteSileroVadModel();
}

export async function getAndroidSpeechModels(): Promise<AndroidSpeechModelsState> {
  if (!isAndroidNativeRuntime()) return { models: [], activeModelId: "" };

  return AndroidRuntimePermissions.getSpeechModels();
}

export async function pickAndroidSpeechModel(options?: {
  activate?: boolean;
}): Promise<AndroidSpeechModelImportResult> {
  if (!isAndroidNativeRuntime()) {
    throw new Error("مدیریت مدل گفتار فقط در اپ اندروید در دسترس است.");
  }

  return AndroidRuntimePermissions.pickSpeechModel(options);
}

export async function pickAndroidSpeechModelFolder(options?: {
  activate?: boolean;
}): Promise<AndroidSpeechModelImportResult> {
  if (!isAndroidNativeRuntime()) {
    throw new Error("مدیریت مدل گفتار فقط در اپ اندروید در دسترس است.");
  }

  return AndroidRuntimePermissions.pickSpeechModelFolder(options);
}

export async function setAndroidActiveSpeechModel(modelId: string | null): Promise<void> {
  if (!isAndroidNativeRuntime()) return;
  await AndroidRuntimePermissions.setActiveSpeechModel({ modelId: modelId ?? "" });
}

export async function warmupAndroidSpeechModel(options?: {
  force?: boolean;
  useGrammarBias?: boolean;
  grammarPhrases?: string[];
}): Promise<AndroidSpeechModelStateEvent | null> {
  if (!isAndroidNativeRuntime()) return null;

  try {
    return await AndroidRuntimePermissions.warmupSpeechModel(options);
  } catch {
    return null;
  }
}

export async function deleteAndroidSpeechModel(modelId: string): Promise<AndroidSpeechModelsState> {
  if (!isAndroidNativeRuntime())
    throw new Error("مدیریت مدل گفتار فقط در اپ اندروید در دسترس است.");

  return AndroidRuntimePermissions.deleteSpeechModel({ modelId });
}

const DEFAULT_ALWAYS_ON_STATE: AndroidAlwaysOnVoiceState = {
  running: false,
  status: "stopped",
  hasActiveModel: false,
  batteryOptimizationIgnored: true,
};

export async function getAndroidAlwaysOnVoiceState(): Promise<AndroidAlwaysOnVoiceState> {
  if (!isAndroidNativeRuntime()) return DEFAULT_ALWAYS_ON_STATE;

  try {
    return await AndroidRuntimePermissions.getAlwaysOnVoiceState();
  } catch {
    return DEFAULT_ALWAYS_ON_STATE;
  }
}

export async function startAndroidAlwaysOnVoice(
  options?: AndroidAlwaysOnVoiceConfig,
): Promise<{ started: boolean; running: boolean; status: AndroidAlwaysOnVoiceStatus }> {
  if (!isAndroidNativeRuntime()) {
    throw new Error("گوش دادن همیشگی فقط در اپ اندروید در دسترس است.");
  }

  return AndroidRuntimePermissions.startAlwaysOnVoice(options);
}

export async function stopAndroidAlwaysOnVoice(): Promise<void> {
  if (!isAndroidNativeRuntime()) return;

  try {
    await AndroidRuntimePermissions.stopAlwaysOnVoice();
  } catch {
    // Ignore on older APK builds where AlwaysOnVoiceService is not yet installed.
  }
}

export async function updateAndroidAlwaysOnVoiceConfig(
  options: AndroidAlwaysOnVoiceConfig,
): Promise<void> {
  if (!isAndroidNativeRuntime()) return;

  try {
    await AndroidRuntimePermissions.updateAlwaysOnVoiceConfig(options);
  } catch {
    // Ignore gracefully on older native APK builds.
  }
}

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
