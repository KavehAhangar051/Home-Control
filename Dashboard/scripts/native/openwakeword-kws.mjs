import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

function withPackage(packageName, source) {
    return source.replaceAll("__PACKAGE__", packageName);
}

const OPEN_WAKE_WORD_ASSETS = `package __PACKAGE__;

public final class OpenWakeWordAssets {
    public static final String ASSET_DIR = "wakeword";
    public static final String MEL_MODEL_ASSET = "wakeword/melspectrogram.onnx";
    public static final String EMBEDDING_MODEL_ASSET = "wakeword/embedding_model.onnx";
    public static final String CLASSIFIER_MODEL_ASSET = "wakeword/hey_khane.onnx";
    public static final String CLASSIFIER_SHA256 =
            "1085c862061baf1e7e5fbff2a551ffb1f1f6ae4604305941ae955651ff93e74c";
    public static final float RECOMMENDED_THRESHOLD = 0.55f;
    public static final String BACKEND_ID = "openwakeword-hey-khane";

    public static final int SAMPLE_RATE_HZ = 16000;
    public static final int STEP_SAMPLES = 1280;
    public static final int LOOKBACK_SAMPLES = 480;
    public static final int MEL_INPUT_SAMPLES = STEP_SAMPLES + LOOKBACK_SAMPLES;
    public static final int MEL_BINS = 32;
    public static final int MEL_CONTEXT_FRAMES = 76;
    public static final int EMBEDDING_DIM = 96;
    public static final int EMBEDDING_WINDOW_FRAMES = 16;

    private OpenWakeWordAssets() {
    }
}
`;

const OPEN_WAKE_WORD_PIPELINE = `package __PACKAGE__;

import java.util.Arrays;

/**
 * Pure-Java streaming preprocessor for openWakeWord models.
 * Converts normalized 16kHz float frames ([-1, 1]) into PCM16-scaled 1760-sample windows
 * (480 lookback + 1280 new step), applies (mel / 10 + 2), rolls 76x32 mel and 16x96
 * embedding buffers, and scores the classifier head.
 */
public final class OpenWakeWordPipeline {
    public interface FeatureBackend {
        float[] computeMelFrames(float[] pcm1760);

        float[] computeEmbedding(float[] mel76x32);

        float classify(float[] embed16x96);

        void close();
    }

    private final FeatureBackend backend;
    private final float[] prevTail = new float[OpenWakeWordAssets.LOOKBACK_SAMPLES];
    private final float[] pending = new float[OpenWakeWordAssets.STEP_SAMPLES];
    private final float[] melInput = new float[OpenWakeWordAssets.MEL_INPUT_SAMPLES];
    private final float[] melRing =
            new float[OpenWakeWordAssets.MEL_CONTEXT_FRAMES * OpenWakeWordAssets.MEL_BINS];
    private final float[] melWindow =
            new float[OpenWakeWordAssets.MEL_CONTEXT_FRAMES * OpenWakeWordAssets.MEL_BINS];
    private final float[] embedRing =
            new float[OpenWakeWordAssets.EMBEDDING_WINDOW_FRAMES * OpenWakeWordAssets.EMBEDDING_DIM];
    private final float[] embedWindow =
            new float[OpenWakeWordAssets.EMBEDDING_WINDOW_FRAMES * OpenWakeWordAssets.EMBEDDING_DIM];

    private int pendingCount = 0;
    private int melHead = 0;
    private int melCount = 0;
    private int embedHead = 0;
    private int embedCount = 0;

    public OpenWakeWordPipeline(FeatureBackend backend) {
        if (backend == null) {
            throw new IllegalArgumentException("FeatureBackend must not be null");
        }
        this.backend = backend;
    }

    public synchronized float processFrame(AudioFrame frame) {
        if (frame == null || frame.sampleCount <= 0) {
            return 0.0f;
        }
        int limit = Math.min(frame.sampleCount, frame.pcmFloat.length);
        float maxScore = 0.0f;
        for (int i = 0; i < limit; i++) {
            float sample = frame.pcmFloat[i];
            if (Float.isNaN(sample) || Float.isInfinite(sample)) {
                sample = 0.0f;
            }
            if (sample > 1.0f) {
                sample = 1.0f;
            } else if (sample < -1.0f) {
                sample = -1.0f;
            }
            // openWakeWord melspectrogram.onnx expects PCM16 range float values.
            pending[pendingCount++] = sample * 32767.0f;
            if (pendingCount == OpenWakeWordAssets.STEP_SAMPLES) {
                float score = processStep();
                if (score > maxScore) {
                    maxScore = score;
                }
                pendingCount = 0;
            }
        }
        return maxScore;
    }

    private float processStep() {
        System.arraycopy(prevTail, 0, melInput, 0, OpenWakeWordAssets.LOOKBACK_SAMPLES);
        System.arraycopy(
                pending,
                0,
                melInput,
                OpenWakeWordAssets.LOOKBACK_SAMPLES,
                OpenWakeWordAssets.STEP_SAMPLES
        );
        System.arraycopy(
                pending,
                OpenWakeWordAssets.STEP_SAMPLES - OpenWakeWordAssets.LOOKBACK_SAMPLES,
                prevTail,
                0,
                OpenWakeWordAssets.LOOKBACK_SAMPLES
        );

        float[] rawMel = backend.computeMelFrames(melInput);
        if (rawMel == null || rawMel.length < OpenWakeWordAssets.MEL_BINS) {
            return 0.0f;
        }
        int frames = rawMel.length / OpenWakeWordAssets.MEL_BINS;
        for (int f = 0; f < frames; f++) {
            int srcOffset = f * OpenWakeWordAssets.MEL_BINS;
            int dstOffset = melHead * OpenWakeWordAssets.MEL_BINS;
            for (int b = 0; b < OpenWakeWordAssets.MEL_BINS; b++) {
                melRing[dstOffset + b] = (rawMel[srcOffset + b] / 10.0f) + 2.0f;
            }
            melHead = (melHead + 1) % OpenWakeWordAssets.MEL_CONTEXT_FRAMES;
            if (melCount < OpenWakeWordAssets.MEL_CONTEXT_FRAMES) {
                melCount++;
            }
        }

        if (melCount < OpenWakeWordAssets.MEL_CONTEXT_FRAMES) {
            return 0.0f;
        }
        linearizeRing(
                melRing,
                melWindow,
                melHead,
                OpenWakeWordAssets.MEL_CONTEXT_FRAMES,
                OpenWakeWordAssets.MEL_BINS
        );
        float[] embedding = backend.computeEmbedding(melWindow);
        if (embedding == null || embedding.length < OpenWakeWordAssets.EMBEDDING_DIM) {
            return 0.0f;
        }
        int embedOffset = embedHead * OpenWakeWordAssets.EMBEDDING_DIM;
        System.arraycopy(embedding, 0, embedRing, embedOffset, OpenWakeWordAssets.EMBEDDING_DIM);
        embedHead = (embedHead + 1) % OpenWakeWordAssets.EMBEDDING_WINDOW_FRAMES;
        if (embedCount < OpenWakeWordAssets.EMBEDDING_WINDOW_FRAMES) {
            embedCount++;
        }

        if (embedCount < OpenWakeWordAssets.EMBEDDING_WINDOW_FRAMES) {
            return 0.0f;
        }
        linearizeRing(
                embedRing,
                embedWindow,
                embedHead,
                OpenWakeWordAssets.EMBEDDING_WINDOW_FRAMES,
                OpenWakeWordAssets.EMBEDDING_DIM
        );
        float prob = backend.classify(embedWindow);
        if (Float.isNaN(prob) || Float.isInfinite(prob)) {
            return 0.0f;
        }
        if (prob < 0.0f) {
            return 0.0f;
        }
        if (prob > 1.0f) {
            return 1.0f;
        }
        return prob;
    }

    private static void linearizeRing(float[] ring, float[] dst, int head, int slots, int width) {
        int firstSlots = slots - head;
        int firstLen = firstSlots * width;
        System.arraycopy(ring, head * width, dst, 0, firstLen);
        if (head > 0) {
            System.arraycopy(ring, 0, dst, firstLen, head * width);
        }
    }

    public synchronized void reset() {
        Arrays.fill(prevTail, 0.0f);
        Arrays.fill(pending, 0.0f);
        Arrays.fill(melRing, 0.0f);
        Arrays.fill(embedRing, 0.0f);
        pendingCount = 0;
        melHead = 0;
        melCount = 0;
        embedHead = 0;
        embedCount = 0;
    }

    public synchronized void close() {
        backend.close();
    }
}
`;

const OPEN_WAKE_WORD_ORT_BACKEND = `package __PACKAGE__;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OnnxValue;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;
import android.content.Context;
import android.content.res.AssetManager;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.FloatBuffer;
import java.util.Collections;
import java.util.Locale;

/**
 * ONNX Runtime Android implementation of the 3-stage openWakeWord stack:
 * melspectrogram.onnx -> embedding_model.onnx -> hey_khane.onnx.
 */
final class OpenWakeWordOrtBackend implements OpenWakeWordPipeline.FeatureBackend {
    private static final long[] MEL_SHAPE = new long[] { 1L, OpenWakeWordAssets.MEL_INPUT_SAMPLES };
    private static final long[] EMBED_SHAPE = new long[] {
            1L,
            OpenWakeWordAssets.MEL_CONTEXT_FRAMES,
            OpenWakeWordAssets.MEL_BINS,
            1L
    };
    private static final long[] CLASSIFY_SHAPE = new long[] {
            1L,
            OpenWakeWordAssets.EMBEDDING_WINDOW_FRAMES,
            OpenWakeWordAssets.EMBEDDING_DIM
    };

    private final OrtEnvironment env;
    private final OrtSession melSession;
    private final OrtSession embedSession;
    private final OrtSession classifySession;
    private final String melInputName;
    private final String embedInputName;
    private final String classifyInputName;

    private OpenWakeWordOrtBackend(
            OrtEnvironment env,
            OrtSession melSession,
            OrtSession embedSession,
            OrtSession classifySession
    ) throws OrtException {
        this.env = env;
        this.melSession = melSession;
        this.embedSession = embedSession;
        this.classifySession = classifySession;
        this.melInputName = melSession.getInputNames().iterator().next();
        this.embedInputName = embedSession.getInputNames().iterator().next();
        this.classifyInputName = classifySession.getInputNames().iterator().next();
    }

    static boolean assetsPresent(Context context) {
        if (context == null) {
            return false;
        }
        AssetManager assets = context.getAssets();
        return hasAsset(assets, OpenWakeWordAssets.MEL_MODEL_ASSET)
                && hasAsset(assets, OpenWakeWordAssets.EMBEDDING_MODEL_ASSET)
                && hasAsset(assets, OpenWakeWordAssets.CLASSIFIER_MODEL_ASSET);
    }

    static OpenWakeWordOrtBackend loadOrNull(Context context) {
        if (!assetsPresent(context)) {
            return null;
        }
        AssetManager assets = context.getAssets();
        OrtSession mel = null;
        OrtSession embed = null;
        OrtSession classify = null;
        try {
            byte[] melBytes = readAsset(assets, OpenWakeWordAssets.MEL_MODEL_ASSET);
            byte[] embedBytes = readAsset(assets, OpenWakeWordAssets.EMBEDDING_MODEL_ASSET);
            byte[] clsBytes = readAsset(assets, OpenWakeWordAssets.CLASSIFIER_MODEL_ASSET);
            String actualSha = StandaloneSileroVad.sha256Hex(clsBytes).toLowerCase(Locale.US);
            if (!OpenWakeWordAssets.CLASSIFIER_SHA256.equals(actualSha)) {
                return null;
            }
            OrtEnvironment env = OrtEnvironment.getEnvironment();
            OrtSession.SessionOptions opts = new OrtSession.SessionOptions();
            try {
                opts.setIntraOpNumThreads(1);
                opts.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.BASIC_OPT);
                mel = env.createSession(melBytes, opts);
                embed = env.createSession(embedBytes, opts);
                classify = env.createSession(clsBytes, opts);
            } finally {
                opts.close();
            }
            return new OpenWakeWordOrtBackend(env, mel, embed, classify);
        } catch (LinkageError | IOException | OrtException | RuntimeException ignored) {
            closeQuietly(classify);
            closeQuietly(embed);
            closeQuietly(mel);
            return null;
        }
    }

    @Override
    public float[] computeMelFrames(float[] pcm1760) {
        return runFloatTensor(melSession, melInputName, pcm1760, MEL_SHAPE);
    }

    @Override
    public float[] computeEmbedding(float[] mel76x32) {
        return runFloatTensor(embedSession, embedInputName, mel76x32, EMBED_SHAPE);
    }

    @Override
    public float classify(float[] embed16x96) {
        float[] out = runFloatTensor(classifySession, classifyInputName, embed16x96, CLASSIFY_SHAPE);
        return (out == null || out.length == 0) ? 0.0f : out[0];
    }

    private float[] runFloatTensor(OrtSession session, String inputName, float[] input, long[] shape) {
        try (OnnxTensor tensor = OnnxTensor.createTensor(env, FloatBuffer.wrap(input), shape);
             OrtSession.Result result = session.run(Collections.singletonMap(inputName, tensor))) {
            OnnxValue value = result.get(0);
            if (value instanceof OnnxTensor) {
                FloatBuffer buf = ((OnnxTensor) value).getFloatBuffer();
                if (buf != null) {
                    float[] out = new float[buf.remaining()];
                    buf.get(out);
                    return out;
                }
            }
            return flattenFloats(value.getValue());
        } catch (OrtException | RuntimeException ignored) {
            return new float[0];
        }
    }

    private static float[] flattenFloats(Object raw) {
        if (raw instanceof float[]) {
            return (float[]) raw;
        }
        if (raw instanceof float[][]) {
            float[][] m = (float[][]) raw;
            int total = 0;
            for (int i = 0; i < m.length; i++) {
                total += m[i].length;
            }
            float[] out = new float[total];
            int pos = 0;
            for (int i = 0; i < m.length; i++) {
                System.arraycopy(m[i], 0, out, pos, m[i].length);
                pos += m[i].length;
            }
            return out;
        }
        if (raw instanceof float[][][]) {
            float[][][] t = (float[][][]) raw;
            int total = 0;
            for (int i = 0; i < t.length; i++) {
                for (int j = 0; j < t[i].length; j++) {
                    total += t[i][j].length;
                }
            }
            float[] out = new float[total];
            int pos = 0;
            for (int i = 0; i < t.length; i++) {
                for (int j = 0; j < t[i].length; j++) {
                    System.arraycopy(t[i][j], 0, out, pos, t[i][j].length);
                    pos += t[i][j].length;
                }
            }
            return out;
        }
        if (raw instanceof float[][][][]) {
            float[][][][] q = (float[][][][]) raw;
            int total = 0;
            for (int i = 0; i < q.length; i++) {
                for (int j = 0; j < q[i].length; j++) {
                    for (int k = 0; k < q[i][j].length; k++) {
                        total += q[i][j][k].length;
                    }
                }
            }
            float[] out = new float[total];
            int pos = 0;
            for (int i = 0; i < q.length; i++) {
                for (int j = 0; j < q[i].length; j++) {
                    for (int k = 0; k < q[i][j].length; k++) {
                        System.arraycopy(q[i][j][k], 0, out, pos, q[i][j][k].length);
                        pos += q[i][j][k].length;
                    }
                }
            }
            return out;
        }
        return new float[0];
    }

    @Override
    public void close() {
        closeQuietly(classifySession);
        closeQuietly(embedSession);
        closeQuietly(melSession);
    }

    private static boolean hasAsset(AssetManager assets, String path) {
        try (InputStream stream = assets.open(path)) {
            return stream != null;
        } catch (IOException ignored) {
            return false;
        }
    }

    private static byte[] readAsset(AssetManager assets, String path) throws IOException {
        try (InputStream in = assets.open(path);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int read;
            while ((read = in.read(buf)) >= 0) {
                if (read > 0) {
                    out.write(buf, 0, read);
                }
            }
            return out.toByteArray();
        }
    }

    private static void closeQuietly(OrtSession session) {
        if (session == null) {
            return;
        }
        try {
            session.close();
        } catch (OrtException | RuntimeException ignored) {
        }
    }
}
`;

const OPEN_WAKE_WORD_KWS_BACKEND = `package __PACKAGE__;

import android.content.Context;
import java.util.Collections;
import java.util.List;

/**
 * Plug-in DedicatedKwsBackend powered by openWakeWord (ONNX Runtime Android).
 * Only serves the default fixed wake phrase; arbitrary custom phrases or missing
 * runtime/assets automatically return empty so HybridWakeWordDetector falls back
 * to CUSTOM_PHRASE_VAD_GATED_ASR without throwing.
 */
public final class OpenWakeWordKwsBackend implements DedicatedKwsBackend {
    private static final String SUPPORTED_PHRASE =
            PersianWakePhraseMatcher.normalize(WakeWordConfig.DEFAULT_PHRASE);

    private final OpenWakeWordPipeline pipeline;
    private volatile boolean released = false;

    private OpenWakeWordKwsBackend(OpenWakeWordPipeline pipeline) {
        this.pipeline = pipeline;
    }

    public static boolean canServe(Context context, WakeWordConfig config) {
        if (context == null || config == null || !config.enabled()) {
            return false;
        }
        if (config.preferredMode() == WakeWordMode.CUSTOM_PHRASE_VAD_GATED_ASR) {
            return false;
        }
        String normalized = PersianWakePhraseMatcher.normalize(config.phrase());
        if (!SUPPORTED_PHRASE.equals(normalized)) {
            return false;
        }
        try {
            return OpenWakeWordOrtBackend.assetsPresent(context);
        } catch (LinkageError | RuntimeException ignored) {
            return false;
        }
    }

    public static List<DedicatedKwsBackend> buildBackends(Context context, WakeWordConfig config) {
        if (!canServe(context, config)) {
            return Collections.emptyList();
        }
        try {
            OpenWakeWordOrtBackend ortBackend = OpenWakeWordOrtBackend.loadOrNull(context);
            if (ortBackend == null) {
                return Collections.emptyList();
            }
            return Collections.<DedicatedKwsBackend>singletonList(
                    new OpenWakeWordKwsBackend(new OpenWakeWordPipeline(ortBackend))
            );
        } catch (LinkageError | RuntimeException ignored) {
            return Collections.emptyList();
        }
    }

    @Override
    public String backendId() {
        return OpenWakeWordAssets.BACKEND_ID;
    }

    @Override
    public boolean matchesPhrase(String normalizedPhrase) {
        return !released && pipeline != null && SUPPORTED_PHRASE.equals(normalizedPhrase);
    }

    @Override
    public float processFrame(AudioFrame frame) {
        if (released || pipeline == null) {
            return 0.0f;
        }
        try {
            return pipeline.processFrame(frame);
        } catch (LinkageError | RuntimeException ignored) {
            return 0.0f;
        }
    }

    @Override
    public void reset() {
        if (!released && pipeline != null) {
            pipeline.reset();
        }
    }

    @Override
    public void release() {
        if (released) {
            return;
        }
        released = true;
        if (pipeline != null) {
            pipeline.close();
        }
    }
}
`;

const OPEN_WAKE_WORD_KWS_TEST = `package __PACKAGE__;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class OpenWakeWordKwsTest {
    private static final class FakeFeatureBackend implements OpenWakeWordPipeline.FeatureBackend {
        int melCalls = 0;
        int embedCalls = 0;
        int classifyCalls = 0;
        int closeCalls = 0;
        float[] lastMelInput = new float[0];
        float[] lastEmbedInput = new float[0];
        float[] lastClassifyInput = new float[0];
        float nextScore = 0.87f;

        @Override
        public float[] computeMelFrames(float[] pcm1760) {
            melCalls++;
            lastMelInput = pcm1760.clone();
            float[] out = new float[5 * OpenWakeWordAssets.MEL_BINS];
            for (int i = 0; i < out.length; i++) {
                out[i] = 10.0f; // transforms to (10 / 10) + 2 = 3.0f
            }
            return out;
        }

        @Override
        public float[] computeEmbedding(float[] mel76x32) {
            embedCalls++;
            lastEmbedInput = mel76x32.clone();
            float[] out = new float[OpenWakeWordAssets.EMBEDDING_DIM];
            for (int i = 0; i < out.length; i++) {
                out[i] = 0.5f;
            }
            return out;
        }

        @Override
        public float classify(float[] embed16x96) {
            classifyCalls++;
            lastClassifyInput = embed16x96.clone();
            return nextScore;
        }

        @Override
        public void close() {
            closeCalls++;
        }
    }

    private static AudioFrame makeFrame(long seq, float value) {
        AudioFrame f = new AudioFrame(512);
        f.sequenceNumber = seq;
        f.timestampNs = (seq + 1L) * 32_000_000L;
        f.sampleRateHz = 16000;
        f.sampleCount = 512;
        for (int i = 0; i < 512; i++) {
            f.pcmFloat[i] = value;
        }
        return f;
    }

    @Test
    public void scalesPcmToInt16RangeAndUses1760SampleLookbackWindow() {
        FakeFeatureBackend fake = new FakeFeatureBackend();
        OpenWakeWordPipeline pipeline = new OpenWakeWordPipeline(fake);

        assertEquals(0.0f, pipeline.processFrame(makeFrame(0L, 0.5f)), 0.0001f);
        assertEquals(0.0f, pipeline.processFrame(makeFrame(1L, 0.5f)), 0.0001f);
        assertEquals(0, fake.melCalls);

        // Third 512-sample frame reaches 1536 >= 1280 and triggers the first step.
        pipeline.processFrame(makeFrame(2L, 0.5f));
        assertEquals(1, fake.melCalls);
        assertEquals(OpenWakeWordAssets.MEL_INPUT_SAMPLES, fake.lastMelInput.length);
        // Lookback region starts zeroed, new step region is scaled by 32767.
        assertEquals(0.0f, fake.lastMelInput[0], 0.001f);
        assertEquals(0.5f * 32767.0f, fake.lastMelInput[OpenWakeWordAssets.LOOKBACK_SAMPLES], 0.5f);
    }

    @Test
    public void warmsMelAndEmbeddingRingsThenEmitsScoreAndResets() {
        FakeFeatureBackend fake = new FakeFeatureBackend();
        OpenWakeWordPipeline pipeline = new OpenWakeWordPipeline(fake);

        float maxScore = 0.0f;
        for (long seq = 0L; seq < 90L; seq++) {
            float score = pipeline.processFrame(makeFrame(seq, 0.1f));
            if (score > maxScore) {
                maxScore = score;
            }
        }
        assertTrue(fake.melCalls >= 30);
        assertTrue(fake.embedCalls >= 16);
        assertTrue(fake.classifyCalls >= 1);
        assertEquals(3.0f, fake.lastEmbedInput[0], 0.001f);
        assertEquals(0.5f, fake.lastClassifyInput[0], 0.001f);
        assertEquals(0.87f, maxScore, 0.001f);

        int prevClassify = fake.classifyCalls;
        pipeline.reset();
        pipeline.processFrame(makeFrame(91L, 0.1f));
        assertEquals(prevClassify, fake.classifyCalls);

        pipeline.close();
        assertEquals(1, fake.closeCalls);
    }
}
`;

const OPEN_WAKE_WORD_SOURCES = [
    ["OpenWakeWordAssets.java", OPEN_WAKE_WORD_ASSETS],
    ["OpenWakeWordPipeline.java", OPEN_WAKE_WORD_PIPELINE],
    ["OpenWakeWordOrtBackend.java", OPEN_WAKE_WORD_ORT_BACKEND],
    ["OpenWakeWordKwsBackend.java", OPEN_WAKE_WORD_KWS_BACKEND],
];

export async function prepareOpenWakeWordKws(sourceDirectory, packageName) {
    await mkdir(sourceDirectory, { recursive: true });
    for (const [fileName, template] of OPEN_WAKE_WORD_SOURCES) {
        await writeFile(path.join(sourceDirectory, fileName), withPackage(packageName, template));
    }
}

export async function prepareOpenWakeWordKwsUnitTests(testDirectory, packageName) {
    await mkdir(testDirectory, { recursive: true });
    await writeFile(
        path.join(testDirectory, "OpenWakeWordKwsTest.java"),
        withPackage(packageName, OPEN_WAKE_WORD_KWS_TEST),
    );
}

