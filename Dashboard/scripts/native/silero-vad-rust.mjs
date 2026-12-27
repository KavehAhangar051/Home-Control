import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

function withPackage(packageName, source) {
    return source.replaceAll("__PACKAGE__", packageName);
}

const SILERO_VAD_BACKEND = `package __PACKAGE__;

public interface SileroVadBackend {
    int chunkSize();

    void load(byte[] onnxBytes);

    default void loadFromPath(String onnxPath) {
        throw new VadUnavailableException("silero_path_unsupported", "Path-based VAD loading unsupported");
    }

    float evaluateChunk(float[] pcm512);

    void reset();

    void close();
}
`;

const VAD_UNAVAILABLE_EXCEPTION = `package __PACKAGE__;

public final class VadUnavailableException extends IllegalStateException {
    private final String errorCode;

    public VadUnavailableException(String errorCode, String message) {
        super(message);
        this.errorCode = errorCode == null ? "vad_unavailable" : errorCode;
    }

    public VadUnavailableException(String errorCode, String message, Throwable cause) {
        super(message, cause);
        this.errorCode = errorCode == null ? "vad_unavailable" : errorCode;
    }

    public String errorCode() {
        return errorCode;
    }
}
`;

const TINY_ASR_VAD_BRIDGE = `package __PACKAGE__;

public final class TinyAsrVadBridge implements SileroVadBackend {
    private static final String LIBRARY_NAME = "tinyasr_bridge";
    private long handle = 0L;
    private boolean libraryLoaded = false;

    private static native int nativeChunkSize();

    private static native long nativeLoad(byte[] onnxBytes);

    private static native long nativeLoadFromPath(String onnxPath);

    private static native float nativeChunk(long handle, float[] pcm512);

    private static native void nativeReset(long handle);

    private static native void nativeFree(long handle);

    private void ensureLibraryLoaded() {
        if (libraryLoaded) {
            return;
        }
        try {
            System.loadLibrary(LIBRARY_NAME);
            libraryLoaded = true;
        } catch (UnsatisfiedLinkError error) {
            throw new VadUnavailableException(
                    "native_library_missing",
                    "TinyASR Silero VAD native library could not be loaded",
                    error
            );
        }
    }

    @Override
    public int chunkSize() {
        ensureLibraryLoaded();
        return nativeChunkSize();
    }

    @Override
    public synchronized void load(byte[] onnxBytes) {
        if (onnxBytes == null || onnxBytes.length == 0) {
            throw new VadUnavailableException("silero_model_missing", "Silero ONNX payload is empty");
        }
        ensureLibraryLoaded();
        close();
        long created = nativeLoad(onnxBytes);
        if (created == 0L) {
            throw new VadUnavailableException("silero_model_invalid", "Silero ONNX model failed to load");
        }
        this.handle = created;
    }

    @Override
    public synchronized void loadFromPath(String onnxPath) {
        if (onnxPath == null || onnxPath.trim().isEmpty()) {
            throw new VadUnavailableException("silero_model_missing", "Silero ONNX path is empty");
        }
        ensureLibraryLoaded();
        close();
        long created = nativeLoadFromPath(onnxPath);
        if (created == 0L) {
            throw new VadUnavailableException("silero_model_invalid", "Silero ONNX model failed to load");
        }
        this.handle = created;
    }

    @Override
    public synchronized float evaluateChunk(float[] pcm512) {
        if (handle == 0L) {
            throw new VadUnavailableException("vad_not_loaded", "Silero VAD is not loaded");
        }
        float prob = nativeChunk(handle, pcm512);
        if (Float.isNaN(prob) || Float.isInfinite(prob) || prob < 0.0f) {
            throw new VadUnavailableException("vad_inference_failed", "Silero VAD inference failed");
        }
        return prob;
    }

    @Override
    public synchronized void reset() {
        if (handle != 0L) {
            nativeReset(handle);
        }
    }

    @Override
    public synchronized void close() {
        if (handle != 0L) {
            long toFree = handle;
            handle = 0L;
            nativeFree(toFree);
        }
    }
}
`;

const VAD_CHUNK_RESULT = `package __PACKAGE__;

public final class VadChunkResult {
    private final float probability;
    private final boolean speechActive;
    private final long chunkEndSequenceNumber;
    private final long timestampNs;

    public VadChunkResult(
            float probability,
            boolean speechActive,
            long chunkEndSequenceNumber,
            long timestampNs
    ) {
        this.probability = probability;
        this.speechActive = speechActive;
        this.chunkEndSequenceNumber = chunkEndSequenceNumber;
        this.timestampNs = timestampNs;
    }

    public float probability() {
        return probability;
    }

    public boolean isSpeechActive() {
        return speechActive;
    }

    public long chunkEndSequenceNumber() {
        return chunkEndSequenceNumber;
    }

    public long timestampNs() {
        return timestampNs;
    }
}
`;

const STANDALONE_SILERO_VAD = `package __PACKAGE__;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

public final class StandaloneSileroVad {
    public static final int CHUNK_SAMPLES = 512;
    // 0.30 (was 0.35): catches quieter/farther wake phrases sooner; the energy
    // pre-gate below pays for the extra false-trigger risk in silence.
    public static final float DEFAULT_SPEECH_ON_THRESHOLD = 0.30f;
    public static final float DEFAULT_SPEECH_OFF_THRESHOLD = 0.22f;
    // Idle battery gate: a chunk whose peak and RMS are both below these floors
    // cannot be intelligible speech, so the recurrent Silero inference is skipped.
    // Every (MAX_CONSECUTIVE_SILENCE_SKIPS + 1)-th silent chunk is still evaluated
    // so the LSTM state keeps tracking slow room-tone drift.
    public static final float SILENCE_PEAK_MAX = 0.0035f;
    public static final float SILENCE_RMS_MAX = 0.0009f;
    public static final int MAX_CONSECUTIVE_SILENCE_SKIPS = 31;
    // Adaptive second gate for rooms that are never near digital silence
    // (steady room tone above the absolute floors): chunks at the learned
    // noise floor skip inference too, with a periodic probe inside
    // evaluatePending. The orchestrator pre-roll ring keeps the audio either
    // way, so a soft onset below the gate loses at most one probe interval
    // of VAD reaction time and is never clipped from the ASR session.
    // 0.0025 / 2.2 (was 0.004 / 3.0): far-field speech at 5-10m arrives much
    // quieter at the microphone; the lower floor and ratio stop the gate from
    // skipping the quiet onset of a distant wake phrase while still ignoring
    // steady room tone.
    public static final float ENERGY_GATE_MIN_RMS = 0.0025f;
    public static final float ENERGY_GATE_RATIO = 2.2f;
    public static final int ENERGY_GATE_PROBE_INTERVAL_CHUNKS = 16;
    // After ~20s without speech the periodic probe stretches to 32 chunks
    // (~1s); any energetic chunk or speech onset resets it to 16 immediately.
    public static final int ENERGY_GATE_PROBE_INTERVAL_STEADY_CHUNKS = 32;
    public static final long ENERGY_GATE_STEADY_AFTER_CHUNKS = 625L;
    public static final int ENERGY_GATE_HANGOVER_CHUNKS = 30;

    private final SileroVadBackend backend;
    private final float speechOnThreshold;
    private final float speechOffThreshold;
    private final float[] pending = new float[CHUNK_SAMPLES];
    private int pendingCount = 0;
    private boolean speechActive = false;
    private boolean loaded = false;
    private boolean failedClosed = false;
    private String lastErrorCode = "";
    private long chunksEvaluated = 0L;
    private long chunksSkipped = 0L;
    private int consecutiveSilenceSkips = 0;
    private float noiseRms = -1.0f;
    private long chunksSinceInference = 0L;
    private long quietChunksSinceSpeech = 0L;
    private int gateHangoverChunks = 0;

    public StandaloneSileroVad(SileroVadBackend backend) {
        this(backend, DEFAULT_SPEECH_ON_THRESHOLD, DEFAULT_SPEECH_OFF_THRESHOLD);
    }

    public StandaloneSileroVad(
            SileroVadBackend backend,
            float speechOnThreshold,
            float speechOffThreshold
    ) {
        if (backend == null) {
            throw new IllegalArgumentException("SileroVadBackend must not be null");
        }
        this.backend = backend;
        this.speechOnThreshold = clampUnit(speechOnThreshold, DEFAULT_SPEECH_ON_THRESHOLD);
        float off = clampUnit(speechOffThreshold, DEFAULT_SPEECH_OFF_THRESHOLD);
        this.speechOffThreshold = Math.min(off, this.speechOnThreshold);
    }

    public synchronized void loadOrFail(byte[] onnxBytes, String expectedSha256Hex) {
        resetState();
        if (onnxBytes == null || onnxBytes.length == 0) {
            fail("silero_model_missing", "Silero VAD model file is missing or empty");
        }
        if (expectedSha256Hex != null && !expectedSha256Hex.trim().isEmpty()) {
            String actual = sha256Hex(onnxBytes);
            String expected = expectedSha256Hex.trim().toLowerCase(Locale.US);
            if (!actual.equals(expected)) {
                fail("silero_sha256_mismatch", "Silero VAD model checksum mismatch");
            }
        }
        try {
            int backendChunk = backend.chunkSize();
            if (backendChunk != CHUNK_SAMPLES) {
                fail("silero_chunk_mismatch", "Unexpected Silero VAD chunk size: " + backendChunk);
            }
            backend.load(onnxBytes);
            loaded = true;
            failedClosed = false;
            lastErrorCode = "";
        } catch (VadUnavailableException error) {
            loaded = false;
            failedClosed = true;
            lastErrorCode = error.errorCode();
            throw error;
        } catch (RuntimeException error) {
            loaded = false;
            failedClosed = true;
            lastErrorCode = "silero_load_failed";
            throw new VadUnavailableException("silero_load_failed", "Failed to load Silero VAD", error);
        }
    }

    public synchronized void loadFromFileOrFail(java.io.File onnxFile) {
        resetState();
        if (onnxFile == null || !onnxFile.exists() || !onnxFile.isFile() || onnxFile.length() <= 0L) {
            fail("silero_model_missing", "Silero VAD model file is missing or empty");
        }
        try {
            int backendChunk = backend.chunkSize();
            if (backendChunk != CHUNK_SAMPLES) {
                fail("silero_chunk_mismatch", "Unexpected Silero VAD chunk size: " + backendChunk);
            }
            backend.loadFromPath(onnxFile.getAbsolutePath());
            loaded = true;
            failedClosed = false;
            lastErrorCode = "";
        } catch (VadUnavailableException error) {
            loaded = false;
            failedClosed = true;
            lastErrorCode = error.errorCode();
            throw error;
        } catch (RuntimeException error) {
            loaded = false;
            failedClosed = true;
            lastErrorCode = "silero_load_failed";
            throw new VadUnavailableException("silero_load_failed", "Failed to load Silero VAD", error);
        }
    }

    public synchronized List<VadChunkResult> pushFrame(AudioFrame frame) {
        if (!loaded || failedClosed) {
            throw new VadUnavailableException(
                    lastErrorCode.isEmpty() ? "vad_not_loaded" : lastErrorCode,
                    "Standalone Silero VAD is unavailable (fail-closed)"
            );
        }
        if (frame == null || frame.sampleCount <= 0) {
            return Collections.emptyList();
        }
        // Pre-gate at frame granularity: only whole-chunk frames arriving with an
        // empty pending buffer may skip (partial-chunk accumulation keeps its
        // exact semantics), and never while speech is active (the off-threshold
        // crossing must still be observed).
        if (!speechActive
                && pendingCount == 0
                && frame.sampleCount >= CHUNK_SAMPLES
                && consecutiveSilenceSkips < MAX_CONSECUTIVE_SILENCE_SKIPS
                && isNearSilence(frame)) {
            consecutiveSilenceSkips++;
            chunksSkipped++;
            recordQuietChunk();
            // Shared empty list: standby silence no longer allocates a List per frame.
            return Collections.emptyList();
        }
        List<VadChunkResult> results = new ArrayList<>();
        int offset = 0;
        int remaining = Math.min(frame.sampleCount, frame.pcmFloat.length);
        while (remaining > 0) {
            int copy = Math.min(remaining, CHUNK_SAMPLES - pendingCount);
            System.arraycopy(frame.pcmFloat, offset, pending, pendingCount, copy);
            pendingCount += copy;
            offset += copy;
            remaining -= copy;
            if (pendingCount == CHUNK_SAMPLES) {
                results.add(evaluatePending(frame.sequenceNumber, frame.timestampNs));
                pendingCount = 0;
            }
        }
        return results;
    }

    private VadChunkResult evaluatePending(long sequenceNumber, long timestampNs) {
        float rms = chunkRms();
        boolean energetic = noiseRms >= 0.0f
                && rms >= Math.max(ENERGY_GATE_MIN_RMS, noiseRms * ENERGY_GATE_RATIO);
        if (!speechActive && !shouldRunInference(rms)) {
            chunksSinceInference++;
            recordQuietChunk();
            updateNoiseFloor(rms);
            return new VadChunkResult(0.0f, false, sequenceNumber, timestampNs);
        }
        chunksSinceInference = 0;
        if (speechActive || energetic) {
            quietChunksSinceSpeech = 0L;
        }
        try {
            float prob = backend.evaluateChunk(pending);
            if (Float.isNaN(prob) || Float.isInfinite(prob) || prob < 0.0f || prob > 1.0f) {
                fail("vad_invalid_output", "Silero VAD returned out-of-range probability");
            }
            if (!speechActive && prob >= speechOnThreshold) {
                speechActive = true;
            } else if (speechActive && prob <= speechOffThreshold) {
                speechActive = false;
            }
            if (speechActive) {
                gateHangoverChunks = ENERGY_GATE_HANGOVER_CHUNKS;
                quietChunksSinceSpeech = 0L;
            } else {
                if (gateHangoverChunks > 0) {
                    gateHangoverChunks--;
                }
                if (energetic) {
                    quietChunksSinceSpeech = 0L;
                } else {
                    recordQuietChunk();
                }
                updateNoiseFloor(rms);
            }
            chunksEvaluated++;
            consecutiveSilenceSkips = 0;
            return new VadChunkResult(prob, speechActive, sequenceNumber, timestampNs);
        } catch (VadUnavailableException error) {
            loaded = false;
            failedClosed = true;
            lastErrorCode = error.errorCode();
            throw error;
        } catch (RuntimeException error) {
            loaded = false;
            failedClosed = true;
            lastErrorCode = "vad_inference_failed";
            throw new VadUnavailableException("vad_inference_failed", "Silero VAD failed", error);
        }
    }

    private boolean isNearSilence(AudioFrame frame) {
        int count = Math.min(frame.sampleCount, frame.pcmFloat.length);
        if (count <= 0) {
            return true;
        }
        float peak = 0.0f;
        double sumSquares = 0.0d;
        for (int i = 0; i < count; i++) {
            float sample = frame.pcmFloat[i];
            float abs = sample < 0.0f ? -sample : sample;
            if (abs > peak) {
                peak = abs;
            }
            sumSquares += (double) sample * (double) sample;
        }
        float rms = (float) Math.sqrt(sumSquares / (double) count);
        return peak < SILENCE_PEAK_MAX && rms < SILENCE_RMS_MAX;
    }

    static int probeIntervalForQuietChunks(long quietChunks) {
        return quietChunks >= ENERGY_GATE_STEADY_AFTER_CHUNKS
                ? ENERGY_GATE_PROBE_INTERVAL_STEADY_CHUNKS
                : ENERGY_GATE_PROBE_INTERVAL_CHUNKS;
    }

    private void recordQuietChunk() {
        if (quietChunksSinceSpeech < ENERGY_GATE_STEADY_AFTER_CHUNKS) {
            quietChunksSinceSpeech++;
        }
    }

    private boolean shouldRunInference(float rms) {
        if (noiseRms < 0.0f
                || gateHangoverChunks > 0
                || chunksSinceInference + 1L >= probeIntervalForQuietChunks(quietChunksSinceSpeech)) {
            return true;
        }
        float threshold = Math.max(ENERGY_GATE_MIN_RMS, noiseRms * ENERGY_GATE_RATIO);
        return rms >= threshold;
    }

    private void updateNoiseFloor(float rms) {
        if (noiseRms < 0.0f) {
            noiseRms = rms;
        } else if (rms < noiseRms) {
            // Learn a quieter room quickly.
            noiseRms = 0.9f * noiseRms + 0.1f * rms;
        } else {
            // Follow a louder room very slowly, so a loud burst cannot raise
            // the gate above soft future speech.
            noiseRms = 0.999f * noiseRms + 0.001f * rms;
        }
    }

    private float chunkRms() {
        double sumSq = 0.0;
        for (int i = 0; i < CHUNK_SAMPLES; i++) {
            double sample = pending[i];
            sumSq += sample * sample;
        }
        return (float) Math.sqrt(sumSq / CHUNK_SAMPLES);
    }

    public synchronized void resetState() {
        Arrays.fill(pending, 0.0f);
        pendingCount = 0;
        speechActive = false;
        consecutiveSilenceSkips = 0;
        chunksSinceInference = 0L;
        quietChunksSinceSpeech = 0L;
        gateHangoverChunks = 0;
        if (loaded && !failedClosed) {
            backend.reset();
        }
    }

    /**
     * Clears per-utterance framing state when returning to standby without wiping
     * the warm Silero LSTM state, learned room-tone floor, or steady probe cadence.
     */
    public synchronized void softResetForStandby() {
        Arrays.fill(pending, 0.0f);
        pendingCount = 0;
        speechActive = false;
        consecutiveSilenceSkips = 0;
        gateHangoverChunks = 0;
    }

    public synchronized void close() {
        loaded = false;
        noiseRms = -1.0f;
        chunksSinceInference = 0L;
        quietChunksSinceSpeech = 0L;
        gateHangoverChunks = 0;
        Arrays.fill(pending, 0.0f);
        pendingCount = 0;
        speechActive = false;
        backend.close();
    }

    public synchronized boolean isLoaded() {
        return loaded && !failedClosed;
    }

    public synchronized boolean isFailedClosed() {
        return failedClosed;
    }

    /** Learned ambient RMS used by the VAD gate; negative when not yet observed. */
    public synchronized float noiseFloorRms() {
        return noiseRms;
    }

    public synchronized String lastErrorCode() {
        return lastErrorCode;
    }

    public synchronized long chunksEvaluated() {
        return chunksEvaluated;
    }

    public synchronized long chunksSkipped() {
        return chunksSkipped;
    }

    public synchronized boolean isSpeechActive() {
        return speechActive;
    }

    public synchronized int probeIntervalChunks() {
        return probeIntervalForQuietChunks(quietChunksSinceSpeech);
    }

    private void fail(String code, String message) {
        loaded = false;
        failedClosed = true;
        lastErrorCode = code;
        throw new VadUnavailableException(code, message);
    }

    private static float clampUnit(float value, float fallback) {
        if (Float.isNaN(value) || Float.isInfinite(value)) {
            return fallback;
        }
        return Math.max(0.0f, Math.min(1.0f, value));
    }

    public static String sha256Hex(byte[] bytes) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(bytes);
            StringBuilder hex = new StringBuilder(hash.length * 2);
            for (int i = 0; i < hash.length; i++) {
                hex.append(String.format(Locale.US, "%02x", hash[i] & 0xff));
            }
            return hex.toString();
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 not available", error);
        }
    }
}
`;

const VAD_HANDOFF_CONTROLLER = `package __PACKAGE__;

public final class VadHandoffController {
    public enum Owner {
        IDLE,
        STANDBY_STANDALONE_VAD,
        SESSION_INTEGRATED_VAD
    }

    public static final class HandoffPlan {
        private final long preRollStartSequenceNumber;
        private final long lastDeliveredSequenceNumber;

        public HandoffPlan(long preRollStartSequenceNumber, long lastDeliveredSequenceNumber) {
            this.preRollStartSequenceNumber = Math.max(0L, preRollStartSequenceNumber);
            this.lastDeliveredSequenceNumber = lastDeliveredSequenceNumber;
        }

        public long preRollStartSequenceNumber() {
            return preRollStartSequenceNumber;
        }

        public long lastDeliveredSequenceNumber() {
            return lastDeliveredSequenceNumber;
        }
    }

    private Owner activeOwner = Owner.IDLE;
    private long lastStandbySequenceNumber = -1L;
    private long handoffCount = 0L;
    private long concurrencyRejections = 0L;

    public synchronized Owner activeOwner() {
        return activeOwner;
    }

    public synchronized boolean canRunStandaloneVad() {
        return activeOwner == Owner.STANDBY_STANDALONE_VAD;
    }

    public synchronized boolean canRunSessionVad() {
        return activeOwner == Owner.SESSION_INTEGRATED_VAD;
    }

    public synchronized void enterStandby() {
        activeOwner = Owner.STANDBY_STANDALONE_VAD;
    }

    public synchronized void recordStandbyFrame(long sequenceNumber) {
        if (activeOwner != Owner.STANDBY_STANDALONE_VAD) {
            concurrencyRejections++;
            throw new IllegalStateException("Standalone VAD cannot run while owner is " + activeOwner);
        }
        if (sequenceNumber > lastStandbySequenceNumber) {
            lastStandbySequenceNumber = sequenceNumber;
        }
    }

    public synchronized HandoffPlan handoffToSession(int preRollFrames, long lastDeliveredToSessionSeq) {
        if (activeOwner != Owner.STANDBY_STANDALONE_VAD) {
            concurrencyRejections++;
            throw new IllegalStateException("Cannot hand off to session from owner " + activeOwner);
        }
        activeOwner = Owner.SESSION_INTEGRATED_VAD;
        handoffCount++;
        long anchor = Math.max(0L, lastStandbySequenceNumber);
        long windowStart = Math.max(0L, anchor - Math.max(0, preRollFrames - 1));
        long resumeFrom = Math.max(windowStart, lastDeliveredToSessionSeq + 1L);
        return new HandoffPlan(resumeFrom, lastDeliveredToSessionSeq);
    }

    public synchronized void assertSessionOwner() {
        if (activeOwner != Owner.SESSION_INTEGRATED_VAD) {
            concurrencyRejections++;
            throw new IllegalStateException("Session VAD cannot run while owner is " + activeOwner);
        }
    }

    public synchronized void returnToStandby() {
        activeOwner = Owner.STANDBY_STANDALONE_VAD;
    }

    public synchronized void stop() {
        activeOwner = Owner.IDLE;
    }

    public synchronized long handoffCount() {
        return handoffCount;
    }

    public synchronized long concurrencyRejections() {
        return concurrencyRejections;
    }
}
`;

const STANDALONE_SILERO_VAD_TEST = `package __PACKAGE__;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.Test;

public class StandaloneSileroVadTest {
    private static final class FakeVadBackend implements SileroVadBackend {
        float nextProb = 0.1f;
        int chunkCalls = 0;
        int resetCalls = 0;
        int closeCalls = 0;
        int chunkSizeValue = 512;
        boolean failLoad = false;

        @Override
        public int chunkSize() {
            return chunkSizeValue;
        }

        @Override
        public void load(byte[] onnxBytes) {
            if (failLoad) {
                throw new VadUnavailableException("fake_load_error", "forced failure");
            }
        }

        @Override
        public float evaluateChunk(float[] pcm512) {
            chunkCalls++;
            assertEquals(512, pcm512.length);
            return nextProb;
        }

        @Override
        public void reset() {
            resetCalls++;
        }

        @Override
        public void close() {
            closeCalls++;
        }
    }

    private static AudioFrame makeFrame(long seq, int sampleCount, float value) {
        AudioFrame frame = new AudioFrame(sampleCount);
        frame.sequenceNumber = seq;
        frame.timestampNs = seq * 16_000_000L;
        frame.sampleRateHz = 16000;
        frame.sampleCount = sampleCount;
        for (int i = 0; i < sampleCount; i++) {
            frame.pcmFloat[i] = value;
        }
        return frame;
    }

    @Test
    public void missingModelAndWrongChecksumFailClosed() {
        FakeVadBackend backend = new FakeVadBackend();
        StandaloneSileroVad vad = new StandaloneSileroVad(backend);
        try {
            vad.loadOrFail(new byte[0], null);
            fail("Expected VadUnavailableException for empty payload");
        } catch (VadUnavailableException expected) {
            assertEquals("silero_model_missing", expected.errorCode());
            assertTrue(vad.isFailedClosed());
        }

        byte[] payload = "silero-bytes".getBytes(StandardCharsets.UTF_8);
        try {
            vad.loadOrFail(payload, "deadbeef");
            fail("Expected VadUnavailableException for wrong checksum");
        } catch (VadUnavailableException expected) {
            assertEquals("silero_sha256_mismatch", expected.errorCode());
            assertFalse(vad.isLoaded());
        }
    }

    @Test
    public void accumulatesPartialFramesIntoExact512SampleChunksIncludingSilence() {
        FakeVadBackend backend = new FakeVadBackend();
        StandaloneSileroVad vad = new StandaloneSileroVad(backend);
        byte[] payload = "valid-vad".getBytes(StandardCharsets.UTF_8);
        String sha = StandaloneSileroVad.sha256Hex(payload);
        vad.loadOrFail(payload, sha);

        backend.nextProb = 0.05f;
        assertTrue(vad.pushFrame(makeFrame(0L, 256, 0.0f)).isEmpty());
        assertEquals(0, backend.chunkCalls);

        List<VadChunkResult> first = vad.pushFrame(makeFrame(1L, 256, 0.0f));
        assertEquals(1, first.size());
        assertFalse(first.get(0).isSpeechActive());
        assertEquals(1, backend.chunkCalls);

        backend.nextProb = 0.80f;
        List<VadChunkResult> second = vad.pushFrame(makeFrame(2L, 512, 0.2f));
        assertEquals(1, second.size());
        assertTrue(second.get(0).isSpeechActive());

        backend.nextProb = 0.40f;
        List<VadChunkResult> hysteresisHold = vad.pushFrame(makeFrame(3L, 512, 0.1f));
        assertTrue(hysteresisHold.get(0).isSpeechActive());

        backend.nextProb = 0.20f;
        List<VadChunkResult> speechOff = vad.pushFrame(makeFrame(4L, 512, 0.0f));
        assertFalse(speechOff.get(0).isSpeechActive());
    }

    @Test
    public void energyGateSkipsSilentChunksAndForceFeedsPeriodically() {
        FakeVadBackend backend = new FakeVadBackend();
        StandaloneSileroVad vad = new StandaloneSileroVad(backend);
        byte[] payload = "valid-vad".getBytes(StandardCharsets.UTF_8);
        vad.loadOrFail(payload, StandaloneSileroVad.sha256Hex(payload));

        backend.nextProb = 0.05f;
        int maxSkips = StandaloneSileroVad.MAX_CONSECUTIVE_SILENCE_SKIPS;
        for (int i = 0; i < maxSkips; i++) {
            assertTrue(vad.pushFrame(makeFrame(i, 512, 0.0f)).isEmpty());
        }
        assertEquals(0, backend.chunkCalls);
        assertEquals(maxSkips, vad.chunksSkipped());

        // The next silent chunk is force-fed so the recurrent state tracks drift.
        assertEquals(1, vad.pushFrame(makeFrame(maxSkips, 512, 0.0f)).size());
        assertEquals(1, backend.chunkCalls);

        // Speech-range energy evaluates immediately and turns speech on.
        backend.nextProb = 0.80f;
        assertTrue(vad.pushFrame(makeFrame(maxSkips + 1L, 512, 0.2f)).get(0).isSpeechActive());

        // While speech is active, silent chunks still evaluate (off-crossing).
        backend.nextProb = 0.05f;
        assertFalse(vad.pushFrame(makeFrame(maxSkips + 2L, 512, 0.0f)).get(0).isSpeechActive());
        assertEquals(3, backend.chunkCalls);

        // Once speech is off, the gate skips silence again.
        assertTrue(vad.pushFrame(makeFrame(maxSkips + 3L, 512, 0.0f)).isEmpty());
        assertEquals(3, backend.chunkCalls);
        assertEquals(maxSkips + 1, vad.chunksSkipped());
    }

    @Test
    public void adaptiveGateSkipsFloorLevelChunksButProbesAndOpensForLoudOnes() {
        FakeVadBackend backend = new FakeVadBackend();
        StandaloneSileroVad vad = new StandaloneSileroVad(backend);
        vad.loadOrFail("valid-vad".getBytes(StandardCharsets.UTF_8), null);
        backend.nextProb = 0.05f;

        // Constant 0.01 samples sit above the absolute silence floors (the
        // frame pre-gate passes them) but at the learned noise floor, so the
        // adaptive chunk gate is the layer under test here.
        assertFalse(vad.pushFrame(makeFrame(0L, 512, 0.01f)).get(0).isSpeechActive());
        assertEquals(1, backend.chunkCalls);

        int probeInterval = StandaloneSileroVad.ENERGY_GATE_PROBE_INTERVAL_CHUNKS;
        for (long seq = 1L; seq < probeInterval; seq++) {
            assertFalse(vad.pushFrame(makeFrame(seq, 512, 0.01f)).get(0).isSpeechActive());
        }
        assertEquals(1, backend.chunkCalls);

        assertFalse(vad.pushFrame(makeFrame(probeInterval, 512, 0.01f)).get(0).isSpeechActive());
        assertEquals(2, backend.chunkCalls);

        backend.nextProb = 0.8f;
        assertTrue(vad.pushFrame(makeFrame(probeInterval + 1L, 512, 0.2f)).get(0).isSpeechActive());
        assertEquals(3, backend.chunkCalls);
    }

    @Test
    public void steadyQuietExtendsProbeIntervalAndSpeechResetsIt() {
        assertEquals(16, StandaloneSileroVad.probeIntervalForQuietChunks(0L));
        assertEquals(16, StandaloneSileroVad.probeIntervalForQuietChunks(
                StandaloneSileroVad.ENERGY_GATE_STEADY_AFTER_CHUNKS - 1L));
        assertEquals(32, StandaloneSileroVad.probeIntervalForQuietChunks(
                StandaloneSileroVad.ENERGY_GATE_STEADY_AFTER_CHUNKS));

        FakeVadBackend backend = new FakeVadBackend();
        StandaloneSileroVad vad = new StandaloneSileroVad(backend);
        vad.loadOrFail("valid-vad".getBytes(StandardCharsets.UTF_8), null);
        backend.nextProb = 0.05f;
        long steadyAfter = StandaloneSileroVad.ENERGY_GATE_STEADY_AFTER_CHUNKS;
        for (long seq = 0L; seq < steadyAfter; seq++) {
            vad.pushFrame(makeFrame(seq, 512, 0.01f));
        }
        assertEquals(32, vad.probeIntervalChunks());

        backend.nextProb = 0.80f;
        assertTrue(vad.pushFrame(makeFrame(steadyAfter, 512, 0.2f)).get(0).isSpeechActive());
        assertEquals(16, vad.probeIntervalChunks());
    }

    @Test
    public void handoffPreventsConcurrentStandaloneAndSessionVad() {
        VadHandoffController controller = new VadHandoffController();
        controller.enterStandby();
        assertTrue(controller.canRunStandaloneVad());
        assertFalse(controller.canRunSessionVad());

        for (long seq = 0; seq < 15; seq++) {
            controller.recordStandbyFrame(seq);
        }

        VadHandoffController.HandoffPlan plan = controller.handoffToSession(12, 10L);
        assertFalse(controller.canRunStandaloneVad());
        assertTrue(controller.canRunSessionVad());
        assertEquals(11L, plan.preRollStartSequenceNumber());
        assertEquals(1L, controller.handoffCount());

        try {
            controller.recordStandbyFrame(15L);
            fail("Expected IllegalStateException when standalone runs during session");
        } catch (IllegalStateException expected) {
            assertEquals(1L, controller.concurrencyRejections());
        }

        controller.assertSessionOwner();
        controller.returnToStandby();
        assertTrue(controller.canRunStandaloneVad());
        assertFalse(controller.canRunSessionVad());
    }

    @Test
    public void invalidBackendOutputFailsClosedWithoutFallback() {
        FakeVadBackend backend = new FakeVadBackend();
        StandaloneSileroVad vad = new StandaloneSileroVad(backend);
        vad.loadOrFail("ok".getBytes(StandardCharsets.UTF_8), null);
        backend.nextProb = Float.NaN;
        try {
            vad.pushFrame(makeFrame(0L, 512, 0.2f));
            fail("Expected fail-closed exception on NaN output");
        } catch (VadUnavailableException expected) {
            assertEquals("vad_invalid_output", expected.errorCode());
            assertTrue(vad.isFailedClosed());
        }
    }
}
`;

const SILERO_VAD_RUST_SOURCES = [
    ["SileroVadBackend.java", SILERO_VAD_BACKEND],
    ["VadUnavailableException.java", VAD_UNAVAILABLE_EXCEPTION],
    ["TinyAsrVadBridge.java", TINY_ASR_VAD_BRIDGE],
    ["VadChunkResult.java", VAD_CHUNK_RESULT],
    ["StandaloneSileroVad.java", STANDALONE_SILERO_VAD],
    ["VadHandoffController.java", VAD_HANDOFF_CONTROLLER],
];

export async function prepareSileroVadRust(sourceDirectory, packageName) {
    await mkdir(sourceDirectory, { recursive: true });

    for (const [fileName, template] of SILERO_VAD_RUST_SOURCES) {
        await writeFile(path.join(sourceDirectory, fileName), withPackage(packageName, template));
    }
}

export async function prepareSileroVadRustUnitTests(testDirectory, packageName) {
    await mkdir(testDirectory, { recursive: true });
    await writeFile(
        path.join(testDirectory, "StandaloneSileroVadTest.java"),
        withPackage(packageName, STANDALONE_SILERO_VAD_TEST),
    );
}
