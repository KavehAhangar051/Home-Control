import { isCapacitorNativePlatform } from "@/lib/capacitor/runtime";

export interface VoiceAudioLevelFrame {
  level: number;
  speaking: boolean;
}

export type VoiceAudioLevelListener = (frame: VoiceAudioLevelFrame) => void;

export interface PcmFrameMetrics {
  rms: number;
  zcr: number;
  hfRatio: number;
  level: number;
  nextSample: number;
}

const DC_BLOCK_ALPHA = 0.995;

export function normalizeAudioRmsToLevel(rms: number, noiseFloor = 0.008): number {
  if (!Number.isFinite(rms) || rms <= 0) return 0;

  const safeFloor = Number.isFinite(noiseFloor) && noiseFloor > 0 ? noiseFloor : 0.008;
  const excess = Math.max(0, rms - safeFloor * 0.85);

  if (excess <= 0) return 0;

  const normalized = Math.sqrt(excess / 0.14);

  return normalized > 1 ? 1 : normalized;
}

/**
 * Pure reference DSP analyzer mirroring the inline `AudioWorkletProcessor` VAD math
 * (1-pole IIR DC block + RMS + ZCR + lag-1 HF ratio + perceptual level).
 */
export function computePcmFrameMetrics(
  samples: Float32Array,
  prevSample = 0,
  dcState?: Float32Array,
): PcmFrameMetrics {
  const len = samples.length;

  if (len === 0) {
    return { rms: 0, zcr: 0, hfRatio: 0, level: 0, nextSample: prevSample };
  }

  let dcX = dcState && dcState.length >= 2 ? dcState[0] : 0;
  let dcY = dcState && dcState.length >= 2 ? dcState[1] : 0;
  let sumSq = 0;
  let diffSq = 0;
  let zeroCrossings = 0;
  let prev = prevSample;

  for (let i = 0; i < len; i++) {
    const raw = samples[i];
    const filtered = raw - dcX + DC_BLOCK_ALPHA * dcY;
    dcX = raw;
    dcY = filtered;

    sumSq += filtered * filtered;

    const delta = filtered - prev;
    diffSq += delta * delta;

    if (i > 0 && ((prev < 0 && filtered >= 0) || (prev >= 0 && filtered < 0))) {
      zeroCrossings++;
    }

    prev = filtered;
  }

  if (dcState && dcState.length >= 2) {
    dcState[0] = dcX;
    dcState[1] = dcY;
  }

  const meanSq = sumSq / len;
  const rms = Math.sqrt(meanSq);
  const zcr = len > 1 ? zeroCrossings / (len - 1) : 0;
  const hfRatio = meanSq > 1e-8 ? diffSq / len / meanSq : 0;
  const level = normalizeAudioRmsToLevel(rms);

  return { rms, zcr, hfRatio, level, nextSample: prev };
}

export function buildVoiceVadWorkletSource(): string {
  return `
class HomeControlVoiceVadProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._dcX = 0;
    this._dcY = 0;
    this._prev = 0;
    this._noiseFloor = 0.008;
    this._onsetCount = 0;
    this._hangover = 0;
    this._speaking = false;
    this._lastLevel = -1;
    this._lastSpeaking = false;
    this._lastEmitTime = 0;
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];

    if (!channel || channel.length === 0) return true;

    let sumSq = 0;
    let diffSq = 0;
    let crossings = 0;
    let prev = this._prev;
    let dcX = this._dcX;
    let dcY = this._dcY;
    const len = channel.length;

    for (let i = 0; i < len; i++) {
      const raw = channel[i];
      const y = raw - dcX + 0.995 * dcY;
      dcX = raw;
      dcY = y;
      sumSq += y * y;
      const d = y - prev;
      diffSq += d * d;

      if (i > 0 && ((prev < 0 && y >= 0) || (prev >= 0 && y < 0))) {
        crossings++;
      }

      prev = y;
    }

    this._dcX = dcX;
    this._dcY = dcY;
    this._prev = prev;

    const meanSq = sumSq / len;
    const rms = Math.sqrt(meanSq);
    const zcr = len > 1 ? crossings / (len - 1) : 0;
    const hfRatio = meanSq > 1e-8 ? (diffSq / len) / meanSq : 0;

    if (!this._speaking) {
      const clampedRms = Math.min(0.08, Math.max(0.004, rms));
      this._noiseFloor = this._noiseFloor * 0.96 + clampedRms * 0.04;
    }

    const speechRmsThreshold = Math.max(0.015, this._noiseFloor * 2.15);
    const frameSpeechLike = rms >= speechRmsThreshold && zcr < 0.45 && hfRatio < 1.95;

    if (frameSpeechLike) {
      this._onsetCount++;
      this._hangover = 18;

      if (!this._speaking && this._onsetCount >= 3) {
        this._speaking = true;
      }
    } else {
      this._onsetCount = 0;

      if (this._hangover > 0) {
        this._hangover--;
      } else {
        this._speaking = false;
      }
    }

    const excess = Math.max(0, rms - this._noiseFloor * 0.85);
    const level = excess > 0 ? Math.min(1, Math.sqrt(excess / 0.14)) : 0;

    if (
      currentTime - this._lastEmitTime >= 0.06 &&
      (Math.abs(level - this._lastLevel) >= 0.025 || this._speaking !== this._lastSpeaking)
    ) {
      this._lastEmitTime = currentTime;
      this._lastLevel = level;
      this._lastSpeaking = this._speaking;
      this.port.postMessage({ level, speaking: this._speaking });
    }

    return true;
  }
}

registerProcessor("home-control-voice-vad", HomeControlVoiceVadProcessor);
`;
}

const listeners = new Set<VoiceAudioLevelListener>();
let currentFrame: VoiceAudioLevelFrame = { level: 0, speaking: false };

function publishFrame(frame: VoiceAudioLevelFrame): void {
  currentFrame = frame;

  for (const listener of listeners) {
    listener(frame);
  }
}

export function subscribeVoiceAudioLevel(listener: VoiceAudioLevelListener): () => void {
  listeners.add(listener);
  listener(currentFrame);

  return () => {
    listeners.delete(listener);
  };
}

/**
 * Starts a non-blocking Web AudioWorklet VAD + level monitor strictly on non-native browser sessions.
 * Never touches `getUserMedia` inside Capacitor Android/iOS native WebViews to avoid dual-mic contention.
 */
export async function startWebVoiceAudioMonitor(): Promise<() => void> {
  if (isCapacitorNativePlatform() || typeof window === "undefined") {
    return () => undefined;
  }

  const mediaDevices = navigator.mediaDevices;

  if (!mediaDevices?.getUserMedia || typeof AudioContext === "undefined") {
    return () => undefined;
  }

  let stopped = false;
  let audioContext: AudioContext | null = null;
  let mediaStream: MediaStream | null = null;
  let sourceNode: MediaStreamAudioSourceNode | null = null;
  let workletNode: AudioWorkletNode | null = null;
  let silentSink: GainNode | null = null;
  let moduleUrl: string | null = null;

  const cleanup = () => {
    stopped = true;
    publishFrame({ level: 0, speaking: false });

    try {
      workletNode?.port.close();
      workletNode?.disconnect();
    } catch {
      // Ignore cleanup errors on closed AudioWorkletNode.
    }

    try {
      sourceNode?.disconnect();
      silentSink?.disconnect();
    } catch {
      // Ignore node disconnect errors during teardown.
    }

    if (mediaStream) {
      for (const track of mediaStream.getTracks()) {
        track.stop();
      }
    }

    if (audioContext && audioContext.state !== "closed") {
      void audioContext.close().catch(() => undefined);
    }

    if (moduleUrl) {
      URL.revokeObjectURL(moduleUrl);
    }

    audioContext = null;
    mediaStream = null;
    sourceNode = null;
    workletNode = null;
    silentSink = null;
    moduleUrl = null;
  };

  try {
    mediaStream = await mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    if (stopped) {
      cleanup();

      return cleanup;
    }

    audioContext = new AudioContext();

    if (audioContext.state === "suspended") {
      await audioContext.resume();
    }

    if (stopped || !audioContext.audioWorklet) {
      cleanup();

      return cleanup;
    }

    const blob = new Blob([buildVoiceVadWorkletSource()], { type: "application/javascript" });
    moduleUrl = URL.createObjectURL(blob);
    await audioContext.audioWorklet.addModule(moduleUrl);
    URL.revokeObjectURL(moduleUrl);
    moduleUrl = null;

    if (stopped) {
      cleanup();

      return cleanup;
    }

    sourceNode = audioContext.createMediaStreamSource(mediaStream);
    workletNode = new AudioWorkletNode(audioContext, "home-control-voice-vad", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 1,
    });
    silentSink = audioContext.createGain();
    silentSink.gain.value = 0;

    workletNode.port.onmessage = (event: MessageEvent<VoiceAudioLevelFrame>) => {
      if (stopped || !event.data) return;

      const level = Number.isFinite(event.data.level)
        ? Math.max(0, Math.min(1, event.data.level))
        : 0;

      const speaking = Boolean(event.data.speaking);

      publishFrame({ level, speaking });
    };

    sourceNode.connect(workletNode);
    workletNode.connect(silentSink);
    silentSink.connect(audioContext.destination);

    return cleanup;
  } catch {
    cleanup();

    return () => undefined;
  }
}
