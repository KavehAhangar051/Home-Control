import { writeFile } from "node:fs/promises";
import path from "node:path";
import { prepareSpeakerVerification } from "./speaker-verification.mjs";

export async function prepareSherpaAsrEngine(sourceDirectory, packageName) {
  await prepareSpeakerVerification(sourceDirectory, packageName);
  const source = String.raw`package ${packageName}

import android.content.SharedPreferences
import com.k2fsa.sherpa.onnx.FeatureConfig
import com.k2fsa.sherpa.onnx.OfflineModelConfig
import com.k2fsa.sherpa.onnx.OfflineNemoEncDecCtcModelConfig
import com.k2fsa.sherpa.onnx.OfflineRecognizer
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig
import com.k2fsa.sherpa.onnx.OfflineTransducerModelConfig
import java.io.Closeable
import java.io.File
import java.util.UUID

/** One offline recognizer per worker. Detection/import never constructs a JNI object. */
class SherpaAsrEngine(dir: File) : Closeable {
    private class Layout(val kind: String, val tokens: String, val graphs: List<String>)

    companion object {
        private fun layout(dir: File): Layout? {
            val files = dir.listFiles()?.filter { it.isFile && it.length() > 0 } ?: return null
            val tokens = files.firstOrNull { it.name == "tokens.txt" } ?: return null
            val graphs = files.filter { it.name.endsWith(".onnx", true) }
                .sortedWith(compareBy<File> { !it.name.endsWith(".int8.onnx", true) }.thenBy { it.name })
            fun graph(prefix: String) = graphs.firstOrNull { it.name.startsWith(prefix, true) }?.absolutePath
            val rnnt = listOfNotNull(graph("encoder"), graph("decoder"), graph("joiner"))
            if (rnnt.size == 3) return Layout("nemo_transducer", tokens.absolutePath, rnnt)
            return Layout("nemo_ctc", tokens.absolutePath, listOf(graph("model") ?: return null))
        }

        @JvmStatic fun detectModelKind(dir: File): String? = layout(dir)?.kind

        private fun open(model: Layout): OfflineRecognizer {
            val optimalThreads = Runtime.getRuntime().availableProcessors().coerceIn(2, 4)
            val config = OfflineModelConfig(
                tokens = model.tokens,
                modelType = model.kind,
                numThreads = optimalThreads,
                provider = "cpu"
            )
            val isTransducer = model.kind == "nemo_transducer"
            if (isTransducer) {
                config.transducer = OfflineTransducerModelConfig(
                    encoder = model.graphs[0], decoder = model.graphs[1], joiner = model.graphs[2])
            } else {
                config.nemo = OfflineNemoEncDecCtcModelConfig(model = model.graphs.single())
            }
            // Leave NeMo feature normalization to the ONNX metadata (including empty normalize_type).
            // Use modified_beam_search on Transducer models for cleaner Persian subword decoding,
            // while keeping greedy_search on CTC models where beam search requires external LM.
            val engine = OfflineRecognizer(config = OfflineRecognizerConfig(
                featConfig = FeatureConfig(sampleRate = 16000, featureDim = 80),
                modelConfig = config,
                decodingMethod = if (isTransducer) "modified_beam_search" else "greedy_search",
                maxActivePaths = 4
            ))
            try {
                // v1.12.34 newFromFile can return zero; createStream dereferences it unchecked.
                val handle = OfflineRecognizer::class.java.getDeclaredField("ptr")
                handle.isAccessible = true
                check(handle.getLong(engine) != 0L)
                return engine
            } catch (failure: Throwable) {
                engine.release()
                throw failure
            }
        }
    }

    private var recognizer = runCatching { layout(dir)?.let { open(it) } }.getOrNull()
    private val trimBounds = IntArray(2)

    @Synchronized fun isAvailable(): Boolean = recognizer != null

    @JvmOverloads
    @Synchronized fun transcribePcm16(
        samples: ShortArray,
        offset: Int,
        length: Int,
        noiseFloorSq: Double = 900.0
    ): String {
        val engine = recognizer ?: return ""
        if (offset < 0 || length <= 0 || offset > samples.size - length) return ""
        return try {
            VoiceAudioDsp.trimSilenceBounds(samples, offset, length, noiseFloorSq, trimBounds)
            val trimStart = trimBounds[0]
            val trimLen = trimBounds[1]
            if (trimLen <= 0) return ""

            // Measure RMS & peak on trimmed speech to gently normalize faint far-field audio
            // without distorting already-loud speech.
            var sumSq = 0.0
            var peak = 0
            for (i in 0 until trimLen) {
                val v = samples[trimStart + i].toInt()
                sumSq += v.toDouble() * v.toDouble()
                val absV = if (v < 0) -v else v
                if (absV > peak) peak = absV
            }
            val rms = kotlin.math.sqrt(sumSq / trimLen.toDouble())
            val scale = if (rms in 120.0..2600.0 && peak > 0) {
                val targetScale = 3000.0 / rms
                val peakLimit = 29000.0 / peak.toDouble()
                kotlin.math.min(kotlin.math.min(targetScale, peakLimit), 3.2).toFloat() / 32768.0f
            } else {
                1.0f / 32768.0f
            }

            val pcm = FloatArray(trimLen) { i ->
                (samples[trimStart + i].toFloat() * scale).coerceIn(-0.99f, 0.99f)
            }
            val stream = engine.createStream()
            try {
                check(stream.ptr != 0L)
                stream.acceptWaveform(pcm, 16000)
                engine.decode(stream)
                VoiceAudioDsp.normalizePersianFast(engine.getResult(stream).text)
            } finally {
                stream.release()
            }
        } catch (_: Throwable) {
            close()
            ""
        }
    }

    @Synchronized override fun close() {
        val engine = recognizer ?: return
        recognizer = null
        runCatching { engine.release() }
    }
}

/** Share one synchronized native session between a paused service and manual recognition. */
object SherpaSessions {
    private class Entry(val engine: SherpaAsrEngine, var users: Int = 1)
    private val sessions = mutableMapOf<File, Entry>()

    @JvmStatic @Synchronized fun acquire(dir: File): SherpaAsrEngine? {
        val existing = sessions[dir]
        if (existing != null && existing.engine.isAvailable()) {
            existing.users++
            return existing.engine
        }
        val engine = SherpaAsrEngine(dir)
        if (!engine.isAvailable()) {
            engine.close()
            return null
        }
        sessions[dir] = Entry(engine)
        return engine
    }

    @JvmStatic @Synchronized fun release(engine: SherpaAsrEngine?) {
        if (engine == null) return
        val dir = sessions.entries.firstOrNull { it.value.engine === engine }?.key ?: return
        if (--sessions.getValue(dir).users == 0) {
            sessions.remove(dir)
            engine.close()
        }
    }
}

/** IDs never come from archive paths. Mutations are serialized by speechModelExecutor. */
class SherpaModelStore(filesDir: File, private val prefs: SharedPreferences) {
    private val root = File(filesDir, "sherpa_models")
    private companion object {
        const val ACTIVE = "active_sherpa_model_id"
        const val ENGINE = "speech_engine"
        const val NAME = ".sherpa-name"
        val idPattern = Regex("[a-f0-9]{32}")
    }

    class Model(val id: String, val name: String, val kind: String, val sizeBytes: Long, val active: Boolean)

    private fun directory(id: String): File? {
        if (!idPattern.matches(id)) return null
        val dir = File(root, id)
        return dir.takeIf { it.isDirectory && it.canonicalFile.parentFile == root.canonicalFile }
    }

    private fun activeId() = prefs.all[ACTIVE] as? String ?: ""
    private fun valid(id: String) = directory(id)?.let { SherpaAsrEngine.detectModelKind(it) } != null

    fun selectedDirectory(): File? {
        val snapshot = prefs.all
        if (snapshot[ENGINE] != "sherpa") return null
        return directory(snapshot[ACTIVE] as? String ?: return null)
            ?.takeIf { SherpaAsrEngine.detectModelKind(it) != null }
    }

    fun activeEngine(): String = if (selectedDirectory() != null) "sherpa" else "vosk"

    fun setEngine(engine: String) {
        require(engine == "vosk" || engine == "sherpa") { "موتور تشخیص گفتار نامعتبر است." }
        require(engine != "sherpa" || valid(activeId())) { "ابتدا یک مدل معتبر Sherpa-ONNX را فعال کنید." }
        prefs.edit().putString(ENGINE, engine).apply()
    }

    fun activate(id: String, hasActiveVosk: Boolean) {
        require(valid(id)) { "مدل انتخاب‌شده معتبر نیست." }
        // Publish the selected model and engine together before the service reloads.
        val editor = prefs.edit().putString(ACTIVE, id)
        if (!hasActiveVosk) editor.putString(ENGINE, "sherpa")
        editor.apply()
    }

    fun delete(id: String) {
        val dir = requireNotNull(directory(id)) { "مدل انتخاب‌شده پیدا نشد." }
        // Hide the entire model before cleanup, so partial deletes cannot become selectable.
        val trash = File(root, ".delete-" + id)
        synchronized(SherpaSessions::class.java) { check(dir.renameTo(trash)) }
        if (activeId() == id) prefs.edit().remove(ACTIVE).putString(ENGINE, "vosk").apply()
        check(trash.deleteRecursively())
    }

    fun models(): List<Model> {
        val active = activeId()
        return root.list().orEmpty().sorted().mapNotNull { id ->
            val dir = directory(id) ?: return@mapNotNull null
            val kind = SherpaAsrEngine.detectModelKind(dir) ?: return@mapNotNull null
            val label = File(dir, NAME)
            val name = if (label.isFile && label.length() in 1L..1024L) label.readText() else id
            val size = dir.walkTopDown().filter { it.isFile && it != label }.sumOf { it.length() }
            Model(id, name, kind, size, id == active)
        }
    }

    fun staging(): File = File(root, ".import-" + UUID.randomUUID()).also { check(it.mkdirs()) }

    fun install(staging: File, displayName: String?, activate: Boolean, hasActiveVosk: Boolean) {
        require(staging.parentFile == root && staging.name.startsWith(".import-"))
        val candidates = staging.walkTopDown().maxDepth(4)
            .onEnter { !it.name.equals("__MACOSX") }
            .filter { it.isDirectory && SherpaAsrEngine.detectModelKind(it) != null }.take(2).toList()
        require(candidates.size == 1) { "یک مدل شامل tokens.txt و فایل‌های ONNX مربوط به CTC یا RNNT انتخاب کنید." }
        val model = candidates.single()
        val name = (if (model == staging) displayName.orEmpty() else model.name)
            .replace(Regex("(?i)\\.zip$"), "").trim().take(160).ifBlank { "Sherpa-ONNX" }
        File(model, NAME).writeText(name)
        val id = UUID.randomUUID().toString().replace("-", "")
        check(model.renameTo(File(root, id)))
        if (activate) this.activate(id, hasActiveVosk)
    }
}
`;
  await writeFile(path.join(sourceDirectory, "SherpaAsrEngine.kt"), source);
}
