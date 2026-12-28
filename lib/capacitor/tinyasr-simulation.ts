import { registerPlugin } from "@capacitor/core";
import { isAndroidNativePlatform } from "./runtime";

export interface ModelStatusInfo {
  installed: boolean;
  sizeBytes: number;
  sha256: string;
}

export interface WakeDetectedEvent {
  wakeEventId: number;
  timestampNs: number;
}

export interface WakeWordStatus {
  enabled: boolean;
  phrase: string;
  sensitivity: number;
  activeMode: "DISABLED" | "DEDICATED_KWS" | "CUSTOM_PHRASE_VAD_GATED_ASR" | string;
  higherStandbyPowerExpected: boolean;
}

export type ComputePresetName = "AUTO" | "FASTEST" | "BALANCED" | "LOW_POWER";

export interface ComputeProfileStatus {
  preset: ComputePresetName;
  socTier: string;
  alwaysOnThreads: number;
  pttThreads: number;
  alwaysOnBeam: number;
  pttBeam: number;
  lowCpu: boolean;
  pinToBigCores: boolean;
  pinnedBigCoresCount: number;
  maxWakeWindowMs: number;
  commandWindowMs: number;
  benchmarkedThreads: number;
}

export interface RegisteredAsrModelInfo {
  id: string;
  displayName: string;
  fileName: string;
  license: string;
  defaultLanguage: string;
  pinnedHash: boolean;
  installed: boolean;
  sizeBytes: number;
  sha256: string;
  active: boolean;
}

export interface SpeakerPlaceholderStatus {
  status: "coming_soon" | string;
  enabled: boolean;
}

export interface SimulatedProposal {
  commandText: string;
  finalTranscript: string;
  wakeMode: string;
  origin?: "voice_always_on" | "voice_ptt" | string;
  language: string;
  confidence: number;
  timestampNs: number;
}

export interface RejectedCommandInfo {
  finalTranscript: string;
  reasonCode: string;
  timestampNs: number;
}

export interface PttStatus {
  state: "IDLE" | "RECORDING" | "FINALIZING" | "VALIDATING" | "ERROR" | string;
  recording: boolean;
  lastPartialTranscript: string;
  lastFinalTranscript: string;
  lastRejectReason: string;
  lastErrorCode: string;
  dispatchedCount: number;
  rejectedCount: number;
  cancelledCount: number;
  timedOutCount: number;
}

export interface BackgroundCommandRoutesPayload {
  host: string;
  expiresAtMs: number;
  phrases: string[];
  actions: string[];
}

export interface TinyAsrSimulationStatus {
  /** True when static sections are omitted; subscribers receive a merged status instead. */
  partial?: boolean;
  running: boolean;
  foregroundServiceRunning?: boolean;
  continueWhenAppClosed?: boolean;
  backgroundRouteCount?: number;
  backgroundDispatchCount?: number;
  backgroundFallbackCount?: number;
  lastBackgroundDispatchResult?: string;
  ptt: PttStatus;
  simulatedOnly: boolean;
  engine: string;
  modelId: string;
  framesProcessed: number;
  framesDropped?: number;
  vadChunksSkipped?: number;
  lastWakeLatencyMs?: number;
  lastCommandLatencyMs?: number;
  wakeLatencySamples?: number;
  commandLatencySamples?: number;
  recentRejections?: RejectedCommandInfo[];
  lastErrorCode: string;
  lastErrorMessage?: string;
  engineVersion?: number;
  biasPhraseCount?: number;
  state: string;
  lastPartialTranscript: string;
  lastFinalTranscript: string;
  lastRejectReason: string;
  wakeOnlyCount: number;
  falseWakeFilteredCount: number;
  asrModel: ModelStatusInfo;
  vadModel: ModelStatusInfo;
  wakeWord: WakeWordStatus;
  speakerVerification: SpeakerPlaceholderStatus;
  computeProfile?: ComputeProfileStatus;
  activeModelId?: string;
  models?: RegisteredAsrModelInfo[];
  earlyWakeCount?: number;
  modelsReady?: boolean;
  modelsLoading?: boolean;
  fastNoiseCancelCount?: number;
  wakeEventCount?: number;
}

export interface WakeWordConfigResult extends TinyAsrSimulationStatus {
  valid: boolean;
  validationError: string;
  shortPhraseWarning: boolean;
}

interface TinyAsrSimulationPluginInterface {
  getStatus(): Promise<TinyAsrSimulationStatus>;
  addListener(
    eventName: "statusChanged",
    listenerFunc: (status: TinyAsrSimulationStatus) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: "wakeDetected",
    listenerFunc: (event: WakeDetectedEvent) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: "commandProposal",
    listenerFunc: (proposal: SimulatedProposal) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  triggerSoftWakeHaptic?(): Promise<{ vibrated?: boolean }>;
  ackCommandProposal?(options: {
    key: string;
  }): Promise<{ acknowledged?: boolean; cancelledWatchdog?: boolean }>;
  setWakeHapticEnabled(options: { enabled: boolean }): Promise<TinyAsrSimulationStatus>;
  setKeepAliveOnAppClosed(options: { enabled: boolean }): Promise<TinyAsrSimulationStatus>;
  setBackgroundCommandRoutes(
    options: BackgroundCommandRoutesPayload,
  ): Promise<TinyAsrSimulationStatus>;
  setWakeWordConfig(options: {
    enabled: boolean;
    phrase: string;
    sensitivity: number;
  }): Promise<WakeWordConfigResult>;
  importAsrModel(options?: { modelId?: string }): Promise<TinyAsrSimulationStatus>;
  importVadModel(options?: { expectedSha256?: string }): Promise<TinyAsrSimulationStatus>;
  startSimulation(): Promise<TinyAsrSimulationStatus>;
  stopSimulation(): Promise<TinyAsrSimulationStatus>;
  preloadModels(): Promise<TinyAsrSimulationStatus>;
  startPtt(): Promise<TinyAsrSimulationStatus>;
  stopPtt(): Promise<TinyAsrSimulationStatus>;
  cancelPtt(): Promise<TinyAsrSimulationStatus>;
  setComputePreset(options: { preset: ComputePresetName }): Promise<TinyAsrSimulationStatus>;
  setContextBiasPhrases(options: {
    phrases: string[];
    weight?: number;
  }): Promise<TinyAsrSimulationStatus>;
  setKnownCommandPhrases?(options: { phrases: string[] }): Promise<TinyAsrSimulationStatus>;
  setActiveAsrModel(options: { modelId: string }): Promise<TinyAsrSimulationStatus>;
  deleteAsrModel(options: { modelId: string }): Promise<TinyAsrSimulationStatus>;
}

let cachedPlugin: TinyAsrSimulationPluginInterface | null = null;
let cachedFullStatus: TinyAsrSimulationStatus | null = null;
let pendingFullStatus: Promise<TinyAsrSimulationStatus | null> | null = null;

function rememberStatus<T extends TinyAsrSimulationStatus>(status: T): T {
  if (status.partial !== true) {
    cachedFullStatus = status;
  }

  return status;
}

function mergePartialStatus(incoming: TinyAsrSimulationStatus): TinyAsrSimulationStatus | null {
  if (!cachedFullStatus) {
    return null;
  }

  return { ...cachedFullStatus, ...incoming, partial: false };
}

/** One shared full-status read for bursts of partial events: native full status inspects model files. */
function loadFullStatus(
  plugin: TinyAsrSimulationPluginInterface,
): Promise<TinyAsrSimulationStatus | null> {
  if (!pendingFullStatus) {
    pendingFullStatus = plugin
      .getStatus()
      .then((full) => {
        // A full status event may have arrived while this read was in flight; keep it.
        if (full.partial !== true && !cachedFullStatus) {
          cachedFullStatus = full;
        }

        return cachedFullStatus;
      })
      .catch(() => null)
      .finally(() => {
        pendingFullStatus = null;
      });
  }

  return pendingFullStatus;
}

export function isAndroidTinyAsrAvailable(): boolean {
  return isAndroidNativePlatform();
}

function getPlugin(): TinyAsrSimulationPluginInterface | null {
  if (!isAndroidTinyAsrAvailable()) {
    return null;
  }

  if (!cachedPlugin) {
    cachedPlugin = registerPlugin<TinyAsrSimulationPluginInterface>("TinyAsrSimulation");
  }

  return cachedPlugin;
}

export async function getTinyAsrSimulationStatus(): Promise<TinyAsrSimulationStatus | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  return rememberStatus(await plugin.getStatus());
}

export async function saveTinyAsrWakeWordConfig(options: {
  enabled: boolean;
  phrase: string;
  sensitivity: number;
}): Promise<WakeWordConfigResult | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  return rememberStatus(await plugin.setWakeWordConfig(options));
}

/**
 * ASR registry entries the settings panel is allowed to import: the pinned
 * Persian Lombalo weights and the Shenava Rizeh v1.6 weights. The native
 * registry also carries an upstream A/B slot and a custom TZF3 slot; both stay
 * unreachable from the UI so a pick can never land on an unsupported model.
 * Native model file names stay out of this bridge on purpose: Web and iOS load it.
 */
const IMPORTABLE_ASR_MODEL_IDS: readonly string[] = ["persian-lombalo", "shenava-rizeh-v1.6"];

export async function importTinyAsrModelFile(
  modelId?: string,
): Promise<TinyAsrSimulationStatus | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  if (modelId !== undefined && !IMPORTABLE_ASR_MODEL_IDS.includes(modelId)) {
    throw new Error("asr_model_unsupported");
  }

  return rememberStatus(await plugin.importAsrModel(modelId ? { modelId } : {}));
}

export async function importTinyAsrVadFile(
  expectedSha256?: string,
): Promise<TinyAsrSimulationStatus | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  return rememberStatus(await plugin.importVadModel(expectedSha256 ? { expectedSha256 } : {}));
}

export async function startTinyAsrSimulation(): Promise<TinyAsrSimulationStatus | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  return rememberStatus(await plugin.startSimulation());
}

export async function stopTinyAsrSimulation(): Promise<TinyAsrSimulationStatus | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  return rememberStatus(await plugin.stopSimulation());
}

/**
 * Kicks off the background model warm-up (disk read, hash verify, native load) so a
 * later PTT press never waits on it. Fire-and-forget: safe to call on every mount.
 */
export async function preloadTinyAsrModels(): Promise<TinyAsrSimulationStatus | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  return rememberStatus(await plugin.preloadModels());
}

/** Syncs the wake-haptic preference into the native controller, which buzzes on
 * wake even when no JS listener (or WebView) is alive. Fire-and-forget safe. */
export async function setTinyAsrWakeHapticEnabled(
  enabled: boolean,
): Promise<TinyAsrSimulationStatus | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  return rememberStatus(await plugin.setWakeHapticEnabled({ enabled }));
}

export async function setTinyAsrKeepAliveOnAppClosed(
  enabled: boolean,
): Promise<TinyAsrSimulationStatus | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  return rememberStatus(await plugin.setKeepAliveOnAppClosed({ enabled }));
}

/**
 * Sends the short-lived, exact-match command snapshot used only while the WebView is gone.
 * An empty host or zero expiry clears it.
 */
export async function setTinyAsrBackgroundCommandRoutes(
  payload: BackgroundCommandRoutesPayload,
): Promise<TinyAsrSimulationStatus | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  return rememberStatus(await plugin.setBackgroundCommandRoutes(payload));
}

export async function startTinyAsrPtt(): Promise<TinyAsrSimulationStatus | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  return rememberStatus(await plugin.startPtt());
}

export async function stopTinyAsrPtt(): Promise<TinyAsrSimulationStatus | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  return rememberStatus(await plugin.stopPtt());
}

export async function cancelTinyAsrPtt(): Promise<TinyAsrSimulationStatus | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  return rememberStatus(await plugin.cancelPtt());
}

export async function setTinyAsrContextBiasPhrases(
  phrases: string[],
  weight?: number,
): Promise<TinyAsrSimulationStatus | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  return rememberStatus(
    await plugin.setContextBiasPhrases(weight === undefined ? { phrases } : { phrases, weight }),
  );
}

/**
 * Syncs read-only defined command phrases used only to detect when a streamed utterance
 * completes a known command; never authorizes background actuation.
 */
export async function setTinyAsrKnownCommandPhrases(
  phrases: string[],
): Promise<TinyAsrSimulationStatus | null> {
  const plugin = getPlugin();

  if (!plugin?.setKnownCommandPhrases) {
    return null;
  }

  return rememberStatus(await plugin.setKnownCommandPhrases({ phrases }));
}

export async function setTinyAsrComputePreset(
  preset: ComputePresetName,
): Promise<TinyAsrSimulationStatus | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  return rememberStatus(await plugin.setComputePreset({ preset }));
}

export async function setActiveTinyAsrModel(
  modelId: string,
): Promise<TinyAsrSimulationStatus | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  return rememberStatus(await plugin.setActiveAsrModel({ modelId }));
}

export async function deleteTinyAsrModel(modelId: string): Promise<TinyAsrSimulationStatus | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  return rememberStatus(await plugin.deleteAsrModel({ modelId }));
}

export async function subscribeTinyAsrSimulationStatus(
  onStatus: (status: TinyAsrSimulationStatus) => void,
): Promise<(() => Promise<void>) | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  let disposed = false;

  const handle = await plugin.addListener("statusChanged", (incoming) => {
    if (disposed || !incoming) {
      return;
    }

    if (incoming.partial !== true) {
      cachedFullStatus = incoming;
      onStatus(incoming);

      return;
    }

    const merged = mergePartialStatus(incoming);

    if (merged) {
      onStatus(merged);

      return;
    }

    // No full status yet: fetch one so a partial event never exposes missing static sections.
    void loadFullStatus(plugin).then((full) => {
      if (disposed || !full) {
        return;
      }

      const next = mergePartialStatus(incoming);

      if (next) {
        onStatus(next);
      }
    });
  });

  return () => {
    disposed = true;

    return handle.remove();
  };
}

/**
 * Subscribes to the lightweight native command-proposal event. It is emitted right
 * after dispatch, before the full status payload, so the dashboard command path does
 * not wait for status serialization. Duplicates are filtered by proposal key.
 */
export async function subscribeTinyAsrCommandProposal(
  onProposal: (proposal: SimulatedProposal) => void,
): Promise<(() => Promise<void>) | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  const handle = await plugin.addListener("commandProposal", onProposal);

  return () => handle.remove();
}

/**
 * Subscribes to the lightweight native wake-detection signal. It is emitted as soon as
 * the wake phrase is recognized, independently of full status serialization, and never
 * interrupts the active ASR session that captures the following command.
 */
export async function subscribeTinyAsrWakeDetected(
  onWakeDetected: (event: WakeDetectedEvent) => void,
): Promise<(() => Promise<void>) | null> {
  const plugin = getPlugin();

  if (!plugin) {
    return null;
  }

  const handle = await plugin.addListener("wakeDetected", onWakeDetected);

  return () => handle.remove();
}

/**
 * Acknowledges receipt of a command proposal so native cancels its fallback watchdog.
 * Best-effort: older native builds without this method simply return false.
 */
export async function ackTinyAsrCommandProposal(key: string): Promise<boolean> {
  const plugin = getPlugin();

  if (!plugin?.ackCommandProposal || !key) {
    return false;
  }

  try {
    const result = await plugin.ackCommandProposal({ key });

    return result?.acknowledged === true;
  } catch {
    return false;
  }
}

/** Requests the native low-amplitude haptic pulse; false when native haptics are unavailable. */
export async function triggerSoftWakeHaptic(): Promise<boolean> {
  const plugin = getPlugin();

  if (!plugin?.triggerSoftWakeHaptic) {
    return false;
  }

  try {
    const result = await plugin.triggerSoftWakeHaptic();

    return result?.vibrated === true;
  } catch {
    return false;
  }
}
