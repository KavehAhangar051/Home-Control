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

/** Speaker verification is parked until Phase 8B; it never runs and never reports verified=true. */
export const SPEAKER_VERIFICATION_STATUS = { status: "coming_soon", enabled: false } as const;

export async function getSpeakerVerificationState(): Promise<SpeakerVerificationState> {
  return DEFAULT_STATE;
}

function legacyVoiceRemoved(): never {
  throw new Error("legacy_voice_removed");
}

export async function setSpeakerVerificationConfig(_options: {
  enabled?: boolean;
  mode?: SpeakerVerificationMode;
}): Promise<SpeakerVerificationState> {
  return legacyVoiceRemoved();
}

export async function pickSpeakerVerificationModel(): Promise<SpeakerVerificationState | null> {
  return legacyVoiceRemoved();
}

export async function deleteSpeakerVerificationModel(): Promise<SpeakerVerificationState> {
  return legacyVoiceRemoved();
}

export async function createSpeakerProfile(
  _name: string,
): Promise<SpeakerVerificationState & { createdProfileId: string }> {
  return legacyVoiceRemoved();
}

export async function enrollSpeakerSample(_profileId: string): Promise<SpeakerEnrollmentResult> {
  return legacyVoiceRemoved();
}

export async function resetSpeakerProfile(_profileId: string): Promise<SpeakerVerificationState> {
  return legacyVoiceRemoved();
}

export async function deleteSpeakerProfile(_profileId: string): Promise<SpeakerVerificationState> {
  return legacyVoiceRemoved();
}
