/**
 * Generator for Android AlwaysOnVoiceService Java source with far-field room capture,
 * AGC/NoiseSuppressor support on UNPROCESSED source, Silero VAD gating, and pre-roll/pause timing.
 */

export const FAR_FIELD_VOICE_CONFIG = Object.freeze({
  farFieldMinRawRms: 16.0,
  speechOnsetFrames: 1,
  preRollFrames: 6,
  silenceEndStandardMs: 950,
  enableAgcOnUnprocessed: true,
  enableNoiseSuppressorOnUnprocessed: true,
});

export function buildAlwaysOnVoiceServiceJava(options = {}) {
  const cfg = { ...FAR_FIELD_VOICE_CONFIG, ...options };

  return `package com.homecontrol.voice;

import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.media.audiofx.AutomaticGainControl;
import android.media.audiofx.NoiseSuppressor;
import java.util.ArrayDeque;

public class AlwaysOnVoiceService {
    public static final double FAR_FIELD_MIN_RAW_RMS = ${cfg.farFieldMinRawRms};
    public static final double FAR_FIELD_MIN_RAW_POWER = FAR_FIELD_MIN_RAW_RMS * FAR_FIELD_MIN_RAW_RMS;
    public static final int SPEECH_ONSET_FRAMES = ${cfg.speechOnsetFrames};
    public static final int PRE_ROLL_FRAMES = ${cfg.preRollFrames};
    public static final long SILENCE_END_STANDARD_MS = ${cfg.silenceEndStandardMs}L;

    protected boolean enableAgcOnUnprocessed = ${cfg.enableAgcOnUnprocessed};
    protected boolean enableNoiseSuppressorOnUnprocessed = ${cfg.enableNoiseSuppressorOnUnprocessed};
    protected double noiseFloorSq = FAR_FIELD_MIN_RAW_POWER;
    protected int onsetCounter = 0;
    protected long lastSpeechMs = 0L;
    protected final ArrayDeque<short[]> preRollBuffer = new ArrayDeque<>();

    protected AudioRecord createAudioRecord(int sampleRate, int channelConfig, int audioFormat, int bufferSize) {
        int source = resolveAudioSource();
        return new AudioRecord(source, sampleRate, channelConfig, audioFormat, bufferSize);
    }

    protected int resolveAudioSource() {
        return MediaRecorder.AudioSource.MIC;
    }

    protected void configureAudioEffects(int audioSessionId, boolean unprocessed) {
        if (audioSessionId == AudioRecord.ERROR || audioSessionId == AudioRecord.ERROR_BAD_VALUE) {
            return;
        }
        if (!unprocessed || enableAgcOnUnprocessed) {
            if (AutomaticGainControl.isAvailable()) {
                AutomaticGainControl agc = AutomaticGainControl.create(audioSessionId);
                if (agc != null) {
                    agc.setEnabled(true);
                }
            }
        }
        if (!unprocessed || enableNoiseSuppressorOnUnprocessed) {
            if (NoiseSuppressor.isAvailable()) {
                NoiseSuppressor ns = NoiseSuppressor.create(audioSessionId);
                if (ns != null) {
                    ns.setEnabled(true);
                }
            }
        }
    }

    protected void recordPreRoll(short[] frame) {
        if (frame == null || frame.length == 0) {
            return;
        }
        preRollBuffer.addLast(frame.clone());
        while (preRollBuffer.size() > PRE_ROLL_FRAMES) {
            preRollBuffer.pollFirst();
        }
    }

    protected boolean evaluateSpeechFrame(
            double rawPower,
            boolean neuralReady,
            boolean neuralActive,
            long nowMs) {
        boolean aboveFloor = rawPower >= FAR_FIELD_MIN_RAW_POWER && rawPower > noiseFloorSq * 1.15;
        boolean speechActive = neuralActive || (aboveFloor && !neuralReady);

        if (speechActive) {
            onsetCounter++;
            lastSpeechMs = nowMs;
        } else {
            onsetCounter = 0;
            if (rawPower < noiseFloorSq * 2.0) {
                noiseFloorSq = (noiseFloorSq * 0.96) + (Math.max(rawPower, FAR_FIELD_MIN_RAW_POWER * 0.5) * 0.04);
            }
        }

        return onsetCounter >= SPEECH_ONSET_FRAMES;
    }

    protected boolean shouldEndUtterance(long nowMs, boolean speechActive) {
        if (speechActive) {
            return false;
        }
        if (lastSpeechMs == 0L) {
            return false;
        }
        return (nowMs - lastSpeechMs) >= SILENCE_END_STANDARD_MS;
    }
}
`;
}

export default buildAlwaysOnVoiceServiceJava;
