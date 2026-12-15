import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const SPEAKER_VERIFICATION_CLASS = "SpeakerVerification";

export async function prepareSpeakerVerification(sourceDirectory, packageName) {
  const targetPath = path.join(sourceDirectory, `${SPEAKER_VERIFICATION_CLASS}.kt`);
  const source = String.raw`package ${packageName}

import android.content.Context
import android.content.SharedPreferences
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.os.SystemClock
import com.k2fsa.sherpa.onnx.SpeakerEmbeddingExtractor
import com.k2fsa.sherpa.onnx.SpeakerEmbeddingExtractorConfig
import com.k2fsa.sherpa.onnx.SpeakerEmbeddingManager
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/**
 * Offline Speaker Verification engine built on sherpa-onnx (1.12.34)
 * SpeakerEmbeddingExtractor + SpeakerEmbeddingManager:
 * - Optional language-independent ONNX embedding model with pre-JNI validation
 * - Multi-profile voice enrollment supporting close-range and far-field room speech
 * - Low / Balanced / High thresholds plus Smart Mode (adaptive SNR, distance, duration & media guard)
 */
object SpeakerVerification {
    const val PREF_ENABLED = "always_on_speaker_verify_enabled"
    const val PREF_MODE = "always_on_speaker_verify_mode"

    private const val DIR_NAME = "speaker_verification"
    private const val MODEL_FILE = "speaker_embedding.onnx"
    private const val MODEL_META_FILE = "model_meta.json"
    private const val PROFILES_FILE = "profiles.json"

    private const val SAMPLE_RATE = 16000
    private const val MIN_MODEL_BYTES = 262_144L
    private const val MAX_MODEL_BYTES = 85L * 1024L * 1024L
    private const val MAX_PROFILES = 12
    private const val MAX_SAMPLES_PER_PROFILE = 5
    private const val MIN_ENROLL_VOICED_SAMPLES = 11_200 // 0.70s at 16 kHz
    private const val MAX_ENROLL_SAMPLES = 72_000 // 4.50s at 16 kHz

    data class ModelStatus(
        val installed: Boolean,
        val source: String,
        val modelName: String,
        val sizeBytes: Long,
        val embeddingDim: Int,
        val sha256Prefix: String
    )

    data class SpeakerProfile(
        val id: String,
        val name: String,
        val samples: List<FloatArray>,
        val centroid: FloatArray,
        val intraSpread: Float,
        val createdAt: Long,
        val updatedAt: Long
    )

    data class VerificationDecision(
        val enforced: Boolean,
        val verified: Boolean,
        val speakerId: String,
        val speakerName: String,
        val score: Float,
        val threshold: Float,
        val mode: String
    )

    data class EnrollmentOutcome(
        val profile: SpeakerProfile,
        val qualityScore: Float,
        val consistencyScore: Float
    )

    private val lock = Any()
    private var extractor: SpeakerEmbeddingExtractor? = null
    private var manager: SpeakerEmbeddingManager? = null
    private var loadedModelStamp: String = ""
    private var cachedProfiles: List<SpeakerProfile> = emptyList()
    private var profilesLoaded = false

    @Volatile
    private var lastDecision: VerificationDecision? = null

    private fun storageDir(context: Context): File =
        File(context.filesDir, DIR_NAME).apply { if (!exists()) mkdirs() }

    private fun modelFile(context: Context): File = File(storageDir(context), MODEL_FILE)
    private fun modelMetaFile(context: Context): File = File(storageDir(context), MODEL_META_FILE)
    private fun profilesFile(context: Context): File = File(storageDir(context), PROFILES_FILE)

    private fun prefs(context: Context): SharedPreferences =
        context.getSharedPreferences(AlwaysOnVoiceService.SPEECH_MODEL_PREFS, Context.MODE_PRIVATE)

    @JvmStatic
    fun isEnabled(context: Context): Boolean =
        prefs(context).getBoolean(PREF_ENABLED, false)

    @JvmStatic
    fun getMode(context: Context): String {
        val raw = prefs(context).getString(PREF_MODE, "smart") ?: "smart"
        return when (raw) {
            "low", "balanced", "high", "smart" -> raw
            else -> "smart"
        }
    }

    @JvmStatic
    fun setConfig(context: Context, enabled: Boolean?, mode: String?) {
        val editor = prefs(context).edit()
        if (enabled != null) {
            editor.putBoolean(PREF_ENABLED, enabled)
        }
        if (mode != null && (mode == "low" || mode == "balanced" || mode == "high" || mode == "smart")) {
            editor.putString(PREF_MODE, mode)
        }
        editor.apply()
    }

    @JvmStatic
    fun getLastDecision(): VerificationDecision? = lastDecision

    /** Validates binary ONNX protobuf structure before entering native JNI loaders. */
    @JvmStatic
    fun isValidOnnxHeader(header: ByteArray, length: Int): Boolean {
        if (length < 16) return false
        val b0 = header[0].toInt() and 0xFF
        val b1 = header[1].toInt() and 0xFF
        // Reject ZIP archives, XML/HTML markup, JSON text, ELF, and DEX files
        if (b0 == 0x50 && b1 == 0x4B) return false // PK..
        if (b0 == 0x3C || b0 == 0x7B || b0 == 0x5B) return false // '<', '{', '['
        if (b0 == 0x7F && b1 == 0x45) return false // ELF
        if (b0 == 0x64 && b1 == 0x65) return false // dex
        val fieldNumber = b0 ushr 3
        val wireType = b0 and 0x07
        if (fieldNumber !in 1..15 || wireType !in 0..5) return false
        val asciiWindow = String(header, 0, min(length, 512), Charsets.ISO_8859_1)
        return asciiWindow.contains("onnx", ignoreCase = true) ||
            asciiWindow.contains("sherpa", ignoreCase = true) ||
            asciiWindow.contains("wespeaker", ignoreCase = true) ||
            asciiWindow.contains("speaker", ignoreCase = true) ||
            asciiWindow.contains("pytorch", ignoreCase = true) ||
            asciiWindow.contains("ir_version", ignoreCase = true) ||
            (fieldNumber == 1 && wireType == 0)
    }

    private fun openExtractor(modelPath: String, useAssets: Boolean, context: Context): SpeakerEmbeddingExtractor? {
        return try {
            val config = SpeakerEmbeddingExtractorConfig(
                model = modelPath,
                numThreads = 2,
                debug = false,
                provider = "cpu"
            )
            val created = if (useAssets) {
                SpeakerEmbeddingExtractor(assetManager = context.assets, config = config)
            } else {
                SpeakerEmbeddingExtractor(config = config)
            }
            val ptrField = SpeakerEmbeddingExtractor::class.java.getDeclaredField("ptr")
            ptrField.isAccessible = true
            val ptr = ptrField.getLong(created)
            val dim = created.dim()
            if (ptr == 0L || dim !in 64..1024) {
                created.release()
                null
            } else {
                created
            }
        } catch (_: Throwable) {
            null
        }
    }

    @JvmStatic
    fun modelStatus(context: Context): ModelStatus {
        val userFile = modelFile(context)
        if (userFile.isFile && userFile.length() in MIN_MODEL_BYTES..MAX_MODEL_BYTES) {
            val meta = readModelMeta(context)
            return ModelStatus(
                installed = true,
                source = "user",
                modelName = meta.optString("name", "مدل تشخیص گوینده"),
                sizeBytes = userFile.length(),
                embeddingDim = meta.optInt("dim", 0),
                sha256Prefix = meta.optString("sha256", "").take(12)
            )
        }
        try {
            context.assets.open(MODEL_FILE).use { stream ->
                val header = ByteArray(512)
                val read = stream.read(header)
                if (read >= 16 && isValidOnnxHeader(header, read)) {
                    return ModelStatus(
                        installed = true,
                        source = "asset",
                        modelName = "مدل داخلی برنامه",
                        sizeBytes = 0L,
                        embeddingDim = 0,
                        sha256Prefix = "asset"
                    )
                }
            }
        } catch (_: IOException) {}
        return ModelStatus(
            installed = false,
            source = "none",
            modelName = "",
            sizeBytes = 0L,
            embeddingDim = 0,
            sha256Prefix = ""
        )
    }

    private fun readModelMeta(context: Context): JSONObject {
        val metaFile = modelMetaFile(context)
        if (!metaFile.isFile) return JSONObject()
        return try {
            JSONObject(metaFile.readText(Charsets.UTF_8))
        } catch (_: Exception) {
            JSONObject()
        }
    }

    @JvmStatic
    fun installModel(context: Context, stream: InputStream, displayName: String?): ModelStatus {
        val dir = storageDir(context)
        val temp = File.createTempFile("spk-model-", ".tmp", dir)
        try {
            val digest = MessageDigest.getInstance("SHA-256")
            val buffer = ByteArray(16 * 1024)
            var totalBytes = 0L
            val header = ByteArray(512)
            var headerFilled = 0

            FileOutputStream(temp).use { out ->
                while (true) {
                    val count = stream.read(buffer)
                    if (count < 0) break
                    if (count == 0) continue
                    totalBytes += count
                    if (totalBytes > MAX_MODEL_BYTES) {
                        throw IllegalArgumentException("حجم فایل مدل از سقف مجاز (۸۵ مگابایت) بیشتر است.")
                    }
                    if (headerFilled < header.size) {
                        val copyLen = min(count, header.size - headerFilled)
                        System.arraycopy(buffer, 0, header, headerFilled, copyLen)
                        headerFilled += copyLen
                    }
                    digest.update(buffer, 0, count)
                    out.write(buffer, 0, count)
                }
                out.fd.sync()
            }

            if (totalBytes < MIN_MODEL_BYTES || !isValidOnnxHeader(header, headerFilled)) {
                throw IllegalArgumentException("فایل انتخاب‌شده یک مدل ONNX معتبر برای تشخیص هویت گوینده نیست.")
            }

            val probe = openExtractor(temp.absolutePath, useAssets = false, context = context)
                ?: throw IllegalArgumentException("مدل ONNX توسط موتور صوتی قابل بارگذاری نیست؛ فایل را بررسی کنید.")
            val dim = probe.dim()
            probe.release()

            val hashHex = digest.digest().joinToString("") { (it.toInt() and 0xFF).toString(16).padStart(2, '0') }
            val cleanName = (displayName ?: "speaker_embedding.onnx")
                .trim()
                .removeSuffix(".onnx")
                .ifBlank { "مدل تشخیص گوینده" }
                .take(80)

            synchronized(lock) {
                releaseNativeLocked()
                val target = modelFile(context)
                if (!temp.renameTo(target)) {
                    throw IOException("ذخیره فایل مدل ناموفق بود.")
                }
                val meta = JSONObject()
                    .put("name", cleanName)
                    .put("sizeBytes", totalBytes)
                    .put("dim", dim)
                    .put("sha256", hashHex)
                    .put("installedAt", System.currentTimeMillis())
                writeAtomicText(modelMetaFile(context), meta.toString())
                profilesLoaded = false
            }
            return modelStatus(context)
        } finally {
            if (temp.exists()) temp.delete()
        }
    }

    @JvmStatic
    fun deleteModel(context: Context) {
        synchronized(lock) {
            releaseNativeLocked()
            val file = modelFile(context)
            if (file.exists() && !file.delete()) {
                throw IOException("حذف فایل مدل گوینده ناموفق بود.")
            }
            modelMetaFile(context).delete()
        }
    }

    private fun releaseNativeLocked() {
        try { manager?.release() } catch (_: Throwable) {}
        manager = null
        try { extractor?.release() } catch (_: Throwable) {}
        extractor = null
        loadedModelStamp = ""
    }

    @JvmStatic
    fun release() {
        synchronized(lock) {
            releaseNativeLocked()
        }
    }

    private fun ensureEngineLocked(context: Context): Boolean {
        val status = modelStatus(context)
        if (!status.installed) {
            releaseNativeLocked()
            return false
        }
        val stamp = if (status.source == "user") {
            val f = modelFile(context)
            "user:" + f.length() + ":" + f.lastModified()
        } else {
            "asset"
        }
        if (extractor != null && manager != null && stamp == loadedModelStamp) {
            return true
        }
        releaseNativeLocked()
        val created = if (status.source == "user") {
            openExtractor(modelFile(context).absolutePath, useAssets = false, context = context)
        } else {
            openExtractor(MODEL_FILE, useAssets = true, context = context)
        } ?: return false

        val dim = created.dim()
        val mgr = try {
            SpeakerEmbeddingManager(dim)
        } catch (_: Throwable) {
            created.release()
            return false
        }

        extractor = created
        manager = mgr
        loadedModelStamp = stamp
        rebuildManagerProfilesLocked(context, dim)
        return true
    }

    private fun rebuildManagerProfilesLocked(context: Context, dim: Int) {
        val mgr = manager ?: return
        for (existingName in mgr.allSpeakerNames()) {
            mgr.remove(existingName)
        }
        val profiles = loadProfilesLocked(context)
        for (profile in profiles) {
            val validVectors = profile.samples.filter { it.size == dim }
            if (validVectors.isNotEmpty()) {
                mgr.add(profile.id, validVectors.toTypedArray())
            }
        }
    }

    private fun loadProfilesLocked(context: Context): List<SpeakerProfile> {
        if (profilesLoaded) return cachedProfiles
        val file = profilesFile(context)
        if (!file.isFile) {
            cachedProfiles = emptyList()
            profilesLoaded = true
            return cachedProfiles
        }
        return try {
            val root = JSONObject(file.readText(Charsets.UTF_8))
            val arr = root.optJSONArray("profiles") ?: JSONArray()
            val list = ArrayList<SpeakerProfile>(arr.length())
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optString("id", "").trim()
                val name = obj.optString("name", "").trim()
                if (id.isEmpty() || name.isEmpty()) continue
                val samplesArr = obj.optJSONArray("samples") ?: JSONArray()
                val samples = ArrayList<FloatArray>(samplesArr.length())
                for (s in 0 until samplesArr.length()) {
                    val vecArr = samplesArr.optJSONArray(s) ?: continue
                    val vec = FloatArray(vecArr.length()) { idx -> vecArr.optDouble(idx, 0.0).toFloat() }
                    if (vec.isNotEmpty()) samples.add(l2Normalize(vec))
                }
                val centroidArr = obj.optJSONArray("centroid")
                val centroid = if (centroidArr != null && centroidArr.length() > 0) {
                    l2Normalize(FloatArray(centroidArr.length()) { idx -> centroidArr.optDouble(idx, 0.0).toFloat() })
                } else if (samples.isNotEmpty()) {
                    computeCentroid(samples)
                } else {
                    FloatArray(0)
                }
                val spread = obj.optDouble("intraSpread", computeIntraSpread(samples, centroid).toDouble()).toFloat()
                list.add(
                    SpeakerProfile(
                        id = id,
                        name = name,
                        samples = samples,
                        centroid = centroid,
                        intraSpread = spread,
                        createdAt = obj.optLong("createdAt", System.currentTimeMillis()),
                        updatedAt = obj.optLong("updatedAt", System.currentTimeMillis())
                    )
                )
            }
            cachedProfiles = list
            profilesLoaded = true
            list
        } catch (_: Exception) {
            cachedProfiles = emptyList()
            profilesLoaded = true
            emptyList()
        }
    }

    private fun saveProfilesLocked(context: Context, profiles: List<SpeakerProfile>) {
        val arr = JSONArray()
        for (p in profiles) {
            val samplesArr = JSONArray()
            for (vec in p.samples) {
                val vArr = JSONArray()
                for (f in vec) vArr.put(f.toDouble())
                samplesArr.put(vArr)
            }
            val cArr = JSONArray()
            for (f in p.centroid) cArr.put(f.toDouble())
            val obj = JSONObject()
                .put("id", p.id)
                .put("name", p.name)
                .put("samples", samplesArr)
                .put("centroid", cArr)
                .put("intraSpread", p.intraSpread.toDouble())
                .put("createdAt", p.createdAt)
                .put("updatedAt", p.updatedAt)
            arr.put(obj)
        }
        val root = JSONObject().put("version", 1).put("profiles", arr)
        writeAtomicText(profilesFile(context), root.toString())
        cachedProfiles = profiles
        profilesLoaded = true
        val dim = extractor?.dim() ?: 0
        if (dim > 0) rebuildManagerProfilesLocked(context, dim)
    }

    private fun writeAtomicText(target: File, text: String) {
        val dir = target.parentFile ?: return
        if (!dir.exists()) dir.mkdirs()
        val temp = File.createTempFile("spk-", ".tmp", dir)
        try {
            FileOutputStream(temp).use { out ->
                out.write(text.toByteArray(Charsets.UTF_8))
                out.fd.sync()
            }
            if (!temp.renameTo(target)) {
                throw IOException("خطا در ذخیره‌سازی اتمی فایل.")
            }
        } finally {
            if (temp.exists()) temp.delete()
        }
    }

    @JvmStatic
    fun listProfiles(context: Context): List<SpeakerProfile> {
        synchronized(lock) {
            return loadProfilesLocked(context).toList()
        }
    }

    @JvmStatic
    fun createProfile(context: Context, rawName: String): SpeakerProfile {
        val name = rawName.trim().take(40)
        require(name.length >= 2) { "نام پروفایل باید حداقل ۲ حرف باشد." }
        synchronized(lock) {
            val current = loadProfilesLocked(context).toMutableList()
            require(current.size < MAX_PROFILES) { "حداکثر ۱۲ پروفایل صوتی قابل ثبت است." }
            require(current.none { it.name.equals(name, ignoreCase = true) }) {
                "پروفایلی با این نام قبلاً ثبت شده است."
            }
            val now = System.currentTimeMillis()
            val profile = SpeakerProfile(
                id = UUID.randomUUID().toString().replace("-", ""),
                name = name,
                samples = emptyList(),
                centroid = FloatArray(0),
                intraSpread = 0f,
                createdAt = now,
                updatedAt = now
            )
            current.add(profile)
            saveProfilesLocked(context, current)
            return profile
        }
    }

    @JvmStatic
    fun resetProfileSamples(context: Context, profileId: String): SpeakerProfile {
        synchronized(lock) {
            val current = loadProfilesLocked(context).toMutableList()
            val idx = current.indexOfFirst { it.id == profileId }
            require(idx >= 0) { "پروفایل صوتی پیدا نشد." }
            val updated = current[idx].copy(
                samples = emptyList(),
                centroid = FloatArray(0),
                intraSpread = 0f,
                updatedAt = System.currentTimeMillis()
            )
            current[idx] = updated
            saveProfilesLocked(context, current)
            return updated
        }
    }

    @JvmStatic
    fun deleteProfile(context: Context, profileId: String) {
        synchronized(lock) {
            val current = loadProfilesLocked(context).toMutableList()
            val removed = current.removeAll { it.id == profileId }
            require(removed) { "پروفایل صوتی پیدا نشد." }
            saveProfilesLocked(context, current)
        }
    }

    /** Captures a single spoken enrollment phrase (close or room-distance) and appends its embedding. */
    @JvmStatic
    fun enrollFromMicrophone(context: Context, profileId: String): EnrollmentOutcome {
        synchronized(lock) {
            require(ensureEngineLocked(context)) {
                "ابتدا فایل مدل تشخیص گوینده (ONNX) را وارد کنید."
            }
            val profiles = loadProfilesLocked(context)
            require(profiles.any { it.id == profileId }) { "پروفایل انتخاب‌شده پیدا نشد." }
        }

        AlwaysOnVoiceService.setPausedForPushToTalk(true)
        try {
            val deadline = SystemClock.elapsedRealtime() + 1800L
            while (AlwaysOnVoiceService.microphoneBusy() && SystemClock.elapsedRealtime() < deadline) {
                Thread.sleep(15L)
            }
            if (AlwaysOnVoiceService.microphoneBusy()) {
                throw IOException("میکروفون در حال استفاده است؛ چند لحظه بعد دوباره تلاش کنید.")
            }

            val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            val minBuf = AudioRecord.getMinBufferSize(
                SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT
            )
            val stopFlag = AtomicBoolean(false)
            val record = AlwaysOnVoiceService.createAudioRecord(max(minBuf * 4, 8192), audioManager, stopFlag)
                ?: throw IOException("دسترسی به میکروفون برقرار نشد.")

            val captured = ShortArray(MAX_ENROLL_SAMPLES)
            var capturedLen = 0
            var voicedSamples = 0
            var lastVoicedAt = 0
            var totalVoicedEnergy = 0.0
            val frame = ShortArray(512)
            val metrics = DoubleArray(3)
            val dcState = FloatArray(2)
            var gain = 1.0
            var floorPower = 625.0

            try {
                val startMs = SystemClock.elapsedRealtime()
                while (capturedLen < MAX_ENROLL_SAMPLES && (SystemClock.elapsedRealtime() - startMs) < 5200L) {
                    val read = record.read(frame, 0, frame.size)
                    if (read < 0) throw IOException("خطا در خواندن صدای میکروفون.")
                    if (read == 0) {
                        Thread.sleep(8L)
                        continue
                    }
                    VoiceAudioDsp.applyDcBlockInPlace(frame, 0, read, dcState)
                    VoiceAudioDsp.analyzePcmFrame(frame, 0, read, metrics)
                    val rawPower = metrics[0]
                    val speechBand = metrics[1] in 0.010..0.52 && metrics[2] in 0.020..1.65
                    gain = VoiceAudioDsp.preGain(frame, 0, read, rawPower, floorPower, speechBand, gain)
                    VoiceAudioDsp.analyzePcmFrame(frame, 0, read, metrics)
                    val boostedPower = metrics[0]

                    val copyLen = min(read, captured.size - capturedLen)
                    System.arraycopy(frame, 0, captured, capturedLen, copyLen)
                    capturedLen += copyLen

                    if (speechBand && boostedPower >= max(220.0, floorPower * 1.4)) {
                        voicedSamples += copyLen
                        lastVoicedAt = capturedLen
                        totalVoicedEnergy += boostedPower
                    } else {
                        floorPower = (0.95 * floorPower + 0.05 * rawPower).coerceIn(144.0, 900_000.0)
                    }

                    // Auto-stop once >= 0.9s of speech was spoken followed by 750ms pause
                    if (voicedSamples >= 14_400 && (capturedLen - lastVoicedAt) >= 12_000) {
                        break
                    }
                }
            } finally {
                AlwaysOnVoiceService.closeRecorder(record)
            }

            if (voicedSamples < MIN_ENROLL_VOICED_SAMPLES) {
                throw IllegalArgumentException("صدای کافی دریافت نشد؛ یک جمله کوتاه مانند «هی خانه چراغ را روشن کن» بگویید.")
            }

            val avgRms = sqrt(totalVoicedEnergy / max(1, voicedSamples / 512))
            val qualityScore = (avgRms / 2400.0).coerceIn(0.35, 1.0).toFloat()

            synchronized(lock) {
                require(ensureEngineLocked(context)) { "موتور تشخیص گوینده آماده نیست." }
                val ext = extractor ?: throw IllegalStateException("موتور تشخیص گوینده در دسترس نیست.")
                val bounds = IntArray(2)
                VoiceAudioDsp.trimSilenceBounds(captured, 0, capturedLen, floorPower, bounds)
                val embedding = computeEmbeddingLocked(ext, captured, bounds[0], bounds[1])
                    ?: throw IllegalArgumentException("استخراج امضای صوتی انجام نشد؛ دوباره تلاش کنید.")

                val current = loadProfilesLocked(context).toMutableList()
                val idx = current.indexOfFirst { it.id == profileId }
                require(idx >= 0) { "پروفایل صوتی پیدا نشد." }
                val profile = current[idx]

                val validExisting = profile.samples.filter { it.size == embedding.size }
                val consistency = if (validExisting.isNotEmpty() && profile.centroid.size == embedding.size) {
                    cosineSimilarity(embedding, profile.centroid)
                } else {
                    1.0f
                }
                if (validExisting.isNotEmpty() && consistency < 0.22f) {
                    throw IllegalArgumentException("این نمونه با صدای قبلی این پروفایل هم‌خوانی نداشت؛ در محیط آرام‌تر دوباره ضبط کنید.")
                }

                val updatedSamples = (validExisting + embedding).takeLast(MAX_SAMPLES_PER_PROFILE)
                val updatedCentroid = computeCentroid(updatedSamples)
                val updatedSpread = computeIntraSpread(updatedSamples, updatedCentroid)
                val updatedProfile = profile.copy(
                    samples = updatedSamples,
                    centroid = updatedCentroid,
                    intraSpread = updatedSpread,
                    updatedAt = System.currentTimeMillis()
                )
                current[idx] = updatedProfile
                saveProfilesLocked(context, current)
                return EnrollmentOutcome(
                    profile = updatedProfile,
                    qualityScore = qualityScore,
                    consistencyScore = consistency.coerceIn(0f, 1f)
                )
            }
        } finally {
            AlwaysOnVoiceService.setPausedForPushToTalk(false)
        }
    }

    private fun computeEmbeddingLocked(
        ext: SpeakerEmbeddingExtractor,
        pcm16: ShortArray,
        offset: Int,
        length: Int
    ): FloatArray? {
        if (offset < 0 || length <= 0 || offset > pcm16.size - length) return null
        val stream = ext.createStream()
        return try {
            val floatSamples = FloatArray(length) { idx -> pcm16[offset + idx] / 32768.0f }
            stream.acceptWaveform(samples = floatSamples, sampleRate = SAMPLE_RATE)
            stream.inputFinished()
            if (!ext.isReady(stream)) return null
            val raw = ext.compute(stream)
            if (raw.isEmpty()) null else l2Normalize(raw)
        } catch (_: Throwable) {
            null
        } finally {
            try { stream.release() } catch (_: Throwable) {}
        }
    }

    /**
     * Verifies whether the spoken command PCM belongs to an enrolled speaker.
     * Returns verified=true without blocking whenever verification is disabled,
     * no ONNX speaker model is installed, or zero profiles have enrolled samples.
     */
    @JvmStatic
    fun verifyUtterance(
        context: Context,
        pcm16: ShortArray,
        length: Int,
        meanPower: Double,
        noiseFloorSq: Double,
        speakerPlaying: Boolean
    ): VerificationDecision {
        val mode = getMode(context)
        if (!isEnabled(context)) {
            val pass = VerificationDecision(false, true, "", "", 1f, 0f, mode)
            lastDecision = pass
            return pass
        }

        synchronized(lock) {
            if (!ensureEngineLocked(context)) {
                val pass = VerificationDecision(false, true, "", "", 1f, 0f, mode)
                lastDecision = pass
                return pass
            }
            val ext = extractor ?: return VerificationDecision(false, true, "", "", 1f, 0f, mode)
            val mgr = manager ?: return VerificationDecision(false, true, "", "", 1f, 0f, mode)
            val enrolled = loadProfilesLocked(context).filter { it.samples.any { s -> s.size == ext.dim() } }
            if (enrolled.isEmpty()) {
                val pass = VerificationDecision(false, true, "", "", 1f, 0f, mode)
                lastDecision = pass
                return pass
            }

            val clampedLen = min(length, pcm16.size)
            val bounds = IntArray(2)
            VoiceAudioDsp.trimSilenceBounds(pcm16, 0, clampedLen, noiseFloorSq, bounds)
            val probe = computeEmbeddingLocked(ext, pcm16, bounds[0], bounds[1])
            if (probe == null) {
                val fail = VerificationDecision(true, false, "", "", 0f, 0.45f, mode)
                lastDecision = fail
                return fail
            }

            var bestProfile: SpeakerProfile? = null
            var bestScore = -1f
            for (profile in enrolled) {
                val validSamples = profile.samples.filter { it.size == probe.size }
                if (validSamples.isEmpty()) continue
                val centroidScore = if (profile.centroid.size == probe.size) {
                    cosineSimilarity(probe, profile.centroid)
                } else {
                    0f
                }
                var maxSampleScore = -1f
                for (sample in validSamples) {
                    val s = cosineSimilarity(probe, sample)
                    if (s > maxSampleScore) maxSampleScore = s
                }
                val combined = 0.65f * centroidScore + 0.35f * maxSampleScore
                if (combined > bestScore) {
                    bestScore = combined
                    bestProfile = profile
                }
            }

            val durationSec = min(length, pcm16.size).toDouble() / SAMPLE_RATE.toDouble()
            val threshold = computeEffectiveThreshold(
                mode = mode,
                meanPower = meanPower,
                noiseFloorSq = noiseFloorSq,
                durationSec = durationSec,
                intraSpread = bestProfile?.intraSpread ?: 0f,
                speakerPlaying = speakerPlaying
            )

            val nativeMatchId = try {
                mgr.search(probe, threshold)
            } catch (_: Throwable) {
                ""
            }

            val matchedProfile = if (nativeMatchId.isNotEmpty()) {
                enrolled.firstOrNull { it.id == nativeMatchId } ?: bestProfile
            } else if (bestScore >= threshold) {
                bestProfile
            } else {
                null
            }

            val verified = matchedProfile != null
            val decision = VerificationDecision(
                enforced = true,
                verified = verified,
                speakerId = matchedProfile?.id ?: "",
                speakerName = matchedProfile?.name ?: "",
                score = bestScore.coerceIn(-1f, 1f),
                threshold = threshold,
                mode = mode
            )
            lastDecision = decision
            return decision
        }
    }

    /**
     * Smart Mode dynamically adapts the cosine similarity threshold for real-world home acoustics:
     * - Relaxes slightly for far-field low-RMS / moderate-SNR speech and short commands
     * - Calibrates using the speaker's own multi-sample enrollment dispersion
     * - Tightens when speaker media/TV playback is active or SNR is severely degraded
     */
    @JvmStatic
    fun computeEffectiveThreshold(
        mode: String,
        meanPower: Double,
        noiseFloorSq: Double,
        durationSec: Double,
        intraSpread: Float,
        speakerPlaying: Boolean
    ): Float {
        return when (mode) {
            "low" -> 0.36f
            "balanced" -> 0.46f
            "high" -> 0.58f
            else -> {
                var threshold = 0.45f
                val safePower = max(meanPower, 1.0)
                val safeFloor = max(noiseFloorSq, 144.0)
                val snrDb = 10.0 * log10(safePower / safeFloor)
                val rms = sqrt(safePower)

                // Far-field room distance relief when speech is clean but attenuated
                if (rms < 900.0 && snrDb >= 5.0) {
                    val distanceFactor = ((900.0 - rms).coerceIn(0.0, 750.0) / 750.0).toFloat()
                    threshold -= 0.07f * distanceFactor
                }

                // Short command relief (0.5s .. 1.4s)
                if (durationSec in 0.5..1.4) {
                    val shortFactor = ((1.4 - durationSec) / 0.9).toFloat()
                    threshold -= 0.025f * shortFactor
                }

                // Calibrate against speaker's own enrollment variance across distances
                threshold -= min(0.025f, max(0f, intraSpread) * 0.15f)

                // Anti-TV / speaker playback & heavy background noise guard
                if (speakerPlaying) {
                    threshold += 0.07f
                }
                if (snrDb < 4.5) {
                    threshold += 0.05f
                }

                threshold.coerceIn(0.34f, 0.62f)
            }
        }
    }

    @JvmStatic
    fun l2Normalize(vector: FloatArray): FloatArray {
        var normSq = 0.0
        for (v in vector) normSq += v.toDouble() * v.toDouble()
        if (normSq <= 1e-12) return vector.copyOf()
        val invNorm = (1.0 / sqrt(normSq)).toFloat()
        return FloatArray(vector.size) { idx -> vector[idx] * invNorm }
    }

    @JvmStatic
    fun cosineSimilarity(a: FloatArray, b: FloatArray): Float {
        if (a.isEmpty() || a.size != b.size) return 0f
        var dot = 0.0
        var normA = 0.0
        var normB = 0.0
        for (i in a.indices) {
            val va = a[i].toDouble()
            val vb = b[i].toDouble()
            dot += va * vb
            normA += va * va
            normB += vb * vb
        }
        val denom = sqrt(normA) * sqrt(normB)
        return if (denom <= 1e-12) 0f else (dot / denom).toFloat()
    }

    @JvmStatic
    fun computeCentroid(samples: List<FloatArray>): FloatArray {
        if (samples.isEmpty()) return FloatArray(0)
        val dim = samples[0].size
        val sum = DoubleArray(dim)
        var count = 0
        for (vec in samples) {
            if (vec.size != dim) continue
            for (i in 0 until dim) sum[i] += vec[i].toDouble()
            count++
        }
        if (count == 0) return FloatArray(0)
        val avg = FloatArray(dim) { idx -> (sum[idx] / count.toDouble()).toFloat() }
        return l2Normalize(avg)
    }

    @JvmStatic
    fun computeIntraSpread(samples: List<FloatArray>, centroid: FloatArray): Float {
        if (samples.size < 2 || centroid.isEmpty()) return 0f
        var distSum = 0f
        var count = 0
        for (vec in samples) {
            if (vec.size != centroid.size) continue
            distSum += (1f - cosineSimilarity(vec, centroid)).coerceIn(0f, 1f)
            count++
        }
        return if (count == 0) 0f else (distSum / count.toFloat()).coerceIn(0f, 0.25f)
    }
}
`;

  let existing = null;
  try {
    existing = await readFile(targetPath, "utf8");
  } catch {
    // Generated Android project does not yet contain SpeakerVerification.kt.
  }

  if (existing !== source) {
    await writeFile(targetPath, source);
    console.info("[Android] Generated Kotlin SpeakerVerification engine.");
  }
}
