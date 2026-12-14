import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const VOICE_AUDIO_DSP_CLASS = "VoiceAudioDsp";
const KOTLIN_VOICE_PLUGIN_CLASS = "KotlinVoicePlugin";

export async function prepareKotlinVoiceEngine(sourceDirectory, packageName) {
  const dspPath = path.join(sourceDirectory, `${VOICE_AUDIO_DSP_CLASS}.kt`);
  const pluginPath = path.join(sourceDirectory, `${KOTLIN_VOICE_PLUGIN_CLASS}.kt`);

  const dspSource = String.raw`package ${packageName}

import android.content.Context
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import org.json.JSONArray
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.floor

/**
 * High-speed, allocation-lean Kotlin DSP, Persian normalization, and telemetry core shared
 * by AlwaysOnVoiceService, AndroidRuntimePermissionsPlugin, and KotlinVoicePlugin.
 */
object VoiceAudioDsp {
    const val FALLBACK_GRAMMAR = """["هی خانه","روشن کن","خاموش کن","باز کن","ببند","درصد","صفر یک دو سه چهار پنج شش هفت هشت نه ده بیست سی چهل پنجاه شصت هفتاد هشتاد نود صد","[unk]"]"""
    fun interface GrammarPrewarmListener {
        fun onGrammarConfigUpdated(grammarJson: String, useGrammarBias: Boolean)
    }

    private const val MAX_GRAMMAR_ENTRIES = 260
    private const val DC_BLOCK_POLE = 0.995f
    private const val FNV_OFFSET_BASIS = -3750763034362895579L // 0xcbf29ce484222325UL.toLong()
    private const val FNV_PRIME = 1099511628211L

    private val HUMAN_ADDRESSED_WORDS: Set<String> = hashSetOf(
        "عزیزم", "عزیز", "عزیزیم", "عزیزجان", "عشقم", "نفسم", "گلم",
        "جونم", "جانم", "فدات", "قربونت", "دورت", "جیگرم", "خوشگلم",
        "مامان", "مادر", "بابا", "پدر", "داداش", "ابجی", "خواهر", "برادر",
        "همسر", "خانم", "اقا", "رفیق", "داش", "پسر", "دختر"
    )

    private val CONVERSATION_GUARD_BLOCK_WORDS: Set<String> = hashSetOf(
        "نکن", "نکنی", "نکنید", "نکنیم", "نشه", "نشو", "نشود", "نمیشه", "نمیشود",
        "نزن", "نزنید", "نبند", "نبندید", "نمیخوام", "نمیخواهم", "نباشه", "نباشد",
        "دیروز", "پریروز", "دیشب", "پریشب", "پارسال", "قبلا", "یادمه",
        "کردم", "کردی", "کرد", "کردیم", "کردند", "شدم", "شدی", "شد", "شدیم", "شدند",
        "بود", "بودم", "بودی", "بودیم", "بودند", "میشد", "نشد", "نشده",
        "نکردم", "نکردی", "نکرد", "نبود", "گفتم", "گفتی", "گفت", "گفتیم",
        "اگه", "اگر", "شاید", "احتمالا", "کاش", "کاشکی"
    )

    private val ACTION_HINT_WORDS: Set<String> = hashSetOf(
        "روشن", "روشنش", "روشنشو", "روشنشون", "روشنه", "روشنشه",
        "خاموش", "خاموشش", "خاموششو", "خاموششون", "خاموشه", "خاموششه",
        "فعال", "فعالش", "غیرفعال", "غیرفعالش", "وصل", "وصلش", "قطع", "قطعش",
        "باز", "بازش", "بسته", "ببند", "ببندش",
        "کن", "کنی", "کنید", "کنین", "بکن", "بکنید", "بکنین",
        "بشه", "بشود", "شود", "شه", "میشه", "میشود", "بزن", "بزنید", "بزنین"
    )

    private val GLUED_ACTION_SUFFIXES = arrayOf(
        "غیرفعال", "خاموش", "روشن", "ببند", "فعال", "وصل", "قطع", "بزن", "باز", "شود", "کن"
    )

    private val GLUED_ACTION_PREFIXES = arrayOf(
        "غیرفعال", "خاموش", "روشن", "ببند", "فعال", "وصل", "قطع", "باز"
    )

    @Volatile
    private var grammarPrewarmListener: GrammarPrewarmListener? = null

    private val lastGrammarBuildMs = AtomicLong(0L)
    private val lastRecognizeLatencyMs = AtomicLong(0L)
    private val warmGrammarReadyFlag = AtomicInteger(0)

    @JvmStatic
    fun setGrammarPrewarmListener(listener: GrammarPrewarmListener?) {
        grammarPrewarmListener = listener
    }

    @JvmStatic
    fun notifyGrammarPrewarm(grammarJson: String, useGrammarBias: Boolean) {
        grammarPrewarmListener?.onGrammarConfigUpdated(grammarJson, useGrammarBias)
    }

    @JvmStatic
    fun recordRecognizeLatencyMs(latencyMs: Long) {
        if (latencyMs >= 0L) {
            lastRecognizeLatencyMs.set(latencyMs)
        }
    }

    @JvmStatic
    fun recordWarmGrammarState(hasGrammar: Boolean, durationMs: Long) {
        warmGrammarReadyFlag.set(if (hasGrammar) 1 else 0)
        if (durationMs >= 0L) {
            lastGrammarBuildMs.set(durationMs)
        }
    }

    @JvmStatic
    fun getLastRecognizeLatencyMs(): Long = lastRecognizeLatencyMs.get()

    @JvmStatic
    fun getLastGrammarBuildMs(): Long = lastGrammarBuildMs.get()

    @JvmStatic
    fun isWarmGrammarReady(): Boolean = warmGrammarReadyFlag.get() == 1

    @JvmStatic
    fun applyDcBlockInPlace(buffer: ShortArray, offset: Int, length: Int, dcState: FloatArray) {
        if (length <= 0 || dcState.size < 2) return
        var prevX = dcState[0]
        var prevY = dcState[1]
        val end = offset + length
        for (i in offset until end) {
            val x = buffer[i].toFloat()
            val y = x - prevX + DC_BLOCK_POLE * prevY
            prevX = x
            prevY = y
            val clamped = if (y >= 0f) (y + 0.5f).toInt() else (y - 0.5f).toInt()
            buffer[i] = when {
                clamped > 32767 -> Short.MAX_VALUE
                clamped < -32768 -> Short.MIN_VALUE
                else -> clamped.toShort()
            }
        }
        dcState[0] = prevX
        dcState[1] = prevY
    }

    @JvmStatic
    fun analyzePcmFrame(buffer: ShortArray, offset: Int, length: Int, outMetrics: DoubleArray) {
        if (length <= 0) {
            outMetrics[0] = 0.0
            outMetrics[1] = 0.0
            outMetrics[2] = 0.0
            if (outMetrics.size >= 4) outMetrics[3] = 0.0
            return
        }

        var sumSq = 0L
        var diffSumSq = 0L
        var crossings = 0
        var prev = buffer[offset].toInt()
        sumSq += prev.toLong() * prev.toLong()

        val end = offset + length
        for (i in (offset + 1) until end) {
            val cur = buffer[i].toInt()
            sumSq += cur.toLong() * cur.toLong()
            val diff = cur - prev
            diffSumSq += diff.toLong() * diff.toLong()
            if ((prev >= 0 && cur < 0) || (prev < 0 && cur >= 0)) {
                crossings++
            }
            prev = cur
        }

        val meanSq = sumSq.toDouble() / length.toDouble()
        outMetrics[0] = meanSq
        outMetrics[1] = if (length > 1) crossings.toDouble() / (length - 1).toDouble() else 0.0
        outMetrics[2] = if (sumSq > 0L) diffSumSq.toDouble() / sumSq.toDouble() else 0.0
        if (outMetrics.size >= 4) {
            val rmsNorm = kotlin.math.sqrt(meanSq) / 8192.0
            outMetrics[3] = if (rmsNorm >= 1.0) 1.0 else rmsNorm
        }
    }

    /** Far-field aware pre-gain: boosts quiet room speech before ASR/VAD without clipping peaks. */
    @JvmStatic
    fun preGain(buffer: ShortArray, offset: Int, length: Int, power: Double,
                floorPower: Double, speechBand: Boolean, previous: Double): Double {
        if (length <= 0) return 1.0
        val minRoomPower = 14.0 * 14.0
        val aboveRoomFloor = power >= minRoomPower && power > floorPower * 1.15
        if (!aboveRoomFloor && !speechBand) return 1.0
        if (power < 10.0 * 10.0) return 1.0
        val target = (3000.0 / kotlin.math.sqrt(power)).coerceIn(1.0, 8.5)
        val endGain = previous + (target - previous) * (if (target < previous) 0.75 else 0.45)
        val step = (endGain - previous) / length
        var gain = previous
        for (i in offset until offset + length) {
            gain += step
            val x = buffer[i] * gain
            val excess = kotlin.math.abs(x) - 24576.0
            val limited = if (excess <= 0.0) x else {
                val magnitude = 24576.0 + 8191.0 * excess / (8191.0 + excess)
                if (x < 0) -magnitude else magnitude
            }
            buffer[i] = limited.toInt().toShort()
        }
        return endGain
    }

    @JvmStatic
    fun cleanVoskText(raw: String?): String {
        if (raw.isNullOrEmpty()) return ""
        val len = raw.length
        val sb = StringBuilder(len)
        var unkCount = 0
        var wordCount = 0
        var i = 0

        while (i < len) {
            while (i < len && raw[i] <= ' ') i++
            if (i >= len) break
            val start = i
            while (i < len && raw[i] > ' ') i++
            val tokenLen = i - start

            if (tokenLen == 5 && raw.regionMatches(start, "[unk]", 0, 5)) {
                unkCount++
                continue
            }

            if (sb.isNotEmpty()) sb.append(' ')
            sb.append(raw, start, i)
            wordCount++
        }

        if (wordCount == 0) return ""
        if (unkCount >= 2 && wordCount <= 1) return ""
        return if (sb.length < 2) "" else sb.toString()
    }

    @JvmStatic
    fun normalizePersianFast(raw: String?): String {
        if (raw.isNullOrEmpty()) return ""
        val len = raw.length
        val sb = StringBuilder(len)
        var prevSpace = true

        for (i in 0 until len) {
            var c = raw[i]
            if (c <= ' ' || c == '\u200c' || c == '\u200d' || c == '\u00a0' || c == '\u060c' || c == '\u061b' || c == '\u061f') {
                if (!prevSpace) {
                    sb.append(' ')
                    prevSpace = true
                }
                continue
            }
            if ((c in '\u064b'..'\u065f') || c == '\u0670') {
                continue
            }
            when (c) {
                '\u064a', '\u0649' -> c = '\u06cc'
                '\u0643' -> c = '\u06a9'
                '\u0629', '\u06c0' -> c = '\u0647'
                '\u0623', '\u0625', '\u0622' -> c = '\u0627'
                in 'A'..'Z' -> c = (c.code + 32).toChar()
            }
            sb.append(c)
            prevSpace = false
        }

        if (sb.isNotEmpty() && sb[sb.length - 1] == ' ') {
            sb.setLength(sb.length - 1)
        }
        return sb.toString()
    }

    @JvmStatic
    fun foldPersianPhonetics(normalized: String): String {
        if (normalized.isEmpty()) return ""
        val sb = StringBuilder(normalized.length)
        for (i in 0 until normalized.length) {
            when (val c = normalized[i]) {
                '\u063a' -> sb.append('\u0642')
                '\u0635', '\u062b' -> sb.append('\u0633')
                '\u0636', '\u0638', '\u0630' -> sb.append('\u0632')
                '\u0647', '\u062d' -> sb.append('\u062d')
                '\u0637' -> sb.append('\u062a')
                '\u0639', '\u0621', '\u0626', '\u0624' -> sb.append('\u0627')
                '\u0698' -> sb.append('\u062c')
                else -> sb.append(c)
            }
        }
        return sb.toString()
    }

    /** Splits glued Persian tokens where offline ASR omits spaces around action verbs. */
    @JvmStatic
    fun splitGluedPersianTokens(normalized: String): String {
        if (normalized.isEmpty()) return ""
        val tokens = normalized.split(' ')
        val out = StringBuilder(normalized.length + 8)
        for (token in tokens) {
            if (token.isEmpty()) continue
            if (out.isNotEmpty()) out.append(' ')
            if (token.length < 5) {
                out.append(token)
                continue
            }
            var handled = false
            for (suffix in GLUED_ACTION_SUFFIXES) {
                if (token.length > suffix.length + 1 && token.endsWith(suffix)) {
                    out.append(token, 0, token.length - suffix.length).append(' ').append(suffix)
                    handled = true
                    break
                }
            }
            if (handled) continue
            for (prefix in GLUED_ACTION_PREFIXES) {
                if (token.length > prefix.length + 1 && token.startsWith(prefix)) {
                    out.append(prefix).append(' ').append(token, prefix.length, token.length)
                    handled = true
                    break
                }
            }
            if (!handled) out.append(token)
        }
        return out.toString()
    }

    /** Builds a Persian consonant skeleton to recover vowel-dropped or vowel-shifted ASR tokens. */
    @JvmStatic
    fun buildConsonantSkeleton(word: String): String {
        val folded = foldPersianPhonetics(foldColloquialWord(word)).replace(" ", "")
        if (folded.isEmpty()) return ""
        if (folded.length <= 2) return folded
        val sb = StringBuilder(folded.length)
        val first = folded[0]
        sb.append(if (first == 'ا' || first == 'و' || first == 'ی') 'ا' else first)
        for (i in 1 until folded.length) {
            val ch = folded[i]
            if (ch == 'ا' || ch == 'و' || ch == 'ی') continue
            if (sb[sb.length - 1] != ch) sb.append(ch)
        }
        return if (sb.length >= 2) sb.toString() else folded
    }

    private fun foldColloquialWord(word: String): String {
        if (word == "خونه" || word == "خون") return "خانه"
        if (word.endsWith("خونه") && word.length > 4) {
            return word.substring(0, word.length - 4) + "خانه"
        }
        return word
    }

    @JvmStatic
    fun shouldDropInNativeGuard(rawTranscript: String?, strictConversationGuard: Boolean): Boolean {
        val normalized = normalizePersianFast(rawTranscript)
        if (normalized.isEmpty()) return true
        var start = 0
        val len = normalized.length
        for (i in 0..len) {
            if (i == len || normalized[i] == ' ') {
                if (i > start) {
                    val token = normalized.substring(start, i)
                    if (HUMAN_ADDRESSED_WORDS.contains(token)) return true
                    if (strictConversationGuard && CONVERSATION_GUARD_BLOCK_WORDS.contains(token)) return true
                }
                start = i + 1
            }
        }
        return false
    }

    private fun boundedSimilarity(first: String, second: String, minThreshold: Double): Double {
        if (first == second) return 1.0
        var a = first
        var b = second
        var lenA = a.length
        var lenB = b.length
        if (lenA == 0 || lenB == 0) return 0.0
        if (lenA > lenB) {
            val tmpStr = a
            a = b
            b = tmpStr
            val tmpLen = lenA
            lenA = lenB
            lenB = tmpLen
        }
        val maxLen = lenB
        if ((lenA.toDouble() / maxLen.toDouble()) < minThreshold) return 0.0
        val maxDist = floor(maxLen.toDouble() * (1.0 - minThreshold) + 1e-9).toInt()
        val row = IntArray(lenA + 1) { it }
        for (i in 1..lenB) {
            var prevDiag = row[0]
            row[0] = i
            var prevLeft = i
            var rowMin = i
            val cb = b[i - 1]
            for (j in 1..lenA) {
                val temp = row[j]
                val cost = if (a[j - 1] == cb) prevDiag else prevDiag + 1
                val del = temp + 1
                val ins = prevLeft + 1
                val best = kotlin.math.min(cost, kotlin.math.min(del, ins))
                row[j] = best
                prevLeft = best
                prevDiag = temp
                if (best < rowMin) rowMin = best
            }
            if (rowMin > maxDist) return 0.0
        }
        return (maxLen - row[lenA]).toDouble() / maxLen.toDouble()
    }

    private fun stripWakeConnector(text: String): String =
        if (text.startsWith("ی ") || text.startsWith("و ")) text.substring(2) else text

    private fun gluedWakeEnd(clean: String, wake: String, phonetic: String): Int {
        val compact = wake.replace(" ", "")
        if (compact.length < 3) return -1
        var end = 0
        var letters = 0
        while (end < clean.length && letters < compact.length) {
            if (clean[end++] != ' ') letters++
        }
        if (end >= clean.length || clean[end] == ' ') return -1
        val prefix = clean.substring(0, end).replace(" ", "")
        if (prefix != compact && foldPersianPhonetics(foldColloquialWord(prefix)) != phonetic) return -1
        return end
    }

    @JvmStatic
    fun extractAfterWakeWord(transcript: String?, wakeLabel: String?): String? {
        val cleanWake = normalizePersianFast(wakeLabel)
        val cleanTranscript = normalizePersianFast(transcript)
        if (cleanWake.isEmpty()) return cleanTranscript
        if (cleanTranscript.isEmpty()) return null
        if (cleanTranscript == cleanWake) return ""
        if (cleanTranscript.startsWith(cleanWake + " ")) {
            return stripWakeConnector(cleanTranscript.substring(cleanWake.length + 1))
        }
        val wakeRaw = cleanWake.split(' ')
        val wakeSb = StringBuilder(cleanWake.length)
        for (i in wakeRaw.indices) {
            if (i > 0) wakeSb.append(' ')
            wakeSb.append(foldColloquialWord(wakeRaw[i]))
        }
        val wakePhonetic = foldPersianPhonetics(wakeSb.toString())
        val wakeCompact = wakePhonetic.replace(" ", "")
        val boundary = gluedWakeEnd(cleanTranscript, cleanWake, wakeCompact)
        if (boundary >= 0) {
            val tail = cleanTranscript.substring(boundary)
            val remainder = stripWakeConnector(tail)
            if (tail == remainder && (tail.length < 2 || tail[1] == ' ')) return null
            val original = transcript.orEmpty().trim().takeLast(remainder.length)
            return if (original.replace('آ', 'ا') == remainder) original else remainder
        }
        val transRaw = splitGluedPersianTokens(cleanTranscript).split(' ')
        val threshold = if (wakePhonetic.length <= 5) 0.78 else 0.80

        val minWindow = maxOf(1, wakeRaw.size - 1)
        val maxWindow = minOf(transRaw.size, wakeRaw.size + 1)

        for (start in transRaw.indices) {
            for (len in maxWindow downTo minWindow) {
                if (start + len > transRaw.size) continue
                val sliceSb = StringBuilder()
                for (k in 0 until len) {
                    if (k > 0) sliceSb.append(' ')
                    sliceSb.append(foldColloquialWord(transRaw[start + k]))
                }
                val slicePhonetic = foldPersianPhonetics(sliceSb.toString())
                var score = boundedSimilarity(wakePhonetic, slicePhonetic, threshold)
                if (score < threshold) {
                    val sliceCompact = slicePhonetic.replace(" ", "")
                    score = boundedSimilarity(wakeCompact, sliceCompact, threshold)
                }
                if (score >= threshold) {
                    return stripWakeConnector(transRaw.drop(start + len).joinToString(" "))
                }
            }
        }
        return null
    }

    @JvmStatic
    fun evaluateWakeWordMatch(transcript: String?, wakeLabel: String?): Int {
        if (wakeLabel.isNullOrBlank()) return 2
        val remainder = extractAfterWakeWord(transcript, wakeLabel) ?: return 0
        return if (remainder.isEmpty()) 1 else 2
    }

    @JvmStatic
    fun doesPartialLookLikeCompleteCommand(cleanPartial: String?, wakeLabel: String?): Boolean {
        val normalized = normalizePersianFast(cleanPartial)
        if (normalized.isEmpty()) return false
        if (!wakeLabel.isNullOrEmpty() && evaluateWakeWordMatch(cleanPartial, wakeLabel) == 1) {
            return false
        }
        val lastSpace = normalized.lastIndexOf(' ')
        if (lastSpace <= 0) return false
        val lastWord = normalized.substring(lastSpace + 1)
        if (ACTION_HINT_WORDS.contains(lastWord)) return true
        val prevSpace = normalized.lastIndexOf(' ', lastSpace - 1)
        val prevWord = normalized.substring(prevSpace + 1, lastSpace)
        return ACTION_HINT_WORDS.contains(prevWord)
    }

    @JvmStatic
    fun buildWakeGrammarJson(wakeLabel: String): String {
        val label = wakeLabel.trim()
        val variants = linkedSetOf(label, normalizePersianFast(label))
        for (form in variants.toList()) {
            if (form.endsWith("خانه")) variants.add(form.dropLast(4) + "خونه")
            if (form.endsWith("خونه")) variants.add(form.dropLast(4) + "خانه")
        }
        variants.remove("")
        variants.remove("[unk]")
        return encodeGrammar(variants)
    }

    class ManualPcm {
        val samples = ShortArray(12 * 16000)
        var length = 0
            private set
        private val metrics = DoubleArray(3)
        private val dc = FloatArray(2)
        private var gain = 1.0
        private var floor = 900.0
        private var voiced = 0
        private var lastVoice = 0

        fun append(frame: ShortArray, count: Int): Boolean {
            val n = kotlin.math.min(count, samples.size - length)
            if (n <= 0) return true
            applyDcBlockInPlace(frame, 0, n, dc)
            analyzePcmFrame(frame, 0, n, metrics)
            val band = metrics[1] in 0.010..0.52 && metrics[2] in 0.020..1.65
            val power = metrics[0]
            gain = preGain(frame, 0, n, power, floor, band, gain)
            frame.copyInto(samples, length, 0, n)
            length += n
            if (band && power >= floor * 1.44 && power >= 196.0) {
                voiced += n
                lastVoice = length
            } else {
                floor = (0.96 * floor + 0.04 * power).coerceIn(144.0, 1440000.0)
                if (voiced < 1024) voiced = 0
            }
            return length == samples.size || (voiced >= 1024 && length - lastVoice >= 15200)
        }
    }

    class PcmRingBuffer(capacity: Int) {
        private val pcm = ShortArray(capacity)
        private var start = 0
        private var size = 0

        fun append(samples: ShortArray, length: Int) {
            val count = kotlin.math.min(length, pcm.size)
            val end = (start + size) % pcm.size
            val first = kotlin.math.min(count, pcm.size - end)
            samples.copyInto(pcm, end, length - count, length - count + first)
            if (first < count) samples.copyInto(pcm, 0, length - count + first, length)
            val overflow = maxOf(0, size + count - pcm.size)
            start = (start + overflow) % pcm.size
            size += count - overflow
        }

        fun drainInto(frame: ShortArray): Int {
            val count = kotlin.math.min(size, frame.size)
            val first = kotlin.math.min(count, pcm.size - start)
            pcm.copyInto(frame, 0, start, start + first)
            if (first < count) pcm.copyInto(frame, first, 0, count - first)
            start = (start + count) % pcm.size
            size -= count
            return count
        }

        fun clear() {
            pcm.fill(0)
            start = 0
            size = 0
        }
    }

    @JvmStatic
    fun buildGrammarJson(phrases: JSONArray?): String {
        if (phrases == null || phrases.length() == 0) return FALLBACK_GRAMMAR
        val seen = LinkedHashSet<String>(kotlin.math.min(phrases.length(), MAX_GRAMMAR_ENTRIES))
        val limit = kotlin.math.min(phrases.length(), MAX_GRAMMAR_ENTRIES)
        for (i in 0 until limit) {
            val item = phrases.optString(i, "").trim()
            if (item.isEmpty() || item == "[unk]") continue
            seen.add(item)
        }
        if (seen.isEmpty()) return FALLBACK_GRAMMAR
        return encodeGrammar(seen)
    }

    private fun encodeGrammar(seen: Set<String>): String {
        val out = StringBuilder(seen.size * 18 + 16)
        out.append('[')
        for (phrase in seen) {
            appendJsonString(out, phrase)
            out.append(',')
        }
        out.append("\"[unk]\"]")
        return out.toString()
    }

    private fun appendJsonString(out: StringBuilder, value: String) {
        out.append('"')
        for (i in 0 until value.length) {
            when (val ch = value[i]) {
                '"' -> out.append("\\\"")
                '\\' -> out.append("\\\\")
                '\b' -> out.append("\\b")
                '\n' -> out.append("\\n")
                '\r' -> out.append("\\r")
                '\t' -> out.append("\\t")
                else -> {
                    if (ch.code < 0x20) {
                        out.append("\\u00")
                        out.append(Character.forDigit((ch.code shr 4) and 0xf, 16))
                        out.append(Character.forDigit(ch.code and 0xf, 16))
                    } else {
                        out.append(ch)
                    }
                }
            }
        }
        out.append('"')
    }

    @JvmStatic
    fun computeGrammarSignature(useGrammar: Boolean, grammarJson: String?): String {
        val text = if (useGrammar && grammarJson != null) grammarJson else ""
        if (text.isEmpty()) {
            return if (useGrammar) "1:0:0" else "0:0:0"
        }
        var hash = FNV_OFFSET_BASIS
        for (i in 0 until text.length) {
            hash = hash xor text[i].code.toLong()
            hash *= FNV_PRIME
        }
        return (if (useGrammar) "1:" else "0:") + java.lang.Long.toHexString(hash) + ":" + text.length
    }

    @JvmStatic
    fun isHardwareNsAvailable(): Boolean {
        return try {
            NoiseSuppressor.isAvailable()
        } catch (_: Throwable) {
            false
        }
    }

    @JvmStatic
    fun isHardwareAecAvailable(): Boolean {
        return try {
            AcousticEchoCanceler.isAvailable()
        } catch (_: Throwable) {
            false
        }
    }

    @JvmStatic
    fun getActiveModelIdFromPrefs(context: Context): String {
        val prefs = context.getSharedPreferences(AlwaysOnVoiceService.SPEECH_MODEL_PREFS, Context.MODE_PRIVATE)
        return prefs.getString("active_model_id", "") ?: ""
    }
}
`;

  const pluginSource = String.raw`package ${packageName}

import android.content.Context
import android.content.Intent
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "KotlinVoice")
class KotlinVoicePlugin : Plugin() {
    @PluginMethod
    fun prewarmGrammar(call: PluginCall) {
        val ctx = context
        if (ctx == null) {
            call.reject("Android context is unavailable.")
            return
        }

        val prefs = ctx.getSharedPreferences(AlwaysOnVoiceService.SPEECH_MODEL_PREFS, Context.MODE_PRIVATE)
        val useGrammarBias = if (call.hasOption("grammarBiasEnabled")) {
            call.getBoolean("grammarBiasEnabled", true) == true
        } else {
            prefs.getBoolean(AlwaysOnVoiceService.PREF_GRAMMAR_ENABLED, true)
        }

        val editor = prefs.edit()
        editor.putBoolean(AlwaysOnVoiceService.PREF_GRAMMAR_ENABLED, useGrammarBias)

        var grammarJson = prefs.getString(AlwaysOnVoiceService.PREF_GRAMMAR_JSON, "") ?: ""
        if (call.hasOption("grammarPhrases")) {
            grammarJson = VoiceAudioDsp.buildGrammarJson(call.getArray("grammarPhrases"))
            editor.putString(AlwaysOnVoiceService.PREF_GRAMMAR_JSON, grammarJson)
        }
        editor.apply()

        if (useGrammarBias && (grammarJson.isEmpty() || grammarJson == "[]")) grammarJson = VoiceAudioDsp.FALLBACK_GRAMMAR
        VoiceAudioDsp.notifyGrammarPrewarm(grammarJson, useGrammarBias)

        if (AlwaysOnVoiceService.isRunning()) {
            try {
                val reloadIntent = Intent(ctx, AlwaysOnVoiceService::class.java).apply {
                    action = AlwaysOnVoiceService.ACTION_RELOAD_CONFIG
                }
                ctx.startService(reloadIntent)
            } catch (_: RuntimeException) {
                // Ignore if service stopped concurrently.
            }
        }

        val result = JSObject()
        result.put("updated", true)
        result.put("warmGrammarReady", VoiceAudioDsp.isWarmGrammarReady())
        result.put("grammarLength", grammarJson.length)
        result.put("buildDurationMs", VoiceAudioDsp.getLastGrammarBuildMs())
        result.put("grammarSignature", VoiceAudioDsp.computeGrammarSignature(useGrammarBias, grammarJson))
        call.resolve(result)
    }

    @PluginMethod
    fun getTelemetry(call: PluginCall) {
        val ctx = context
        val prefs = ctx?.getSharedPreferences(AlwaysOnVoiceService.SPEECH_MODEL_PREFS, Context.MODE_PRIVATE)
        val useGrammar = prefs?.getBoolean(AlwaysOnVoiceService.PREF_GRAMMAR_ENABLED, true) ?: false
        val grammarJson = if (useGrammar) (prefs?.getString(AlwaysOnVoiceService.PREF_GRAMMAR_JSON, "") ?: "") else ""

        val result = JSObject()
        result.put("kotlinEngineActive", true)
        result.put("activeModelId", if (ctx != null) VoiceAudioDsp.getActiveModelIdFromPrefs(ctx) else "")
        result.put("alwaysOnRunning", AlwaysOnVoiceService.isRunning())
        result.put("alwaysOnStatus", AlwaysOnVoiceService.getStatus())
        result.put("warmGrammarReady", VoiceAudioDsp.isWarmGrammarReady())
        result.put("grammarLength", grammarJson.length)
        result.put("lastGrammarBuildMs", VoiceAudioDsp.getLastGrammarBuildMs())
        result.put("lastRecognizeLatencyMs", VoiceAudioDsp.getLastRecognizeLatencyMs())
        result.put("hardwareNsAvailable", VoiceAudioDsp.isHardwareNsAvailable())
        result.put("hardwareAecAvailable", VoiceAudioDsp.isHardwareAecAvailable())
        call.resolve(result)
    }
}
`;

  let existingDsp = null;
  try {
    existingDsp = await readFile(dspPath, "utf8");
  } catch {
    // Generated Android project does not yet contain VoiceAudioDsp.kt.
  }

  if (existingDsp !== dspSource) {
    await writeFile(dspPath, dspSource);
    console.info("[Android] Generated Kotlin VoiceAudioDsp DSP & speech core.");
  }

  let existingPlugin = null;
  try {
    existingPlugin = await readFile(pluginPath, "utf8");
  } catch {
    // Generated Android project does not yet contain KotlinVoicePlugin.kt.
  }

  if (existingPlugin !== pluginSource) {
    await writeFile(pluginPath, pluginSource);
    console.info("[Android] Generated KotlinVoicePlugin Capacitor bridge.");
  }
}
