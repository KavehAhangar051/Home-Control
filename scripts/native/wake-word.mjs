import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

function withPackage(packageName, source) {
    return source.replaceAll("__PACKAGE__", packageName);
}

const WAKE_WORD_MODE = `package __PACKAGE__;

public enum WakeWordMode {
    DISABLED,
    DEDICATED_KWS,
    CUSTOM_PHRASE_VAD_GATED_ASR
}
`;

const WAKE_WORD_CONFIG = `package __PACKAGE__;

public final class WakeWordConfig {
    public static final boolean DEFAULT_ENABLED = true;
    public static final String DEFAULT_PHRASE = "هی خانه";
    public static final float DEFAULT_SENSITIVITY = 0.65f;
    public static final long DEFAULT_DEBOUNCE_MS = 1200L;
    public static final long DEFAULT_COMMAND_WINDOW_MS = 6000L;
    // 22 frames (~704ms) matches the orchestrator ring minimum: a softly spoken
    // first word replayed into the ASR session is no longer clipped at onset.
    public static final int DEFAULT_PRE_ROLL_FRAMES = 22;
    public static final int MIN_PHRASE_LENGTH = 2;
    public static final int MAX_PHRASE_LENGTH = 64;
    public static final int RECOMMENDED_MIN_NON_SPACE_CHARS = 5;

    private final boolean enabled;
    private final String phrase;
    private final WakeWordMode preferredMode;
    private final float sensitivity;
    private final long debounceMs;
    private final long commandWindowMs;
    private final int preRollFrames;

    public static final class PhraseValidationResult {
        private final boolean valid;
        private final String normalizedPhrase;
        private final String errorCode;
        private final boolean shortPhraseWarning;

        public PhraseValidationResult(
                boolean valid,
                String normalizedPhrase,
                String errorCode,
                boolean shortPhraseWarning
        ) {
            this.valid = valid;
            this.normalizedPhrase = normalizedPhrase;
            this.errorCode = errorCode;
            this.shortPhraseWarning = shortPhraseWarning;
        }

        public boolean isValid() {
            return valid;
        }

        public String normalizedPhrase() {
            return normalizedPhrase;
        }

        public String errorCode() {
            return errorCode;
        }

        public boolean hasShortPhraseWarning() {
            return shortPhraseWarning;
        }
    }

    public WakeWordConfig(
            boolean enabled,
            String phrase,
            WakeWordMode preferredMode,
            float sensitivity,
            long debounceMs,
            long commandWindowMs,
            int preRollFrames
    ) {
        PhraseValidationResult validation = validatePhrase(phrase);
        if (!validation.isValid()) {
            throw new IllegalArgumentException("Invalid wake phrase: " + validation.errorCode());
        }
        this.enabled = enabled;
        this.phrase = phrase.trim();
        this.preferredMode = preferredMode;
        this.sensitivity = clampSensitivity(sensitivity);
        this.debounceMs = Math.max(0L, debounceMs);
        this.commandWindowMs = Math.max(500L, commandWindowMs);
        this.preRollFrames = Math.max(1, preRollFrames);
    }

    public static WakeWordConfig defaults() {
        return new WakeWordConfig(
                DEFAULT_ENABLED,
                DEFAULT_PHRASE,
                null,
                DEFAULT_SENSITIVITY,
                DEFAULT_DEBOUNCE_MS,
                DEFAULT_COMMAND_WINDOW_MS,
                DEFAULT_PRE_ROLL_FRAMES
        );
    }

    public static float clampSensitivity(float value) {
        if (Float.isNaN(value) || Float.isInfinite(value)) {
            return DEFAULT_SENSITIVITY;
        }
        if (value < 0.0f) {
            return 0.0f;
        }
        if (value > 1.0f) {
            return 1.0f;
        }
        return value;
    }

    public static PhraseValidationResult validatePhrase(String raw) {
        String normalized = PersianWakePhraseMatcher.normalize(raw);
        if (normalized.isEmpty()) {
            return new PhraseValidationResult(false, "", "empty", false);
        }
        String compact = normalized.replace(" ", "");
        int nonSpaceCount = compact.codePointCount(0, compact.length());
        if (nonSpaceCount < MIN_PHRASE_LENGTH) {
            return new PhraseValidationResult(false, normalized, "too_short", true);
        }
        if (normalized.length() > MAX_PHRASE_LENGTH) {
            return new PhraseValidationResult(false, normalized, "too_long", false);
        }
        boolean warning = nonSpaceCount < RECOMMENDED_MIN_NON_SPACE_CHARS;
        return new PhraseValidationResult(true, normalized, "", warning);
    }

    public boolean enabled() {
        return enabled;
    }

    public String phrase() {
        return phrase;
    }

    public WakeWordMode preferredMode() {
        return preferredMode;
    }

    public float sensitivity() {
        return sensitivity;
    }

    public long debounceMs() {
        return debounceMs;
    }

    public long commandWindowMs() {
        return commandWindowMs;
    }

    public int preRollFrames() {
        return preRollFrames;
    }
}
`;

const WAKE_MATCH_RESULT = `package __PACKAGE__;

public final class WakeMatchResult {
    public enum MatchKind {
        NONE,
        EXACT,
        NORMALIZED,
        FUZZY
    }

    private final boolean matched;
    private final boolean wakeOnly;
    private final String commandText;
    private final float confidence;
    private final MatchKind matchKind;

    public WakeMatchResult(
            boolean matched,
            boolean wakeOnly,
            String commandText,
            float confidence,
            MatchKind matchKind
    ) {
        this.matched = matched;
        this.wakeOnly = wakeOnly;
        this.commandText = commandText == null ? "" : commandText;
        this.confidence = confidence;
        this.matchKind = matchKind == null ? MatchKind.NONE : matchKind;
    }

    public static WakeMatchResult noMatch() {
        return new WakeMatchResult(false, false, "", 0.0f, MatchKind.NONE);
    }

    public boolean matched() {
        return matched;
    }

    public boolean wakeOnly() {
        return wakeOnly;
    }

    public String commandText() {
        return commandText;
    }

    public float confidence() {
        return confidence;
    }

    public MatchKind matchKind() {
        return matchKind;
    }
}
`;

const PERSIAN_WAKE_PHRASE_MATCHER = `package __PACKAGE__;

import java.util.ArrayList;
import java.util.List;

public final class PersianWakePhraseMatcher {
    private static final class TokenSpan {
        final String raw;
        final String normalized;
        final int endOffset;

        TokenSpan(String raw, String normalized, int endOffset) {
            this.raw = raw;
            this.normalized = normalized;
            this.endOffset = endOffset;
        }
    }

    private PersianWakePhraseMatcher() {
    }

    public static String normalize(String input) {
        if (input == null || input.isEmpty()) {
            return "";
        }
        StringBuilder out = new StringBuilder(input.length());
        boolean lastWasSpace = true;
        for (int i = 0; i < input.length(); i++) {
            char c = input.charAt(i);
            if (isStrippedMark(c)) {
                continue;
            }
            char mapped = mapChar(c);
            if (mapped == ' ') {
                if (!lastWasSpace) {
                    out.append(' ');
                    lastWasSpace = true;
                }
            } else {
                out.append(mapped);
                lastWasSpace = false;
            }
        }
        int len = out.length();
        if (len > 0 && out.charAt(len - 1) == ' ') {
            out.deleteCharAt(len - 1);
        }
        return out.toString();
    }

    public static WakeMatchResult match(
            String transcript,
            String configuredPhrase,
            boolean allowFuzzy
    ) {
        return match(transcript, configuredPhrase, WakeWordConfig.DEFAULT_SENSITIVITY, allowFuzzy);
    }

    public static WakeMatchResult match(
            String transcript,
            String configuredPhrase,
            float sensitivity,
            boolean allowFuzzy
    ) {
        if (transcript == null || configuredPhrase == null) {
            return WakeMatchResult.noMatch();
        }
        String trimmedTranscript = transcript.trim();
        String trimmedPhrase = configuredPhrase.trim();
        if (trimmedTranscript.isEmpty() || trimmedPhrase.isEmpty()) {
            return WakeMatchResult.noMatch();
        }

        List<TokenSpan> phraseTokens = tokenize(trimmedPhrase);
        List<TokenSpan> transcriptTokens = tokenize(trimmedTranscript);
        int phraseLen = phraseTokens.size();
        // One merged token ("هیخانه") may leave the transcript a token short;
        // the boundary-shift tier below handles that case.
        if (phraseLen == 0 || transcriptTokens.size() < Math.max(1, phraseLen - 1)) {
            return WakeMatchResult.noMatch();
        }

        // A capture may start with one stray token before the phrase (a
        // filler word, or noise the ASR decoded from the pre-roll). Trying
        // the phrase at offset 1 as well keeps those captures wakeable
        // without accepting the phrase from the middle of a conversation:
        // the phrase tokens themselves must still be contiguous.
        for (int offset = 0; offset <= 1 && offset + phraseLen <= transcriptTokens.size(); offset++) {
            WakeMatchResult result = matchAtOffset(
                    trimmedTranscript,
                    phraseTokens,
                    transcriptTokens,
                    phraseLen,
                    offset,
                    sensitivity,
                    allowFuzzy
            );
            if (result != null) {
                return result;
            }
        }
        // Aligned tiers failed: tolerate exactly one token-boundary shift
        // (an ASR merge or split) before giving up.
        WakeMatchResult shifted = matchBoundaryShift(
                trimmedTranscript,
                phraseTokens,
                transcriptTokens,
                phraseLen,
                sensitivity,
                allowFuzzy
        );
        return shifted != null ? shifted : WakeMatchResult.noMatch();
    }

    // ASR partials often merge or split tokens ("هیخانه", "هی خا نه"). This tier
    // allows exactly one boundary shift while keeping every other token aligned,
    // so token-level false-positive guards ("این خانه", "یک خانه") still apply.
    private static WakeMatchResult matchBoundaryShift(
            String trimmedTranscript,
            List<TokenSpan> phraseTokens,
            List<TokenSpan> transcriptTokens,
            int phraseLen,
            float sensitivity,
            boolean allowFuzzy
    ) {
        if (!allowFuzzy || phraseLen == 0) {
            return null;
        }
        float clamped = WakeWordConfig.clampSensitivity(sensitivity);
        float minJoinedRatio = 0.92f - (clamped * 0.24f);
        for (int offset = 0; offset <= 1; offset++) {
            // Merge: phraseLen expected tokens decoded as phraseLen - 1.
            if (phraseLen >= 2 && offset + phraseLen - 1 <= transcriptTokens.size()) {
                for (int mergePos = 0; mergePos < phraseLen - 1; mergePos++) {
                    WakeMatchResult merged = matchShiftedWindow(
                            trimmedTranscript,
                            phraseTokens,
                            transcriptTokens,
                            offset,
                            phraseLen - 1,
                            mergePos,
                            true,
                            minJoinedRatio
                    );
                    if (merged != null) {
                        return merged;
                    }
                }
            }
            // Split: one expected token decoded as two.
            if (offset + phraseLen + 1 <= transcriptTokens.size()) {
                for (int splitPos = 0; splitPos < phraseLen; splitPos++) {
                    WakeMatchResult split = matchShiftedWindow(
                            trimmedTranscript,
                            phraseTokens,
                            transcriptTokens,
                            offset,
                            phraseLen + 1,
                            splitPos,
                            false,
                            minJoinedRatio
                    );
                    if (split != null) {
                        return split;
                    }
                }
            }
        }
        return null;
    }

    private static WakeMatchResult matchShiftedWindow(
            String trimmedTranscript,
            List<TokenSpan> phraseTokens,
            List<TokenSpan> transcriptTokens,
            int offset,
            int windowLen,
            int shiftPos,
            boolean merge,
            float minJoinedRatio
    ) {
        int phraseLen = phraseTokens.size();
        StringBuilder expectedJoined = new StringBuilder();
        StringBuilder actualJoined = new StringBuilder();
        int phraseIndex = 0;
        int tokenIndex = 0;
        while (phraseIndex < phraseLen) {
            String expectedFold;
            String actualFold;
            if (merge && phraseIndex == shiftPos) {
                expectedFold = softGlottalFold(
                        phraseTokens.get(phraseIndex).normalized
                                + phraseTokens.get(phraseIndex + 1).normalized
                );
                actualFold = softGlottalFold(transcriptTokens.get(offset + tokenIndex).normalized);
                phraseIndex += 2;
            } else if (!merge && tokenIndex == shiftPos) {
                expectedFold = softGlottalFold(phraseTokens.get(phraseIndex).normalized);
                actualFold = softGlottalFold(
                        transcriptTokens.get(offset + tokenIndex).normalized
                                + transcriptTokens.get(offset + tokenIndex + 1).normalized
                );
                phraseIndex += 1;
                tokenIndex += 1;
            } else {
                expectedFold = softGlottalFold(phraseTokens.get(phraseIndex).normalized);
                actualFold = softGlottalFold(transcriptTokens.get(offset + tokenIndex).normalized);
                phraseIndex += 1;
            }
            tokenIndex += 1;
            // Same short-token guard as the aligned fuzzy tier.
            if (expectedFold.length() != actualFold.length()
                    && Math.max(expectedFold.length(), actualFold.length()) <= 3) {
                return null;
            }
            int maxTokenLen = Math.max(expectedFold.length(), actualFold.length());
            if (levenshtein(expectedFold, actualFold) > Math.max(1, maxTokenLen / 3)) {
                return null;
            }
            expectedJoined.append(expectedFold);
            actualJoined.append(actualFold);
        }
        if (tokenIndex != windowLen) {
            return null;
        }
        String expAll = expectedJoined.toString();
        String actAll = actualJoined.toString();
        int maxLen = Math.max(expAll.length(), actAll.length());
        if (maxLen == 0) {
            return null;
        }
        float ratio = 1.0f - ((float) levenshtein(expAll, actAll) / (float) maxLen);
        if (ratio < minJoinedRatio) {
            return null;
        }
        int cutIndex = transcriptTokens.get(offset + windowLen - 1).endOffset;
        String commandText = extractCommand(trimmedTranscript, cutIndex);
        boolean wakeOnly = normalize(commandText).isEmpty();
        if (wakeOnly) {
            commandText = "";
        }
        if (expAll.equals(actAll)) {
            return new WakeMatchResult(true, wakeOnly, commandText, 0.92f, WakeMatchResult.MatchKind.NORMALIZED);
        }
        float confidence = Math.min(0.89f, Math.max(0.50f, ratio));
        return new WakeMatchResult(true, wakeOnly, commandText, confidence, WakeMatchResult.MatchKind.FUZZY);
    }

    private static WakeMatchResult matchAtOffset(
            String trimmedTranscript,
            List<TokenSpan> phraseTokens,
            List<TokenSpan> transcriptTokens,
            int phraseLen,
            int offset,
            float sensitivity,
            boolean allowFuzzy
    ) {
        boolean exactRaw = true;
        boolean exactNormalized = true;
        boolean exactColloquial = true;
        for (int i = 0; i < phraseLen; i++) {
            TokenSpan expected = phraseTokens.get(i);
            TokenSpan actual = transcriptTokens.get(offset + i);
            if (!expected.raw.equals(actual.raw)) {
                exactRaw = false;
            }
            if (!expected.normalized.equals(actual.normalized)) {
                exactNormalized = false;
            }
            if (!colloquialFold(expected.normalized).equals(colloquialFold(actual.normalized))) {
                exactColloquial = false;
            }
        }

        int cutIndex = transcriptTokens.get(offset + phraseLen - 1).endOffset;
        String commandText = extractCommand(trimmedTranscript, cutIndex);
        boolean wakeOnly = normalize(commandText).isEmpty();
        if (wakeOnly) {
            commandText = "";
        }

        if (exactRaw) {
            return new WakeMatchResult(true, wakeOnly, commandText, 1.0f, WakeMatchResult.MatchKind.EXACT);
        }
        if (exactNormalized) {
            return new WakeMatchResult(true, wakeOnly, commandText, 0.96f, WakeMatchResult.MatchKind.NORMALIZED);
        }
        if (exactColloquial) {
            return new WakeMatchResult(true, wakeOnly, commandText, 0.92f, WakeMatchResult.MatchKind.NORMALIZED);
        }
        if (!allowFuzzy) {
            return null;
        }

        float clamped = WakeWordConfig.clampSensitivity(sensitivity);
        float minJoinedRatio = 0.92f - (clamped * 0.24f);
        StringBuilder expectedJoined = new StringBuilder();
        StringBuilder actualJoined = new StringBuilder();
        for (int i = 0; i < phraseLen; i++) {
            String exp = softGlottalFold(phraseTokens.get(i).normalized);
            String act = softGlottalFold(transcriptTokens.get(offset + i).normalized);
            // Short tokens may not gain or lose a letter in fuzzy mode ("این" must not match "ای").
            if (exp.length() != act.length() && Math.max(exp.length(), act.length()) <= 3) {
                return null;
            }
            int maxTokenLen = Math.max(exp.length(), act.length());
            int allowedTokenDistance = Math.max(1, maxTokenLen / 3);
            if (levenshtein(exp, act) > allowedTokenDistance) {
                return null;
            }
            if (i > 0) {
                expectedJoined.append(' ');
                actualJoined.append(' ');
            }
            expectedJoined.append(exp);
            actualJoined.append(act);
        }

        String expAll = expectedJoined.toString();
        String actAll = actualJoined.toString();
        int maxLen = Math.max(expAll.length(), actAll.length());
        if (maxLen == 0) {
            return null;
        }
        int totalDistance = levenshtein(expAll, actAll);
        float ratio = 1.0f - ((float) totalDistance / (float) maxLen);
        if (ratio < minJoinedRatio) {
            return null;
        }
        float confidence = Math.min(0.89f, Math.max(0.50f, ratio));
        return new WakeMatchResult(true, wakeOnly, commandText, confidence, WakeMatchResult.MatchKind.FUZZY);
    }

    private static String colloquialFold(String token) {
        if (token.length() >= 4 && token.endsWith("\\u0627\\u0646\\u0647")) {
            return token.substring(0, token.length() - 3) + "\\u0648\\u0646\\u0647";
        }
        return token;
    }

    private static String softGlottalFold(String token) {
        String folded = colloquialFold(token);
        if (folded.length() >= 4 && folded.charAt(folded.length() - 1) == '\\u0647') {
            folded = folded.substring(0, folded.length() - 1);
        }
        // Glottal ه: dropped before ا ("های" -> "ای"), otherwise read as ا ("هی" -> "ای"); both keep the plain length.
        if (folded.length() >= 2 && folded.charAt(0) == '\\u0647') {
            folded = folded.charAt(1) == '\\u0627' ? folded.substring(1) : "\\u0627" + folded.substring(1);
        }
        return folded;
    }

    private static boolean isStrippedMark(char c) {
        if (c == '\\u0640' || c == '\\u0670') {
            return true;
        }
        if (c >= '\\u064B' && c <= '\\u065F') {
            return true;
        }
        if (c >= '\\u06D6' && c <= '\\u06ED') {
            return true;
        }
        return c == '\\u200B' || c == '\\u200D' || c == '\\u200E' || c == '\\u200F' || c == '\\uFEFF';
    }

    private static char mapChar(char c) {
        if (c == '\\u064A' || c == '\\u0649' || c == '\\u0626' || c == '\\u06CC') {
            return '\\u06CC';
        }
        if (c == '\\u0643' || c == '\\u06A9') {
            return '\\u06A9';
        }
        if (c == '\\u0622' || c == '\\u0623' || c == '\\u0625' || c == '\\u0671') {
            return '\\u0627';
        }
        if (c == '\\u0629') {
            return '\\u0647';
        }
        if (c == '\\u0624') {
            return '\\u0648';
        }
        if (c >= '\\u06F0' && c <= '\\u06F9') {
            return (char) ('0' + (c - '\\u06F0'));
        }
        if (c >= '\\u0660' && c <= '\\u0669') {
            return (char) ('0' + (c - '\\u0660'));
        }
        if (c == '\\u200C' || c == '\\u00A0') {
            return ' ';
        }
        if (Character.isLetterOrDigit(c)) {
            return Character.toLowerCase(c);
        }
        return ' ';
    }

    private static List<TokenSpan> tokenize(String text) {
        List<TokenSpan> tokens = new ArrayList<>();
        int length = text.length();
        int i = 0;
        while (i < length) {
            while (i < length && isSeparator(text.charAt(i))) {
                i++;
            }
            if (i >= length) {
                break;
            }
            int start = i;
            while (i < length && !isSeparator(text.charAt(i))) {
                i++;
            }
            String raw = text.substring(start, i);
            String norm = normalize(raw);
            if (!norm.isEmpty()) {
                tokens.add(new TokenSpan(raw, norm, i));
            }
        }
        return tokens;
    }

    private static boolean isSeparator(char c) {
        if (Character.isWhitespace(c) || c == '\\u200C' || c == '\\u00A0') {
            return true;
        }
        return !Character.isLetterOrDigit(c) && !isStrippedMark(c);
    }

    private static String extractCommand(String transcript, int cutIndex) {
        if (cutIndex >= transcript.length()) {
            return "";
        }
        int start = cutIndex;
        int end = transcript.length();
        while (start < end && isTrimPunctuation(transcript.charAt(start))) {
            start++;
        }
        while (end > start && isTrimPunctuation(transcript.charAt(end - 1))) {
            end--;
        }
        return transcript.substring(start, end).trim();
    }

    private static boolean isTrimPunctuation(char c) {
        return Character.isWhitespace(c)
                || c == ','
                || c == '\\u060C'
                || c == ':'
                || c == ';'
                || c == '\\u061B'
                || c == '.'
                || c == '!'
                || c == '?'
                || c == '\\u061F'
                || c == '-'
                || c == '\\u2014'
                || c == '\\u2013';
    }

    private static int levenshtein(String a, String b) {
        int m = a.length();
        int n = b.length();
        if (m == 0) {
            return n;
        }
        if (n == 0) {
            return m;
        }
        int[] prev = new int[n + 1];
        int[] curr = new int[n + 1];
        for (int j = 0; j <= n; j++) {
            prev[j] = j;
        }
        for (int i = 1; i <= m; i++) {
            curr[0] = i;
            char ca = a.charAt(i - 1);
            for (int j = 1; j <= n; j++) {
                int cost = ca == b.charAt(j - 1) ? 0 : 1;
                int del = prev[j] + 1;
                int ins = curr[j - 1] + 1;
                int sub = prev[j - 1] + cost;
                curr[j] = Math.min(Math.min(del, ins), sub);
            }
            int[] tmp = prev;
            prev = curr;
            curr = tmp;
        }
        return prev[n];
    }
}
`;

const WAKE_WORD_DETECTION_EVENT = `package __PACKAGE__;

public final class WakeWordDetectionEvent {
    private final WakeWordMode mode;
    private final String configuredPhrase;
    private final boolean wakeOnly;
    private final String extractedCommand;
    private final float confidence;
    private final long triggerSequenceNumber;
    private final long preRollStartSequenceNumber;
    private final long timestampNs;

    public WakeWordDetectionEvent(
            WakeWordMode mode,
            String configuredPhrase,
            boolean wakeOnly,
            String extractedCommand,
            float confidence,
            long triggerSequenceNumber,
            long preRollStartSequenceNumber,
            long timestampNs
    ) {
        this.mode = mode;
        this.configuredPhrase = configuredPhrase == null ? "" : configuredPhrase;
        this.wakeOnly = wakeOnly;
        this.extractedCommand = extractedCommand == null ? "" : extractedCommand;
        this.confidence = confidence;
        this.triggerSequenceNumber = triggerSequenceNumber;
        this.preRollStartSequenceNumber = Math.max(0L, preRollStartSequenceNumber);
        this.timestampNs = timestampNs;
    }

    public WakeWordMode mode() {
        return mode;
    }

    public String configuredPhrase() {
        return configuredPhrase;
    }

    public boolean wakeOnly() {
        return wakeOnly;
    }

    public String extractedCommand() {
        return extractedCommand;
    }

    public float confidence() {
        return confidence;
    }

    public long triggerSequenceNumber() {
        return triggerSequenceNumber;
    }

    public long preRollStartSequenceNumber() {
        return preRollStartSequenceNumber;
    }

    public long timestampNs() {
        return timestampNs;
    }
}
`;

const DEDICATED_KWS_BACKEND = `package __PACKAGE__;

public interface DedicatedKwsBackend {
    String backendId();

    boolean matchesPhrase(String normalizedPhrase);

    float processFrame(AudioFrame frame);

    void reset();

    void release();
}
`;

const WAKE_WORD_MODE_SELECTION = `package __PACKAGE__;

public final class WakeWordModeSelection {
    private final WakeWordMode mode;
    private final DedicatedKwsBackend backend;
    private final boolean higherStandbyPowerExpected;
    private final String reason;

    public WakeWordModeSelection(
            WakeWordMode mode,
            DedicatedKwsBackend backend,
            boolean higherStandbyPowerExpected,
            String reason
    ) {
        this.mode = mode;
        this.backend = backend;
        this.higherStandbyPowerExpected = higherStandbyPowerExpected;
        this.reason = reason == null ? "" : reason;
    }

    public WakeWordMode mode() {
        return mode;
    }

    public DedicatedKwsBackend backend() {
        return backend;
    }

    public boolean higherStandbyPowerExpected() {
        return higherStandbyPowerExpected;
    }

    public String reason() {
        return reason;
    }
}
`;

const WAKE_WORD_MODE_SELECTOR = `package __PACKAGE__;

import java.util.List;

public final class WakeWordModeSelector {
    private WakeWordModeSelector() {
    }

    public static WakeWordModeSelection select(
            WakeWordConfig config,
            List<DedicatedKwsBackend> backends
    ) {
        if (config == null || !config.enabled()) {
            return new WakeWordModeSelection(
                    WakeWordMode.DISABLED,
                    null,
                    true,
                    "disabled_by_user"
            );
        }
        if (config.preferredMode() == WakeWordMode.CUSTOM_PHRASE_VAD_GATED_ASR) {
            return new WakeWordModeSelection(
                    WakeWordMode.CUSTOM_PHRASE_VAD_GATED_ASR,
                    null,
                    true,
                    "preferred_asr_mode"
            );
        }
        String normalized = PersianWakePhraseMatcher.normalize(config.phrase());
        if (backends != null) {
            for (int i = 0; i < backends.size(); i++) {
                DedicatedKwsBackend backend = backends.get(i);
                if (backend != null && backend.matchesPhrase(normalized)) {
                    return new WakeWordModeSelection(
                            WakeWordMode.DEDICATED_KWS,
                            backend,
                            false,
                            "dedicated_kws_matched"
                    );
                }
            }
        }
        return new WakeWordModeSelection(
                WakeWordMode.CUSTOM_PHRASE_VAD_GATED_ASR,
                null,
                true,
                "custom_phrase_no_dedicated_model"
        );
    }
}
`;

const WAKE_WORD_DETECTOR = `package __PACKAGE__;

public interface WakeWordDetector {
    void configure(WakeWordConfig config);

    WakeWordMode activeMode();

    WakeWordModeSelection modeSelection();

    WakeWordDetectionEvent processFrame(AudioFrame frame);

    WakeWordDetectionEvent evaluateTranscript(
            String transcript,
            long endSequenceNumber,
            long timestampNs
    );

    void reset();

    void release();
}
`;

const HYBRID_WAKE_WORD_DETECTOR = `package __PACKAGE__;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public final class HybridWakeWordDetector implements WakeWordDetector {
    private final List<DedicatedKwsBackend> backends;
    private WakeWordConfig config;
    private WakeWordModeSelection selection;
    private long lastTriggerTimestampNs = -1L;
    private boolean released = false;

    public HybridWakeWordDetector(List<DedicatedKwsBackend> backends) {
        List<DedicatedKwsBackend> copy = new ArrayList<>();
        if (backends != null) {
            for (int i = 0; i < backends.size(); i++) {
                DedicatedKwsBackend backend = backends.get(i);
                if (backend != null) {
                    copy.add(backend);
                }
            }
        }
        this.backends = Collections.unmodifiableList(copy);
        configure(WakeWordConfig.defaults());
    }

    @Override
    public synchronized void configure(WakeWordConfig config) {
        this.config = config == null ? WakeWordConfig.defaults() : config;
        this.selection = WakeWordModeSelector.select(this.config, backends);
        this.lastTriggerTimestampNs = -1L;
        if (this.selection.backend() != null) {
            this.selection.backend().reset();
        }
    }

    @Override
    public synchronized WakeWordMode activeMode() {
        return selection.mode();
    }

    @Override
    public synchronized WakeWordModeSelection modeSelection() {
        return selection;
    }

    @Override
    public synchronized WakeWordDetectionEvent processFrame(AudioFrame frame) {
        if (released || frame == null || selection.mode() != WakeWordMode.DEDICATED_KWS) {
            return null;
        }
        DedicatedKwsBackend backend = selection.backend();
        if (backend == null) {
            return null;
        }
        float confidence = backend.processFrame(frame);
        // Matches the updated INT8 MicroDSTCNWakeNet recommended_threshold (0.55) near default sensitivity 0.65 (0.575).
        float threshold = Math.max(0.2f, Math.min(0.95f, 0.9f - (config.sensitivity() * 0.5f)));
        if (confidence < threshold) {
            return null;
        }
        if (isDebounced(frame.timestampNs)) {
            return null;
        }
        lastTriggerTimestampNs = frame.timestampNs;
        long preRollStart = Math.max(0L, frame.sequenceNumber - config.preRollFrames());
        return new WakeWordDetectionEvent(
                WakeWordMode.DEDICATED_KWS,
                config.phrase(),
                true,
                "",
                confidence,
                frame.sequenceNumber,
                preRollStart,
                frame.timestampNs
        );
    }

    @Override
    public synchronized WakeWordDetectionEvent evaluateTranscript(
            String transcript,
            long endSequenceNumber,
            long timestampNs
    ) {
        if (released || selection.mode() != WakeWordMode.CUSTOM_PHRASE_VAD_GATED_ASR) {
            return null;
        }
        WakeMatchResult match = PersianWakePhraseMatcher.match(
                transcript,
                config.phrase(),
                config.sensitivity(),
                true
        );
        if (!match.matched() || isDebounced(timestampNs)) {
            return null;
        }
        lastTriggerTimestampNs = timestampNs;
        long preRollStart = Math.max(0L, endSequenceNumber - config.preRollFrames());
        return new WakeWordDetectionEvent(
                WakeWordMode.CUSTOM_PHRASE_VAD_GATED_ASR,
                config.phrase(),
                match.wakeOnly(),
                match.commandText(),
                match.confidence(),
                endSequenceNumber,
                preRollStart,
                timestampNs
        );
    }

    @Override
    public synchronized void reset() {
        lastTriggerTimestampNs = -1L;
        if (selection.backend() != null) {
            selection.backend().reset();
        }
    }

    @Override
    public synchronized void release() {
        if (released) {
            return;
        }
        released = true;
        for (int i = 0; i < backends.size(); i++) {
            try {
                backends.get(i).release();
            } catch (RuntimeException ignored) {
            }
        }
    }

    private boolean isDebounced(long timestampNs) {
        if (lastTriggerTimestampNs < 0L || timestampNs < lastTriggerTimestampNs) {
            return false;
        }
        long debounceNs = config.debounceMs() * 1_000_000L;
        return (timestampNs - lastTriggerTimestampNs) < debounceNs;
    }
}
`;

const WAKE_WORD_CONFIG_STORE = `package __PACKAGE__;

import android.content.Context;
import android.content.SharedPreferences;

public final class WakeWordConfigStore {
    private static final String PREFS_NAME = "home_control_wake_word";
    private static final String KEY_ENABLED = "enabled";
    private static final String KEY_PHRASE = "phrase";
    private static final String KEY_SENSITIVITY = "sensitivity";
    private static final String KEY_PREFERRED_MODE = "preferred_mode";
    private static final String KEY_CONTINUE_WHEN_APP_CLOSED = "continue_when_app_closed";

    private WakeWordConfigStore() {
    }

    public static WakeWordConfig load(Context context) {
        if (context == null) {
            return WakeWordConfig.defaults();
        }
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            boolean enabled = prefs.getBoolean(KEY_ENABLED, WakeWordConfig.DEFAULT_ENABLED);
            String phrase = prefs.getString(KEY_PHRASE, WakeWordConfig.DEFAULT_PHRASE);
            float sensitivity = prefs.getFloat(KEY_SENSITIVITY, WakeWordConfig.DEFAULT_SENSITIVITY);
            String modeName = prefs.getString(KEY_PREFERRED_MODE, null);
            WakeWordMode preferredMode = parseMode(modeName);
            return new WakeWordConfig(
                    enabled,
                    phrase,
                    preferredMode,
                    sensitivity,
                    WakeWordConfig.DEFAULT_DEBOUNCE_MS,
                    WakeWordConfig.DEFAULT_COMMAND_WINDOW_MS,
                    WakeWordConfig.DEFAULT_PRE_ROLL_FRAMES
            );
        } catch (RuntimeException ignored) {
            return WakeWordConfig.defaults();
        }
    }

    public static WakeWordConfig.PhraseValidationResult save(Context context, WakeWordConfig config) {
        if (config == null) {
            return WakeWordConfig.validatePhrase("");
        }
        WakeWordConfig.PhraseValidationResult validation = WakeWordConfig.validatePhrase(config.phrase());
        if (!validation.isValid() || context == null) {
            return validation;
        }
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit();
        editor.putBoolean(KEY_ENABLED, config.enabled());
        editor.putString(KEY_PHRASE, config.phrase());
        editor.putFloat(KEY_SENSITIVITY, config.sensitivity());
        if (config.preferredMode() == null) {
            editor.remove(KEY_PREFERRED_MODE);
        } else {
            editor.putString(KEY_PREFERRED_MODE, config.preferredMode().name());
        }
        editor.apply();
        return validation;
    }

    public static void resetToDefaults(Context context) {
        save(context, WakeWordConfig.defaults());
    }

    public static boolean shouldContinueWhenAppClosed(Context context) {
        if (context == null) {
            return true;
        }
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            return prefs.getBoolean(KEY_CONTINUE_WHEN_APP_CLOSED, true);
        } catch (RuntimeException ignored) {
            return true;
        }
    }

    public static void setContinueWhenAppClosed(Context context, boolean enabled) {
        if (context == null) {
            return;
        }
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putBoolean(KEY_CONTINUE_WHEN_APP_CLOSED, enabled).apply();
    }

    private static WakeWordMode parseMode(String modeName) {
        if (modeName == null || modeName.trim().isEmpty()) {
            return null;
        }
        try {
            return WakeWordMode.valueOf(modeName.trim());
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }
}
`;

const WAKE_WORD_TEST = `package __PACKAGE__;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Collections;
import org.junit.Test;

public class WakeWordTest {
    private static final class FakeDedicatedBackend implements DedicatedKwsBackend {
        private final String supportedPhrase;
        private float nextConfidence;
        private int resetCalls;
        private int releaseCalls;

        FakeDedicatedBackend(String supportedPhrase, float nextConfidence) {
            this.supportedPhrase = PersianWakePhraseMatcher.normalize(supportedPhrase);
            this.nextConfidence = nextConfidence;
        }

        @Override
        public String backendId() {
            return "fake-kws";
        }

        @Override
        public boolean matchesPhrase(String normalizedPhrase) {
            return supportedPhrase.equals(normalizedPhrase);
        }

        @Override
        public float processFrame(AudioFrame frame) {
            return nextConfidence;
        }

        @Override
        public void reset() {
            resetCalls++;
        }

        @Override
        public void release() {
            releaseCalls++;
        }
    }

    private static AudioFrame makeFrame(long sequenceNumber, long timestampNs) {
        AudioFrame frame = new AudioFrame(512);
        frame.sequenceNumber = sequenceNumber;
        frame.timestampNs = timestampNs;
        frame.sampleRateHz = 16000;
        frame.sampleCount = 512;
        return frame;
    }

    @Test
    public void defaultsAreEnabledWithDefaultPhrase() {
        WakeWordConfig defaults = WakeWordConfig.defaults();
        assertTrue(defaults.enabled());
        assertEquals(WakeWordConfig.DEFAULT_PHRASE, defaults.phrase());
        assertTrue(WakeWordConfig.validatePhrase(defaults.phrase()).isValid());
    }

    @Test
    public void validatePhraseRejectsEmptyTooShortAndTooLongAndWarnsShort() {
        assertFalse(WakeWordConfig.validatePhrase("").isValid());
        assertFalse(WakeWordConfig.validatePhrase("   ...  ").isValid());
        assertEquals("too_short", WakeWordConfig.validatePhrase("ا").errorCode());
        WakeWordConfig.PhraseValidationResult shortValid = WakeWordConfig.validatePhrase("هی تو");
        assertTrue(shortValid.isValid());
        assertTrue(shortValid.hasShortPhraseWarning());
        StringBuilder tooLong = new StringBuilder();
        for (int i = 0; i < 70; i++) {
            tooLong.append('س');
        }
        assertEquals("too_long", WakeWordConfig.validatePhrase(tooLong.toString()).errorCode());
    }

    @Test
    public void matcherHandlesArbitraryUserPhrases() {
        WakeMatchResult r1 = PersianWakePhraseMatcher.match("سلام رفیق", "سلام رفیق", true);
        assertTrue(r1.matched());
        assertTrue(r1.wakeOnly());
        assertEquals("", r1.commandText());

        WakeMatchResult r2 = PersianWakePhraseMatcher.match(
                "جارویس هوشمند چراغ آشپزخانه را خاموش کن",
                "جارویس هوشمند",
                true
        );
        assertTrue(r2.matched());
        assertFalse(r2.wakeOnly());
        assertEquals("چراغ آشپزخانه را خاموش کن", r2.commandText());

        WakeMatchResult r3 = PersianWakePhraseMatcher.match(
                "بیدار شو دستیار، پنکه را روشن کن",
                "بیدار شو دستیار",
                true
        );
        assertTrue(r3.matched());
        assertEquals("پنکه را روشن کن", r3.commandText());
    }

    @Test
    public void matcherNormalizesArabicCharsZwnjDiacriticsAndColloquialFold() {
        WakeMatchResult normalized = PersianWakePhraseMatcher.match(
                "هى\\u064E\\u0640\\u200Cخ\\u064Eانه\\u064F!",
                "هی خانه",
                false
        );
        assertTrue(normalized.matched());
        assertTrue(normalized.wakeOnly());
        assertEquals(WakeMatchResult.MatchKind.NORMALIZED, normalized.matchKind());

        WakeMatchResult arabicKaf = PersianWakePhraseMatcher.match(
                "كليد خانه!",
                "کلید خانه",
                false
        );
        assertTrue(arabicKaf.matched());
        assertTrue(arabicKaf.wakeOnly());
        assertEquals(WakeMatchResult.MatchKind.NORMALIZED, arabicKaf.matchKind());

        WakeMatchResult colloquial = PersianWakePhraseMatcher.match(
                "هی خونه چراغ رو روشن کن",
                "هی خانه",
                false
        );
        assertTrue(colloquial.matched());
        assertEquals("چراغ رو روشن کن", colloquial.commandText());
    }

    @Test
    public void matcherRejectsMidSentenceConversationAndShortFalsePositives() {
        assertFalse(PersianWakePhraseMatcher.match(
                "امروز توی خانه مهمان داشتیم",
                "هی خانه",
                1.0f,
                true
        ).matched());
        assertFalse(PersianWakePhraseMatcher.match("در خانه را ببند", "هی خانه", 1.0f, true).matched());
        assertFalse(PersianWakePhraseMatcher.match("تو خانه چای داریم", "هی خانه", 1.0f, true).matched());
        assertFalse(PersianWakePhraseMatcher.match(
                "چراغ خانه را روشن کن",
                "هی خانه",
                1.0f,
                true
        ).matched());
    }

    @Test
    public void matcherAcceptsMinorPrefixTypoWithinTolerance() {
        WakeMatchResult typo1 = PersianWakePhraseMatcher.match(
                "های خانه چراغ را روشن کن",
                "هی خانه",
                0.65f,
                true
        );
        assertTrue(typo1.matched());
        assertEquals(WakeMatchResult.MatchKind.FUZZY, typo1.matchKind());
        assertEquals("چراغ را روشن کن", typo1.commandText());

        WakeMatchResult typo2 = PersianWakePhraseMatcher.match(
                "سلا دستیار لامپ رو روشن کن",
                "سلام دستیار",
                0.65f,
                true
        );
        assertTrue(typo2.matched());
        assertEquals("لامپ رو روشن کن", typo2.commandText());
    }

    @Test
    public void matcherHandlesSoftPersianHehDropWithoutCommonFalsePositives() {
        WakeMatchResult ayKhan = PersianWakePhraseMatcher.match("ای خان چراغ روشن", "هی خانه", 0.65f, true);
        assertTrue(ayKhan.matched());
        assertEquals("چراغ روشن", ayKhan.commandText());

        WakeMatchResult ayKhaneh = PersianWakePhraseMatcher.match("ای خانه", "هی خانه", 0.65f, true);
        assertTrue(ayKhaneh.matched());
        assertTrue(ayKhaneh.wakeOnly());

        WakeMatchResult heyKhan = PersianWakePhraseMatcher.match("هی خان پنکه خاموش", "هی خانه", 0.65f, true);
        assertTrue(heyKhan.matched());
        assertEquals("پنکه خاموش", heyKhan.commandText());

        WakeMatchResult ayKhooneh = PersianWakePhraseMatcher.match("ای خونه لامپ روشن", "هی خانه", 0.65f, true);
        assertTrue(ayKhooneh.matched());
        assertEquals("لامپ روشن", ayKhooneh.commandText());

        assertFalse(PersianWakePhraseMatcher.match("یک خانه بزرگ", "هی خانه", 1.0f, true).matched());
        assertFalse(PersianWakePhraseMatcher.match("این خانه گرم است", "هی خانه", 1.0f, true).matched());
        assertFalse(PersianWakePhraseMatcher.match("در خانه را ببند", "هی خانه", 1.0f, true).matched());
    }

    @Test
    public void matcherAcceptsPhraseAfterOneLeadingToken() {
        WakeMatchResult withFiller = PersianWakePhraseMatcher.match(
                "خب هی خانه چراغ روشن کن",
                "هی خانه",
                0.65f,
                true
        );
        assertTrue(withFiller.matched());
        assertEquals("چراغ روشن کن", withFiller.commandText());

        // One leading token is tolerated, but the phrase tokens must still be
        // contiguous: mid-sentence lookalikes stay rejected.
        assertFalse(PersianWakePhraseMatcher.match(
                "امروز توی خانه مهمان داشتیم",
                "هی خانه",
                1.0f,
                true
        ).matched());
    }

    @Test
    public void matcherToleratesOneMergedOrSplitToken() {
        WakeMatchResult merged = PersianWakePhraseMatcher.match(
                "هیخانه چراغ روشن کن", "هی خانه", 0.65f, true);
        assertTrue(merged.matched());
        assertEquals("چراغ روشن کن", merged.commandText());

        WakeMatchResult mergedOnly = PersianWakePhraseMatcher.match(
                "هیخانه", "هی خانه", 0.65f, true);
        assertTrue(mergedOnly.matched());
        assertTrue(mergedOnly.wakeOnly());

        WakeMatchResult mergedColloquial = PersianWakePhraseMatcher.match(
                "هیخونه پنکه روشن", "هی خانه", 0.65f, true);
        assertTrue(mergedColloquial.matched());
        assertEquals("پنکه روشن", mergedColloquial.commandText());

        WakeMatchResult split = PersianWakePhraseMatcher.match(
                "هی خا نه چراغ روشن", "هی خانه", 0.65f, true);
        assertTrue(split.matched());
        assertEquals("چراغ روشن", split.commandText());

        // Boundary shifts must not reopen the short-token false positives.
        assertFalse(PersianWakePhraseMatcher.match("این خانه گرم است", "هی خانه", 1.0f, true).matched());
        assertFalse(PersianWakePhraseMatcher.match("یک خانه بزرگ", "هی خانه", 1.0f, true).matched());
        assertFalse(PersianWakePhraseMatcher.match("در خانه را ببند", "هی خانه", 1.0f, true).matched());
        assertFalse(PersianWakePhraseMatcher.match("تو خانه چای داریم", "هی خانه", 1.0f, true).matched());
    }

    @Test
    public void modeSelectorRoutesDisabledDedicatedAndCustomModes() {
        FakeDedicatedBackend backend = new FakeDedicatedBackend("هی خانه", 0.9f);

        WakeWordModeSelection disabled = WakeWordModeSelector.select(
                new WakeWordConfig(false, "هی خانه", null, 0.65f, 1000L, 6000L, 12),
                Collections.singletonList(backend)
        );
        assertEquals(WakeWordMode.DISABLED, disabled.mode());
        assertTrue(disabled.higherStandbyPowerExpected());

        WakeWordModeSelection dedicated = WakeWordModeSelector.select(
                WakeWordConfig.defaults(),
                Collections.singletonList(backend)
        );
        assertEquals(WakeWordMode.DEDICATED_KWS, dedicated.mode());
        assertFalse(dedicated.higherStandbyPowerExpected());
        assertNotNull(dedicated.backend());

        WakeWordModeSelection custom = WakeWordModeSelector.select(
                new WakeWordConfig(true, "سلام دستیار", null, 0.65f, 1000L, 6000L, 12),
                Collections.singletonList(backend)
        );
        assertEquals(WakeWordMode.CUSTOM_PHRASE_VAD_GATED_ASR, custom.mode());
        assertTrue(custom.higherStandbyPowerExpected());
        assertNull(custom.backend());
    }

    @Test
    public void hybridDetectorUsesDedicatedBackendAndDebounces() {
        FakeDedicatedBackend backend = new FakeDedicatedBackend("هی خانه", 0.9f);
        HybridWakeWordDetector detector = new HybridWakeWordDetector(Collections.singletonList(backend));

        WakeWordDetectionEvent first = detector.processFrame(makeFrame(20L, 1_000_000_000L));
        assertNotNull(first);
        assertEquals(WakeWordMode.DEDICATED_KWS, first.mode());
        assertTrue(first.wakeOnly());
        assertEquals(0L, first.preRollStartSequenceNumber());

        WakeWordDetectionEvent debounced = detector.processFrame(makeFrame(25L, 1_500_000_000L));
        assertNull(debounced);

        WakeWordDetectionEvent afterDebounce = detector.processFrame(makeFrame(60L, 2_500_000_000L));
        assertNotNull(afterDebounce);

        detector.release();
        detector.release();
        assertEquals(1, backend.releaseCalls);
        assertTrue(backend.resetCalls >= 1);
    }

    @Test
    public void hybridDetectorEvaluatesCustomPhraseTranscriptAndClampsPreRoll() {
        HybridWakeWordDetector detector = new HybridWakeWordDetector(Collections.emptyList());
        detector.configure(new WakeWordConfig(true, "سلام رفیق", null, 0.65f, 1200L, 6000L, 12));

        WakeWordDetectionEvent event = detector.evaluateTranscript(
                "سلام رفیق چراغ اتاق را روشن کن",
                5L,
                1_000_000_000L
        );
        assertNotNull(event);
        assertEquals(WakeWordMode.CUSTOM_PHRASE_VAD_GATED_ASR, event.mode());
        assertFalse(event.wakeOnly());
        assertEquals("چراغ اتاق را روشن کن", event.extractedCommand());
        assertEquals(0L, event.preRollStartSequenceNumber());
    }

    @Test
    public void hybridDetectorRespectsModeIsolation() {
        FakeDedicatedBackend backend = new FakeDedicatedBackend("هی خانه", 0.9f);
        HybridWakeWordDetector detector = new HybridWakeWordDetector(Collections.singletonList(backend));

        assertEquals(WakeWordMode.DEDICATED_KWS, detector.activeMode());
        assertNull(detector.evaluateTranscript("هی خانه چراغ را روشن کن", 10L, 1_000_000_000L));

        detector.configure(new WakeWordConfig(true, "سلام خانه", null, 0.65f, 1200L, 6000L, 12));
        assertEquals(WakeWordMode.CUSTOM_PHRASE_VAD_GATED_ASR, detector.activeMode());
        assertNull(detector.processFrame(makeFrame(10L, 2_000_000_000L)));

        detector.configure(new WakeWordConfig(false, "سلام خانه", null, 0.65f, 1200L, 6000L, 12));
        assertEquals(WakeWordMode.DISABLED, detector.activeMode());
        assertNull(detector.processFrame(makeFrame(11L, 3_000_000_000L)));
        assertNull(detector.evaluateTranscript("سلام خانه", 11L, 3_000_000_000L));
    }
}
`;

const WAKE_WORD_SOURCES = [
    ["WakeWordMode.java", WAKE_WORD_MODE],
    ["WakeWordConfig.java", WAKE_WORD_CONFIG],
    ["WakeMatchResult.java", WAKE_MATCH_RESULT],
    ["PersianWakePhraseMatcher.java", PERSIAN_WAKE_PHRASE_MATCHER],
    ["WakeWordDetectionEvent.java", WAKE_WORD_DETECTION_EVENT],
    ["DedicatedKwsBackend.java", DEDICATED_KWS_BACKEND],
    ["WakeWordModeSelection.java", WAKE_WORD_MODE_SELECTION],
    ["WakeWordModeSelector.java", WAKE_WORD_MODE_SELECTOR],
    ["WakeWordDetector.java", WAKE_WORD_DETECTOR],
    ["HybridWakeWordDetector.java", HYBRID_WAKE_WORD_DETECTOR],
    ["WakeWordConfigStore.java", WAKE_WORD_CONFIG_STORE],
];

export async function prepareWakeWord(sourceDirectory, packageName) {
    await mkdir(sourceDirectory, { recursive: true });

    for (const [fileName, template] of WAKE_WORD_SOURCES) {
        await writeFile(path.join(sourceDirectory, fileName), withPackage(packageName, template));
    }
}

export async function prepareWakeWordUnitTests(testDirectory, packageName) {
    await mkdir(testDirectory, { recursive: true });
    await writeFile(
        path.join(testDirectory, "WakeWordTest.java"),
        withPackage(packageName, WAKE_WORD_TEST),
    );
}
