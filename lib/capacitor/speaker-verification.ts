import { registerPlugin } from "@capacitor/core";
import { isAndroidNativePlatform } from "./runtime";

export type SpeakerVerificationMode = "smart" | "low" | "balanced" | "high";

export interface SpeakerVerificationModelStatus {
  installed: boolean;
  source: "user" | "asset" | "none";
  modelName: string;
  sizeBytes: number;
  embeddingDim: number;
  sha256Prefix: string;
}

export interface SpeakerVoiceProfile {
  id: string;
  name: string;
  sampleCount: number;
  ready: boolean;
  intraSpread: number;
  updatedAt: number;
}

export interface SpeakerVerificationState {
  enabled: boolean;
  mode: SpeakerVerificationMode;
  model: SpeakerVerificationModelStatus;
  profiles: SpeakerVoiceProfile[];
  lastDecision?: {
    verified: boolean;
    speakerName: string;
    score: number;
    threshold: number;
  };
}

export interface SpeakerEnrollmentResult extends SpeakerVerificationState {
  enrolledProfileId: string;
  sampleCount: number;
  qualityScore: number;
  consistencyScore: number;
}

interface SpeakerVerificationPlugin {
  getSpeakerVerificationState(): Promise<SpeakerVerificationState>;
  setSpeakerVerificationConfig(options: {
    enabled?: boolean;
    mode?: SpeakerVerificationMode;
  }): Promise<SpeakerVerificationState>;
  pickSpeakerModel(): Promise<
    { cancelled: true } | (SpeakerVerificationState & { cancelled: false })
  >;
  deleteSpeakerModel(): Promise<SpeakerVerificationState>;
  createSpeakerProfile(options: {
    name: string;
  }): Promise<SpeakerVerificationState & { createdProfileId: string }>;
  enrollSpeakerSample(options: { profileId: string }): Promise<SpeakerEnrollmentResult>;
  resetSpeakerProfile(options: { profileId: string }): Promise<SpeakerVerificationState>;
  deleteSpeakerProfile(options: { profileId: string }): Promise<SpeakerVerificationState>;
}

const KotlinVoiceSpeaker = registerPlugin<SpeakerVerificationPlugin>("KotlinVoice");

const DEFAULT_STATE: SpeakerVerificationState = {
  enabled: false,
  mode: "smart",
  model: {
    installed: false,
    source: "none",
    modelName: "",
    sizeBytes: 0,
    embeddingDim: 0,
    sha256Prefix: "",
  },
  profiles: [],
};

function requireAndroidRuntime(): void {
  if (!isAndroidNativePlatform()) {
    throw new Error("تأیید هویت گوینده فقط در نسخه نصب‌شده اندروید در دسترس است.");
  }
}

export async function getSpeakerVerificationState(): Promise<SpeakerVerificationState> {
  if (!isAndroidNativePlatform()) return DEFAULT_STATE;

  try {
    return await KotlinVoiceSpeaker.getSpeakerVerificationState();
  } catch {
    return DEFAULT_STATE;
  }
}

export async function setSpeakerVerificationConfig(options: {
  enabled?: boolean;
  mode?: SpeakerVerificationMode;
}): Promise<SpeakerVerificationState> {
  requireAndroidRuntime();

  return KotlinVoiceSpeaker.setSpeakerVerificationConfig(options);
}

export async function pickSpeakerVerificationModel(): Promise<SpeakerVerificationState | null> {
  requireAndroidRuntime();
  const result = await KotlinVoiceSpeaker.pickSpeakerModel();

  return "cancelled" in result && result.cancelled ? null : result;
}

export async function deleteSpeakerVerificationModel(): Promise<SpeakerVerificationState> {
  requireAndroidRuntime();

  return KotlinVoiceSpeaker.deleteSpeakerModel();
}

export async function createSpeakerProfile(
  name: string,
): Promise<SpeakerVerificationState & { createdProfileId: string }> {
  requireAndroidRuntime();

  return KotlinVoiceSpeaker.createSpeakerProfile({ name });
}

export async function enrollSpeakerSample(profileId: string): Promise<SpeakerEnrollmentResult> {
  requireAndroidRuntime();

  return KotlinVoiceSpeaker.enrollSpeakerSample({ profileId });
}

export async function resetSpeakerProfile(profileId: string): Promise<SpeakerVerificationState> {
  requireAndroidRuntime();

  return KotlinVoiceSpeaker.resetSpeakerProfile({ profileId });
}

export async function deleteSpeakerProfile(profileId: string): Promise<SpeakerVerificationState> {
  requireAndroidRuntime();

  return KotlinVoiceSpeaker.deleteSpeakerProfile({ profileId });
}

/** Reference JS mirror of Smart Mode threshold logic for deterministic testing and diagnostics. */
export function computeSmartSpeakerThreshold(params: {
  mode: SpeakerVerificationMode;
  meanPower: number;
  noiseFloorSq: number;
  durationSec: number;
  intraSpread: number;
  speakerPlaying: boolean;
}): number {
  if (params.mode === "low") return 0.36;

  if (params.mode === "balanced") return 0.46;

  if (params.mode === "high") return 0.58;

  let threshold = 0.45;
  const safePower = Math.max(params.meanPower, 1);
  const safeFloor = Math.max(params.noiseFloorSq, 144);
  const snrDb = 10 * Math.log10(safePower / safeFloor);
  const rms = Math.sqrt(safePower);

  if (rms < 900 && snrDb >= 5) {
    const distanceFactor = Math.min(750, Math.max(0, 900 - rms)) / 750;
    threshold -= 0.07 * distanceFactor;
  }

  if (params.durationSec >= 0.5 && params.durationSec <= 1.4) {
    const shortFactor = (1.4 - params.durationSec) / 0.9;
    threshold -= 0.025 * shortFactor;
  }

  threshold -= Math.min(0.025, Math.max(0, params.intraSpread) * 0.15);

  if (params.speakerPlaying) {
    threshold += 0.07;
  }

  if (snrDb < 4.5) {
    threshold += 0.05;
  }

  return Math.min(0.62, Math.max(0.34, threshold));
}
