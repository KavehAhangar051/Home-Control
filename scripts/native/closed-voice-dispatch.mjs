import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const CLOSED_DISPATCH_CLASS = "ClosedVoiceDispatch";

export async function prepareClosedVoiceDispatch(sourceDirectory, packageName) {
  const dispatchPath = path.join(sourceDirectory, `${CLOSED_DISPATCH_CLASS}.kt`);
  const source = String.raw`package ${packageName}

import android.content.Context
import android.os.SystemClock
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.floor

/**
 * Dispatches verified offline voice commands directly to the configured Cloudflare Worker
 * when the WebView is closed, using the last authenticated dashboard snapshot synced from JS.
 * Includes a two-stage phonetic & consonant-skeleton fallback recovery pass with ambiguity guard.
 */
object ClosedVoiceDispatch {
    private const val PREF_SNAPSHOT = "always_on_closed_dispatch_snapshot"
    private const val MIN_COMMAND_GAP_MS = 900L
    private const val MATCH_THRESHOLD = 0.72
    private const val SHORT_MATCH_THRESHOLD = 0.78
    private const val FALLBACK_MATCH_THRESHOLD = 0.76
    private const val FALLBACK_SHORT_THRESHOLD = 0.82
    private const val FALLBACK_AMBIGUITY_MARGIN = 0.06
    private const val MAX_ACTIONS_PER_DISPATCH = 12
    private const val NETWORK_TIMEOUT_MS = 4500

    private val RESERVED_GPIO = hashSetOf(0, 1, 3, 6, 7, 8, 9, 10, 11)
    private val VALID_GPIO = hashSetOf(2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33)

    private val FILLER_WORDS = hashSetOf(
        "لطفا", "بی", "زحمت", "رو", "را", "و", "ی", "یه", "یک", "اون", "ان", "این",
        "هم", "دیگه", "دیگر", "میشه", "می", "شه", "شود", "میشود",
        "کن", "کنید", "کنی", "کنین", "بکن", "بکنید", "بکنی", "بکنین",
        "بشه", "بشود", "بده", "بدید", "بفرما", "بفرمایید",
        "دستگاه", "کلید", "دکمه", "پایه", "پین", "سگمنت", "قطعه", "ماژول",
        "please", "the", "a", "an", "to"
    )

    private val ON_KEYWORDS = arrayOf(
        "روشن کنید", "روشنش کنید", "روشن کن", "روشنش کن", "روشن بشه", "روشن شود", "روشن",
        "باز کنید", "بازش کن", "باز کن", "باز بشه", "باز شود", "باز",
        "فعال کنید", "فعالش کن", "فعال کن", "فعال بشه", "فعال شود", "فعال",
        "وصل کنید", "وصلش کن", "وصل کن", "وصل", "بزن",
        "turn on", "switch on", "open", "enable"
    )

    private val OFF_KEYWORDS = arrayOf(
        "غیرفعال کنید", "غیرفعالش کن", "غیرفعال کن", "غیرفعال بشه", "غیرفعال",
        "خاموش کنید", "خاموشش کنید", "خاموش کن", "خاموشش کن", "خاموش بشه", "خاموش شود", "خاموش",
        "ببندید", "ببندش", "ببند", "بسته بشه", "بسته شود", "بسته",
        "قطع کنید", "قطعش کن", "قطع کن", "قطع",
        "turn off", "switch off", "close", "disable"
    )

    private val GROUP_WRAPPER_WORDS = hashSetOf("گروه", "دسته", "بخش", "همه", "تمام", "کل")

    private val executor = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "HomeControl-ClosedVoiceDispatch").apply { isDaemon = true }
    }

    private data class SegmentEntry(val id: String, val pin: String, val title: String, val group: String)
    private data class CommandEntry(
        val phrase: String,
        val actions: List<Pair<String, Boolean>>,
        val macroIds: List<String>
    )
    private data class Snapshot(
        val workerUrl: String,
        val authToken: String,
        val userId: String,
        val username: String,
        val wakeWord: String,
        val allowWhenClosed: Boolean,
        val conversationGuard: Boolean,
        val segments: List<SegmentEntry>,
        val safeGroups: List<String>,
        val commands: List<CommandEntry>,
        val macros: Map<String, List<Pair<String, Boolean>>>
    )

    private val cachedSnapshot = AtomicReference<Snapshot?>(null)
    @Volatile private var lastDispatchedSignature = ""
    @Volatile private var lastDispatchedAtMs = 0L

    @JvmStatic
    fun configure(context: Context, rawJson: String?) {
        val prefs = context.getSharedPreferences(AlwaysOnVoiceService.SPEECH_MODEL_PREFS, Context.MODE_PRIVATE)
        if (rawJson.isNullOrBlank()) {
            prefs.edit().remove(PREF_SNAPSHOT).apply()
            cachedSnapshot.set(null)
            return
        }
        val parsed = parseSnapshot(rawJson)
        if (parsed == null) {
            prefs.edit().remove(PREF_SNAPSHOT).apply()
            cachedSnapshot.set(null)
            return
        }
        prefs.edit().putString(PREF_SNAPSHOT, rawJson).apply()
        cachedSnapshot.set(parsed)
    }

    @JvmStatic
    fun dispatch(
        context: Context,
        candidates: List<String>,
        wakeLabel: String,
        wakeAlreadyVerified: Boolean
    ) {
        if (candidates.isEmpty()) return
        val snapshot = loadSnapshot(context) ?: return
        if (!snapshot.allowWhenClosed || snapshot.workerUrl.isEmpty() || snapshot.authToken.isEmpty()) return
        if (snapshot.wakeWord != wakeLabel) return
        if (wakeLabel.isNotEmpty() && !wakeAlreadyVerified) return

        val actions = resolveBestActions(candidates, snapshot) ?: return
        if (actions.isEmpty()) return

        val signature = buildString {
            for ((pin, state) in actions) {
                if (isNotEmpty()) append(',')
                append(pin).append(':').append(if (state) '1' else '0')
            }
        }
        val now = SystemClock.elapsedRealtime()
        if (signature == lastDispatchedSignature && (now - lastDispatchedAtMs) < MIN_COMMAND_GAP_MS) {
            return
        }
        lastDispatchedSignature = signature
        lastDispatchedAtMs = now

        executor.execute { sendActionsToWorker(snapshot, actions) }
    }

    private fun loadSnapshot(context: Context): Snapshot? {
        cachedSnapshot.get()?.let { return it }
        val prefs = context.getSharedPreferences(AlwaysOnVoiceService.SPEECH_MODEL_PREFS, Context.MODE_PRIVATE)
        val raw = prefs.getString(PREF_SNAPSHOT, null) ?: return null
        val parsed = parseSnapshot(raw)
        if (parsed != null) cachedSnapshot.set(parsed)
        return parsed
    }

    private fun isValidOutputPin(pin: String): Boolean {
        val num = pin.trim().toIntOrNull() ?: return false
        return !RESERVED_GPIO.contains(num) && VALID_GPIO.contains(num)
    }

    private fun parseSnapshot(rawJson: String): Snapshot? {
        return try {
            val obj = JSONObject(rawJson)
            val workerUrl = obj.optString("workerUrl", "").trim().trimEnd('/')
            val authToken = obj.optString("authToken", "").trim()
            if (!workerUrl.startsWith("https://") && !workerUrl.startsWith("http://")) return null
            if (authToken.isEmpty()) return null

            val segments = ArrayList<SegmentEntry>()
            val segArr = obj.optJSONArray("segments")
            if (segArr != null) {
                for (i in 0 until segArr.length()) {
                    val item = segArr.optJSONObject(i) ?: continue
                    val type = item.optString("type", "output")
                    if (type == "input" || type == "analog_input" || type == "placeholder") continue
                    val pin = item.optString("pin", "").trim()
                    val title = item.optString("title", "").trim()
                    if (pin.isEmpty() || title.isEmpty() || !isValidOutputPin(pin)) continue
                    segments.add(
                        SegmentEntry(
                            id = item.optString("id", pin),
                            pin = pin,
                            title = title,
                            group = item.optString("group", "").trim()
                        )
                    )
                }
            }

            val safeGroups = ArrayList<String>()
            val grpArr = obj.optJSONArray("safeGroups")
            if (grpArr != null) {
                for (i in 0 until grpArr.length()) {
                    val name = grpArr.optString(i, "").trim()
                    if (name.isNotEmpty()) safeGroups.add(name)
                }
            }

            val macros = HashMap<String, List<Pair<String, Boolean>>>()
            val macArr = obj.optJSONArray("macros")
            if (macArr != null) {
                for (i in 0 until macArr.length()) {
                    val item = macArr.optJSONObject(i) ?: continue
                    val id = item.optString("id", "").trim()
                    if (id.isEmpty()) continue
                    macros[id] = parseActionList(item.optJSONArray("actions"))
                }
            }

            val commands = ArrayList<CommandEntry>()
            val cmdArr = obj.optJSONArray("voiceCommands")
            if (cmdArr != null) {
                for (i in 0 until cmdArr.length()) {
                    val item = cmdArr.optJSONObject(i) ?: continue
                    val phrase = item.optString("phrase", "").trim()
                    if (phrase.isEmpty()) continue
                    val macroIds = ArrayList<String>()
                    val mIds = item.optJSONArray("macroIds")
                    if (mIds != null) {
                        for (j in 0 until mIds.length()) {
                            val mid = mIds.optString(j, "").trim()
                            if (mid.isNotEmpty()) macroIds.add(mid)
                        }
                    }
                    commands.add(
                        CommandEntry(
                            phrase = phrase,
                            actions = parseActionList(item.optJSONArray("actions")),
                            macroIds = macroIds
                        )
                    )
                }
            }

            Snapshot(
                workerUrl = workerUrl,
                authToken = authToken,
                userId = obj.optString("userId", "").trim(),
                username = obj.optString("username", "").trim(),
                wakeWord = obj.optString("wakeWord", "").trim(),
                allowWhenClosed = obj.optBoolean("allowWhenClosed", false),
                conversationGuard = obj.optBoolean("conversationGuard", true),
                segments = segments,
                safeGroups = safeGroups,
                commands = commands,
                macros = macros
            )
        } catch (_: Exception) {
            null
        }
    }

    private fun parseActionList(arr: JSONArray?): List<Pair<String, Boolean>> {
        if (arr == null || arr.length() == 0) return emptyList()
        val out = ArrayList<Pair<String, Boolean>>(arr.length())
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            val pin = item.optString("targetPin", "").trim()
            if (pin.isEmpty() || !isValidOutputPin(pin)) continue
            out.add(pin to item.optBoolean("actionOn", false))
        }
        return out
    }

    private fun normalizeSemantic(raw: String): String {
        val base = VoiceAudioDsp.normalizePersianFast(raw)
        if (base.isEmpty()) return ""
        val parts = base.split(' ')
        val sb = StringBuilder(base.length)
        for (i in parts.indices) {
            var w = parts[i]
            if ((w == "ی" || w == "و") && i == 0 && parts.size > 1) continue
            if (w == "خونه" || w == "خون") w = "خانه"
            else if (w.endsWith("خونه") && w.length > 4) w = w.substring(0, w.length - 4) + "خانه"
            else if (w.endsWith("ها") && w.length > 4) w = w.substring(0, w.length - 2)
            else if (w.endsWith("های") && w.length > 5) w = w.substring(0, w.length - 3)
            if (sb.isNotEmpty()) sb.append(' ')
            sb.append(w)
        }
        return sb.toString()
    }

    private fun fallbackKey(raw: String): String {
        val split = VoiceAudioDsp.splitGluedPersianTokens(VoiceAudioDsp.normalizePersianFast(raw))
        return VoiceAudioDsp.foldPersianPhonetics(normalizeSemantic(split))
    }

    private fun skeletonScore(first: String, second: String): Double {
        val tokensA = first.split(' ').filter { it.isNotEmpty() }
        val tokensB = second.split(' ').filter { it.isNotEmpty() }
        if (tokensA.isEmpty() || tokensA.size != tokensB.size) return 0.0
        var hits = 0
        for (i in tokensA.indices) {
            val a = tokensA[i]
            val b = tokensB[i]
            if (a == b) {
                hits++
            } else if (minOf(a.length, b.length) >= 3 && kotlin.math.abs(a.length - b.length) <= 2 &&
                VoiceAudioDsp.buildConsonantSkeleton(a) == VoiceAudioDsp.buildConsonantSkeleton(b)) {
                hits++
            }
        }
        return hits.toDouble() / tokensA.size.toDouble()
    }

    private fun similarity(first: String, second: String, minThreshold: Double): Double {
        if (first == second) return 1.0
        var a = first
        var b = second
        var lenA = a.length
        var lenB = b.length
        if (lenA == 0 || lenB == 0) return 0.0
        if (lenA > lenB) {
            val tmpS = a; a = b; b = tmpS
            val tmpL = lenA; lenA = lenB; lenB = tmpL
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
                val best = minOf(cost, minOf(temp + 1, prevLeft + 1))
                row[j] = best
                prevLeft = best
                prevDiag = temp
                if (best < rowMin) rowMin = best
            }
            if (rowMin > maxDist) return 0.0
        }
        return (maxLen - row[lenA]).toDouble() / maxLen.toDouble()
    }

    private fun resolveBestActions(candidates: List<String>, snapshot: Snapshot): List<Pair<String, Boolean>>? {
        for (raw in candidates) {
            if (VoiceAudioDsp.shouldDropInNativeGuard(raw, snapshot.conversationGuard)) continue
            val resolved = resolveSingleCandidate(raw, snapshot)
            if (!resolved.isNullOrEmpty()) return resolved
        }
        return null
    }

    private fun resolveSingleCandidate(raw: String, snapshot: Snapshot): List<Pair<String, Boolean>>? {
        val clean = VoiceAudioDsp.normalizePersianFast(raw)
        if (clean.isEmpty()) return null
        val phoneticQuery = VoiceAudioDsp.foldPersianPhonetics(normalizeSemantic(clean))

        var bestCmd: CommandEntry? = null
        var bestCmdScore = 0.0
        for (cmd in snapshot.commands) {
            val target = VoiceAudioDsp.foldPersianPhonetics(normalizeSemantic(cmd.phrase))
            if (target.isEmpty()) continue
            val baseThreshold = if (minOf(target.length, phoneticQuery.length) <= 4) SHORT_MATCH_THRESHOLD else MATCH_THRESHOLD
            val threshold = if (snapshot.conversationGuard) maxOf(baseThreshold, 0.82) else baseThreshold
            val score = similarity(target, phoneticQuery, threshold)
            if (score >= threshold && score > bestCmdScore) {
                bestCmdScore = score
                bestCmd = cmd
            }
        }
        if (bestCmd != null) return expandCommand(bestCmd, snapshot)

        // Secondary fallback recovery for broken/garbled custom commands.
        val fallbackQuery = fallbackKey(clean)
        var fallbackBestCmd: CommandEntry? = null
        var fallbackBestCmdScore = 0.0
        var fallbackSecondCmdScore = 0.0
        for (cmd in snapshot.commands) {
            val target = fallbackKey(cmd.phrase)
            if (target.isEmpty()) continue
            val baseThreshold = if (minOf(target.length, fallbackQuery.length) <= 4) FALLBACK_SHORT_THRESHOLD else FALLBACK_MATCH_THRESHOLD
            val threshold = if (snapshot.conversationGuard) maxOf(baseThreshold, 0.82) else baseThreshold
            val score = maxOf(similarity(target, fallbackQuery, threshold), skeletonScore(target, fallbackQuery).let { if (it >= threshold) it else 0.0 })
            if (score >= threshold) {
                if (score > fallbackBestCmdScore) {
                    if (fallbackBestCmd != null && fallbackBestCmd.phrase != cmd.phrase) fallbackSecondCmdScore = fallbackBestCmdScore
                    fallbackBestCmdScore = score
                    fallbackBestCmd = cmd
                } else if (fallbackBestCmd != null && fallbackBestCmd.phrase != cmd.phrase && score > fallbackSecondCmdScore) {
                    fallbackSecondCmdScore = score
                }
            }
        }
        if (fallbackBestCmd != null && (fallbackSecondCmdScore == 0.0 || fallbackBestCmdScore - fallbackSecondCmdScore >= FALLBACK_AMBIGUITY_MARGIN)) {
            return expandCommand(fallbackBestCmd, snapshot)
        }

        val (targetState, subject) = extractIntent(clean)
        if (targetState == null || subject.isEmpty()) return null

        val groupSubject = subject.split(' ').filter { !GROUP_WRAPPER_WORDS.contains(it) }.joinToString(" ")
        val phoneticGroupQuery = VoiceAudioDsp.foldPersianPhonetics(normalizeSemantic(groupSubject))
        if (phoneticGroupQuery.isNotEmpty() && snapshot.safeGroups.isNotEmpty()) {
            var bestGroup: String? = null
            var bestGroupScore = 0.0
            for (grp in snapshot.safeGroups) {
                val target = VoiceAudioDsp.foldPersianPhonetics(normalizeSemantic(grp))
                if (target.isEmpty()) continue
                val baseThreshold = if (minOf(target.length, phoneticGroupQuery.length) <= 4) SHORT_MATCH_THRESHOLD else MATCH_THRESHOLD
                val threshold = if (snapshot.conversationGuard) maxOf(baseThreshold, 0.8) else baseThreshold
                val score = similarity(target, phoneticGroupQuery, threshold)
                if (score >= threshold && score > bestGroupScore) {
                    bestGroupScore = score
                    bestGroup = grp
                }
            }
            if (bestGroup == null) {
                val fallbackGrpQuery = fallbackKey(groupSubject)
                var fbBestGrp: String? = null
                var fbBestScore = 0.0
                var fbSecondScore = 0.0
                for (grp in snapshot.safeGroups) {
                    val target = fallbackKey(grp)
                    if (target.isEmpty()) continue
                    val baseThreshold = if (minOf(target.length, fallbackGrpQuery.length) <= 4) FALLBACK_SHORT_THRESHOLD else FALLBACK_MATCH_THRESHOLD
                    val threshold = if (snapshot.conversationGuard) maxOf(baseThreshold, 0.82) else baseThreshold
                    val score = maxOf(similarity(target, fallbackGrpQuery, threshold), skeletonScore(target, fallbackGrpQuery).let { if (it >= threshold) it else 0.0 })
                    if (score >= threshold) {
                        if (score > fbBestScore) {
                            if (fbBestGrp != null && fbBestGrp != grp) fbSecondScore = fbBestScore
                            fbBestScore = score
                            fbBestGrp = grp
                        } else if (fbBestGrp != null && fbBestGrp != grp && score > fbSecondScore) {
                            fbSecondScore = score
                        }
                    }
                }
                if (fbBestGrp != null && (fbSecondScore == 0.0 || fbBestScore - fbSecondScore >= FALLBACK_AMBIGUITY_MARGIN)) {
                    bestGroup = fbBestGrp
                }
            }
            if (bestGroup != null) {
                val members = snapshot.segments.filter { it.group == bestGroup }
                if (members.isNotEmpty()) {
                    return members.take(MAX_ACTIONS_PER_DISPATCH).map { it.pin to targetState }
                }
            }
        }

        val phoneticSubject = VoiceAudioDsp.foldPersianPhonetics(normalizeSemantic(subject))
        if (phoneticSubject.isEmpty()) return null
        var bestSeg: SegmentEntry? = null
        var bestSegScore = 0.0
        for (seg in snapshot.segments) {
            val target = VoiceAudioDsp.foldPersianPhonetics(normalizeSemantic(seg.title))
            if (target.isEmpty()) continue
            val baseThreshold = if (minOf(target.length, phoneticSubject.length) <= 4) SHORT_MATCH_THRESHOLD else MATCH_THRESHOLD
            val threshold = if (snapshot.conversationGuard) maxOf(baseThreshold, 0.8) else baseThreshold
            val score = similarity(target, phoneticSubject, threshold)
            if (score >= threshold && score > bestSegScore) {
                bestSegScore = score
                bestSeg = seg
            }
        }
        if (bestSeg != null) return listOf(bestSeg.pin to targetState)

        // Secondary fallback recovery for broken/garbled segment names with ambiguity guard.
        val fallbackSubj = fallbackKey(subject)
        var fbBestSeg: SegmentEntry? = null
        var fbBestSegScore = 0.0
        var fbSecondSegScore = 0.0
        for (seg in snapshot.segments) {
            val target = fallbackKey(seg.title)
            if (target.isEmpty()) continue
            val baseThreshold = if (minOf(target.length, fallbackSubj.length) <= 4) FALLBACK_SHORT_THRESHOLD else FALLBACK_MATCH_THRESHOLD
            val threshold = if (snapshot.conversationGuard) maxOf(baseThreshold, 0.82) else baseThreshold
            val score = maxOf(similarity(target, fallbackSubj, threshold), skeletonScore(target, fallbackSubj).let { if (it >= threshold) it else 0.0 })
            if (score >= threshold) {
                if (score > fbBestSegScore) {
                    if (fbBestSeg != null && fbBestSeg.pin != seg.pin) fbSecondSegScore = fbBestSegScore
                    fbBestSegScore = score
                    fbBestSeg = seg
                } else if (fbBestSeg != null && fbBestSeg.pin != seg.pin && score > fbSecondSegScore) {
                    fbSecondSegScore = score
                }
            }
        }
        if (fbBestSeg != null && (fbSecondSegScore == 0.0 || fbBestSegScore - fbSecondSegScore >= FALLBACK_AMBIGUITY_MARGIN)) {
            return listOf(fbBestSeg.pin to targetState)
        }
        return null
    }

    private fun extractIntent(cleanTranscript: String): Pair<Boolean?, String> {
        val primary = parseIntentFromClean(cleanTranscript)
        if (primary.first != null && primary.second.isNotEmpty()) return primary
        val split = VoiceAudioDsp.splitGluedPersianTokens(cleanTranscript)
        if (split.isNotEmpty() && split != cleanTranscript) {
            val recovered = parseIntentFromClean(split)
            if (recovered.first != null && recovered.second.isNotEmpty()) return recovered
        }
        return primary
    }

    private fun parseIntentFromClean(cleanTranscript: String): Pair<Boolean?, String> {
        var working = " $cleanTranscript "
        var state: Boolean? = null
        for (kw in ON_KEYWORDS) {
            val needle = " $kw "
            if (working.contains(needle)) {
                state = true
                working = working.replaceFirst(needle, " ")
                break
            }
        }
        if (state == null) {
            for (kw in OFF_KEYWORDS) {
                val needle = " $kw "
                if (working.contains(needle)) {
                    state = false
                    working = working.replaceFirst(needle, " ")
                    break
                }
            }
        }
        val subject = working.trim().split(' ')
            .filter { it.isNotEmpty() && !FILLER_WORDS.contains(it) }
            .joinToString(" ")
        return state to subject
    }

    private fun expandCommand(cmd: CommandEntry, snapshot: Snapshot): List<Pair<String, Boolean>> {
        val dedup = LinkedHashMap<String, Boolean>()
        for ((pin, state) in cmd.actions) dedup[pin] = state
        for (macroId in cmd.macroIds) {
            val macroActions = snapshot.macros[macroId] ?: continue
            for ((pin, state) in macroActions) dedup[pin] = state
        }
        return dedup.entries.take(MAX_ACTIONS_PER_DISPATCH).map { it.key to it.value }
    }

    private fun sendActionsToWorker(snapshot: Snapshot, actions: List<Pair<String, Boolean>>) {
        var conn: HttpURLConnection? = null
        try {
            val url = URL(snapshot.workerUrl + "/api/state")
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = NETWORK_TIMEOUT_MS
                readTimeout = NETWORK_TIMEOUT_MS
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
                setRequestProperty("Authorization", "Bearer " + snapshot.authToken)
            }
            val pinsObj = JSONObject()
            for ((pin, state) in actions) {
                pinsObj.put(pin, state)
            }
            val bodyObj = JSONObject()
            bodyObj.put("pinsState", pinsObj)
            if (snapshot.userId.isNotEmpty()) bodyObj.put("actorId", snapshot.userId)
            if (snapshot.username.isNotEmpty()) bodyObj.put("actorUsername", snapshot.username)
            val bytes = bodyObj.toString().toByteArray(StandardCharsets.UTF_8)
            conn.outputStream.use { it.write(bytes) }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            if (stream != null) {
                val buf = ByteArrayOutputStream()
                val tmp = ByteArray(256)
                while (true) {
                    val read = stream.read(tmp)
                    if (read <= 0) break
                    buf.write(tmp, 0, read)
                }
                stream.close()
            }
        } catch (_: Exception) {
            // Silent resilience when offline or server temporarily unreachable.
        } finally {
            try { conn?.disconnect() } catch (_: Exception) {}
        }
    }
}
`;

  let existing = null;
  try {
    existing = await readFile(dispatchPath, "utf8");
  } catch {
    // Generated Android project does not yet contain ClosedVoiceDispatch.kt.
  }

  if (existing !== source) {
    await writeFile(dispatchPath, source);
    console.info("[Android] Generated Kotlin ClosedVoiceDispatch offline command executor.");
  }
}
