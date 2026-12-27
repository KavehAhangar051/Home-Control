import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

function withPackage(packageName, source) {
    return source.replaceAll("__PACKAGE__", packageName);
}

const TINY_ASR_MODEL_SPEC = `package __PACKAGE__;

public final class TinyAsrModelSpec {
    public static final String ENGINE_ID = "tinyasr";
    public static final String ENGINE_COMMIT = "b96f6cd1c8d98f86b74098f58cad70a89b64b7c6";
    public static final String MODEL_ID = "persian-lombalo";
    public static final String MODEL_FILE = "en-fa.tzf";
    public static final long EXPECTED_SIZE_BYTES = 34619127L;
    public static final String EXPECTED_SHA256 = "ab1d1a7c78eab2c372800789cb4a2e45f0b74564e860d392cd15bc345f839731";
    public static final String DEFAULT_LANGUAGE = "fa";
    public static final int DEFAULT_THREADS = 1;
    public static final int DEFAULT_BEAM = 4;
    public static final boolean DEFAULT_LOW_CPU = false;

    private TinyAsrModelSpec() {
    }

    public static boolean isSafeFileName(String fileName) {
        if (fileName == null) {
            return false;
        }
        String trimmed = fileName.trim();
        if (trimmed.isEmpty() || trimmed.equals(".") || trimmed.equals("..")) {
            return false;
        }
        return !trimmed.contains("/") && !trimmed.contains("\\\\") && !trimmed.contains("..");
    }

    public static void verifyModelBytes(
            byte[] modelBytes,
            long expectedSizeBytes,
            String expectedSha256Hex
    ) {
        if (modelBytes == null || modelBytes.length == 0) {
            throw new TinyAsrUnavailableException("asr_model_missing", "TinyASR model payload is missing or empty");
        }
        if (expectedSizeBytes > 0L && (long) modelBytes.length != expectedSizeBytes) {
            throw new TinyAsrUnavailableException(
                    "asr_model_size_mismatch",
                    "TinyASR model size mismatch: expected " + expectedSizeBytes + " got " + modelBytes.length
            );
        }
        if (expectedSha256Hex != null && !expectedSha256Hex.trim().isEmpty()) {
            String actual = StandaloneSileroVad.sha256Hex(modelBytes);
            String expected = expectedSha256Hex.trim().toLowerCase(java.util.Locale.US);
            if (!actual.equals(expected)) {
                throw new TinyAsrUnavailableException(
                        "asr_model_sha256_mismatch",
                        "TinyASR model SHA-256 mismatch"
                );
            }
        }
    }
}
`;

const TINY_ASR_UNAVAILABLE_EXCEPTION = `package __PACKAGE__;

public final class TinyAsrUnavailableException extends IllegalStateException {
    private final String errorCode;

    public TinyAsrUnavailableException(String errorCode, String message) {
        super(message);
        this.errorCode = errorCode == null ? "tinyasr_unavailable" : errorCode;
    }

    public TinyAsrUnavailableException(String errorCode, String message, Throwable cause) {
        super(message, cause);
        this.errorCode = errorCode == null ? "tinyasr_unavailable" : errorCode;
    }

    public String errorCode() {
        return errorCode;
    }
}
`;

const TINY_ASR_WORD_EVENT = `package __PACKAGE__;

public final class TinyAsrWordEvent {
    private final String text;
    private final double startSec;
    private final double endSec;
    private final boolean join;

    public TinyAsrWordEvent(String text, double startSec, double endSec) {
        this(text, startSec, endSec, false);
    }

    public TinyAsrWordEvent(String text, double startSec, double endSec, boolean join) {
        this.text = text == null ? "" : text;
        this.startSec = startSec;
        this.endSec = endSec;
        this.join = join;
    }

    public String text() {
        return text;
    }

    public double startSec() {
        return startSec;
    }

    public double endSec() {
        return endSec;
    }

    public boolean join() {
        return join;
    }
}
`;

const TINY_ASR_EVENT = `package __PACKAGE__;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public final class TinyAsrEvent {
    public enum Type {
        COMMIT,
        REPLACE,
        PARTIAL,
        LANGUAGE,
        EOU
    }

    private final Type type;
    private final List<TinyAsrWordEvent> words;
    private final List<TinyAsrWordEvent> tailWords;
    private final String language;
    private final double eouAtSec;
    private final double eouProbability;

    public TinyAsrEvent(
            Type type,
            List<TinyAsrWordEvent> words,
            List<TinyAsrWordEvent> tailWords,
            String language,
            double eouAtSec,
            double eouProbability
    ) {
        this.type = type;
        this.words = copyList(words);
        this.tailWords = copyList(tailWords);
        this.language = language == null ? "" : language;
        this.eouAtSec = eouAtSec;
        this.eouProbability = eouProbability;
    }

    private static List<TinyAsrWordEvent> copyList(List<TinyAsrWordEvent> input) {
        if (input == null || input.isEmpty()) {
            return Collections.emptyList();
        }
        return Collections.unmodifiableList(new ArrayList<>(input));
    }

    public Type type() {
        return type;
    }

    public boolean isFinalEvent() {
        return type == Type.COMMIT || type == Type.REPLACE;
    }

    public List<TinyAsrWordEvent> words() {
        return words;
    }

    public List<TinyAsrWordEvent> tailWords() {
        return tailWords;
    }

    public String language() {
        return language;
    }

    public double eouAtSec() {
        return eouAtSec;
    }

    public double eouProbability() {
        return eouProbability;
    }

    public boolean isEndOfTurn() {
        return type == Type.EOU && eouProbability > 0.5d;
    }
}
`;

const TINY_ASR_EVENT_PARSER = `package __PACKAGE__;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class TinyAsrEventParser {
    private final String input;
    private int pos = 0;

    private TinyAsrEventParser(String input) {
        this.input = input == null ? "" : input;
    }

    public static List<TinyAsrEvent> parseEvents(String json) {
        if (json == null || json.trim().isEmpty()) {
            return Collections.emptyList();
        }
        Object parsed = new TinyAsrEventParser(json).parseValue();
        if (!(parsed instanceof List)) {
            throw new IllegalArgumentException("Expected JSON array from TinyASR");
        }
        List<?> rawEvents = (List<?>) parsed;
        List<TinyAsrEvent> events = new ArrayList<>(rawEvents.size());
        for (int i = 0; i < rawEvents.size(); i++) {
            Object item = rawEvents.get(i);
            if (!(item instanceof Map)) {
                continue;
            }
            @SuppressWarnings("unchecked")
            Map<String, Object> obj = (Map<String, Object>) item;
            TinyAsrEvent event = toEvent(obj);
            if (event != null) {
                events.add(event);
            }
        }
        return events;
    }

    private static TinyAsrEvent toEvent(Map<String, Object> obj) {
        String type = asString(obj.get("type"));
        if ("commit".equals(type)) {
            return new TinyAsrEvent(
                    TinyAsrEvent.Type.COMMIT,
                    parseWords(obj.get("words")),
                    Collections.<TinyAsrWordEvent>emptyList(),
                    "",
                    0.0d,
                    0.0d
            );
        }
        if ("replace".equals(type)) {
            return new TinyAsrEvent(
                    TinyAsrEvent.Type.REPLACE,
                    parseWords(obj.get("words")),
                    Collections.<TinyAsrWordEvent>emptyList(),
                    "",
                    0.0d,
                    0.0d
            );
        }
        if ("partial".equals(type)) {
            return new TinyAsrEvent(
                    TinyAsrEvent.Type.PARTIAL,
                    parseWords(obj.get("open")),
                    parseWords(obj.get("tail")),
                    "",
                    0.0d,
                    0.0d
            );
        }
        if ("language".equals(type)) {
            return new TinyAsrEvent(
                    TinyAsrEvent.Type.LANGUAGE,
                    Collections.<TinyAsrWordEvent>emptyList(),
                    Collections.<TinyAsrWordEvent>emptyList(),
                    asString(obj.get("lang")),
                    0.0d,
                    0.0d
            );
        }
        if ("eou".equals(type)) {
            return new TinyAsrEvent(
                    TinyAsrEvent.Type.EOU,
                    Collections.<TinyAsrWordEvent>emptyList(),
                    Collections.<TinyAsrWordEvent>emptyList(),
                    "",
                    asDouble(obj.get("at")),
                    asDouble(obj.get("p"))
            );
        }
        return null;
    }

    private static List<TinyAsrWordEvent> parseWords(Object raw) {
        if (!(raw instanceof List)) {
            return Collections.emptyList();
        }
        List<?> list = (List<?>) raw;
        List<TinyAsrWordEvent> words = new ArrayList<>(list.size());
        for (int i = 0; i < list.size(); i++) {
            Object entry = list.get(i);
            if (!(entry instanceof Map)) {
                continue;
            }
            @SuppressWarnings("unchecked")
            Map<String, Object> wordObj = (Map<String, Object>) entry;
            String text = asString(wordObj.get("text"));
            if (!text.isEmpty()) {
                words.add(new TinyAsrWordEvent(
                        text,
                        asDouble(wordObj.get("start")),
                        asDouble(wordObj.get("end")),
                        Boolean.TRUE.equals(wordObj.get("join"))
                ));
            }
        }
        return words;
    }

    private static String asString(Object value) {
        return value instanceof String ? (String) value : "";
    }

    private static double asDouble(Object value) {
        if (value instanceof Number) {
            return ((Number) value).doubleValue();
        }
        return 0.0d;
    }

    private void skipWhitespace() {
        while (pos < input.length()) {
            char c = input.charAt(pos);
            if (c == ' ' || c == '\\t' || c == '\\n' || c == '\\r') {
                pos++;
            } else {
                break;
            }
        }
    }

    private Object parseValue() {
        skipWhitespace();
        if (pos >= input.length()) {
            throw new IllegalArgumentException("Unexpected end of JSON");
        }
        char c = input.charAt(pos);
        if (c == '[') {
            return parseArray();
        }
        if (c == '{') {
            return parseObject();
        }
        if (c == '"') {
            return parseString();
        }
        if (c == 't' && input.startsWith("true", pos)) {
            pos += 4;
            return Boolean.TRUE;
        }
        if (c == 'f' && input.startsWith("false", pos)) {
            pos += 5;
            return Boolean.FALSE;
        }
        if (c == 'n' && input.startsWith("null", pos)) {
            pos += 4;
            return null;
        }
        return parseNumber();
    }

    private List<Object> parseArray() {
        pos++;
        List<Object> items = new ArrayList<>();
        skipWhitespace();
        if (pos < input.length() && input.charAt(pos) == ']') {
            pos++;
            return items;
        }
        while (true) {
            items.add(parseValue());
            skipWhitespace();
            if (pos >= input.length()) {
                throw new IllegalArgumentException("Unterminated JSON array");
            }
            char next = input.charAt(pos++);
            if (next == ']') {
                return items;
            }
            if (next != ',') {
                throw new IllegalArgumentException("Expected ',' or ']' in JSON array");
            }
        }
    }

    private Map<String, Object> parseObject() {
        pos++;
        Map<String, Object> map = new LinkedHashMap<>();
        skipWhitespace();
        if (pos < input.length() && input.charAt(pos) == '}') {
            pos++;
            return map;
        }
        while (true) {
            skipWhitespace();
            if (pos >= input.length() || input.charAt(pos) != '"') {
                throw new IllegalArgumentException("Expected JSON object key");
            }
            String key = parseString();
            skipWhitespace();
            if (pos >= input.length() || input.charAt(pos++) != ':') {
                throw new IllegalArgumentException("Expected ':' after JSON object key");
            }
            map.put(key, parseValue());
            skipWhitespace();
            if (pos >= input.length()) {
                throw new IllegalArgumentException("Unterminated JSON object");
            }
            char next = input.charAt(pos++);
            if (next == '}') {
                return map;
            }
            if (next != ',') {
                throw new IllegalArgumentException("Expected ',' or '}' in JSON object");
            }
        }
    }

    private String parseString() {
        pos++;
        StringBuilder sb = new StringBuilder();
        while (pos < input.length()) {
            char c = input.charAt(pos++);
            if (c == '"') {
                return sb.toString();
            }
            if (c == '\\\\') {
                if (pos >= input.length()) {
                    throw new IllegalArgumentException("Unterminated JSON escape");
                }
                char esc = input.charAt(pos++);
                if (esc == '"' || esc == '\\\\' || esc == '/') {
                    sb.append(esc);
                } else if (esc == 'b') {
                    sb.append('\\b');
                } else if (esc == 'f') {
                    sb.append('\\f');
                } else if (esc == 'n') {
                    sb.append('\\n');
                } else if (esc == 'r') {
                    sb.append('\\r');
                } else if (esc == 't') {
                    sb.append('\\t');
                } else if (esc == 'u') {
                    if (pos + 4 > input.length()) {
                        throw new IllegalArgumentException("Invalid unicode escape");
                    }
                    int codePoint = Integer.parseInt(input.substring(pos, pos + 4), 16);
                    sb.append((char) codePoint);
                    pos += 4;
                } else {
                    throw new IllegalArgumentException("Unsupported JSON escape: " + esc);
                }
            } else {
                sb.append(c);
            }
        }
        throw new IllegalArgumentException("Unterminated JSON string");
    }

    private Double parseNumber() {
        int start = pos;
        while (pos < input.length()) {
            char c = input.charAt(pos);
            if ((c >= '0' && c <= '9') || c == '-' || c == '+' || c == '.' || c == 'e' || c == 'E') {
                pos++;
            } else {
                break;
            }
        }
        if (start == pos) {
            throw new IllegalArgumentException("Invalid JSON number");
        }
        return Double.valueOf(Double.parseDouble(input.substring(start, pos)));
    }
}
`;

const TINY_ASR_ENGINE_BACKEND = `package __PACKAGE__;

public interface TinyAsrEngineBackend {
    void loadModels(byte[] asrBytes, byte[] vadBytes, int threads);

    default void loadModelsFromPaths(String asrPath, String vadPath, int threads) {
        throw new TinyAsrUnavailableException("tinyasr_path_unsupported", "Path-based model loading unsupported");
    }

    void setThreads(int threads);

    int chunkMs();

    int langCount();

    String langAt(int index);

    long startSession(String langs, String startLang, int beam, boolean lowCpu);

    long startSessionWithBias(
            String langs,
            String startLang,
            int beam,
            boolean lowCpu,
            String[] biasPhrases,
            float biasWeight
    );

    int engineVersion();

    int pinToBigCores();

    String pushSession(long sessionHandle, float[] pcm, int sampleCount);

    String finishSession(long sessionHandle);

    String sessionLang(long sessionHandle);

    void freeSession(long sessionHandle);

    void closeModels();
}
`;

const TINY_ASR_ENGINE_BRIDGE = `package __PACKAGE__;

public final class TinyAsrEngineBridge implements TinyAsrEngineBackend {
    private static final String LIBRARY_NAME = "tinyasr_bridge";
    private boolean libraryLoaded = false;
    private long modelsHandle = 0L;

    private static native long nativeLoadModels(byte[] asrBytes, byte[] vadBytes, int threads);

    private static native long nativeLoadModelsFromPaths(String asrPath, String vadPath, int threads);

    private static native void nativeSetThreads(long modelsHandle, int threads);

    private static native int nativeChunkMs(long modelsHandle);

    private static native int nativeLangCount(long modelsHandle);

    private static native String nativeLangAt(long modelsHandle, int index);

    private static native void nativeFreeModels(long modelsHandle);

    private static native long nativeSessionNew(
            long modelsHandle,
            String langs,
            String startLang,
            int beam,
            boolean lowCpu
    );

    private static native long nativeSessionNewWithBias(
            long modelsHandle,
            String langs,
            String startLang,
            int beam,
            boolean lowCpu,
            String[] biasPhrases,
            float biasWeight
    );

    private static native int nativeEngineVersion();

    private static native int nativePinToBigCores();

    private static native String nativeSessionPush(long sessionHandle, float[] pcm, int sampleCount);

    private static native String nativeSessionFinish(long sessionHandle);

    private static native String nativeSessionLang(long sessionHandle);

    private static native void nativeSessionFree(long sessionHandle);

    private void ensureLibraryLoaded() {
        if (libraryLoaded) {
            return;
        }
        try {
            System.loadLibrary(LIBRARY_NAME);
            libraryLoaded = true;
        } catch (UnsatisfiedLinkError error) {
            throw new TinyAsrUnavailableException(
                    "native_library_missing",
                    "TinyASR native library could not be loaded",
                    error
            );
        }
    }

    @Override
    public synchronized void loadModels(byte[] asrBytes, byte[] vadBytes, int threads) {
        ensureLibraryLoaded();
        closeModels();
        long handle = nativeLoadModels(asrBytes, vadBytes, Math.max(1, threads));
        if (handle == 0L) {
            throw new TinyAsrUnavailableException("tinyasr_load_failed", "Failed to load TinyASR models");
        }
        this.modelsHandle = handle;
    }

    @Override
    public synchronized void loadModelsFromPaths(String asrPath, String vadPath, int threads) {
        ensureLibraryLoaded();
        closeModels();
        long handle = nativeLoadModelsFromPaths(asrPath, vadPath, Math.max(1, threads));
        if (handle == 0L) {
            throw new TinyAsrUnavailableException("tinyasr_load_failed", "Failed to load TinyASR models");
        }
        this.modelsHandle = handle;
    }

    @Override
    public synchronized void setThreads(int threads) {
        if (modelsHandle != 0L) {
            nativeSetThreads(modelsHandle, Math.max(1, threads));
        }
    }

    @Override
    public synchronized int chunkMs() {
        return modelsHandle == 0L ? 0 : nativeChunkMs(modelsHandle);
    }

    @Override
    public synchronized int langCount() {
        return modelsHandle == 0L ? 0 : nativeLangCount(modelsHandle);
    }

    @Override
    public synchronized String langAt(int index) {
        return modelsHandle == 0L ? "" : nativeLangAt(modelsHandle, index);
    }

    @Override
    public synchronized long startSession(String langs, String startLang, int beam, boolean lowCpu) {
        if (modelsHandle == 0L) {
            throw new TinyAsrUnavailableException("tinyasr_models_not_loaded", "TinyASR models are not loaded");
        }
        long session = nativeSessionNew(modelsHandle, langs, startLang, beam, lowCpu);
        if (session == 0L) {
            throw new TinyAsrUnavailableException("tinyasr_session_failed", "Failed to create TinyASR session");
        }
        return session;
    }

    @Override
    public synchronized long startSessionWithBias(
            String langs,
            String startLang,
            int beam,
            boolean lowCpu,
            String[] biasPhrases,
            float biasWeight
    ) {
        if (modelsHandle == 0L) {
            throw new TinyAsrUnavailableException("tinyasr_models_not_loaded", "TinyASR models are not loaded");
        }
        String[] safePhrases = biasPhrases == null ? new String[0] : biasPhrases;
        float safeWeight = (Float.isNaN(biasWeight) || Float.isInfinite(biasWeight) || biasWeight < 0.0f)
                ? 0.0f
                : biasWeight;
        long session = nativeSessionNewWithBias(
                modelsHandle,
                langs,
                startLang,
                beam,
                lowCpu,
                safePhrases,
                safeWeight
        );
        if (session == 0L) {
            throw new TinyAsrUnavailableException("tinyasr_session_failed", "Failed to create TinyASR session");
        }
        return session;
    }

    @Override
    public int engineVersion() {
        ensureLibraryLoaded();
        return nativeEngineVersion();
    }

    @Override
    public int pinToBigCores() {
        ensureLibraryLoaded();
        return nativePinToBigCores();
    }

    @Override
    public String pushSession(long sessionHandle, float[] pcm, int sampleCount) {
        if (sessionHandle == 0L) {
            return "[]";
        }
        String out = nativeSessionPush(sessionHandle, pcm, sampleCount);
        return out == null ? "[]" : out;
    }

    @Override
    public String finishSession(long sessionHandle) {
        if (sessionHandle == 0L) {
            return "[]";
        }
        return nativeSessionFinish(sessionHandle);
    }

    @Override
    public String sessionLang(long sessionHandle) {
        if (sessionHandle == 0L) {
            return "";
        }
        return nativeSessionLang(sessionHandle);
    }

    @Override
    public void freeSession(long sessionHandle) {
        if (sessionHandle != 0L) {
            nativeSessionFree(sessionHandle);
        }
    }

    @Override
    public synchronized void closeModels() {
        if (modelsHandle != 0L) {
            long toFree = modelsHandle;
            modelsHandle = 0L;
            nativeFreeModels(toFree);
        }
    }
}
`;

const TINY_ASR_SESSION_SNAPSHOT = `package __PACKAGE__;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public final class TinyAsrSessionSnapshot {
    private final String finalTranscript;
    private final String partialTranscript;
    private final List<TinyAsrWordEvent> committedWords;
    private final String activeLanguage;
    private final boolean endOfTurnDetected;
    private final double lastEouProbability;

    public TinyAsrSessionSnapshot(
            String finalTranscript,
            String partialTranscript,
            List<TinyAsrWordEvent> committedWords,
            String activeLanguage,
            boolean endOfTurnDetected,
            double lastEouProbability
    ) {
        this.finalTranscript = finalTranscript == null ? "" : finalTranscript;
        this.partialTranscript = partialTranscript == null ? "" : partialTranscript;
        this.committedWords = committedWords == null
                ? Collections.<TinyAsrWordEvent>emptyList()
                : Collections.unmodifiableList(new ArrayList<>(committedWords));
        this.activeLanguage = activeLanguage == null ? "" : activeLanguage;
        this.endOfTurnDetected = endOfTurnDetected;
        this.lastEouProbability = lastEouProbability;
    }

    public String finalTranscript() {
        return finalTranscript;
    }

    public String partialTranscript() {
        return partialTranscript;
    }

    public List<TinyAsrWordEvent> committedWords() {
        return committedWords;
    }

    public String activeLanguage() {
        return activeLanguage;
    }

    public boolean isEndOfTurnDetected() {
        return endOfTurnDetected;
    }

    public double lastEouProbability() {
        return lastEouProbability;
    }
}
`;

const TINY_ASR_ENGINE = `package __PACKAGE__;

import java.util.ArrayList;
import java.util.List;

public final class TinyAsrEngine {
    private final TinyAsrEngineBackend backend;
    private boolean modelsLoaded = false;
    private long activeSessionHandle = 0L;
    private final List<TinyAsrWordEvent> committedWords = new ArrayList<>();
    private final List<TinyAsrWordEvent> partialWords = new ArrayList<>();
    private String activeLanguage = TinyAsrModelSpec.DEFAULT_LANGUAGE;
    private boolean endOfTurnDetected = false;
    private double lastEouProbability = 0.0d;
    private long sessionsStarted = 0L;
    // Frames with no new ASR events reuse this immutable snapshot instead of
    // re-joining words and copying the committed-word list 31 times per second.
    private TinyAsrSessionSnapshot cachedSnapshot = null;

    public TinyAsrEngine(TinyAsrEngineBackend backend) {
        if (backend == null) {
            throw new IllegalArgumentException("TinyAsrEngineBackend must not be null");
        }
        this.backend = backend;
    }

    public synchronized void loadVerifiedModels(
            byte[] asrBytes,
            long expectedAsrSizeBytes,
            String expectedAsrSha256,
            byte[] vadBytes,
            String expectedVadSha256,
            int threads
    ) {
        cancelSession();
        modelsLoaded = false;
        TinyAsrModelSpec.verifyModelBytes(asrBytes, expectedAsrSizeBytes, expectedAsrSha256);
        if (vadBytes == null || vadBytes.length == 0) {
            throw new TinyAsrUnavailableException("silero_model_missing", "Silero VAD bytes missing for TinyASR");
        }
        if (expectedVadSha256 != null && !expectedVadSha256.trim().isEmpty()) {
            TinyAsrModelSpec.verifyModelBytes(vadBytes, -1L, expectedVadSha256);
        }
        try {
            backend.loadModels(asrBytes, vadBytes, Math.max(1, threads));
            modelsLoaded = true;
        } catch (TinyAsrUnavailableException error) {
            modelsLoaded = false;
            throw error;
        } catch (RuntimeException error) {
            modelsLoaded = false;
            throw new TinyAsrUnavailableException("tinyasr_load_failed", "TinyASR load failed", error);
        }
    }

    /** Loads verified model files directly in Rust so Java never allocates the ~34MB model array. */
    public synchronized void loadVerifiedModelFiles(
            java.io.File asrFile,
            java.io.File vadFile,
            int threads
    ) {
        cancelSession();
        modelsLoaded = false;
        if (asrFile == null || !asrFile.exists() || !asrFile.isFile() || asrFile.length() <= 0L) {
            throw new TinyAsrUnavailableException("asr_model_missing", "TinyASR model file is missing or empty");
        }
        if (vadFile == null || !vadFile.exists() || !vadFile.isFile() || vadFile.length() <= 0L) {
            throw new TinyAsrUnavailableException("silero_model_missing", "Silero VAD file missing for TinyASR");
        }
        try {
            backend.loadModelsFromPaths(
                    asrFile.getAbsolutePath(),
                    vadFile.getAbsolutePath(),
                    Math.max(1, threads)
            );
            modelsLoaded = true;
        } catch (TinyAsrUnavailableException error) {
            modelsLoaded = false;
            throw error;
        } catch (RuntimeException error) {
            modelsLoaded = false;
            throw new TinyAsrUnavailableException("tinyasr_load_failed", "TinyASR load failed", error);
        }
    }

    public synchronized void setThreads(int threads) {
        backend.setThreads(Math.max(1, threads));
    }

    public int engineVersion() {
        return backend.engineVersion();
    }

    public int chunkMs() {
        int ms = backend.chunkMs();
        return ms > 0 ? ms : 160;
    }

    /** Pins the calling thread to the big cores; call on the thread that will drive the session. */
    public int pinToBigCores() {
        return backend.pinToBigCores();
    }

    public synchronized void startSession(String langs, String startLang, int beam, boolean lowCpu) {
        startSessionWithBias(langs, startLang, beam, lowCpu, null, 0.0f);
    }

    public synchronized void startSessionWithBias(
            String langs,
            String startLang,
            int beam,
            boolean lowCpu,
            String[] biasPhrases,
            float biasWeight
    ) {
        if (!modelsLoaded) {
            throw new TinyAsrUnavailableException("tinyasr_models_not_loaded", "TinyASR models are not loaded");
        }
        cancelSession();
        String effectiveLangs = (langs == null || langs.trim().isEmpty())
                ? TinyAsrModelSpec.DEFAULT_LANGUAGE
                : langs.trim();
        String effectiveStart = (startLang == null || startLang.trim().isEmpty())
                ? effectiveLangs
                : startLang.trim();
        String[] safePhrases = biasPhrases == null ? new String[0] : biasPhrases;
        float safeWeight = (Float.isNaN(biasWeight) || Float.isInfinite(biasWeight) || biasWeight < 0.0f)
                ? 0.0f
                : biasWeight;
        activeSessionHandle = (safePhrases.length > 0 && safeWeight > 0.0f)
                ? backend.startSessionWithBias(effectiveLangs, effectiveStart, beam, lowCpu, safePhrases, safeWeight)
                : backend.startSession(effectiveLangs, effectiveStart, beam, lowCpu);
        activeLanguage = effectiveStart;
        committedWords.clear();
        partialWords.clear();
        endOfTurnDetected = false;
        lastEouProbability = 0.0d;
        cachedSnapshot = null;
        sessionsStarted++;
    }

    public synchronized TinyAsrSessionSnapshot pushFrame(AudioFrame frame) {
        if (activeSessionHandle == 0L || frame == null || frame.sampleCount <= 0) {
            return snapshot();
        }
        int safeCount = Math.min(frame.sampleCount, frame.pcmFloat.length);
        String json = backend.pushSession(activeSessionHandle, frame.pcmFloat, safeCount);
        if (json != null && !json.isEmpty() && !"[]".equals(json)) {
            applyEvents(TinyAsrEventParser.parseEvents(json));
        }
        return snapshot();
    }

    public synchronized TinyAsrSessionSnapshot finishSession() {
        if (activeSessionHandle == 0L) {
            return snapshot();
        }
        long handle = activeSessionHandle;
        activeSessionHandle = 0L;
        try {
            String json = backend.finishSession(handle);
            if (json != null && !json.isEmpty() && !"[]".equals(json)) {
                applyEvents(TinyAsrEventParser.parseEvents(json));
            }
            partialWords.clear();
            cachedSnapshot = null;
            return snapshot();
        } finally {
            backend.freeSession(handle);
        }
    }

    public synchronized void cancelSession() {
        if (activeSessionHandle != 0L) {
            long handle = activeSessionHandle;
            activeSessionHandle = 0L;
            try {
                backend.freeSession(handle);
            } finally {
                committedWords.clear();
                partialWords.clear();
                endOfTurnDetected = false;
                lastEouProbability = 0.0d;
                cachedSnapshot = null;
            }
        }
    }

    public synchronized void closeModels() {
        cancelSession();
        modelsLoaded = false;
        backend.closeModels();
    }

    public synchronized boolean isModelsLoaded() {
        return modelsLoaded;
    }

    public synchronized boolean hasActiveSession() {
        return activeSessionHandle != 0L;
    }

    public synchronized long sessionsStarted() {
        return sessionsStarted;
    }

    public synchronized TinyAsrSessionSnapshot snapshot() {
        if (cachedSnapshot == null) {
            cachedSnapshot = new TinyAsrSessionSnapshot(
                    joinWords(committedWords),
                    joinWords(partialWords),
                    committedWords,
                    activeLanguage,
                    endOfTurnDetected,
                    lastEouProbability
            );
        }
        return cachedSnapshot;
    }

    private void applyEvents(List<TinyAsrEvent> events) {
        if (events.isEmpty()) {
            return;
        }
        cachedSnapshot = null;
        for (int i = 0; i < events.size(); i++) {
            TinyAsrEvent event = events.get(i);
            if (event.type() == TinyAsrEvent.Type.COMMIT) {
                committedWords.addAll(event.words());
            } else if (event.type() == TinyAsrEvent.Type.REPLACE) {
                committedWords.clear();
                committedWords.addAll(event.words());
            } else if (event.type() == TinyAsrEvent.Type.PARTIAL) {
                partialWords.clear();
                partialWords.addAll(event.words());
                partialWords.addAll(event.tailWords());
            } else if (event.type() == TinyAsrEvent.Type.LANGUAGE) {
                if (!event.language().isEmpty()) {
                    activeLanguage = event.language();
                }
            } else if (event.type() == TinyAsrEvent.Type.EOU) {
                lastEouProbability = event.eouProbability();
                if (event.isEndOfTurn()) {
                    endOfTurnDetected = true;
                }
            }
        }
    }

    private static String joinWords(List<TinyAsrWordEvent> words) {
        if (words.isEmpty()) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < words.size(); i++) {
            TinyAsrWordEvent word = words.get(i);
            String text = word.text().trim();
            if (text.isEmpty()) {
                continue;
            }
            if (sb.length() > 0 && !word.join()) {
                sb.append(' ');
            }
            sb.append(text);
        }
        return sb.toString();
    }
}
`;

const TINY_ASR_ENGINE_TEST = `package __PACKAGE__;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.Test;

public class TinyAsrEngineTest {
    private static final class FakeTinyAsrBackend implements TinyAsrEngineBackend {
        int loadCalls = 0;
        int startCalls = 0;
        int freeSessionCalls = 0;
        int closeModelCalls = 0;
        String lastLangs = "";
        int lastBeam = 0;
        boolean lastLowCpu = true;
        String nextPushJson = "[]";
        String nextFinishJson = "[]";

        @Override
        public void loadModels(byte[] asrBytes, byte[] vadBytes, int threads) {
            loadCalls++;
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
            lastLangs = langs;
            lastBeam = beam;
            lastLowCpu = lowCpu;
            return 42L;
        }

        String[] lastBiasPhrases = new String[0];
        float lastBiasWeight = 0.0f;
        int engineVersionValue = 8;
        int bigCoreCount = 4;

        @Override
        public int engineVersion() {
            return engineVersionValue;
        }

        @Override
        public int pinToBigCores() {
            return bigCoreCount;
        }

        @Override
        public long startSessionWithBias(
                String langs,
                String startLang,
                int beam,
                boolean lowCpu,
                String[] biasPhrases,
                float biasWeight
        ) {
            startCalls++;
            lastLangs = langs;
            lastBeam = beam;
            lastLowCpu = lowCpu;
            lastBiasPhrases = biasPhrases == null ? new String[0] : biasPhrases;
            lastBiasWeight = biasWeight;
            return 43L;
        }

        @Override
        public String pushSession(long sessionHandle, float[] pcm, int sampleCount) {
            return nextPushJson;
        }

        @Override
        public String finishSession(long sessionHandle) {
            return nextFinishJson;
        }

        @Override
        public String sessionLang(long sessionHandle) {
            return "fa";
        }

        @Override
        public void freeSession(long sessionHandle) {
            freeSessionCalls++;
        }

        @Override
        public void closeModels() {
            closeModelCalls++;
        }
    }

    @Test
    public void contextBiasingAndBigCorePinningWorkThroughBackend() {
        FakeTinyAsrBackend backend = new FakeTinyAsrBackend();
        TinyAsrEngine engine = new TinyAsrEngine(backend);
        byte[] asr = "asr".getBytes(StandardCharsets.UTF_8);
        byte[] vad = "vad".getBytes(StandardCharsets.UTF_8);
        engine.loadVerifiedModels(asr, asr.length, null, vad, null, 1);

        assertEquals(8, engine.engineVersion());
        assertEquals(4, engine.pinToBigCores());

        engine.startSessionWithBias("fa", "fa", 1, false, new String[] { "هی خانه", "چراغ پذیرایی" }, 1.5f);
        assertEquals(2, backend.lastBiasPhrases.length);
        assertEquals("هی خانه", backend.lastBiasPhrases[0]);
        assertEquals(1.5f, backend.lastBiasWeight, 0.001f);
        assertEquals(1, backend.lastBeam);
        engine.cancelSession();
    }

    private static AudioFrame makeFrame(int samples) {
        AudioFrame frame = new AudioFrame(samples);
        frame.sequenceNumber = 1L;
        frame.timestampNs = 16_000_000L;
        frame.sampleRateHz = 16000;
        frame.sampleCount = samples;
        return frame;
    }

    @Test
    public void rejectsMissingWrongSizeWrongChecksumAndPathTraversal() {
        assertFalse(TinyAsrModelSpec.isSafeFileName("../en-fa.tzf"));
        assertFalse(TinyAsrModelSpec.isSafeFileName("dir/en-fa.tzf"));
        assertTrue(TinyAsrModelSpec.isSafeFileName(TinyAsrModelSpec.MODEL_FILE));

        FakeTinyAsrBackend backend = new FakeTinyAsrBackend();
        TinyAsrEngine engine = new TinyAsrEngine(backend);
        byte[] vad = "vad".getBytes(StandardCharsets.UTF_8);

        try {
            engine.loadVerifiedModels(new byte[0], 10L, null, vad, null, 1);
            fail("Expected missing model failure");
        } catch (TinyAsrUnavailableException expected) {
            assertEquals("asr_model_missing", expected.errorCode());
        }

        byte[] asr = "asr-bytes".getBytes(StandardCharsets.UTF_8);
        try {
            engine.loadVerifiedModels(asr, 99L, null, vad, null, 1);
            fail("Expected size mismatch failure");
        } catch (TinyAsrUnavailableException expected) {
            assertEquals("asr_model_size_mismatch", expected.errorCode());
        }

        try {
            engine.loadVerifiedModels(asr, asr.length, "badhash", vad, null, 1);
            fail("Expected sha256 mismatch failure");
        } catch (TinyAsrUnavailableException expected) {
            assertEquals("asr_model_sha256_mismatch", expected.errorCode());
        }
        assertFalse(engine.isModelsLoaded());
    }

    @Test
    public void partialEventsNeverLeakIntoFinalTranscript() {
        FakeTinyAsrBackend backend = new FakeTinyAsrBackend();
        TinyAsrEngine engine = new TinyAsrEngine(backend);
        byte[] asr = "asr".getBytes(StandardCharsets.UTF_8);
        byte[] vad = "vad".getBytes(StandardCharsets.UTF_8);
        engine.loadVerifiedModels(
                asr,
                asr.length,
                StandaloneSileroVad.sha256Hex(asr),
                vad,
                StandaloneSileroVad.sha256Hex(vad),
                TinyAsrModelSpec.DEFAULT_THREADS
        );

        engine.startSession(
                TinyAsrModelSpec.DEFAULT_LANGUAGE,
                TinyAsrModelSpec.DEFAULT_LANGUAGE,
                TinyAsrModelSpec.DEFAULT_BEAM,
                TinyAsrModelSpec.DEFAULT_LOW_CPU
        );
        assertEquals("fa", backend.lastLangs);
        assertEquals(4, backend.lastBeam);
        assertFalse(backend.lastLowCpu);

        backend.nextPushJson = "[{\\"type\\":\\"partial\\",\\"open\\":[{\\"text\\":\\"چراغ\\",\\"start\\":0.1,\\"end\\":0.4}],\\"tail\\":[{\\"text\\":\\"پذیرایی\\",\\"start\\":0.4,\\"end\\":0.8}]}]";
        TinyAsrSessionSnapshot afterPartial = engine.pushFrame(makeFrame(512));
        assertEquals("", afterPartial.finalTranscript());
        assertEquals("چراغ پذیرایی", afterPartial.partialTranscript());
        assertFalse(afterPartial.isEndOfTurnDetected());

        backend.nextFinishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"چراغ\\",\\"start\\":0.1,\\"end\\":0.4},{\\"text\\":\\"پذیرایی\\",\\"start\\":0.4,\\"end\\":0.8},{\\"text\\":\\"روشن.\\",\\"start\\":0.8,\\"end\\":1.2}]},{\\"type\\":\\"eou\\",\\"at\\":1.2,\\"p\\":0.94}]";
        TinyAsrSessionSnapshot finalSnap = engine.finishSession();
        assertEquals("چراغ پذیرایی روشن.", finalSnap.finalTranscript());
        assertEquals("", finalSnap.partialTranscript());
        assertEquals(3, finalSnap.committedWords().size());
        assertEquals(0.1d, finalSnap.committedWords().get(0).startSec(), 0.001d);
        assertTrue(finalSnap.isEndOfTurnDetected());
        assertEquals(0.94d, finalSnap.lastEouProbability(), 0.001d);
        assertFalse(engine.hasActiveSession());
        assertEquals(1, backend.freeSessionCalls);
    }

    @Test
    public void cancelAndCloseFreeResourcesCleanlyAndParseUnicodeEscapes() {
        List<TinyAsrEvent> parsed = TinyAsrEventParser.parseEvents(
                "[{\\"type\\":\\"language\\",\\"lang\\":\\"fa\\"},{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"\\u0633\\u0644\\u0627\\u0645\\",\\"start\\":0.0,\\"end\\":0.5}]}]"
        );
        assertEquals(2, parsed.size());
        assertEquals("fa", parsed.get(0).language());
        assertEquals("سلام", parsed.get(1).words().get(0).text());

        FakeTinyAsrBackend backend = new FakeTinyAsrBackend();
        TinyAsrEngine engine = new TinyAsrEngine(backend);
        byte[] asr = "asr".getBytes(StandardCharsets.UTF_8);
        byte[] vad = "vad".getBytes(StandardCharsets.UTF_8);
        engine.loadVerifiedModels(asr, asr.length, null, vad, null, 1);
        engine.startSession("fa", "fa", 4, false);
        assertTrue(engine.hasActiveSession());
        engine.closeModels();
        assertFalse(engine.hasActiveSession());
        assertFalse(engine.isModelsLoaded());
        assertEquals(1, backend.freeSessionCalls);
        assertEquals(1, backend.closeModelCalls);
    }
}
`;

const TINY_ASR_ENGINE_SOURCES = [
    ["TinyAsrModelSpec.java", TINY_ASR_MODEL_SPEC],
    ["TinyAsrUnavailableException.java", TINY_ASR_UNAVAILABLE_EXCEPTION],
    ["TinyAsrWordEvent.java", TINY_ASR_WORD_EVENT],
    ["TinyAsrEvent.java", TINY_ASR_EVENT],
    ["TinyAsrEventParser.java", TINY_ASR_EVENT_PARSER],
    ["TinyAsrEngineBackend.java", TINY_ASR_ENGINE_BACKEND],
    ["TinyAsrEngineBridge.java", TINY_ASR_ENGINE_BRIDGE],
    ["TinyAsrSessionSnapshot.java", TINY_ASR_SESSION_SNAPSHOT],
    ["TinyAsrEngine.java", TINY_ASR_ENGINE],
];

export async function prepareTinyAsrEngine(sourceDirectory, packageName) {
    await mkdir(sourceDirectory, { recursive: true });
    for (const [fileName, template] of TINY_ASR_ENGINE_SOURCES) {
        await writeFile(path.join(sourceDirectory, fileName), withPackage(packageName, template));
    }
}

export async function prepareTinyAsrEngineUnitTests(testDirectory, packageName) {
    await mkdir(testDirectory, { recursive: true });
    await writeFile(
        path.join(testDirectory, "TinyAsrEngineTest.java"),
        withPackage(packageName, TINY_ASR_ENGINE_TEST),
    );
}
