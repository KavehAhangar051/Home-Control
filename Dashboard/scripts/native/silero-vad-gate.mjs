/**
 * Silero VAD gate configuration and helper for room-scale far-field voice detection.
 */

export const DEFAULT_SPEECH_THRESHOLD = 0.34;
export const DEFAULT_SILENCE_THRESHOLD = 0.22;
export const DEFAULT_HANGOVER_MS = 950;

export function createSileroVadGate(options = {}) {
  const speechThreshold = options.speechThreshold ?? DEFAULT_SPEECH_THRESHOLD;
  const silenceThreshold = options.silenceThreshold ?? DEFAULT_SILENCE_THRESHOLD;
  const hangoverMs = options.hangoverMs ?? DEFAULT_HANGOVER_MS;

  let active = false;
  let lastVoiceTimestampMs = null;

  function evaluate(probability, timestampMs = Date.now()) {
    const prob = Number.isFinite(probability) ? probability : 0;
    if (prob >= speechThreshold) {
      active = true;
      lastVoiceTimestampMs = timestampMs;
    } else if (prob < silenceThreshold) {
      if (lastVoiceTimestampMs !== null && timestampMs - lastVoiceTimestampMs < hangoverMs) {
        active = true;
      } else {
        active = false;
      }
    } else if (lastVoiceTimestampMs !== null && timestampMs - lastVoiceTimestampMs < hangoverMs) {
      active = true;
    } else {
      active = false;
    }

    return {
      isSpeech: active,
      probability: prob,
      threshold: speechThreshold,
      hangoverMs,
    };
  }

  function reset() {
    active = false;
    lastVoiceTimestampMs = null;
  }

  return {
    evaluate,
    reset,
    get speechThreshold() {
      return speechThreshold;
    },
    get silenceThreshold() {
      return silenceThreshold;
    },
    get hangoverMs() {
      return hangoverMs;
    },
  };
}

export default createSileroVadGate;
