/**
 * Generator and DSP specification for VoiceAudioDsp (Kotlin) with far-field room pre-gain
 * and safe gain headroom for Sherpa / Vosk / Silero VAD pipelines.
 */

export const VOICE_AUDIO_DSP_CONFIG = Object.freeze({
  minRoomFloorRms: 14.0,
  floorMultiplier: 1.35,
  maxGain: 8.5,
  targetRms: 2600.0,
});

export function buildVoiceAudioDspKotlin(options = {}) {
  const cfg = { ...VOICE_AUDIO_DSP_CONFIG, ...options };

  return `package com.homecontrol.voice

import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

object VoiceAudioDsp {
    const val MIN_ROOM_FLOOR_RMS: Double = ${cfg.minRoomFloorRms}
    const val FLOOR_MULTIPLIER: Double = ${cfg.floorMultiplier}
    const val MAX_GAIN: Double = ${cfg.maxGain}
    const val TARGET_RMS: Double = ${cfg.targetRms}

    fun preGain(samples: ShortArray, noiseFloorSq: Double): Double {
        if (samples.isEmpty()) return 1.0

        var sumSq = 0.0
        for (s in samples) {
            val v = s.toDouble()
            sumSq += v * v
        }
        val meanPower = sumSq / samples.size.toDouble()
        val minRoomFloorSq = MIN_ROOM_FLOOR_RMS * MIN_ROOM_FLOOR_RMS
        val effectiveFloorPower = max(noiseFloorSq * FLOOR_MULTIPLIER, minRoomFloorSq)

        if (meanPower <= effectiveFloorPower * 0.85) {
            return 1.0
        }

        val rms = sqrt(max(meanPower, 1.0))
        val rawGain = TARGET_RMS / rms
        val maxGain = MAX_GAIN
        val gain = min(maxGain, max(1.0, rawGain))

        if (gain > 1.001) {
            for (i in samples.indices) {
                val amplified = (samples[i].toDouble() * gain).coerceIn(Short.MIN_VALUE.toDouble(), Short.MAX_VALUE.toDouble())
                samples[i] = amplified.toInt().toShort()
            }
        }
        return gain
    }
}
`;
}

export default buildVoiceAudioDspKotlin;
