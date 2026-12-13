import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

// Official snakers4/silero-vad releases, src/silero_vad/data/silero_vad.onnx.
// The first pin is recommended. Use the same allowlist at build time and before JNI.
const models = [
  {
    version: "v6.3",
    size: 2204103,
    sha256: "f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31",
  },
  {
    version: "v5.1.2",
    size: 2327524,
    sha256: "2623a2953f6ff3d2c1e61740c6cdb7168133479b267dfef114a4a3cc5bdd788f",
  },
];

// Offline by design: only package the exact graph accepted by the native loader.
export async function prepareSileroAsset(assets, sources) {
  const target = path.join(assets, "silero_vad.onnx");
  for (const source of [...sources, target]) {
    if (!source) continue;
    try {
      const { size } = await stat(source);
      if (!models.some((model) => model.size === size)) continue;
      const bytes = await readFile(source);
      const hash = createHash("sha256").update(bytes).digest("hex");
      const pin = models.find((model) => model.size === bytes.length && model.sha256 === hash);
      if (!pin) continue;
      if (path.resolve(source) !== path.resolve(target)) {
        await mkdir(assets, { recursive: true });
        await writeFile(target, bytes);
      }
      console.info(`[Android] Verified Silero VAD ${pin.version} in assets.`);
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
import java.io.OutputStream
import java.security.MessageDigest

/** Construct on a worker thread. No model download, microphone access, or retained Context. */
class SileroVadGate @JvmOverloads constructor(
    context: Context,
    sensitivity: String = "balanced"
) : Closeable {
    class ModelInfo(val source: String, val version: String, val sizeBytes: Long)

    companion object {
        private const val WINDOW = 512
        const val MODEL = "silero_vad.onnx"
        const val RECOMMENDED_VERSION = "${models[0].version}"
        private class Pin(val version: String, val size: Int, val sha256: String)
        private val pins = listOf(
${models.map(({ version, size, sha256 }) => `            Pin("${version}", ${size}, "${sha256}")`).join(",\n")}
        )
        private val maxBytes = pins.maxOf { it.size }

        private fun verified(stream: InputStream, copy: OutputStream? = null): Pin? {
            val digest = MessageDigest.getInstance("SHA-256")
            val buffer = ByteArray(8192)
            var total = 0
            while (true) {
                val count = stream.read(buffer)
                if (count < 0) break
                total += count
                if (count == 0 || total > maxBytes) return null
                digest.update(buffer, 0, count)
                copy?.write(buffer, 0, count)
            }
            val hash = digest.digest().joinToString("") { (it.toInt() and 255).toString(16).padStart(2, '0') }
            return pins.firstOrNull { it.size == total && it.sha256 == hash }
        }

        @JvmStatic @Synchronized fun modelInfo(context: Context): ModelInfo {
            val file = File(context.filesDir, MODEL)
            try {
                if (file.isFile && pins.any { it.size.toLong() == file.length() }) {
                    file.inputStream().use { verified(it) }?.let {
                        return ModelInfo("user", it.version, it.size.toLong())
                    }
                }
            } catch (_: java.io.IOException) { /* Deleted or unreadable: try assets. */ }
            try {
                context.assets.open(MODEL).use { verified(it) }?.let {
                    return ModelInfo("asset", it.version, it.size.toLong())
                }
            } catch (_: java.io.IOException) { /* Optional asset. */ }
            return ModelInfo("none", "", 0L)
        }

        /** Caller owns the SAF stream. Never trust provider metadata or write to the live file. */
        @JvmStatic fun installModel(context: Context, stream: InputStream): Boolean {
            val temp = File.createTempFile("silero-", ".tmp", context.filesDir)
            try {
                temp.outputStream().use { output ->
                    if (verified(stream, output) == null) return false
                    output.fd.sync()
                }
                // Same-directory rename on Android replaces atomically; never unlink first.
                synchronized(this) {
                    if (!temp.renameTo(File(context.filesDir, MODEL))) throw java.io.IOException("rename")
                }
                return true
            } finally {
                temp.delete()
            }
        }

        @JvmStatic @Synchronized fun deleteModel(context: Context) {
            val file = File(context.filesDir, MODEL)
            if (file.exists() && !file.delete()) throw java.io.IOException("delete")
        }
    }

    private val frame = FloatArray(WINDOW)
    private var filled = 0
    private var detector: Vad? = null

    init {
        try {
            // Keep a verified user file in place until JNI has opened it.
            synchronized(Companion) {
                val source = modelInfo(context).source
                if (source == "none") return@synchronized
                val useFile = source == "user"
                val file = File(context.filesDir, MODEL)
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
