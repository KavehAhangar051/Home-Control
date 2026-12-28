import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

function withPackage(packageName, source) {
  return source.replaceAll("__PACKAGE__", packageName);
}

const VOICE_PIPELINE_STATE = `package __PACKAGE__;

public enum VoicePipelineState {
    STOPPED,
    STARTING,
    STANDBY,
    CAPTURING,
    FINALIZING,
    VALIDATING,
    SIMULATED_DISPATCH,
    PAUSED,
    ERROR
}
`;

const VOICE_COMMAND_PROPOSAL = `package __PACKAGE__;

public final class VoiceCommandProposal {
    private final String commandText;
    private final String normalizedCommand;
    private final String finalTranscript;
    private final String configuredPhrase;
    private final WakeWordMode wakeMode;
    private final String language;
    private final float confidence;
    private final long timestampNs;
    private final String origin;

    public VoiceCommandProposal(
            String commandText,
            String normalizedCommand,
            String finalTranscript,
            String configuredPhrase,
            WakeWordMode wakeMode,
            String language,
            float confidence,
            long timestampNs
    ) {
        this(
                commandText,
                normalizedCommand,
                finalTranscript,
                configuredPhrase,
                wakeMode,
                language,
                confidence,
                timestampNs,
                "voice_always_on"
        );
    }

    public VoiceCommandProposal(
            String commandText,
            String normalizedCommand,
            String finalTranscript,
            String configuredPhrase,
            WakeWordMode wakeMode,
            String language,
            float confidence,
            long timestampNs,
            String origin
    ) {
        this.commandText = commandText == null ? "" : commandText;
        this.normalizedCommand = normalizedCommand == null ? "" : normalizedCommand;
        this.finalTranscript = finalTranscript == null ? "" : finalTranscript;
        this.configuredPhrase = configuredPhrase == null ? "" : configuredPhrase;
        this.wakeMode = wakeMode == null ? WakeWordMode.DISABLED : wakeMode;
        this.language = language == null ? "" : language;
        this.confidence = confidence;
        this.timestampNs = timestampNs;
        this.origin = (origin == null || origin.trim().isEmpty()) ? "voice_always_on" : origin.trim();
    }

    public String commandText() {
        return commandText;
    }

    public String normalizedCommand() {
        return normalizedCommand;
    }

    public String finalTranscript() {
        return finalTranscript;
    }

    public String configuredPhrase() {
        return configuredPhrase;
    }

    public WakeWordMode wakeMode() {
        return wakeMode;
    }

    public String origin() {
        return origin;
    }

    public String language() {
        return language;
    }

    public float confidence() {
        return confidence;
    }

    public long timestampNs() {
        return timestampNs;
    }
}
`;

const VOICE_COMMAND_SINK = `package __PACKAGE__;

public interface VoiceCommandSink {
    boolean isSimulatedOnly();

    void dispatch(VoiceCommandProposal proposal);
}
`;

const FAKE_COMMAND_SINK = `package __PACKAGE__;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public final class FakeCommandSink implements VoiceCommandSink {
    private final int maxEntries;
    private final List<VoiceCommandProposal> recorded = new ArrayList<>();

    public FakeCommandSink() {
        this(200);
    }

    public FakeCommandSink(int maxEntries) {
        this.maxEntries = Math.max(1, maxEntries);
    }

    @Override
    public boolean isSimulatedOnly() {
        return true;
    }

    @Override
    public synchronized void dispatch(VoiceCommandProposal proposal) {
        if (proposal == null) {
            return;
        }
        if (recorded.size() >= maxEntries) {
            recorded.remove(0);
        }
        recorded.add(proposal);
    }

    public synchronized List<VoiceCommandProposal> proposals() {
        return Collections.unmodifiableList(new ArrayList<>(recorded));
    }

    /** Copies only the newest entries so frequent status updates do not copy the full history. */
    public synchronized List<VoiceCommandProposal> recentProposals(int maxEntries) {
        int limit = Math.max(0, Math.min(maxEntries, recorded.size()));
        if (limit == 0) {
            return Collections.emptyList();
        }
        return Collections.unmodifiableList(new ArrayList<>(
                recorded.subList(recorded.size() - limit, recorded.size())
        ));
    }

    public synchronized int count() {
        return recorded.size();
    }

    public synchronized VoiceCommandProposal lastProposal() {
        return recorded.isEmpty() ? null : recorded.get(recorded.size() - 1);
    }
}
`;

const COMMAND_GUARD_RESULT = `package __PACKAGE__;

public final class CommandGuardResult {
    private final boolean accepted;
    private final String reasonCode;
    private final String normalizedCommand;

    public CommandGuardResult(boolean accepted, String reasonCode, String normalizedCommand) {
        this.accepted = accepted;
        this.reasonCode = reasonCode == null ? "" : reasonCode;
        this.normalizedCommand = normalizedCommand == null ? "" : normalizedCommand;
    }

    public boolean isAccepted() {
        return accepted;
    }

    public String reasonCode() {
        return reasonCode;
    }

    public String normalizedCommand() {
        return normalizedCommand;
    }
}
`;

const SIMULATED_COMMAND_GUARD = `package __PACKAGE__;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

public final class SimulatedCommandGuard {
    public static final long DEFAULT_COOLDOWN_MS = 2500L;

    private static final Set<String> NEGATION_TOKENS = new HashSet<>(Arrays.asList(
            "نکن", "نزن", "نبند", "نباید", "نه", "نخیر", "نمیخوام", "نمیخواهم"
    ));
    private static final Set<String> QUESTION_TOKENS = new HashSet<>(Arrays.asList(
            "ایا", "چرا", "کجا", "کی", "چطور", "مگه", "مگر", "کدام", "چی"
    ));
    private static final Set<String> CONDITIONAL_TOKENS = new HashSet<>(Arrays.asList(
            "اگر", "اگه", "شاید", "ممکنه"
    ));
    private static final Set<String> NARRATIVE_TOKENS = new HashSet<>(Arrays.asList(
            "دیروز", "پارسال", "قبلا", "یادم", "گفت", "گفتم", "گفتی", "بگم"
    ));

    private final long cooldownMs;
    private String lastAcceptedCommand = "";
    private long lastAcceptedTimestampNs = -1L;

    public SimulatedCommandGuard() {
        this(DEFAULT_COOLDOWN_MS);
    }

    public SimulatedCommandGuard(long cooldownMs) {
        this.cooldownMs = Math.max(0L, cooldownMs);
    }

    public synchronized CommandGuardResult evaluate(
            String rawCommand,
            boolean isFinal,
            long timestampNs
    ) {
        if (!isFinal) {
            return new CommandGuardResult(false, "partial_rejected", "");
        }
        String safeRaw = rawCommand == null ? "" : rawCommand.trim();
        if (safeRaw.indexOf('?') >= 0 || safeRaw.indexOf('\\u061F') >= 0) {
            return new CommandGuardResult(false, "question_rejected", "");
        }
        String normalized = PersianWakePhraseMatcher.normalize(safeRaw);
        if (normalized.isEmpty()) {
            return new CommandGuardResult(false, "empty_command", "");
        }
        if (containsPhrase(normalized, "نمی خوام")
                || containsPhrase(normalized, "نمی خواهم")
                || containsPhrase(normalized, "روشن نکن")
                || containsPhrase(normalized, "خاموش نکن")
                || containsPhrase(normalized, "باز نکن")) {
            return new CommandGuardResult(false, "negation_rejected", normalized);
        }
        if (containsPhrase(normalized, "در صورت") || containsPhrase(normalized, "فرض کن")) {
            return new CommandGuardResult(false, "conditional_rejected", normalized);
        }

        String[] tokens = normalized.split(" ");
        for (int i = 0; i < tokens.length; i++) {
            String token = tokens[i];
            if (NEGATION_TOKENS.contains(token)) {
                return new CommandGuardResult(false, "negation_rejected", normalized);
            }
            if (QUESTION_TOKENS.contains(token)) {
                return new CommandGuardResult(false, "question_rejected", normalized);
            }
            if (CONDITIONAL_TOKENS.contains(token)) {
                return new CommandGuardResult(false, "conditional_rejected", normalized);
            }
            if (NARRATIVE_TOKENS.contains(token)) {
                return new CommandGuardResult(false, "narrative_rejected", normalized);
            }
        }

        if (lastAcceptedTimestampNs >= 0L
                && timestampNs >= lastAcceptedTimestampNs
                && normalized.equals(lastAcceptedCommand)
                && (timestampNs - lastAcceptedTimestampNs) < (cooldownMs * 1_000_000L)) {
            return new CommandGuardResult(false, "cooldown_active", normalized);
        }

        lastAcceptedCommand = normalized;
        lastAcceptedTimestampNs = timestampNs;
        return new CommandGuardResult(true, "accepted", normalized);
    }

    public synchronized void reset() {
        lastAcceptedCommand = "";
        lastAcceptedTimestampNs = -1L;
    }

    private static boolean containsPhrase(String normalized, String phrase) {
        return normalized.equals(phrase)
                || normalized.startsWith(phrase + " ")
                || normalized.endsWith(" " + phrase)
                || normalized.contains(" " + phrase + " ");
    }
}
`;

const ALWAYS_ON_ORCHESTRATOR = `package __PACKAGE__;

import java.util.ArrayList;
import java.util.List;

public final class AlwaysOnOrchestrator {
    private enum CapturePurpose {
        NONE,
        COMMAND_AFTER_WAKE,
        AWAITING_CUSTOM_WAKE,
        CONTINUOUS_NO_WAKE
    }

    private final PreRollRingBuffer preRollRing;
    private final WakeWordDetector wakeWordDetector;
    private final StandaloneSileroVad standaloneVad;
    private final VadHandoffController vadHandoff;
    private final TinyAsrEngine asrEngine;
    private final SimulatedCommandGuard commandGuard;
    private final VoiceCommandSink commandSink;

    private WakeWordConfig wakeConfig = WakeWordConfig.defaults();
    private VoicePipelineState state = VoicePipelineState.STOPPED;
    private CapturePurpose capturePurpose = CapturePurpose.NONE;
    private String lastErrorCode = "";
    private String lastRejectReason = "";
    private String lastPartialTranscript = "";
    private String lastFinalTranscript = "";
    private long lastDeliveredToSessionSeq = -1L;
    private long captureStartedAtNs = -1L;
    private long followUpDeadlineNs = -1L;
    private long simulatedDispatchCount = 0L;
    private long rejectedCommandCount = 0L;
    private long wakeOnlyCount = 0L;
    private long falseWakeFilteredCount = 0L;
    private int decodeBeam = 1;
    private boolean decodeLowCpu = false;
    private String[] contextBiasPhrases = new String[0];
    private float contextBiasWeight = 0.0f;
    private String[] knownCommandPhrases = new String[0];
    private boolean lastPartialMatchedCommand = false;
    private long maxWakeWindowMs = DEFAULT_MAX_WAKE_WINDOW_MS;
    private long commandWindowMs = WakeWordConfig.DEFAULT_COMMAND_WINDOW_MS;
    private String activeLanguage = TinyAsrModelSpec.DEFAULT_LANGUAGE;
    private boolean earlyWakeTriggered = false;
    private long earlyWakeCount = 0L;
    private long fastNoiseCancelCount = 0L;
    private long wakeEventCount = 0L;
    private boolean wakeNotifiedForCapture = false;
    private long lastPartialChangeAtNs = -1L;
    private long lastLoudFrameNs = -1L;
    private int captureLoudFrameCount = 0;
    private static final int MIN_WAKE_LOUD_FRAMES = 4;
    private AudioFrame preRollBatchScratch = null;
    private float captureNoiseFloorRms = DEFAULT_CAPTURE_NOISE_RMS;
    private String lastWakeEvaluatedPartial = "";
    private long lastWakeLatencyMs = -1L;
    private long lastCommandLatencyMs = -1L;
    private long wakeLatencySamples = 0L;
    private long commandLatencySamples = 0L;
    private static final int MAX_RECENT_REJECTIONS = 16;
    private final List<RejectedCommand> recentRejectedCommands = new ArrayList<>();
    private StatusListener statusListener = null;
    private WakeDetectedListener wakeDetectedListener = null;

    public static final class RejectedCommand {
        private final String finalTranscript;
        private final String reasonCode;
        private final long timestampNs;

        RejectedCommand(String finalTranscript, String reasonCode, long timestampNs) {
            this.finalTranscript = finalTranscript == null ? "" : finalTranscript;
            this.reasonCode = reasonCode == null ? "" : reasonCode;
            this.timestampNs = timestampNs;
        }

        public String finalTranscript() {
            return finalTranscript;
        }

        public String reasonCode() {
            return reasonCode;
        }

        public long timestampNs() {
            return timestampNs;
        }
    }

    public interface StatusListener {
        void onStatusChanged(String reason);
    }

    public interface WakeDetectedListener {
        void onWakeDetected(long wakeEventId, long timestampNs);
    }

    public synchronized void setWakeDetectedListener(WakeDetectedListener listener) {
        this.wakeDetectedListener = listener;
    }

    public static final long DEFAULT_MAX_WAKE_WINDOW_MS = 1900L;

    // The wake window only lapses once the partial transcript has been quiet
    // this long, so a phrase still being decoded on a slow device is not
    // cancelled mid-word (the old fixed window raced the ASR partials).
    // 1000ms (was 800): a slow two-word wake phrase with an inter-word pause must
    // not be cancelled as unmatched noise; noise captures just stream ~200ms longer.
    public static final long WAKE_PARTIAL_QUIET_MS = 1000L;

    // Fast streaming match settle: when the partial transcript already matches a
    // complete user-defined command phrase (and is not a prefix of a longer command),
    // finalize quickly instead of waiting for silence or a multi-second timeout.
    public static final long COMMAND_MATCH_SETTLE_MS = 140L;
    private static final double KNOWN_COMMAND_FUZZY_THRESHOLD = 0.86d;
    private static final int MAX_KNOWN_COMMAND_PHRASES = 256;

    // Command endpoint: once a partial exists and both the audio and the partial
    // have been quiet this long, finish the turn without waiting for the model EOU
    // or the multi-second command window. 280/190ms (was 400/250ms) trims ~120ms
    // off every quiet command while the trailing-action check and the 800ms
    // tier-two pause guard prevent cutting mid-command pauses.
    public static final long COMMAND_SILENCE_ENDPOINT_MS = 280L;
    public static final long COMMAND_PARTIAL_QUIET_MS = 190L;

    // Second-tier endpoint: any two-word utterance that has been stable this long is
    // treated as finished even when it has no known action token (custom commands,
    // dimming, free phrasing). 800ms stays above a 768ms mid-command breath pause.
    public static final long COMMAND_UTTERANCE_ENDPOINT_MS = 800L;

    // Noise-resistant fallback for tier one and tier two: in rooms with steady
    // hum/fan/TV noise above the energy floor, lastLoudFrameNs can keep resetting.
    // Once partials stay unchanged this long, finish instead of stalling for the
    // full 4-5.5s command window.
    public static final long COMMAND_ACTION_STABLE_ENDPOINT_MS = 550L;
    public static final long COMMAND_UTTERANCE_STABLE_ENDPOINT_MS = 950L;

    // EOU-assisted endpointing: when the ASR model already signals moderate end-of-turn
    // probability and the partial transcript is quiet, finalize without waiting for
    // the hard 0.5 threshold or the full command window.
    public static final double COMMAND_EOU_ACTION_THRESHOLD = 0.28d;
    public static final double COMMAND_EOU_UTTERANCE_THRESHOLD = 0.35d;
    public static final long COMMAND_EOU_UTTERANCE_QUIET_MS = 250L;

    // Adaptive energy check for far-field capture. The VAD's learned room tone
    // is bounded so a briefly noisy room cannot raise the endpoint threshold
    // above distant speech and cut the command early.
    private static final float SPEECH_ENERGY_MIN_RMS = 0.0025f;
    private static final float SPEECH_ENERGY_NOISE_RATIO = 1.8f;
    private static final float DEFAULT_CAPTURE_NOISE_RMS = 0.0015f;
    private static final float MAX_CAPTURE_NOISE_RMS = 0.008f;

    // Early endpoint is allowed only after an action word, so a mid-command pause
    // on a bare device name does not cut the sentence in half.
    private static final String[] COMPLETE_COMMAND_ACTIONS = new String[] {
            "روشن", "روشنش", "روشنشو", "خاموش", "خاموشش", "خاموششو",
            "فعال", "فعالش", "غیرفعال", "غیرفعالش", "وصل", "وصلش", "قطع", "قطعش",
            "باز", "بازش", "بسته", "ببند", "ببندش", "بزن", "بزنش", "اجرا",
            // Dimming/raising/dialling verbs used by dimmers and AC segments; without
            // them the turn waited for the model EOU or the full 4-5s command window.
            "زیاد", "زیادش", "کم", "کمش", "بیشتر", "بیشترش", "کمتر", "کمترش",
            "بالا", "بالاش", "پایین", "پایینش", "نصف", "کامل", "تنظیم", "تنظیمش",
            // Sequencing & colloquial verbs for macros, timers and scenes.
            "شروع", "توقف", "توقفش", "بذار", "بذارش", "بزار", "بزارش",
            "بنداز", "برگردون", "برگردونش", "بگردون", "بگردونش", "بگردان",
            "بیار", "بیارش", "ببر", "ببرش", "عوض", "تغییر", "بشه"
    };

    public AlwaysOnOrchestrator(
            PreRollRingBuffer preRollRing,
            WakeWordDetector wakeWordDetector,
            StandaloneSileroVad standaloneVad,
            VadHandoffController vadHandoff,
            TinyAsrEngine asrEngine,
            SimulatedCommandGuard commandGuard,
            VoiceCommandSink commandSink
    ) {
        if (preRollRing == null
                || wakeWordDetector == null
                || standaloneVad == null
                || vadHandoff == null
                || asrEngine == null
                || commandGuard == null
                || commandSink == null) {
            throw new IllegalArgumentException("All orchestrator dependencies are required");
        }
        if (!commandSink.isSimulatedOnly()) {
            throw new IllegalStateException("Live hardware dispatch is blocked until Phase 9 safety gate");
        }
        this.preRollRing = preRollRing;
        this.wakeWordDetector = wakeWordDetector;
        this.standaloneVad = standaloneVad;
        this.vadHandoff = vadHandoff;
        this.asrEngine = asrEngine;
        this.commandGuard = commandGuard;
        this.commandSink = commandSink;
    }

    public synchronized void configureWakeWord(WakeWordConfig config) {
        this.wakeConfig = config == null ? WakeWordConfig.defaults() : config;
        this.commandWindowMs = this.wakeConfig.commandWindowMs();
        this.wakeWordDetector.configure(this.wakeConfig);
        this.followUpDeadlineNs = -1L;
    }

    public synchronized void setStatusListener(StatusListener listener) {
        this.statusListener = listener;
    }

    public synchronized void setTiming(long maxWakeWindowMs, long commandWindowMs) {
        // Keep the profile wake window. A one-breath wake+command is decoded in
        // the same session, so cutting the window early can clip the command
        // before its partial matches the wake phrase.
        this.maxWakeWindowMs = Math.max(1200L, maxWakeWindowMs);
        this.commandWindowMs = Math.max(2500L, commandWindowMs);
    }

    public synchronized void setActiveLanguage(String language) {
        this.activeLanguage = (language == null || language.trim().isEmpty())
                ? TinyAsrModelSpec.DEFAULT_LANGUAGE
                : language.trim();
    }

    public synchronized void setContextBias(String[] phrases, float weight) {
        this.contextBiasPhrases = phrases == null ? new String[0] : phrases.clone();
        this.contextBiasWeight = (Float.isNaN(weight) || Float.isInfinite(weight) || weight <= 0.0f)
                ? 0.0f
                : Math.min(10.0f, weight);
    }

    /**
     * Supplies normalized multi-word command phrases solely for streaming end-of-command
     * detection. Matching a partial never dispatches directly: it only triggers
     * finalizeCapture so the final transcript still passes through every guard.
     */
    public synchronized void setKnownCommandPhrases(String[] phrases) {
        if (phrases == null || phrases.length == 0) {
            this.knownCommandPhrases = new String[0];
            this.lastPartialMatchedCommand = false;
            return;
        }
        String normalizedWake = PersianWakePhraseMatcher.normalize(wakeConfig.phrase());
        java.util.LinkedHashSet<String> cleaned = new java.util.LinkedHashSet<>();
        for (int i = 0; i < phrases.length && cleaned.size() < MAX_KNOWN_COMMAND_PHRASES; i++) {
            String raw = phrases[i];
            if (raw == null) {
                continue;
            }
            String norm = PersianWakePhraseMatcher.normalize(raw);
            if (norm.isEmpty() || norm.equals(normalizedWake)) {
                continue;
            }
            // Require 2+ words so bare device/room nouns never cut off a longer phrase.
            if (norm.indexOf(' ') < 0) {
                continue;
            }
            cleaned.add(norm);
        }
        this.knownCommandPhrases = cleaned.toArray(new String[0]);
        this.lastPartialMatchedCommand = false;
    }

    private boolean matchesCompleteKnownCommand(String transcript) {
        String[] commands = this.knownCommandPhrases;
        if (commands.length == 0 || transcript == null) {
            return false;
        }
        String candidate = PersianWakePhraseMatcher.normalize(transcript);
        if (candidate.isEmpty()) {
            return false;
        }
        if (capturePurpose == CapturePurpose.COMMAND_AFTER_WAKE) {
            WakeMatchResult stripped = PersianWakePhraseMatcher.match(
                    transcript,
                    wakeConfig.phrase(),
                    wakeConfig.sensitivity(),
                    true
            );
            if (stripped.matched()) {
                if (stripped.wakeOnly()) {
                    return false;
                }
                candidate = PersianWakePhraseMatcher.normalize(stripped.commandText());
                if (candidate.isEmpty()) {
                    return false;
                }
            }
        }
        if (candidate.indexOf(' ') < 0) {
            return false;
        }

        String matched = null;
        double bestScore = 0.0d;
        for (int i = 0; i < commands.length; i++) {
            String phrase = commands[i];
            if (candidate.equals(phrase)) {
                matched = phrase;
                bestScore = 1.0d;
                break;
            }
            if (candidate.length() >= 6 && phrase.length() >= 6) {
                int maxLen = Math.max(candidate.length(), phrase.length());
                if (Math.abs(candidate.length() - phrase.length()) <= Math.max(2, maxLen / 5)) {
                    double score = normalizedSimilarity(candidate, phrase);
                    if (score >= KNOWN_COMMAND_FUZZY_THRESHOLD && score > bestScore) {
                        bestScore = score;
                        matched = phrase;
                    }
                }
            }
        }
        if (matched == null) {
            return false;
        }
        // Prefix guard: never cut off early when a longer known command extends this match.
        String prefix = matched + " ";
        for (int i = 0; i < commands.length; i++) {
            if (commands[i].startsWith(prefix)) {
                return false;
            }
        }
        return true;
    }

    private static double normalizedSimilarity(String a, String b) {
        int lenA = a.length();
        int lenB = b.length();
        int maxLen = Math.max(lenA, lenB);
        if (maxLen == 0) {
            return 1.0d;
        }
        int[] prev = new int[lenB + 1];
        int[] curr = new int[lenB + 1];
        for (int j = 0; j <= lenB; j++) {
            prev[j] = j;
        }
        for (int i = 1; i <= lenA; i++) {
            curr[0] = i;
            char ca = a.charAt(i - 1);
            for (int j = 1; j <= lenB; j++) {
                int cost = ca == b.charAt(j - 1) ? 0 : 1;
                int del = prev[j] + 1;
                int ins = curr[j - 1] + 1;
                int sub = prev[j - 1] + cost;
                curr[j] = Math.min(del, Math.min(ins, sub));
            }
            int[] tmp = prev;
            prev = curr;
            curr = tmp;
        }
        return 1.0d - ((double) prev[lenB] / (double) maxLen);
    }

    private void notifyStatus(String reason) {
        StatusListener listener = this.statusListener;
        if (listener != null) {
            listener.onStatusChanged(reason);
        }
    }

    /** Emits a lightweight, async wake signal without waiting for status serialization. */
    private void emitWakeDetectedIfNeeded(long timestampNs) {
        if (wakeNotifiedForCapture) {
            return;
        }
        wakeNotifiedForCapture = true;
        emitWakeDetected(timestampNs);
    }

    private void emitWakeDetected(long timestampNs) {
        wakeEventCount++;
        if (captureStartedAtNs >= 0L && timestampNs >= captureStartedAtNs) {
            lastWakeLatencyMs = (timestampNs - captureStartedAtNs) / 1_000_000L;
            wakeLatencySamples++;
        }
        WakeDetectedListener listener = this.wakeDetectedListener;
        if (listener != null) {
            listener.onWakeDetected(wakeEventCount, timestampNs);
        }
    }

    private static boolean isCommandActionToken(String token) {
        for (int i = 0; i < COMPLETE_COMMAND_ACTIONS.length; i++) {
            if (token.equals(COMPLETE_COMMAND_ACTIONS[i])) {
                return true;
            }
        }
        return false;
    }

    private static boolean isActionSuffixToken(String token) {
        return token.equals("کن") || token.equals("کنش") || token.equals("کنید")
                || token.equals("کنین") || token.equals("بکن") || token.equals("بکنش")
                || token.equals("بکنید") || token.equals("بکنین")
                || token.equals("بده") || token.equals("بدهش");
    }

    private static boolean isPoliteTrailingFiller(String token) {
        return token.equals("لطفا") || token.equals("ممنون") || token.equals("مرسی")
                || token.equals("الان") || token.equals("زود") || token.equals("سریع")
                || token.equals("دیگه") || token.equals("برام") || token.equals("بهم");
    }

    // A bare device name is not an utterance; two normalized tokens is the floor for
    // the second-tier endpoint.
    private static boolean hasSpeakableCommandShape(String transcript) {
        String normalized = PersianWakePhraseMatcher.normalize(transcript);
        if (normalized.isEmpty()) {
            return false;
        }
        return normalized.split(" ").length >= 2;
    }

    private static boolean hasCompleteCommandAction(String transcript) {
        String normalized = PersianWakePhraseMatcher.normalize(transcript);
        if (normalized.isEmpty()) {
            return false;
        }
        String[] tokens = normalized.split(" ");
        int end = tokens.length - 1;
        // Ignore up to two polite/urgency trailing words (e.g. "روشن کن لطفا")
        // so the command ends at the 400ms fast endpoint instead of waiting 900ms+.
        int stripped = 0;
        while (end >= 0 && stripped < 2 && isPoliteTrailingFiller(tokens[end])) {
            end--;
            stripped++;
        }
        if (end < 0) {
            return false;
        }
        String last = tokens[end];
        // Only a trailing action (or an action followed by کن/بکن/بده) means the command
        // is complete. An action word earlier in the sentence must not cut a
        // mid-command pause before the device/room name is spoken.
        if (isCommandActionToken(last)) {
            return true;
        }
        return end >= 1
                && isActionSuffixToken(last)
                && isCommandActionToken(tokens[end - 1]);
    }

    public synchronized void setDecodeParams(int beam, boolean lowCpu) {
        this.decodeBeam = Math.max(1, Math.min(4, beam));
        this.decodeLowCpu = lowCpu;
    }

    public synchronized void start() {
        state = VoicePipelineState.STARTING;
        lastErrorCode = "";
        lastWakeLatencyMs = -1L;
        lastCommandLatencyMs = -1L;
        wakeLatencySamples = 0L;
        commandLatencySamples = 0L;
        recentRejectedCommands.clear();
        lastLoudFrameNs = -1L;
        followUpDeadlineNs = -1L;
        capturePurpose = CapturePurpose.NONE;
        if (!asrEngine.isModelsLoaded()) {
            failClosed("tinyasr_models_not_loaded");
            return;
        }
        WakeWordMode mode = wakeWordDetector.activeMode();
        if (mode != WakeWordMode.DISABLED && !standaloneVad.isLoaded()) {
            failClosed(standaloneVad.lastErrorCode().isEmpty()
                    ? "vad_not_loaded"
                    : standaloneVad.lastErrorCode());
            return;
        }
        preRollRing.clear();
        lastDeliveredToSessionSeq = -1L;
        if (mode == WakeWordMode.DISABLED) {
            state = VoicePipelineState.STANDBY;
            vadHandoff.enterStandby();
            beginCapture(CapturePurpose.CONTINUOUS_NO_WAKE, 0L);
        } else {
            standaloneVad.resetState();
            wakeWordDetector.reset();
            vadHandoff.enterStandby();
            state = VoicePipelineState.STANDBY;
        }
    }

    public synchronized void pause() {
        if (state == VoicePipelineState.STOPPED || state == VoicePipelineState.ERROR) {
            return;
        }
        asrEngine.cancelSession();
        vadHandoff.stop();
        capturePurpose = CapturePurpose.NONE;
        followUpDeadlineNs = -1L;
        lastPartialTranscript = "";
        lastWakeEvaluatedPartial = "";
        state = VoicePipelineState.PAUSED;
    }

    public synchronized void resume() {
        if (state != VoicePipelineState.PAUSED) {
            return;
        }
        start();
    }

    public synchronized void stop() {
        asrEngine.cancelSession();
        vadHandoff.stop();
        capturePurpose = CapturePurpose.NONE;
        followUpDeadlineNs = -1L;
        lastPartialTranscript = "";
        lastWakeEvaluatedPartial = "";
        state = VoicePipelineState.STOPPED;
    }

    public synchronized void processFrame(AudioFrame frame) {
        if (frame == null
                || state == VoicePipelineState.STOPPED
                || state == VoicePipelineState.PAUSED
                || state == VoicePipelineState.ERROR) {
            return;
        }
        try {
            preRollRing.add(frame);
            if (followUpDeadlineNs >= 0L
                    && frame.timestampNs > followUpDeadlineNs
                    && state == VoicePipelineState.STANDBY) {
                followUpDeadlineNs = -1L;
            }
            if (state == VoicePipelineState.STANDBY) {
                handleStandbyFrame(frame);
            } else if (state == VoicePipelineState.CAPTURING) {
                handleCapturingFrame(frame);
            }
        } catch (VadUnavailableException error) {
            failClosed(error.errorCode());
        } catch (TinyAsrUnavailableException error) {
            failClosed(error.errorCode());
        } catch (RuntimeException error) {
            failClosed("orchestrator_runtime_error");
        }
    }

    // Adaptive speech-range energy: RMS above the VAD-learned room floor, far
    // below speech peaks. This replaces the old fixed 0.01 single-sample check,
    // which missed quiet 5-10m speech and false-triggered on short clicks.
    private static boolean hasSpeechEnergy(AudioFrame frame, float noiseFloorRms) {
        int count = Math.min(frame.sampleCount, frame.pcmFloat.length);
        if (count <= 0) {
            return false;
        }
        double sumSquares = 0.0d;
        for (int i = 0; i < count; i++) {
            double sample = frame.pcmFloat[i];
            sumSquares += sample * sample;
        }
        float rms = (float) Math.sqrt(sumSquares / (double) count);
        float boundedFloor = Math.min(Math.max(0.0f, noiseFloorRms), MAX_CAPTURE_NOISE_RMS);
        float threshold = Math.max(
                SPEECH_ENERGY_MIN_RMS,
                boundedFloor * SPEECH_ENERGY_NOISE_RATIO
        );
        return rms >= threshold;
    }

    private void handleStandbyFrame(AudioFrame frame) {
        WakeWordMode mode = wakeWordDetector.activeMode();
        if (mode == WakeWordMode.DISABLED) {
            beginCapture(CapturePurpose.CONTINUOUS_NO_WAKE, frame.timestampNs);
            handleCapturingFrame(frame);
            return;
        }
        vadHandoff.recordStandbyFrame(frame.sequenceNumber);
        List<VadChunkResult> vadResults = standaloneVad.pushFrame(frame);
        boolean speechDetected = false;
        for (int i = 0; i < vadResults.size(); i++) {
            if (vadResults.get(i).isSpeechActive()) {
                speechDetected = true;
                break;
            }
        }

        if (followUpDeadlineNs >= 0L && speechDetected) {
            followUpDeadlineNs = -1L;
            beginCapture(CapturePurpose.COMMAND_AFTER_WAKE, frame.timestampNs);
            return;
        }

        if (mode == WakeWordMode.DEDICATED_KWS) {
            WakeWordDetectionEvent wake = wakeWordDetector.processFrame(frame);
            if (wake != null) {
                followUpDeadlineNs = -1L;
                // Notify wake immediately so haptic/tone never waits behind ASR session start or pre-roll replay.
                captureStartedAtNs = frame.timestampNs;
                emitWakeDetected(frame.timestampNs);
                beginCapture(CapturePurpose.COMMAND_AFTER_WAKE, frame.timestampNs);
                wakeNotifiedForCapture = true;
            }
            return;
        }

        if (mode == WakeWordMode.CUSTOM_PHRASE_VAD_GATED_ASR && speechDetected) {
            beginCapture(CapturePurpose.AWAITING_CUSTOM_WAKE, frame.timestampNs);
        }
    }

    private void beginCapture(CapturePurpose purpose, long timestampNs) {
        VadHandoffController.HandoffPlan plan = vadHandoff.handoffToSession(
                wakeConfig.preRollFrames(),
                lastDeliveredToSessionSeq
        );
        earlyWakeTriggered = false;
        wakeNotifiedForCapture = false;
        lastWakeEvaluatedPartial = "";
        // Start every capture with the profile beam. The wake session keeps the
        // same decode path after early wake, so forcing beam 1 here would decode
        // the whole one-breath command at beam 1 on beam-2 devices.
        asrEngine.startSessionWithBias(
                activeLanguage,
                activeLanguage,
                decodeBeam,
                decodeLowCpu,
                contextBiasPhrases,
                contextBiasWeight
        );
        capturePurpose = purpose;
        captureStartedAtNs = timestampNs;
        lastPartialChangeAtNs = timestampNs;
        // Reuse the room tone learned during standby so endpoint/energy checks
        // adapt to far-field capture without re-learning inside a short command.
        float vadNoiseFloor = standaloneVad.noiseFloorRms();
        captureNoiseFloorRms = (Float.isNaN(vadNoiseFloor)
                || Float.isInfinite(vadNoiseFloor)
                || vadNoiseFloor < 0.0f)
                ? DEFAULT_CAPTURE_NOISE_RMS
                : vadNoiseFloor;
        // Speech that triggered this capture (or its pre-roll) counts as heard.
        lastLoudFrameNs = timestampNs;
        captureLoudFrameCount = 0;
        lastPartialTranscript = "";
        lastPartialMatchedCommand = false;
        state = VoicePipelineState.CAPTURING;

        List<AudioFrame> preRoll = new ArrayList<>();
        preRollRing.copyFromAfterSequence(plan.preRollStartSequenceNumber() - 1L, preRoll);
        replayPreRollBatched(preRoll);
        notifyStatus("capturing");
    }

    /**
     * Replays buffered pre-roll audio in engine-sized chunks instead of one JNI/JSON
     * roundtrip per 32ms frame (up to 22 calls on every wake/VAD trigger).
     */
    private void replayPreRollBatched(List<AudioFrame> preRoll) {
        if (preRoll.isEmpty()) {
            return;
        }
        int targetSamples = Math.min(4096, Math.max(512, asrEngine.chunkMs() * 16));
        if (preRollBatchScratch == null || preRollBatchScratch.pcmFloat.length < targetSamples) {
            preRollBatchScratch = new AudioFrame(targetSamples);
        }
        int batchCount = 0;
        long batchLastSeq = lastDeliveredToSessionSeq;
        long batchLastTs = 0L;
        int batchRate = 16000;
        int pendingNewFrames = 0;
        AudioFrame singlePending = null;

        for (int i = 0; i < preRoll.size(); i++) {
            AudioFrame replayFrame = preRoll.get(i);
            if (replayFrame.sequenceNumber <= lastDeliveredToSessionSeq) {
                continue;
            }
            int srcCount = Math.min(replayFrame.sampleCount, replayFrame.pcmFloat.length);
            if (srcCount <= 0) {
                batchLastSeq = replayFrame.sequenceNumber;
                continue;
            }
            if (pendingNewFrames == 0 && srcCount >= targetSamples) {
                TinyAsrSessionSnapshot snap = asrEngine.pushFrame(replayFrame);
                lastPartialTranscript = snap.partialTranscript();
                lastDeliveredToSessionSeq = replayFrame.sequenceNumber;
                continue;
            }
            int offset = 0;
            while (offset < srcCount) {
                int space = targetSamples - batchCount;
                int copy = Math.min(space, srcCount - offset);
                System.arraycopy(replayFrame.pcmFloat, offset, preRollBatchScratch.pcmFloat, batchCount, copy);
                batchCount += copy;
                offset += copy;
                batchLastSeq = replayFrame.sequenceNumber;
                batchLastTs = replayFrame.timestampNs;
                batchRate = replayFrame.sampleRateHz;
                if (pendingNewFrames == 0) {
                    singlePending = replayFrame;
                }
                pendingNewFrames++;
                if (batchCount == targetSamples) {
                    preRollBatchScratch.sequenceNumber = batchLastSeq;
                    preRollBatchScratch.timestampNs = batchLastTs;
                    preRollBatchScratch.sampleRateHz = batchRate;
                    preRollBatchScratch.sampleCount = batchCount;
                    TinyAsrSessionSnapshot snap = asrEngine.pushFrame(preRollBatchScratch);
                    lastPartialTranscript = snap.partialTranscript();
                    lastDeliveredToSessionSeq = batchLastSeq;
                    batchCount = 0;
                    pendingNewFrames = 0;
                    singlePending = null;
                }
            }
        }

        if (batchCount > 0) {
            AudioFrame toPush;
            if (pendingNewFrames == 1 && singlePending != null) {
                toPush = singlePending;
            } else {
                preRollBatchScratch.sequenceNumber = batchLastSeq;
                preRollBatchScratch.timestampNs = batchLastTs;
                preRollBatchScratch.sampleRateHz = batchRate;
                preRollBatchScratch.sampleCount = batchCount;
                toPush = preRollBatchScratch;
            }
            TinyAsrSessionSnapshot snap = asrEngine.pushFrame(toPush);
            lastPartialTranscript = snap.partialTranscript();
            lastDeliveredToSessionSeq = batchLastSeq;
        }
    }

    private void handleCapturingFrame(AudioFrame frame) {
        vadHandoff.assertSessionOwner();
        if (hasSpeechEnergy(frame, captureNoiseFloorRms)) {
            lastLoudFrameNs = frame.timestampNs;
            captureLoudFrameCount++;
        }
        TinyAsrSessionSnapshot snap;
        String prevPartial = lastPartialTranscript;
        if (frame.sequenceNumber > lastDeliveredToSessionSeq) {
            snap = asrEngine.pushFrame(frame);
            lastPartialTranscript = snap.partialTranscript();
            lastDeliveredToSessionSeq = frame.sequenceNumber;
        } else {
            snap = asrEngine.snapshot();
        }

        // Quiet is measured against the previous change time: a partial that
        // lands exactly on the timeout frame was already wake-evaluated above.
        long prevLastPartialChangeAtNs = lastPartialChangeAtNs;
        if (!lastPartialTranscript.equals(prevPartial)) {
            lastPartialChangeAtNs = frame.timestampNs;
            lastPartialMatchedCommand = (capturePurpose == CapturePurpose.COMMAND_AFTER_WAKE
                    || capturePurpose == CapturePurpose.CONTINUOUS_NO_WAKE)
                    && matchesCompleteKnownCommand(lastPartialTranscript);
        }

        // Early wake detection on partial ONLY transitions state; NEVER validates/dispatches partial!
        if (capturePurpose == CapturePurpose.AWAITING_CUSTOM_WAKE
                && !earlyWakeTriggered
                && !lastPartialTranscript.isEmpty()
                && !lastPartialTranscript.equals(lastWakeEvaluatedPartial)) {
            lastWakeEvaluatedPartial = lastPartialTranscript;
            WakeWordDetectionEvent earlyWake = wakeWordDetector.evaluateTranscript(
                    lastPartialTranscript,
                    frame.sequenceNumber,
                    frame.timestampNs
            );
            if (earlyWake != null) {
                earlyWakeTriggered = true;
                earlyWakeCount++;
                emitWakeDetectedIfNeeded(frame.timestampNs);
                capturePurpose = CapturePurpose.COMMAND_AFTER_WAKE;
                captureStartedAtNs = frame.timestampNs;
                notifyStatus("wake_detected_early");
            }
        }

        // Repeat wake inside the follow-up window: the user said the wake phrase again
        // instead of a command. That used to be decoded as a command, so no wake event
        // fired (no buzz) and the turn waited for the final transcript. Acknowledge the
        // repeat instantly, re-arm the follow-up window and keep listening.
        if (capturePurpose == CapturePurpose.COMMAND_AFTER_WAKE
                && !wakeNotifiedForCapture
                && !lastPartialTranscript.isEmpty()
                && !lastPartialTranscript.equals(lastWakeEvaluatedPartial)) {
            lastWakeEvaluatedPartial = lastPartialTranscript;
            WakeWordDetectionEvent repeatWake = wakeWordDetector.evaluateTranscript(
                    lastPartialTranscript,
                    frame.sequenceNumber,
                    frame.timestampNs
            );
            if (repeatWake != null && repeatWake.wakeOnly()) {
                emitWakeDetectedIfNeeded(frame.timestampNs);
                armFollowUpWindow(frame.timestampNs);
                lastRejectReason = "wake_only_repeat";
                notifyStatus("wake_detected_repeat");
            }
        }

        if (capturePurpose == CapturePurpose.AWAITING_CUSTOM_WAKE && !earlyWakeTriggered) {
            long wakeWindowNs = maxWakeWindowMs * 1_000_000L;
            boolean partialQuiet = lastPartialTranscript.isEmpty()
                    || prevLastPartialChangeAtNs < 0L
                    || (frame.timestampNs - prevLastPartialChangeAtNs) >= WAKE_PARTIAL_QUIET_MS * 1_000_000L;
            boolean wakeTimedOut = captureStartedAtNs >= 0L
                    && (frame.timestampNs - captureStartedAtNs) >= wakeWindowNs
                    && partialQuiet;
            if (wakeTimedOut && !snap.isEndOfTurnDetected()) {
                // Partials lag speech on a loaded device: a phrase can be fully
                // spoken while the partial stream is still empty or stale. When
                // speech energy was heard during this capture, finish once and
                // judge the final transcript (finalizeCapture re-evaluates the
                // wake phrase) instead of discarding possibly-spoken audio.
                // Genuine noise bursts (no recent loud energy, stale partial)
                // still cancel fast without a finish decode.
                boolean recentLoudSpeech = lastLoudFrameNs >= 0L
                        && (frame.timestampNs - lastLoudFrameNs)
                                < WAKE_PARTIAL_QUIET_MS * 1_000_000L;
                boolean heardSpeechDuringCapture = recentLoudSpeech
                        || (lastPartialTranscript.isEmpty()
                                && captureLoudFrameCount >= MIN_WAKE_LOUD_FRAMES);
                if (heardSpeechDuringCapture) {
                    finalizeCapture(frame.sequenceNumber, frame.timestampNs);
                } else {
                    cancelUnmatchedWakeCapture(frame.timestampNs);
                }
                return;
            }
        }

        if (!lastPartialTranscript.equals(prevPartial)) {
            notifyStatus("partial");
        }

        // Streaming known-command fast finish: once the live partial matches a
        // complete non-prefix user command phrase, finalize after a short settle
        // window (or immediately on brief quiet/EOU) without waiting for multi-second
        // timeouts. Never dispatches the partial; finishSession() + guards still run.
        if (lastPartialMatchedCommand
                && (capturePurpose == CapturePurpose.COMMAND_AFTER_WAKE
                        || capturePurpose == CapturePurpose.CONTINUOUS_NO_WAKE)
                && captureStartedAtNs >= 0L
                && lastPartialChangeAtNs >= 0L) {
            boolean settled =
                    (frame.timestampNs - lastPartialChangeAtNs) >= COMMAND_MATCH_SETTLE_MS * 1_000_000L;
            boolean briefQuiet = lastLoudFrameNs >= 0L
                    && (frame.timestampNs - lastLoudFrameNs) >= COMMAND_MATCH_SETTLE_MS * 1_000_000L;
            boolean eouAssisted = snap.lastEouProbability() >= COMMAND_EOU_ACTION_THRESHOLD;
            if (settled || briefQuiet || eouAssisted) {
                finalizeCapture(frame.sequenceNumber, frame.timestampNs);
                return;
            }
        }

        if ((capturePurpose == CapturePurpose.COMMAND_AFTER_WAKE
                || capturePurpose == CapturePurpose.CONTINUOUS_NO_WAKE)
                && !lastPartialTranscript.isEmpty()
                && captureStartedAtNs >= 0L
                && (frame.timestampNs - captureStartedAtNs) >= COMMAND_PARTIAL_QUIET_MS * 1_000_000L
                && lastPartialChangeAtNs >= 0L
                && (frame.timestampNs - lastPartialChangeAtNs) >= COMMAND_PARTIAL_QUIET_MS * 1_000_000L
                && hasCompleteCommandAction(lastPartialTranscript)) {
            boolean audioQuiet = lastLoudFrameNs >= 0L
                    && (frame.timestampNs - lastLoudFrameNs) >= COMMAND_SILENCE_ENDPOINT_MS * 1_000_000L;
            boolean eouAssisted = snap.lastEouProbability() >= COMMAND_EOU_ACTION_THRESHOLD;
            boolean partialStableThroughNoise =
                    (frame.timestampNs - lastPartialChangeAtNs)
                            >= COMMAND_ACTION_STABLE_ENDPOINT_MS * 1_000_000L;
            if (audioQuiet || eouAssisted || partialStableThroughNoise) {
                finalizeCapture(frame.sequenceNumber, frame.timestampNs);
                return;
            }
        }

        // Second tier: the sentence is stable and the room is quiet long enough (or
        // the model already reports moderate EOU probability) to be sure it ended,
        // even though no known action token was decoded. Fires without waiting for
        // the hard 0.5 EOU threshold or the full command window.
        if ((capturePurpose == CapturePurpose.COMMAND_AFTER_WAKE
                || capturePurpose == CapturePurpose.CONTINUOUS_NO_WAKE)
                && hasSpeakableCommandShape(lastPartialTranscript)
                && captureStartedAtNs >= 0L
                && lastPartialChangeAtNs >= 0L) {
            long partialQuietNs = frame.timestampNs - lastPartialChangeAtNs;
            boolean quietWindowMet = partialQuietNs >= COMMAND_UTTERANCE_ENDPOINT_MS * 1_000_000L
                    && lastLoudFrameNs >= 0L
                    && (frame.timestampNs - lastLoudFrameNs)
                            >= COMMAND_UTTERANCE_ENDPOINT_MS * 1_000_000L;
            boolean eouAssistedUtterance = partialQuietNs >= COMMAND_EOU_UTTERANCE_QUIET_MS * 1_000_000L
                    && snap.lastEouProbability() >= COMMAND_EOU_UTTERANCE_THRESHOLD;
            boolean partialStableThroughNoise =
                    partialQuietNs >= COMMAND_UTTERANCE_STABLE_ENDPOINT_MS * 1_000_000L;
            if (quietWindowMet || eouAssistedUtterance || partialStableThroughNoise) {
                finalizeCapture(frame.sequenceNumber, frame.timestampNs);
                return;
            }
        }

        long windowNs = commandWindowMs * 1_000_000L;
        boolean timedOut = captureStartedAtNs >= 0L && (frame.timestampNs - captureStartedAtNs) >= windowNs;
        if (snap.isEndOfTurnDetected() || timedOut) {
            finalizeCapture(frame.sequenceNumber, frame.timestampNs);
        }
    }

    private void cancelUnmatchedWakeCapture(long timestampNs) {
        asrEngine.cancelSession();
        capturePurpose = CapturePurpose.NONE;
        earlyWakeTriggered = false;
        lastWakeEvaluatedPartial = "";
        lastPartialTranscript = "";
        falseWakeFilteredCount++;
        fastNoiseCancelCount++;
        lastRejectReason = "wake_timeout_cancelled";
        returnToStandbyOrContinuous(timestampNs);
        notifyStatus("wake_timeout_cancelled");
    }

    private void finalizeCapture(long endSequenceNumber, long timestampNs) {
        if (captureStartedAtNs >= 0L && timestampNs >= captureStartedAtNs) {
            lastCommandLatencyMs = (timestampNs - captureStartedAtNs) / 1_000_000L;
            commandLatencySamples++;
        }
        state = VoicePipelineState.FINALIZING;
        CapturePurpose completedPurpose = capturePurpose;
        capturePurpose = CapturePurpose.NONE;
        boolean wasEarlyWake = earlyWakeTriggered;
        earlyWakeTriggered = false;
        lastWakeEvaluatedPartial = "";

        TinyAsrSessionSnapshot finalSnap = asrEngine.finishSession();
        String finalText = finalSnap.finalTranscript();
        lastFinalTranscript = finalText;
        lastPartialTranscript = "";
        lastPartialMatchedCommand = false;

        WakeWordMode mode = wakeWordDetector.activeMode();
        if (completedPurpose == CapturePurpose.AWAITING_CUSTOM_WAKE) {
            WakeWordDetectionEvent wake = wakeWordDetector.evaluateTranscript(
                    finalText,
                    endSequenceNumber,
                    timestampNs
            );
            if (wake == null) {
                falseWakeFilteredCount++;
                returnToStandbyOrContinuous(timestampNs);
                return;
            }
            emitWakeDetectedIfNeeded(timestampNs);
            if (wake.wakeOnly()) {
                wakeOnlyCount++;
                armFollowUpWindow(timestampNs);
                lastRejectReason = "wake_only_waiting_command";
                returnToStandbyOrContinuous(timestampNs);
                return;
            }
            validateAndSimulate(
                    wake.extractedCommand(),
                    finalText,
                    mode,
                    finalSnap.activeLanguage(),
                    wake.confidence(),
                    timestampNs
            );
            returnToStandbyOrContinuous(timestampNs);
            return;
        }

        if (completedPurpose == CapturePurpose.COMMAND_AFTER_WAKE) {
            if (wasEarlyWake && PersianWakePhraseMatcher.normalize(finalText).isEmpty()) {
                falseWakeFilteredCount++;
                lastRejectReason = "early_wake_empty_final";
                returnToStandbyOrContinuous(timestampNs);
                return;
            }
            WakeMatchResult stripWake = PersianWakePhraseMatcher.match(
                    finalText,
                    wakeConfig.phrase(),
                    wakeConfig.sensitivity(),
                    true
            );
            if (wasEarlyWake && !stripWake.matched()) {
                // The ASR final revised the wake region away (finals often drop
                // or rewrite the short first wake token, so the phrase no
                // longer re-matches). The partial already proved the user
                // addressed the assistant, so the final text is the command
                // that followed the wake word. Confidence marks the degraded
                // evidence; the command guard still validates the candidate
                // (a final that is only a garbled wake phrase has no verb or
                // device and is rejected there), as does the web-side gate.
                validateAndSimulate(
                        finalText,
                        finalText,
                        mode,
                        finalSnap.activeLanguage(),
                        0.5f,
                        timestampNs
                );
                returnToStandbyOrContinuous(timestampNs);
                return;
            }
            String candidateCommand = finalText;
            if (stripWake.matched()) {
                emitWakeDetectedIfNeeded(timestampNs);
                if (stripWake.wakeOnly()) {
                    wakeOnlyCount++;
                    armFollowUpWindow(timestampNs);
                    lastRejectReason = "wake_only_waiting_command";
                    returnToStandbyOrContinuous(timestampNs);
                    return;
                }
                candidateCommand = stripWake.commandText();
            }
            validateAndSimulate(
                    candidateCommand,
                    finalText,
                    mode,
                    finalSnap.activeLanguage(),
                    1.0f,
                    timestampNs
            );
            returnToStandbyOrContinuous(timestampNs);
            return;
        }

        if (completedPurpose == CapturePurpose.CONTINUOUS_NO_WAKE) {
            if (!PersianWakePhraseMatcher.normalize(finalText).isEmpty()) {
                validateAndSimulate(
                        finalText,
                        finalText,
                        WakeWordMode.DISABLED,
                        finalSnap.activeLanguage(),
                        1.0f,
                        timestampNs
                );
            }
            returnToStandbyOrContinuous(timestampNs);
        }
    }

    private void validateAndSimulate(
            String candidateCommand,
            String finalText,
            WakeWordMode mode,
            String language,
            float confidence,
            long timestampNs
    ) {
        state = VoicePipelineState.VALIDATING;
        CommandGuardResult guard = commandGuard.evaluate(candidateCommand, true, timestampNs);
        if (!guard.isAccepted()) {
            rejectedCommandCount++;
            lastRejectReason = guard.reasonCode();
            recordRejectedCommand(finalText, guard.reasonCode(), timestampNs);
            return;
        }
        lastRejectReason = "";
        state = VoicePipelineState.SIMULATED_DISPATCH;
        commandSink.dispatch(new VoiceCommandProposal(
                candidateCommand,
                guard.normalizedCommand(),
                finalText,
                wakeConfig.phrase(),
                mode,
                language,
                confidence,
                timestampNs
        ));
        simulatedDispatchCount++;
        notifyStatus("simulated_dispatch");
    }

    private void recordRejectedCommand(String finalText, String reasonCode, long timestampNs) {
        String text = finalText == null ? "" : finalText.trim();
        if (text.isEmpty() || reasonCode == null || reasonCode.isEmpty()) {
            return;
        }
        if (text.length() > 160) {
            text = text.substring(0, 160);
        }
        if (recentRejectedCommands.size() >= MAX_RECENT_REJECTIONS) {
            recentRejectedCommands.remove(0);
        }
        recentRejectedCommands.add(new RejectedCommand(text, reasonCode, timestampNs));
    }

    /**
     * Re-arms the wake follow-up window. A repeated wake phrase restarts the window
     * instead of being swallowed as a command, so saying the phrase twice feels the
     * same both times (buzz + fresh command window).
     */
    private void armFollowUpWindow(long timestampNs) {
        followUpDeadlineNs = timestampNs + (wakeConfig.commandWindowMs() * 1_000_000L);
    }

    private void returnToStandbyOrContinuous(long timestampNs) {
        notifyStatus("final");
        if (wakeWordDetector.activeMode() == WakeWordMode.DISABLED) {
            state = VoicePipelineState.STANDBY;
            vadHandoff.returnToStandby();
            beginCapture(CapturePurpose.CONTINUOUS_NO_WAKE, timestampNs);
            return;
        }
        standaloneVad.softResetForStandby();
        wakeWordDetector.reset();
        vadHandoff.returnToStandby();
        state = VoicePipelineState.STANDBY;
    }

    private void failClosed(String errorCode) {
        asrEngine.cancelSession();
        vadHandoff.stop();
        capturePurpose = CapturePurpose.NONE;
        followUpDeadlineNs = -1L;
        lastPartialTranscript = "";
        lastWakeEvaluatedPartial = "";
        lastErrorCode = errorCode == null ? "voice_error" : errorCode;
        state = VoicePipelineState.ERROR;
        notifyStatus("error");
    }

    public synchronized long earlyWakeCount() {
        return earlyWakeCount;
    }

    public synchronized long wakeEventCount() {
        return wakeEventCount;
    }

    public synchronized long fastNoiseCancelCount() {
        return fastNoiseCancelCount;
    }

    public synchronized VoicePipelineState state() {
        return state;
    }

    public synchronized String lastErrorCode() {
        return lastErrorCode;
    }

    public synchronized String lastRejectReason() {
        return lastRejectReason;
    }

    public synchronized String lastPartialTranscript() {
        return lastPartialTranscript;
    }

    public synchronized String lastFinalTranscript() {
        return lastFinalTranscript;
    }

    public synchronized long simulatedDispatchCount() {
        return simulatedDispatchCount;
    }

    public synchronized long rejectedCommandCount() {
        return rejectedCommandCount;
    }

    public synchronized long wakeOnlyCount() {
        return wakeOnlyCount;
    }

    public synchronized long falseWakeFilteredCount() {
        return falseWakeFilteredCount;
    }

    public synchronized boolean isAwaitingFollowUpCommand() {
        return followUpDeadlineNs >= 0L;
    }

    public synchronized long lastWakeLatencyMs() {
        return lastWakeLatencyMs;
    }

    public synchronized long lastCommandLatencyMs() {
        return lastCommandLatencyMs;
    }

    public synchronized long wakeLatencySamples() {
        return wakeLatencySamples;
    }

    public synchronized long commandLatencySamples() {
        return commandLatencySamples;
    }

    public synchronized List<RejectedCommand> recentRejectedCommands() {
        return new ArrayList<>(recentRejectedCommands);
    }
}
`;

const ALWAYS_ON_ORCHESTRATOR_TEST = `package __PACKAGE__;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.util.Collections;
import org.junit.Test;

public class AlwaysOnOrchestratorTest {
    private static final class FakeVadBackend implements SileroVadBackend {
        float prob = 0.05f;
        boolean throwOnChunk = false;

        @Override
        public int chunkSize() {
            return 512;
        }

        @Override
        public void load(byte[] onnxBytes) {
        }

        @Override
        public float evaluateChunk(float[] pcm512) {
            if (throwOnChunk) {
                throw new VadUnavailableException("vad_runtime_error", "forced VAD failure");
            }
            return prob;
        }

        @Override
        public void reset() {
        }

        @Override
        public void close() {
        }
    }

    private static final class FakeKwsBackend implements DedicatedKwsBackend {
        final String phrase;
        float score = 0.0f;

        FakeKwsBackend(String phrase) {
            this.phrase = PersianWakePhraseMatcher.normalize(phrase);
        }

        @Override
        public String backendId() {
            return "fake-kws";
        }

        @Override
        public boolean matchesPhrase(String normalizedPhrase) {
            return phrase.equals(normalizedPhrase);
        }

        @Override
        public float processFrame(AudioFrame frame) {
            return score;
        }

        @Override
        public void reset() {
        }

        @Override
        public void release() {
        }
    }

    private static final class FakeAsrBackend implements TinyAsrEngineBackend {
        @Override
        public long startSessionWithBias(
                String langs,
                String startLang,
                int beam,
                boolean lowCpu,
                String[] biasPhrases,
                float biasWeight
        ) {
            lastBiasPhrases = biasPhrases == null ? new String[0] : biasPhrases.clone();
            return startSession(langs, startLang, beam, lowCpu);
        }

        @Override
        public int engineVersion() {
            return 8;
        }

        @Override
        public int pinToBigCores() {
            return 0;
        }

        String pushJson = "[]";
        String finishJson = "[]";
        int startCalls = 0;
        int pushCalls = 0;
        int finishCalls = 0;
        int freeCalls = 0;
        int lastStartBeam = -1;
        String[] lastBiasPhrases = new String[0];

        @Override
        public void loadModels(byte[] asrBytes, byte[] vadBytes, int threads) {
        }

        @Override
        public void setThreads(int threads) {
        }

        @Override
        public int chunkMs() {
            return 160;
        }

        @Override
        public int langCount() {
            return 2;
        }

        @Override
        public String langAt(int index) {
            return index == 0 ? "en" : "fa";
        }

        @Override
        public long startSession(String langs, String startLang, int beam, boolean lowCpu) {
            startCalls++;
            lastStartBeam = beam;
            return 7L;
        }

        @Override
        public String pushSession(long sessionHandle, float[] pcm, int sampleCount) {
            pushCalls++;
            return pushJson;
        }

        @Override
        public String finishSession(long sessionHandle) {
            finishCalls++;
            return finishJson;
        }

        @Override
        public String sessionLang(long sessionHandle) {
            return "fa";
        }

        @Override
        public void freeSession(long sessionHandle) {
            freeCalls++;
        }

        @Override
        public void closeModels() {
        }
    }

    private static final class Harness {
        final FakeVadBackend vadBackend = new FakeVadBackend();
        final FakeKwsBackend kwsBackend = new FakeKwsBackend("هی خانه");
        final FakeAsrBackend asrBackend = new FakeAsrBackend();
        final FakeCommandSink sink = new FakeCommandSink();
        final PreRollRingBuffer ring = new PreRollRingBuffer(32, 512);
        final StandaloneSileroVad vad = new StandaloneSileroVad(vadBackend);
        final VadHandoffController handoff = new VadHandoffController();
        final TinyAsrEngine asr = new TinyAsrEngine(asrBackend);
        final SimulatedCommandGuard guard = new SimulatedCommandGuard(2500L);
        final HybridWakeWordDetector detector;
        final AlwaysOnOrchestrator orchestrator;

        Harness(boolean withDedicatedKws) {
            byte[] asrBytes = "asr".getBytes(StandardCharsets.UTF_8);
            byte[] vadBytes = "vad".getBytes(StandardCharsets.UTF_8);
            vad.loadOrFail(vadBytes, null);
            asr.loadVerifiedModels(asrBytes, asrBytes.length, null, vadBytes, null, 1);
            detector = new HybridWakeWordDetector(
                    withDedicatedKws
                            ? Collections.<DedicatedKwsBackend>singletonList(kwsBackend)
                            : Collections.<DedicatedKwsBackend>emptyList()
            );
            orchestrator = new AlwaysOnOrchestrator(ring, detector, vad, handoff, asr, guard, sink);
        }
    }

    private static AudioFrame frame(long seq) {
        return frame(seq, 0.2f);
    }

    private static AudioFrame frame(long seq, float sample) {
        AudioFrame f = new AudioFrame(512);
        f.sequenceNumber = seq;
        f.timestampNs = (seq + 1L) * 32_000_000L;
        f.sampleRateHz = 16000;
        f.sampleCount = 512;
        // Follow-up speech must cross the adaptive gate learned from the wake frame.
        java.util.Arrays.fill(f.pcmFloat, sample);
        return f;
    }

    private static AudioFrame silentFrame(long seq) {
        AudioFrame f = new AudioFrame(512);
        f.sequenceNumber = seq;
        f.timestampNs = (seq + 1L) * 32_000_000L;
        f.sampleRateHz = 16000;
        f.sampleCount = 512;
        return f;
    }

    @Test
    public void dedicatedKwsWakeOnlyNeverDispatchesAndArmsFollowUp() {
        Harness h = new Harness(true);
        h.orchestrator.start();
        assertEquals(VoicePipelineState.STANDBY, h.orchestrator.state());

        h.kwsBackend.score = 0.95f;
        h.orchestrator.processFrame(frame(0L));
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());

        h.asrBackend.pushJson = "[{\\"type\\":\\"eou\\",\\"at\\":0.5,\\"p\\":0.95}]";
        h.asrBackend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"هی\\",\\"start\\":0.0,\\"end\\":0.2},{\\"text\\":\\"خانه\\",\\"start\\":0.2,\\"end\\":0.5}]}]";
        h.orchestrator.processFrame(frame(1L));

        assertEquals(0, h.sink.count());
        assertEquals(1L, h.orchestrator.wakeOnlyCount());
        assertTrue(h.orchestrator.isAwaitingFollowUpCommand());
        assertEquals(VoicePipelineState.STANDBY, h.orchestrator.state());
    }

    @Test
    public void dedicatedKwsWakePlusPauseThenCommandDispatchesToFakeSink() {
        Harness h = new Harness(true);
        h.orchestrator.start();
        h.kwsBackend.score = 0.95f;
        h.orchestrator.processFrame(frame(0L));

        h.asrBackend.pushJson = "[{\\"type\\":\\"eou\\",\\"at\\":0.5,\\"p\\":0.95}]";
        h.asrBackend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"هی\\",\\"start\\":0.0,\\"end\\":0.2},{\\"text\\":\\"خانه\\",\\"start\\":0.2,\\"end\\":0.5}]}]";
        h.orchestrator.processFrame(frame(1L));
        assertEquals(0, h.sink.count());

        h.kwsBackend.score = 0.0f;
        h.vadBackend.prob = 0.90f;
        h.asrBackend.pushJson = "[]";
        h.orchestrator.processFrame(frame(2L, 0.5f));
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());

        h.asrBackend.pushJson = "[{\\"type\\":\\"eou\\",\\"at\\":1.0,\\"p\\":0.95}]";
        h.asrBackend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"چراغ\\",\\"start\\":0.0,\\"end\\":0.3},{\\"text\\":\\"را\\",\\"start\\":0.3,\\"end\\":0.4},{\\"text\\":\\"روشن\\",\\"start\\":0.4,\\"end\\":0.7},{\\"text\\":\\"کن\\",\\"start\\":0.7,\\"end\\":1.0}]}]";
        h.orchestrator.processFrame(frame(3L));

        assertEquals(1, h.sink.count());
        assertEquals("چراغ را روشن کن", h.sink.lastProposal().commandText());
        assertFalse(h.orchestrator.isAwaitingFollowUpCommand());
    }

    @Test
    public void dedicatedKwsWakeAndCommandInOneBreathStripsWakePrefix() {
        Harness h = new Harness(true);
        h.orchestrator.start();
        h.kwsBackend.score = 0.95f;
        h.orchestrator.processFrame(frame(0L));

        h.asrBackend.pushJson = "[{\\"type\\":\\"eou\\",\\"at\\":1.0,\\"p\\":0.92}]";
        h.asrBackend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"هی\\",\\"start\\":0.0,\\"end\\":0.1},{\\"text\\":\\"خانه\\",\\"start\\":0.1,\\"end\\":0.3},{\\"text\\":\\"پنکه\\",\\"start\\":0.3,\\"end\\":0.6},{\\"text\\":\\"روشن\\",\\"start\\":0.6,\\"end\\":1.0}]}]";
        h.orchestrator.processFrame(frame(1L));

        assertEquals(1, h.sink.count());
        assertEquals("پنکه روشن", h.sink.lastProposal().commandText());
    }

    @Test
    public void customPhraseWakePlusCommandInOneBreathWorksForArbitraryPhrase() {
        Harness h = new Harness(false);
        h.orchestrator.configureWakeWord(
                new WakeWordConfig(true, "سلام رفیق", null, 0.65f, 1200L, 6000L, 12)
        );
        h.orchestrator.start();

        h.vadBackend.prob = 0.85f;
        h.orchestrator.processFrame(frame(0L));
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());

        h.asrBackend.pushJson = "[{\\"type\\":\\"eou\\",\\"at\\":1.2,\\"p\\":0.96}]";
        h.asrBackend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"سلام\\",\\"start\\":0.0,\\"end\\":0.2},{\\"text\\":\\"رفیق\\",\\"start\\":0.2,\\"end\\":0.4},{\\"text\\":\\"لامپ\\",\\"start\\":0.4,\\"end\\":0.7},{\\"text\\":\\"اتاق\\",\\"start\\":0.7,\\"end\\":1.0},{\\"text\\":\\"روشن\\",\\"start\\":1.0,\\"end\\":1.2}]}]";
        h.orchestrator.processFrame(frame(1L));

        assertEquals(1, h.sink.count());
        assertEquals("لامپ اتاق روشن", h.sink.lastProposal().commandText());
        assertEquals(WakeWordMode.CUSTOM_PHRASE_VAD_GATED_ASR, h.sink.lastProposal().wakeMode());
        assertEquals("voice_always_on", h.sink.lastProposal().origin());
        assertTrue(h.orchestrator.lastWakeLatencyMs() >= 0L);
        assertTrue(h.orchestrator.lastCommandLatencyMs() >= 0L);
    }

    @Test
    public void customPhraseTvConversationNeverDispatches() {
        Harness h = new Harness(false);
        h.orchestrator.configureWakeWord(
                new WakeWordConfig(true, "سلام رفیق", null, 0.65f, 1200L, 6000L, 12)
        );
        h.orchestrator.start();
        h.vadBackend.prob = 0.88f;
        h.orchestrator.processFrame(frame(0L));

        h.asrBackend.pushJson = "[{\\"type\\":\\"eou\\",\\"at\\":1.5,\\"p\\":0.90}]";
        h.asrBackend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"امروز\\",\\"start\\":0.0,\\"end\\":0.3},{\\"text\\":\\"توی\\",\\"start\\":0.3,\\"end\\":0.5},{\\"text\\":\\"خانه\\",\\"start\\":0.5,\\"end\\":0.8},{\\"text\\":\\"مهمان\\",\\"start\\":0.8,\\"end\\":1.2}]}]";
        h.orchestrator.processFrame(frame(1L));

        assertEquals(0, h.sink.count());
        assertEquals(1L, h.orchestrator.falseWakeFilteredCount());
    }

    @Test
    public void earlyWakeTriggersOnPartialAndCancelsNothingUntilFinal() {
        Harness h = new Harness(false);
        h.orchestrator.configureWakeWord(
                new WakeWordConfig(true, "هی خانه", null, 0.65f, 1200L, 5000L, 12)
        );
        h.orchestrator.start();
        h.vadBackend.prob = 0.85f;
        h.orchestrator.processFrame(frame(0L));

        h.asrBackend.pushJson = "[{\\"type\\":\\"partial\\",\\"open\\":[{\\"text\\":\\"ای خان\\",\\"start\\":0.0,\\"end\\":0.4}],\\"tail\\":[]}]";
        h.orchestrator.processFrame(frame(1L));
        assertEquals(1L, h.orchestrator.earlyWakeCount());
        assertEquals(0, h.sink.count());

        h.asrBackend.pushJson = "[{\\"type\\":\\"eou\\",\\"at\\":1.2,\\"p\\":0.95}]";
        h.asrBackend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"ای\\",\\"start\\":0.0,\\"end\\":0.1},{\\"text\\":\\"خان\\",\\"start\\":0.1,\\"end\\":0.3},{\\"text\\":\\"چراغ\\",\\"start\\":0.3,\\"end\\":0.7},{\\"text\\":\\"روشن\\",\\"start\\":0.7,\\"end\\":1.2}]}]";
        h.orchestrator.processFrame(frame(2L));
        assertEquals(1, h.sink.count());
        assertEquals("چراغ روشن", h.sink.lastProposal().commandText());
    }

    @Test
    public void wakeTimeoutWithLaggingPartialsFinishesAndMatchesFinalTranscript() {
        Harness h = new Harness(false);
        h.orchestrator.configureWakeWord(
                new WakeWordConfig(true, "هی خانه", null, 0.65f, 1200L, 5000L, 12)
        );
        h.orchestrator.setTiming(1500L, 5000L);
        h.orchestrator.start();
        h.vadBackend.prob = 0.90f;
        h.orchestrator.processFrame(frame(0L));
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());

        // Speech energy keeps arriving but ASR partials stay empty (heavy lag)
        // past the wake window; the final transcript must still get its chance.
        h.asrBackend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"هی\\",\\"start\\":0.0,\\"end\\":0.2},{\\"text\\":\\"خانه\\",\\"start\\":0.2,\\"end\\":0.5}]}]";
        h.orchestrator.processFrame(frame(60L));

        assertEquals(1, h.asrBackend.finishCalls);
        assertEquals(1L, h.orchestrator.wakeEventCount());
        assertEquals(1L, h.orchestrator.wakeOnlyCount());
        assertEquals(0, h.sink.count());
        assertEquals(VoicePipelineState.STANDBY, h.orchestrator.state());

        // Inside the follow-up deadline, the spoken command captures normally.
        h.vadBackend.prob = 0.90f;
        h.orchestrator.processFrame(frame(61L));
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());
    }

    @Test
    public void wakeCaptureKeepsProfileBeamAndFullWakeWindowForOneBreathCommands() {
        Harness h = new Harness(false);
        h.orchestrator.configureWakeWord(
                new WakeWordConfig(true, "سلام رفیق", null, 0.65f, 1200L, 6000L, 12)
        );
        h.orchestrator.setDecodeParams(2, false);
        h.orchestrator.setTiming(2200L, 5500L);
        h.orchestrator.start();
        h.vadBackend.prob = 0.90f;
        h.orchestrator.processFrame(frame(0L));
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());
        assertEquals(2, h.asrBackend.lastStartBeam);

        // Past the old 1600ms cap the wake capture must still run so a long
        // one-breath wake+command can finish and match its final transcript.
        h.asrBackend.pushJson = "[{\\"type\\":\\"partial\\",\\"open\\":[{\\"text\\":\\"سلام\\",\\"start\\":0.0,\\"end\\":0.4}],\\"tail\\":[]}]";
        h.orchestrator.processFrame(frame(55L));
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());
        assertEquals(0, h.asrBackend.finishCalls);

        h.asrBackend.pushJson = "[{\\"type\\":\\"partial\\",\\"open\\":[{\\"text\\":\\"سلام رفیق چراغ\\",\\"start\\":0.0,\\"end\\":0.9}],\\"tail\\":[]},{\\"type\\":\\"eou\\",\\"at\\":1.2,\\"p\\":0.96}]";
        h.asrBackend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"سلام\\",\\"start\\":0.0,\\"end\\":0.4},{\\"text\\":\\"رفیق\\",\\"start\\":0.4,\\"end\\":0.7},{\\"text\\":\\"چراغ\\",\\"start\\":0.7,\\"end\\":1.0},{\\"text\\":\\"روشن\\",\\"start\\":1.0,\\"end\\":1.4}]}]";
        h.orchestrator.processFrame(frame(56L));
        assertEquals(1, h.sink.count());
        assertEquals("چراغ روشن", h.sink.lastProposal().commandText());
    }

    @Test
    public void earlyEndpointWaitsForAnActionWordOnMidCommandPauses() {
        Harness h = new Harness(false);
        h.orchestrator.configureWakeWord(
                new WakeWordConfig(false, "هی خانه", null, 0.65f, 1200L, 6000L, 12)
        );
        h.orchestrator.start();
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());
        h.asrBackend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"چراغ\\",\\"start\\":0.0,\\"end\\":0.2},{\\"text\\":\\"اتاق\\",\\"start\\":0.2,\\"end\\":0.4},{\\"text\\":\\"روشن\\",\\"start\\":0.4,\\"end\\":0.8}]}]";

        // Partial without an action word stays open even after 700ms of silence.
        h.asrBackend.pushJson = "[{\\"type\\":\\"partial\\",\\"open\\":[{\\"text\\":\\"چراغ اتاق\\",\\"start\\":0.0,\\"end\\":0.4}],\\"tail\\":[]}]";
        h.orchestrator.processFrame(silentFrame(0L));
        for (long seq = 1L; seq <= 24L; seq++) {
            h.orchestrator.processFrame(silentFrame(seq));
        }
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());
        assertEquals(0, h.asrBackend.finishCalls);

        // Once the action word arrives, a stable quiet partial finalizes normally.
        h.asrBackend.pushJson = "[{\\"type\\":\\"partial\\",\\"open\\":[{\\"text\\":\\"چراغ اتاق روشن\\",\\"start\\":0.0,\\"end\\":0.8}],\\"tail\\":[]}]";
        h.orchestrator.processFrame(silentFrame(25L));
        for (long seq = 26L; seq <= 40L; seq++) {
            h.orchestrator.processFrame(silentFrame(seq));
        }
        assertEquals(1, h.sink.count());
        assertEquals("چراغ اتاق روشن", h.sink.lastProposal().commandText());
    }

    @Test
    public void stableUtteranceWithoutActionWordFinishesOnTierTwoEndpoint() {
        Harness h = new Harness(false);
        h.orchestrator.configureWakeWord(
                new WakeWordConfig(false, "هی خانه", null, 0.65f, 1200L, 6000L, 12)
        );
        h.orchestrator.start();
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());
        h.asrBackend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"بریم\\",\\"start\\":0.0,\\"end\\":0.2},{\\"text\\":\\"حالت\\",\\"start\\":0.2,\\"end\\":0.4},{\\"text\\":\\"شب\\",\\"start\\":0.4,\\"end\\":0.6}]}]";

        // A custom phrase with no known action token: tier one never fires, so tier two
        // (stable partial + quiet room for COMMAND_UTTERANCE_ENDPOINT_MS) has to finish it
        // instead of waiting for the model EOU or the 6s command window.
        h.asrBackend.pushJson = "[{\\"type\\":\\"partial\\",\\"open\\":[{\\"text\\":\\"بریم حالت شب\\",\\"start\\":0.0,\\"end\\":0.6}],\\"tail\\":[]}]";
        h.orchestrator.processFrame(silentFrame(0L));
        for (long seq = 1L; seq <= 40L; seq++) {
            h.orchestrator.processFrame(silentFrame(seq));
        }
        assertEquals(1, h.asrBackend.finishCalls);
        assertEquals(1, h.sink.count());
        assertEquals("بریم حالت شب", h.sink.lastProposal().commandText());
    }

    @Test
    public void tierTwoNoiseResistantFallbackFinishesWithoutCommandWindowTimeout() {
        Harness h = new Harness(false);
        h.orchestrator.configureWakeWord(
                new WakeWordConfig(false, "هی خانه", null, 0.65f, 1200L, 6000L, 12)
        );
        h.orchestrator.start();
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());
        h.asrBackend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"بریم\\",\\"start\\":0.0,\\"end\\":0.2},{\\"text\\":\\"حالت\\",\\"start\\":0.2,\\"end\\":0.4},{\\"text\\":\\"فیلم\\",\\"start\\":0.4,\\"end\\":0.6}]}]";

        // Continuous ambient noise keeps resetting lastLoudFrameNs, and no known action
        // word appears; tier-two stable-partial fallback must still finish near 950ms
        // instead of stalling for the 6s command window.
        h.asrBackend.pushJson = "[{\\"type\\":\\"partial\\",\\"open\\":[{\\"text\\":\\"بریم حالت فیلم\\",\\"start\\":0.0,\\"end\\":0.6}],\\"tail\\":[]}]";
        h.orchestrator.processFrame(frame(0L, 0.05f));
        for (long seq = 1L; seq <= 35L; seq++) {
            h.orchestrator.processFrame(frame(seq, 0.05f));
        }
        assertEquals(1, h.asrBackend.finishCalls);
        assertEquals(1, h.sink.count());
        assertEquals("بریم حالت فیلم", h.sink.lastProposal().commandText());
        assertTrue(h.orchestrator.lastCommandLatencyMs() < 2000L);
    }

    @Test
    public void streamingKnownCommandMatchFinalizesImmediatelyWithoutTimeout() {
        Harness h = new Harness(false);
        h.orchestrator.configureWakeWord(
                new WakeWordConfig(false, "هی خانه", null, 0.65f, 1200L, 6000L, 12)
        );
        h.orchestrator.setKnownCommandPhrases(new String[] { "حالت سینما" });
        h.orchestrator.start();
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());
        h.asrBackend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"حالت\\",\\"start\\":0.0,\\"end\\":0.2},{\\"text\\":\\"سینما\\",\\"start\\":0.2,\\"end\\":0.5}]}]";

        // Continuous ambient noise keeps resetting lastLoudFrameNs, and no verb token
        // exists; matching the user's defined command phrase must still finish ~140ms later.
        h.asrBackend.pushJson = "[{\\"type\\":\\"partial\\",\\"open\\":[{\\"text\\":\\"حالت سینما\\",\\"start\\":0.0,\\"end\\":0.5}],\\"tail\\":[]}]";
        h.orchestrator.processFrame(frame(0L, 0.05f));
        for (long seq = 1L; seq <= 8L; seq++) {
            h.orchestrator.processFrame(frame(seq, 0.05f));
        }
        assertEquals(1, h.asrBackend.finishCalls);
        assertEquals(1, h.sink.count());
        assertEquals("حالت سینما", h.sink.lastProposal().commandText());
        assertTrue(h.orchestrator.lastCommandLatencyMs() <= 300L);
    }

    @Test
    public void streamingKnownCommandPrefixGuardWaitsForLongerCommand() {
        Harness h = new Harness(false);
        h.orchestrator.configureWakeWord(
                new WakeWordConfig(false, "هی خانه", null, 0.65f, 1200L, 6000L, 12)
        );
        h.orchestrator.setKnownCommandPhrases(new String[] { "چراغ اتاق", "چراغ اتاق خواب روشن" });
        h.orchestrator.start();

        // Matching only the prefix "چراغ اتاق" must NOT finalize early while a longer
        // command extends it.
        h.asrBackend.pushJson = "[{\\"type\\":\\"partial\\",\\"open\\":[{\\"text\\":\\"چراغ اتاق\\",\\"start\\":0.0,\\"end\\":0.4}],\\"tail\\":[]}]";
        h.orchestrator.processFrame(frame(0L, 0.05f));
        for (long seq = 1L; seq <= 8L; seq++) {
            h.orchestrator.processFrame(frame(seq, 0.05f));
        }
        assertEquals(0, h.asrBackend.finishCalls);
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());
    }

    @Test
    public void rejectedCommandsAreRecordedAndBounded() {
        Harness h = new Harness(false);
        h.orchestrator.configureWakeWord(
                new WakeWordConfig(false, "هی خانه", null, 0.65f, 1200L, 6000L, 12)
        );
        h.orchestrator.start();
        h.asrBackend.pushJson = "[{\\"type\\":\\"eou\\",\\"at\\":0.5,\\"p\\":0.95}]";
        h.asrBackend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"چراغ\\",\\"start\\":0.0,\\"end\\":0.2},{\\"text\\":\\"را\\",\\"start\\":0.2,\\"end\\":0.3},{\\"text\\":\\"روشن\\",\\"start\\":0.3,\\"end\\":0.5},{\\"text\\":\\"نکن\\",\\"start\\":0.5,\\"end\\":0.7}]}]";
        h.orchestrator.processFrame(frame(0L));

        assertEquals(0, h.sink.count());
        assertEquals(1, h.orchestrator.recentRejectedCommands().size());
        assertEquals("negation_rejected", h.orchestrator.recentRejectedCommands().get(0).reasonCode());
        assertEquals("چراغ را روشن نکن", h.orchestrator.recentRejectedCommands().get(0).finalTranscript());
        assertTrue(h.orchestrator.lastCommandLatencyMs() >= 0L);
    }

    @Test
    public void unmatchedNoiseCancelsFastWithoutCallingFinishSession() {
        Harness h = new Harness(false);
        h.orchestrator.configureWakeWord(
                new WakeWordConfig(true, "هی خانه", null, 0.65f, 1200L, 5000L, 12)
        );
        h.orchestrator.setTiming(1500L, 5000L);
        h.orchestrator.start();
        h.vadBackend.prob = 0.90f;
        h.orchestrator.processFrame(frame(0L));

        AudioFrame later = new AudioFrame(512);
        later.sequenceNumber = 60L;
        later.timestampNs = 2_000_000_000L;
        later.sampleRateHz = 16000;
        later.sampleCount = 512;
        h.asrBackend.pushJson = "[{\\"type\\":\\"partial\\",\\"open\\":[{\\"text\\":\\"اخبار امروز\\",\\"start\\":0.0,\\"end\\":1.5}],\\"tail\\":[]}]";
        h.orchestrator.processFrame(later);

        assertEquals(0, h.asrBackend.finishCalls);
        assertEquals(1L, h.orchestrator.fastNoiseCancelCount());
        assertEquals(1L, h.orchestrator.falseWakeFilteredCount());
        assertEquals(VoicePipelineState.STANDBY, h.orchestrator.state());
    }

    @Test
    public void shortNoiseBurstWithEmptyPartialsFastCancels() {
        Harness h = new Harness(false);
        h.orchestrator.configureWakeWord(
                new WakeWordConfig(true, "هی خانه", null, 0.65f, 1200L, 5000L, 12)
        );
        h.orchestrator.setTiming(1500L, 5000L);
        h.orchestrator.start();
        h.vadBackend.prob = 0.90f;
        h.orchestrator.processFrame(frame(0L));
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());

        // No speech energy follows and ASR partials stay empty: must cancel fast
        // without paying a finishSession() decode.
        AudioFrame quietLater = silentFrame(60L);
        quietLater.timestampNs = 2_000_000_000L;
        h.orchestrator.processFrame(quietLater);

        assertEquals(0, h.asrBackend.finishCalls);
        assertEquals(1L, h.orchestrator.fastNoiseCancelCount());
        assertEquals(VoicePipelineState.STANDBY, h.orchestrator.state());
    }

    @Test
    public void preRollReplayBatchesFramesIntoEngineChunks() {
        Harness h = new Harness(false);
        h.orchestrator.configureWakeWord(
                new WakeWordConfig(true, "هی خانه", null, 0.65f, 1200L, 5000L, 10)
        );
        h.orchestrator.start();
        h.vadBackend.prob = 0.05f;
        for (long seq = 0L; seq < 9L; seq++) {
            h.orchestrator.processFrame(silentFrame(seq));
        }
        assertEquals(0, h.asrBackend.pushCalls);

        // 10 frames (320ms) replay in two 160ms engine chunks instead of 10 JNI calls.
        h.vadBackend.prob = 0.90f;
        h.orchestrator.processFrame(frame(9L));
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());
        assertEquals(2, h.asrBackend.pushCalls);
    }

    @Test
    public void contextBiasPhrasesPassThroughStartSessionWithBias() {
        Harness h = new Harness(false);
        h.orchestrator.configureWakeWord(
                new WakeWordConfig(true, "هی خانه", null, 0.65f, 1200L, 5000L, 12)
        );
        h.orchestrator.setContextBias(new String[] { "هی خانه", "پذیرایی" }, 1.5f);
        h.orchestrator.setActiveLanguage("fa");
        h.orchestrator.start();
        h.vadBackend.prob = 0.90f;
        h.orchestrator.processFrame(frame(0L));
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());
        assertEquals(2, h.asrBackend.lastBiasPhrases.length);
    }

    @Test
    public void customPhrasePartialTranscriptNeverDispatches() {
        Harness h = new Harness(false);
        h.orchestrator.configureWakeWord(
                new WakeWordConfig(true, "سلام رفیق", null, 0.65f, 1200L, 6000L, 12)
        );
        h.orchestrator.start();
        h.vadBackend.prob = 0.90f;
        h.orchestrator.processFrame(frame(0L));

        h.asrBackend.pushJson = "[{\\"type\\":\\"partial\\",\\"open\\":[{\\"text\\":\\"سلام رفیق چراغ روشن\\",\\"start\\":0.0,\\"end\\":0.8}],\\"tail\\":[]},{\\"type\\":\\"eou\\",\\"at\\":0.9,\\"p\\":0.95}]";
        h.asrBackend.finishJson = "[]";
        h.orchestrator.processFrame(frame(1L));

        assertEquals(0, h.sink.count());
        assertEquals(1L, h.orchestrator.falseWakeFilteredCount());
    }

    @Test
    public void guardRejectsNegationQuestionConditionalNarrativeAndCooldown() {
        SimulatedCommandGuard guard = new SimulatedCommandGuard(2500L);
        assertFalse(guard.evaluate("چراغ روشن", false, 1_000_000_000L).isAccepted());
        assertEquals("negation_rejected", guard.evaluate("چراغ را روشن نکن", true, 1_000_000_000L).reasonCode());
        assertEquals("question_rejected", guard.evaluate("آیا چراغ روشن است؟", true, 1_000_000_000L).reasonCode());
        assertEquals("conditional_rejected", guard.evaluate("اگر سرد شد بخاری روشن", true, 1_000_000_000L).reasonCode());
        assertEquals("narrative_rejected", guard.evaluate("دیروز چراغ را روشن کردم", true, 1_000_000_000L).reasonCode());

        assertTrue(guard.evaluate("چراغ خانه روشن", true, 2_000_000_000L).isAccepted());
        assertEquals("cooldown_active", guard.evaluate("چراغ خانه روشن", true, 3_000_000_000L).reasonCode());
        assertTrue(guard.evaluate("چراغ خانه روشن", true, 5_000_000_000L).isAccepted());
    }

    @Test
    public void wakeWordDisabledRunsContinuousTinyAsrWithoutStandaloneVad() {
        Harness h = new Harness(true);
        h.orchestrator.configureWakeWord(
                new WakeWordConfig(false, "هی خانه", null, 0.65f, 1200L, 6000L, 12)
        );
        h.orchestrator.start();
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());
        assertTrue(h.handoff.canRunSessionVad());
        assertFalse(h.handoff.canRunStandaloneVad());

        h.asrBackend.pushJson = "[{\\"type\\":\\"eou\\",\\"at\\":0.8,\\"p\\":0.95}]";
        h.asrBackend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"کولر\\",\\"start\\":0.0,\\"end\\":0.4},{\\"text\\":\\"روشن\\",\\"start\\":0.4,\\"end\\":0.8}]}]";
        h.orchestrator.processFrame(frame(0L));

        assertEquals(1, h.sink.count());
        assertEquals(WakeWordMode.DISABLED, h.sink.lastProposal().wakeMode());
        assertEquals("voice_always_on", h.sink.lastProposal().origin());
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());
    }

    @Test
    public void standaloneVadFailureTransitionsToErrorFailClosed() {
        Harness h = new Harness(true);
        h.orchestrator.start();
        h.vadBackend.throwOnChunk = true;
        h.orchestrator.processFrame(frame(0L));
        assertEquals(VoicePipelineState.ERROR, h.orchestrator.state());
        assertEquals("vad_runtime_error", h.orchestrator.lastErrorCode());
        assertEquals(0, h.sink.count());
    }

    @Test
    public void pauseResumeAndStopCancelSessionAndPreventConcurrentVad() {
        Harness h = new Harness(true);
        h.orchestrator.start();
        h.kwsBackend.score = 0.95f;
        h.orchestrator.processFrame(frame(0L));
        assertEquals(VoicePipelineState.CAPTURING, h.orchestrator.state());

        h.orchestrator.pause();
        assertEquals(VoicePipelineState.PAUSED, h.orchestrator.state());
        assertFalse(h.asr.hasActiveSession());
        assertEquals(0L, h.handoff.concurrencyRejections());

        h.orchestrator.resume();
        assertEquals(VoicePipelineState.STANDBY, h.orchestrator.state());
        assertTrue(h.handoff.canRunStandaloneVad());

        h.orchestrator.stop();
        assertEquals(VoicePipelineState.STOPPED, h.orchestrator.state());
        assertEquals(VadHandoffController.Owner.IDLE, h.handoff.activeOwner());
    }
}
`;

const VOICE_ORCHESTRATOR_SOURCES = [
  ["VoicePipelineState.java", VOICE_PIPELINE_STATE],
  ["VoiceCommandProposal.java", VOICE_COMMAND_PROPOSAL],
  ["VoiceCommandSink.java", VOICE_COMMAND_SINK],
  ["FakeCommandSink.java", FAKE_COMMAND_SINK],
  ["CommandGuardResult.java", COMMAND_GUARD_RESULT],
  ["SimulatedCommandGuard.java", SIMULATED_COMMAND_GUARD],
  ["AlwaysOnOrchestrator.java", ALWAYS_ON_ORCHESTRATOR],
];

export async function prepareVoiceOrchestrator(sourceDirectory, packageName) {
  await mkdir(sourceDirectory, { recursive: true });

  for (const [fileName, template] of VOICE_ORCHESTRATOR_SOURCES) {
    await writeFile(path.join(sourceDirectory, fileName), withPackage(packageName, template));
  }
}

export async function prepareVoiceOrchestratorUnitTests(testDirectory, packageName) {
  await mkdir(testDirectory, { recursive: true });
  await writeFile(
    path.join(testDirectory, "AlwaysOnOrchestratorTest.java"),
    withPackage(packageName, ALWAYS_ON_ORCHESTRATOR_TEST),
  );
}
