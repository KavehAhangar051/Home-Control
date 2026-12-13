import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const modelBytes = 2327524;
const modelHash = "2623a2953f6ff3d2c1e61740c6cdb7168133479b267dfef114a4a3cc5bdd788f";

// Offline by design: only package the exact graph accepted by the native loader.
export async function prepareSileroAsset(assets, sources) {
  const target = path.join(assets, "silero_vad.onnx");
  for (const source of [...sources, target]) {
    if (!source) continue;
    try {
      if ((await stat(source)).size !== modelBytes) continue;
      const bytes = await readFile(source);
      if (createHash("sha256").update(bytes).digest("hex") !== modelHash) continue;
      if (path.resolve(source) !== path.resolve(target)) {
        await mkdir(assets, { recursive: true });
        await writeFile(target, bytes);
      }
      console.info("[Android] Verified Silero VAD model in assets.");
      return true;
    } catch {
      // Missing cache or read-only build directory: the runtime also validates before JNI.
    }
  }
  console.info("[Android] Optional Silero model unavailable; mathematical VAD fallback enabled.");
  return false;
}

export async function prepareSileroVadGate(sourceDirectory, packageName) {
  const source = String.raw`package ${packageName}

import android.content.Context
import com.k2fsa.sherpa.onnx.SileroVadModelConfig
import com.k2fsa.sherpa.onnx.Vad
import com.k2fsa.sherpa.onnx.VadModelConfig
import java.io.Closeable
import java.io.File
import java.io.InputStream
import java.security.MessageDigest

/** Construct on a worker thread. No model download, microphone access, or retained Context. */
class SileroVadGate @JvmOverloads constructor(
    context: Context,
    sensitivity: String = "balanced"
) : Closeable {
    private companion object {
        const val WINDOW = 512
        const val MODEL = "silero_vad.onnx"
        // snakers4/silero-vad v5.1.2, src/silero_vad/data/silero_vad.onnx.
        // Reject incomplete/incompatible graphs before entering the native model loader.
        const val MODEL_BYTES = ${modelBytes}
        const val SHA256 = "${modelHash}"

        fun verified(input: InputStream): Boolean = input.use { stream ->
            val digest = MessageDigest.getInstance("SHA-256")
            val buffer = ByteArray(8192)
            var total = 0
            while (true) {
                val count = stream.read(buffer)
                if (count < 0) break
                total += count
                if (count == 0 || total > MODEL_BYTES) return false
                digest.update(buffer, 0, count)
            }
            total == MODEL_BYTES && digest.digest().joinToString("") {
                (it.toInt() and 255).toString(16).padStart(2, '0')
            } == SHA256
        }
    }

    private val frame = FloatArray(WINDOW)
    private var filled = 0
    private var detector: Vad? = null

    init {
        try {
            val file = File(context.filesDir, MODEL)
            val useFile = file.isFile && file.length() == MODEL_BYTES.toLong() && verified(file.inputStream())
            if (useFile || verified(context.assets.open(MODEL))) {
                val config = VadModelConfig(
                    sampleRate = 16000, numThreads = 1, provider = "cpu",
                    sileroVadModelConfig = SileroVadModelConfig(
                        model = if (useFile) file.absolutePath else MODEL,
                        windowSize = WINDOW,
                        threshold = when (sensitivity) {
                            "quiet" -> 0.35f
                            "noisy" -> 0.65f
                            else -> 0.50f
                        }
                    )
                )
                detector = Vad(assetManager = if (useFile) null else context.assets, config = config)
                // This version's reset validates the native pointer, unlike isSpeechDetected.
                detector?.reset()
            }
        } catch (_: Throwable) {
            // Includes missing ABI / JNI linkage errors as well as unavailable assets.
            close()
        }
    }

    @Synchronized fun isAvailable(): Boolean = detector != null

    /** Retain incomplete windows; report speech in ANY completed window of this read. */
    @Synchronized fun acceptPcm16(samples: ShortArray, offset: Int, length: Int): Boolean {
        val vad = detector ?: return false
        if (offset < 0 || length <= 0 || offset > samples.size - length) return false
        var detected = false
        try {
            var i = offset
            val end = offset + length
            while (i < end) {
                frame[filled++] = samples[i++].toFloat() / 32768.0f
                if (filled != WINDOW) continue
                filled = 0
                vad.acceptWaveform(frame)
                if (vad.isSpeechDetected()) detected = true
                // We consume decisions, not utterance audio. Do not retain completed segments.
                while (!vad.empty()) vad.pop()
            }
        } catch (_: Throwable) {
            close()
            return false
        }
        return detected
    }

    @Synchronized fun reset() {
        frame.fill(0f)
        filled = 0
        try {
            detector?.reset()
        } catch (_: Throwable) {
            close()
        }
    }

    @Synchronized override fun close() {
        frame.fill(0f)
        filled = 0
        val vad = detector ?: return
        detector = null
        try {
            vad.release()
        } catch (_: Throwable) {
            // Never reuse a native handle after a failed release.
        }
    }
}
`;
  await writeFile(path.join(sourceDirectory, "SileroVadGate.kt"), source);
}
