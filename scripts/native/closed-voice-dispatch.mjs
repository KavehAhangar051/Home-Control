import { writeFile } from "node:fs/promises";
import path from "node:path";

export async function prepareClosedVoiceDispatch(sourceDirectory, packageName) {
  const source = String.raw`package ${packageName}

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.os.SystemClock
import org.json.JSONArray
import org.json.JSONObject
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URL
import java.security.SecureRandom
import java.util.concurrent.Executors
import kotlin.math.floor
import kotlin.math.min

/**
 * Dispatches verified always-on voice commands directly over local WebSocket or
 * MQTT-over-WebSocket when the dashboard WebView is closed/swiped away.
 */
object ClosedVoiceDispatch {
    private const val PREF_CONFIG = "always_on_closed_dispatch_json"
    private const val CHANNEL_ID = "home-control-runtime"
    private const val COOLDOWN_MS = 2500L

    private data class OutputTarget(val pin: String, val title: String, val group: String, val push: Boolean)
    private data class CommandTarget(val phrase: String, val exact: Boolean, val actions: List<Pair<String, Boolean>>)
    private data class RouteConfig(
        val token: String,
        val wsHosts: List<String>,
        val mqttUrl: String,
        val baseTopic: String,
        val qos: Int,
        val notify: Boolean,
        val outputs: List<OutputTarget>,
        val groups: Map<String, List<OutputTarget>>,
        val commands: List<CommandTarget>
    )
    private sealed class Plan {
        data class Single(val target: OutputTarget, val on: Boolean, val label: String, val dedupe: String, val score: Double) : Plan()
        data class Batch(val actions: List<Pair<OutputTarget, Boolean>>, val label: String, val dedupe: String, val score: Double) : Plan()
    }

    private val ON_WORDS = setOf("روشن", "روشنه", "روشنش", "روشنشه", "فعال", "فعاله", "فعالش", "وصل", "وصلش", "متصل", "باز", "بازش")
    private val OFF_WORDS = setOf("خاموش", "خاموشه", "خاموشش", "خاموششه", "خامش", "خامشه", "خامشش", "غیرفعال", "قطع", "قطعش", "بسته", "ببند", "ببندش", "بستش")
    private val NEGATION_WORDS = setOf("نکن", "نکنی", "نکنید", "نکنیم", "نشه", "نشو", "نشود", "نمیشه", "نمیشود", "نزن", "نزنید", "نبند", "نبندید", "نمیخوام", "نمیخواهم")
    private val QUESTION_WORDS = setOf("چرا", "مگه", "مگر", "ایا", "کی", "چطور", "کدوم", "کدام")
    private val FILLERS = setOf(
        "لطفا", "لطفاً", "رو", "را", "کن", "کنی", "کنید", "کنیم", "کردن", "بکن", "بکنی", "بکنید", "بکنیم",
        "میکنی", "میکنید", "بشه", "بشود", "شود", "شه", "میشه", "میشود", "بزن", "بزنی", "بزنید", "بده", "بدی", "بدید",
        "عزیزم", "عزیز", "جان", "جانم", "قربونت", "فدات", "بیزحمت", "زحمت", "یه", "یک", "لحظه", "دقیقه", "دیگه",
        "بیا", "بریم", "میتونی", "میتونید", "میگم", "بگو", "حالا", "الان", "فقط", "سریع", "فوری", "زود", "مرسی",
        "ممنون", "ممنونم", "باشه", "اوکی", "سلام", "هی", "ببخشید", "واسه", "برای", "از", "تو", "توی", "در", "به",
        "این", "اون", "ان", "هم", "که", "و"
    )
    private val VALID_PINS = setOf("2", "4", "5", "12", "13", "14", "15", "16", "17", "18", "19", "21", "22", "23", "25", "26", "27", "32", "33")
    private val VIRTUAL_PIN_RE = Regex("^10[1-8]:([1-8])$")

    private val executor = Executors.newSingleThreadExecutor { r -> Thread(r, "HomeControl-ClosedVoice").apply { isDaemon = true } }
    private val recent = HashMap<String, Long>()
    private val random = SecureRandom()

    @JvmStatic
    fun configure(context: Context, json: String?) {
        val prefs = context.getSharedPreferences(AlwaysOnVoiceService.SPEECH_MODEL_PREFS, Context.MODE_PRIVATE)
        if (json.isNullOrBlank()) prefs.edit().remove(PREF_CONFIG).apply()
        else prefs.edit().putString(PREF_CONFIG, json).apply()
    }

    @JvmStatic
    fun dispatch(context: Context, candidates: List<String>, wakeLabel: String, wakeAlreadyVerified: Boolean) {
        if (candidates.isEmpty()) return
        val appContext = context.applicationContext
        val copy = ArrayList(candidates)
        executor.execute { runDispatch(appContext, copy, wakeLabel, wakeAlreadyVerified) }
    }

    private fun runDispatch(context: Context, candidates: List<String>, wakeLabel: String, wakeAlreadyVerified: Boolean) {
        val prefs = context.getSharedPreferences(AlwaysOnVoiceService.SPEECH_MODEL_PREFS, Context.MODE_PRIVATE)
        val cfg = parseConfig(prefs.getString(PREF_CONFIG, null)) ?: return
        val guard = prefs.getBoolean(AlwaysOnVoiceService.PREF_CONVERSATION_GUARD, true)
        val filtered = ArrayList<String>(candidates.size)
        for (raw in candidates) {
            val text = if (wakeAlreadyVerified || wakeLabel.isBlank()) raw else VoiceAudioDsp.extractAfterWakeWord(raw, wakeLabel)
            if (!text.isNullOrBlank() && !VoiceAudioDsp.shouldDropInNativeGuard(text, guard)) filtered.add(text)
        }
        if (filtered.isEmpty()) return
        val ordered = ArrayList<String>(filtered.size + 1)
        val preferred = VoiceAudioDsp.extractBestVoiceCommandCandidate(filtered)
        if (preferred.isNotEmpty()) ordered.add(preferred)
        for (item in filtered) {
            if (!ordered.contains(item)) ordered.add(item)
        }
        val plan = resolvePlan(ordered, cfg, false) ?: resolvePlan(ordered, cfg, true) ?: return
        val now = SystemClock.elapsedRealtime()
        synchronized(recent) {
            recent.entries.removeIf { now - it.value >= COOLDOWN_MS }
            val key = when (plan) {
                is Plan.Single -> plan.dedupe
                is Plan.Batch -> plan.dedupe
            }
            if (recent.containsKey(key)) return
            recent[key] = now
        }
        val ok = when (plan) {
            is Plan.Single -> sendSingle(cfg, plan.target, plan.on)
            is Plan.Batch -> sendBatch(cfg, plan.actions)
        }
        if (ok && cfg.notify) {
            val label = when (plan) {
                is Plan.Single -> plan.label
                is Plan.Batch -> plan.label
            }
            notifyExecuted(context, label)
        }
    }

    private fun validPin(pin: String): Boolean = VALID_PINS.contains(pin) || VIRTUAL_PIN_RE.matches(pin)

    private fun parseConfig(raw: String?): RouteConfig? {
        if (raw.isNullOrBlank()) return null
        return try {
            val root = JSONObject(raw)
            val outputs = ArrayList<OutputTarget>()
            val byPin = HashMap<String, OutputTarget>()
            val outArr = root.optJSONArray("outputs") ?: JSONArray()
            for (i in 0 until outArr.length()) {
                val o = outArr.optJSONObject(i) ?: continue
                val pin = o.optString("pin", "").trim()
                val title = o.optString("title", "").trim()
                if (pin.isEmpty() || title.isEmpty() || !validPin(pin)) continue
                val target = OutputTarget(pin, title, o.optString("group", "").trim(), o.optBoolean("push", false))
                outputs.add(target)
                byPin[pin] = target
            }
            val safeGroups = HashSet<String>()
            val grpArr = root.optJSONArray("safeGroups") ?: JSONArray()
            for (i in 0 until grpArr.length()) grpArr.optString(i, "").trim().takeIf { it.isNotEmpty() }?.let { safeGroups.add(it) }
            val groups = HashMap<String, ArrayList<OutputTarget>>()
            for (target in outputs) if (safeGroups.contains(target.group)) groups.getOrPut(target.group) { ArrayList() }.add(target)

            val commands = ArrayList<CommandTarget>()
            val cmdArr = root.optJSONArray("commands") ?: JSONArray()
            for (i in 0 until cmdArr.length()) {
                val c = cmdArr.optJSONObject(i) ?: continue
                val phrase = c.optString("phrase", "").trim()
                val actArr = c.optJSONArray("actions") ?: continue
                if (phrase.isEmpty()) continue
                val actions = ArrayList<Pair<String, Boolean>>()
                for (j in 0 until actArr.length()) {
                    val a = actArr.optJSONObject(j) ?: continue
                    val pin = a.optString("targetPin", "").trim()
                    if (byPin.containsKey(pin)) actions.add(pin to a.optBoolean("actionOn", false))
                }
                if (actions.isNotEmpty()) commands.add(CommandTarget(phrase, c.optString("matchingMode", "semantic") == "exact", actions))
            }

            val hosts = ArrayList<String>()
            val hostArr = root.optJSONArray("wsHosts") ?: JSONArray()
            for (i in 0 until hostArr.length()) hostArr.optString(i, "").trim().takeIf { it.isNotEmpty() }?.let { hosts.add(it) }
            RouteConfig(
                token = root.optString("token", ""),
                wsHosts = hosts,
                mqttUrl = root.optString("mqttUrl", "").trim(),
                baseTopic = root.optString("baseTopic", "home/esp32").trim().trimEnd('/').ifEmpty { "home/esp32" },
                qos = root.optInt("qos", 1).coerceIn(0, 1),
                notify = root.optBoolean("notify", true),
                outputs = outputs,
                groups = groups,
                commands = commands
            )
        } catch (_: Exception) { null }
    }

    private fun resolvePlan(candidates: List<String>, cfg: RouteConfig, asrConfusionFallback: Boolean): Plan? {
        val byPin = cfg.outputs.associateBy { it.pin }
        val relaxation = if (asrConfusionFallback) 0.08 else 0.0
        var best: Plan? = null
        var bestScore = 0.0
        for (raw in candidates) {
            val candidate = if (asrConfusionFallback) VoiceAudioDsp.normalizePersianAsrConfusion(raw) else raw
            if (candidate.isEmpty()) continue
            val plan = resolveOne(candidate, cfg, byPin, relaxation, asrConfusionFallback) ?: continue
            val score = when (plan) {
                is Plan.Single -> plan.score
                is Plan.Batch -> plan.score
            }
            if (score > bestScore) {
                bestScore = score
                best = plan
            }
            if (score >= 0.99) break
        }
        return best
    }

    private fun resolveOne(
        transcript: String,
        cfg: RouteConfig,
        byPin: Map<String, OutputTarget>,
        relaxation: Double,
        useAsrConfusion: Boolean
    ): Plan? {
        val strict = VoiceAudioDsp.normalizePersianFast(transcript)
        if (strict.isEmpty()) return null
        val sem = semanticKey(strict, useAsrConfusion)

        var bestCmd: CommandTarget? = null
        var topCmd = 0.0
        var secondCmd = 0.0
        for (cmd in cfg.commands) {
            val score = if (cmd.exact) {
                if (VoiceAudioDsp.normalizePersianFast(cmd.phrase) == strict) 1.0 else 0.0
            } else {
                val cmdSem = semanticKey(cmd.phrase, useAsrConfusion)
                val threshold = maxOf(0.66, (if (cmdSem.length <= 4) 0.86 else 0.83) - relaxation)
                if (cmdSem.isEmpty()) 0.0 else similarity(cmdSem, sem, threshold)
            }
            if (score > topCmd) { secondCmd = topCmd; topCmd = score; bestCmd = cmd }
            else if (score > secondCmd) secondCmd = score
        }
        if (bestCmd != null && (secondCmd <= 0.0 || topCmd - secondCmd >= 0.04)) {
            val pairs = bestCmd.actions.mapNotNull { (pin, on) -> byPin[pin]?.let { it to on } }
            if (pairs.isNotEmpty()) return Plan.Batch(pairs, bestCmd.phrase, "custom:${VoiceAudioDsp.normalizePersianFast(bestCmd.phrase)}", topCmd)
        }

        val intent = extractIntent(strict, useAsrConfusion) ?: return null
        val subject = intent.second
        if (subject.isEmpty()) return null

        val groupSubject = subject.replace(Regex("^(?:گروه|دسته|بخش|همه|تمام|کل)\\s+|\\s+(?:گروه|دسته|بخش)$"), "")
        val groupKey = VoiceAudioDsp.foldPersianPhonetics(
            if (useAsrConfusion) VoiceAudioDsp.normalizePersianAsrConfusion(groupSubject) else groupSubject
        )
        var bestGroup: String? = null
        var topGrp = 0.0
        var secondGrp = 0.0
        for (group in cfg.groups.keys) {
            val gKey = VoiceAudioDsp.foldPersianPhonetics(
                if (useAsrConfusion) VoiceAudioDsp.normalizePersianAsrConfusion(semanticKey(group, true)) else semanticKey(group, false)
            )
            if (gKey.isEmpty()) continue
            val threshold = maxOf(0.66, (if (minOf(gKey.length, groupKey.length) <= 4) 0.86 else 0.80) - relaxation)
            val score = similarity(gKey, groupKey, threshold)
            if (score >= threshold) {
                if (score > topGrp) { secondGrp = topGrp; topGrp = score; bestGroup = group }
                else if (score > secondGrp) secondGrp = score
            }
        }
        if (bestGroup != null && (secondGrp <= 0.0 || topGrp - secondGrp >= 0.04)) {
            val members = cfg.groups[bestGroup].orEmpty()
            if (members.isNotEmpty()) {
                val label = "گروه $bestGroup ${if (intent.first) "روشن شد" else "خاموش شد"}"
                return Plan.Batch(members.map { it to intent.first }, label, "group:${VoiceAudioDsp.normalizePersianFast(bestGroup)}:${if (intent.first) "1" else "0"}", topGrp)
            }
        }

        var bestSeg: OutputTarget? = null
        var topSeg = 0.0
        var secondSeg = 0.0
        for (target in cfg.outputs) {
            val tKey = semanticKey(target.title, useAsrConfusion)
            if (tKey.isEmpty()) continue
            val threshold = maxOf(0.66, (if (minOf(tKey.length, subject.length) <= 4) 0.86 else 0.80) - relaxation)
            val score = similarity(tKey, subject, threshold)
            if (score >= threshold) {
                if (score > topSeg) { secondSeg = topSeg; topSeg = score; bestSeg = target }
                else if (score > secondSeg) secondSeg = score
            }
        }
        if (bestSeg != null && (secondSeg <= 0.0 || topSeg - secondSeg >= 0.04)) {
            val label = "${bestSeg.title} ${if (intent.first) "روشن شد" else "خاموش شد"}"
            return Plan.Single(bestSeg, intent.first, label, "seg:${bestSeg.pin}:${if (intent.first) "1" else "0"}", topSeg)
        }
        return null
    }

    private fun extractIntent(strict: String, useAsrConfusion: Boolean): Pair<Boolean, String>? {
        val words = strict.split(' ')
        var state: Boolean? = null
        var conflict = false
        var question = false
        var actionable = false
        var stative = false
        val subject = ArrayList<String>()
        var i = 0
        while (i < words.size) {
            val w = words[i]
            if (w.isEmpty()) { i++; continue }
            if (NEGATION_WORDS.contains(w)) return null
            if (QUESTION_WORDS.contains(w)) { question = true; i++; continue }
            if (w == "غیر" && i + 1 < words.size && words[i + 1] == "فعال") {
                if (state == true) conflict = true
                state = false; actionable = true; i += 2; continue
            }
            if (w == "بی" && i + 1 < words.size && words[i + 1] == "زحمت") { i += 2; continue }
            if (w == "اشپز" && i + 1 < words.size && (words[i + 1] == "خانه" || words[i + 1] == "خونه")) {
                subject.add("اشپزخانه"); i += 2; continue
            }
            val nextState = when {
                ON_WORDS.contains(w) -> true
                OFF_WORDS.contains(w) -> false
                else -> null
            }
            if (nextState != null) {
                if (state != null && state != nextState) conflict = true
                state = nextState
                if (w == "روشنه" || w == "خاموشه" || w == "فعاله" || w == "خامشه") stative = true else actionable = true
                i++; continue
            }
            if (!FILLERS.contains(w)) subject.add(stem(w, useAsrConfusion))
            i++
        }
        if (conflict || state == null || (question && stative && !actionable)) return null
        return state to subject.joinToString(" ")
    }

    private fun semanticKey(raw: String, useAsrConfusion: Boolean = false): String {
        val strict = VoiceAudioDsp.normalizePersianFast(raw)
        if (strict.isEmpty()) return ""
        val words = strict.split(' ')
        val out = ArrayList<String>(words.size)
        var i = 0
        while (i < words.size) {
            val w = words[i]
            if (w.isEmpty()) { i++; continue }
            if (w == "غیر" && i + 1 < words.size && words[i + 1] == "فعال") { out.add("خاموش"); i += 2; continue }
            if (w == "اشپز" && i + 1 < words.size && (words[i + 1] == "خانه" || words[i + 1] == "خونه")) { out.add("اشپزخانه"); i += 2; continue }
            if (w == "بی" && i + 1 < words.size && words[i + 1] == "زحمت") { i += 2; continue }
            if (!FILLERS.contains(w)) {
                out.add(when {
                    ON_WORDS.contains(w) -> "روشن"
                    OFF_WORDS.contains(w) -> "خاموش"
                    else -> stem(w, useAsrConfusion)
                })
            }
            i++
        }
        out.sort()
        return out.joinToString(" ")
    }

    private fun stem(word: String, useAsrConfusion: Boolean = false): String {
        val normalized = if (useAsrConfusion) VoiceAudioDsp.normalizePersianAsrConfusion(word) else word
        val s = when {
            normalized == "خونه" || normalized == "خون" -> "خانه"
            normalized.endsWith("خونه") && normalized.length > 4 -> normalized.dropLast(4) + "خانه"
            normalized.endsWith("خون") && normalized.length >= 6 -> normalized.dropLast(3) + "خانه"
            else -> normalized
        }
        return if (s.length <= 4) s.replace('پ', 'ب') else s
    }

    private fun similarity(first: String, second: String, minThreshold: Double): Double {
        val a = VoiceAudioDsp.foldPersianPhonetics(first)
        val b = VoiceAudioDsp.foldPersianPhonetics(second)
        val direct = levenshtein(a, b, minThreshold)
        if (direct >= 0.98) return direct
        return maxOf(direct, levenshtein(a.replace(" ", ""), b.replace(" ", ""), minThreshold))
    }

    private fun levenshtein(first: String, second: String, minThreshold: Double): Double {
        if (first == second) return 1.0
        var a = first; var b = second
        if (a.length > b.length) { val t = a; a = b; b = t }
        if (a.isEmpty() || a.length.toDouble() / b.length < minThreshold) return 0.0
        val maxDist = floor(b.length * (1.0 - minThreshold) + 1e-9).toInt()
        val row = IntArray(a.length + 1) { it }
        for (i in 1..b.length) {
            var diag = row[0]; row[0] = i; var left = i; var rowMin = i
            for (j in 1..a.length) {
                val temp = row[j]
                val best = minOf(if (a[j - 1] == b[i - 1]) diag else diag + 1, minOf(temp + 1, left + 1))
                row[j] = best; left = best; diag = temp
                if (best < rowMin) rowMin = best
            }
            if (rowMin > maxDist) return 0.0
        }
        return (b.length - row[a.length]).toDouble() / b.length
    }

    private fun sendSingle(cfg: RouteConfig, target: OutputTarget, on: Boolean): Boolean {
        val op = if (target.push) 0x05 else 0x01
        val payload = JSONObject().put("op", op).put("pin", target.pin).put("state", if (on) 1 else 0)
        if (cfg.token.isNotEmpty()) payload.put("token", cfg.token)
        val text = payload.toString()
        return sendLocalWs(cfg.wsHosts, text) || sendMqtt(cfg, text)
    }

    private fun sendBatch(cfg: RouteConfig, actions: List<Pair<OutputTarget, Boolean>>): Boolean {
        if (actions.size == 1) return sendSingle(cfg, actions[0].first, actions[0].second)
        val items = JSONArray()
        for ((target, on) in actions) items.put(JSONObject().put("pin", target.pin).put("state", if (on) 1 else 0))
        val payload = JSONObject().put("op", 0x02).put("items", items)
        if (cfg.token.isNotEmpty()) payload.put("token", cfg.token)
        val text = payload.toString()
        return sendLocalWs(cfg.wsHosts, text) || sendMqtt(cfg, text)
    }

    private fun sendLocalWs(hosts: List<String>, payload: String): Boolean {
        for (host in hosts) {
            if (sendWsOnce("ws://$host:81/", payload)) return true
        }
        return false
    }

    private fun sendMqtt(cfg: RouteConfig, payload: String): Boolean {
        if (cfg.mqttUrl.isEmpty()) return false
        return try {
            val uri = URL(cfg.mqttUrl.replaceFirst(Regex("^ws", RegexOption.IGNORE_CASE), "http"))
            if (uri.protocol != "http") return false
            val host = uri.host ?: return false
            val port = if (uri.port > 0) uri.port else 80
            val path = uri.file.ifEmpty { "/mqtt" }
            Socket().use { socket ->
                socket.soTimeout = 1800
                socket.connect(InetSocketAddress(host, port), 1500)
                val out = socket.getOutputStream()
                val input = socket.getInputStream()
                if (!wsHandshake(out, input, host, port, path, "mqtt")) return false
                val packet = buildMqttPublish("${cfg.baseTopic}/cmd", payload, cfg.qos)
                writeWsFrame(out, 0x2, packet)
                writeWsFrame(out, 0x8, ByteArray(0))
                true
            }
        } catch (_: Exception) { false }
    }

    private fun sendWsOnce(wsUrl: String, payload: String): Boolean {
        return try {
            val uri = URL(wsUrl.replaceFirst(Regex("^ws", RegexOption.IGNORE_CASE), "http"))
            if (uri.protocol != "http") return false
            val host = uri.host ?: return false
            val port = if (uri.port > 0) uri.port else 80
            val path = uri.file.ifEmpty { "/" }
            Socket().use { socket ->
                socket.soTimeout = 1200
                socket.connect(InetSocketAddress(host, port), 1000)
                val out = socket.getOutputStream()
                val input = socket.getInputStream()
                if (!wsHandshake(out, input, host, port, path, null)) return false
                writeWsFrame(out, 0x1, payload.toByteArray(Charsets.UTF_8))
                writeWsFrame(out, 0x8, ByteArray(0))
                true
            }
        } catch (_: Exception) { false }
    }

    private fun wsHandshake(out: OutputStream, input: java.io.InputStream, host: String, port: Int, path: String, protocol: String?): Boolean {
        val nonce = ByteArray(16).also { random.nextBytes(it) }
        val key = android.util.Base64.encodeToString(nonce, android.util.Base64.NO_WRAP)
        val headers = StringBuilder()
            .append("GET ").append(path).append(" HTTP/1.1\r\n")
            .append("Host: ").append(host).append(':').append(port).append("\r\n")
            .append("Upgrade: websocket\r\nConnection: Upgrade\r\n")
            .append("Sec-WebSocket-Key: ").append(key).append("\r\n")
            .append("Sec-WebSocket-Version: 13\r\n")
        if (protocol != null) headers.append("Sec-WebSocket-Protocol: ").append(protocol).append("\r\n")
        headers.append("\r\n")
        out.write(headers.toString().toByteArray(Charsets.US_ASCII))
        out.flush()
        val buf = ByteArray(1024)
        var filled = 0
        while (filled < buf.size) {
            val n = input.read(buf, filled, buf.size - filled)
            if (n <= 0) break
            filled += n
            val text = String(buf, 0, filled, Charsets.US_ASCII)
            if (text.contains("\r\n\r\n")) return text.startsWith("HTTP/1.1 101")
        }
        return false
    }

    private fun writeWsFrame(out: OutputStream, opcode: Int, payload: ByteArray) {
        val mask = ByteArray(4).also { random.nextBytes(it) }
        out.write(0x80 or opcode)
        when {
            payload.size < 126 -> out.write(0x80 or payload.size)
            payload.size <= 0xFFFF -> {
                out.write(0x80 or 126)
                out.write((payload.size shr 8) and 0xFF)
                out.write(payload.size and 0xFF)
            }
            else -> throw IllegalArgumentException("Frame too large")
        }
        out.write(mask)
        val masked = ByteArray(payload.size) { i -> (payload[i].toInt() xor mask[i and 3].toInt()).toByte() }
        out.write(masked)
        out.flush()
    }

    private fun buildMqttPublish(topic: String, message: String, qos: Int): ByteArray {
        val topicBytes = topic.toByteArray(Charsets.UTF_8)
        val body = message.toByteArray(Charsets.UTF_8)
        val connectVar = byteArrayOf(0, 4, 'M'.code.toByte(), 'Q'.code.toByte(), 'T'.code.toByte(), 'T'.code.toByte(), 4, 2, 0, 15, 0, 0)
        val connect = encodeMqtt(0x10, connectVar)
        val pubLen = 2 + topicBytes.size + (if (qos > 0) 2 else 0) + body.size
        val pub = ByteArray(pubLen)
        pub[0] = (topicBytes.size shr 8).toByte()
        pub[1] = (topicBytes.size and 0xFF).toByte()
        System.arraycopy(topicBytes, 0, pub, 2, topicBytes.size)
        var offset = 2 + topicBytes.size
        if (qos > 0) { pub[offset++] = 0; pub[offset++] = 1 }
        System.arraycopy(body, 0, pub, offset, min(body.size, pub.size - offset))
        val publish = encodeMqtt(0x30 or (qos shl 1), pub)
        val disconnect = byteArrayOf(0xE0.toByte(), 0)
        return connect + publish + disconnect
    }

    private fun encodeMqtt(header: Int, body: ByteArray): ByteArray {
        val out = ArrayList<Byte>(body.size + 5)
        out.add(header.toByte())
        var x = body.size
        do {
            var digit = x and 0x7F
            x = x ushr 7
            if (x > 0) digit = digit or 0x80
            out.add(digit.toByte())
        } while (x > 0)
        val result = ByteArray(out.size + body.size)
        for (i in out.indices) result[i] = out[i]
        System.arraycopy(body, 0, result, out.size, body.size)
        return result
    }

    private fun notifyExecuted(context: Context, body: String) {
        try {
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, "اعلان‌های داشبورد", NotificationManager.IMPORTANCE_DEFAULT))
            }
            val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) android.app.Notification.Builder(context, CHANNEL_ID) else android.app.Notification.Builder(context)
            val notification = builder
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle("فرمان صوتی اجرا شد")
                .setContentText(body)
                .setAutoCancel(true)
                .build()
            manager.notify((SystemClock.uptimeMillis() and 0xFFFF).toInt() + 1000, notification)
        } catch (_: RuntimeException) {}
    }
}
`;
  await writeFile(path.join(sourceDirectory, "ClosedVoiceDispatch.kt"), source);
}
