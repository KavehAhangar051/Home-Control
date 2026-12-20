import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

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
import android.util.Log
import com.k2fsa.sherpa.onnx.SileroVadModelConfig
import com.k2fsa.sherpa.onnx.Vad
import com.k2fsa.sherpa.onnx.VadModelConfig
import java.io.Closeable
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.security.MessageDigest

class SileroVadGate @JvmOverloads constructor(
    context: Context,
    sensitivity: String = "balanced"
) : Closeable {
    class ModelInfo(val source: String, val version: String, val sizeBytes: Long)

    companion object {
        private const val TAG = "SileroVadGate"
        private const val WINDOW = 512
        const val MODEL = "silero_vad.onnx"
        const val RECOMMENDED_VERSION = "${models[0].version}"
        private class Pin(val version: String, val size: Int, val sha256: String)
        private val pins = listOf(
${models.map(({ version, size, sha256 }) => `            Pin("${version}", ${size}, "${sha256}")`).join(",\n")}
        )
        private val maxBytes = pins.maxOf { it.size }
        private var cachedUserStamp: String = ""
        private var cachedUserInfo: ModelInfo? = null
        private var cachedAssetInfo: ModelInfo? = null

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
                    val stamp = "${"$"}{file.length()}:${"$"}{file.lastModified()}"
                    val cached = cachedUserInfo
                    if (stamp == cachedUserStamp && cached != null) return cached
                    file.inputStream().use { verified(it) }?.let {
                        return ModelInfo("user", it.version, it.size.toLong()).also { info ->
                            cachedUserStamp = stamp
                            cachedUserInfo = info
                        }
                    }
                    cachedUserStamp = ""
                    cachedUserInfo = null
                } else {
                    cachedUserStamp = ""
                    cachedUserInfo = null
                }
            } catch (_: java.io.IOException) {
                cachedUserStamp = ""
                cachedUserInfo = null
            }
            cachedAssetInfo?.let { return it }
            try {
                context.assets.open(MODEL).use { verified(it) }?.let {
                    return ModelInfo("asset", it.version, it.size.toLong()).also { info ->
                        cachedAssetInfo = info
                    }
                }
            } catch (_: java.io.IOException) {}
            return ModelInfo("none", "", 0L)
        }

        @JvmStatic fun installModel(context: Context, stream: InputStream): Boolean {
            val temp = File.createTempFile("silero-", ".tmp", context.filesDir)
            try {
                temp.outputStream().use { output ->
                    if (verified(stream, output) == null) return false
                    output.fd.sync()
                }
                synchronized(this) {
                    if (!temp.renameTo(File(context.filesDir, MODEL))) throw java.io.IOException("rename")
                    cachedUserStamp = ""
                    cachedUserInfo = null
                }
                return true
            } finally {
                temp.delete()
            }
        }

        @JvmStatic @Synchronized fun deleteModel(context: Context) {
            cachedUserStamp = ""
            cachedUserInfo = null
            val file = File(context.filesDir, MODEL)
            if (file.exists() && !file.delete()) throw java.io.IOException("delete")
        }
    }

    private val frame = FloatArray(WINDOW)
    private var filled = 0
    private var dirty = false
    private var detector: Vad? = null

    init {
        try {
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
                        minSpeechDuration = 0.06f,
                        minSilenceDuration = 0.16f,
                        maxSpeechDuration = 10.0f,
                        threshold = when (sensitivity) {
                            "quiet" -> 0.30f
                            "noisy" -> 0.52f
                            else -> 0.38f
                        }
                    )
                )
                detector = Vad(assetManager = if (useFile) null else context.assets, config = config)
                detector?.reset()
                dirty = false
            }
        } catch (error: Throwable) {
            Log.w(TAG, "init failed: ${"$"}{error.javaClass.simpleName}: ${"$"}{error.message}")
            close()
        }
    }

    @Synchronized fun isAvailable(): Boolean = detector != null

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
                dirty = true
                vad.acceptWaveform(frame)
                if (vad.isSpeechDetected()) detected = true
                while (!vad.empty()) vad.pop()
            }
        } catch (error: Throwable) {
            Log.w(TAG, "acceptPcm16 failed: ${"$"}{error.javaClass.simpleName}: ${"$"}{error.message}")
            close()
            return false
        }
        return detected
    }

    @Synchronized fun reset() {
        if (!dirty && filled == 0) return
        frame.fill(0f)
        filled = 0
        dirty = false
        try {
            detector?.reset()
        } catch (error: Throwable) {
            Log.w(TAG, "reset failed: ${"$"}{error.javaClass.simpleName}: ${"$"}{error.message}")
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
        } catch (_: Throwable) {}
    }
}
`;
  await writeFile(path.join(sourceDirectory, "SileroVadGate.kt"), source);
}
