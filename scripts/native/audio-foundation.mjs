import { writeFile } from "node:fs/promises";
import path from "node:path";

// Milestone 1: Android native audio foundation.
// Generates the single AudioRecord owner, the shared AudioFrameSource contract,
// pure-Java format conversion, framing, pre-roll buffering, and a legacy PCM16 adapter.
// Pure-Java logic is covered by AudioFoundationTest.java, generated into the unit-test source set.

const AUDIO_FOUNDATION_FILES = [
  "AudioFrame.java",
  "AudioFrameSource.java",
  "AudioFoundationTelemetry.java",
  "PcmFormatConverter.java",
  "LinearMonoResampler.java",
  "AudioFramer.java",
  "AudioFramePipeline.java",
  "PreRollRingBuffer.java",
  "LegacyPcm16SinkAdapter.java",
  "RecordedAudioSource.java",
  "AudioRecordOwner.java",
];

const AUDIO_FRAME = String.raw`final class AudioFrame {
    enum SourceKind { LIVE_MIC, REPLAY_RECORDING }

    long sequenceNumber;
    long timestampNs;
    int sampleRateHz;
    int sampleCount;
    long droppedFramesBefore;
    long cumulativeDroppedFrames;
    boolean discontinuity;
    SourceKind sourceKind = SourceKind.LIVE_MIC;
    final short[] pcm16;

    AudioFrame(int capacitySamples) {
        pcm16 = new short[capacitySamples];
    }

    void copyFrom(AudioFrame other) {
        if (other.sampleCount > pcm16.length) {
            throw new IllegalArgumentException("frame capacity too small: " + other.sampleCount);
        }
        sequenceNumber = other.sequenceNumber;
        timestampNs = other.timestampNs;
        sampleRateHz = other.sampleRateHz;
        sampleCount = other.sampleCount;
        droppedFramesBefore = other.droppedFramesBefore;
        cumulativeDroppedFrames = other.cumulativeDroppedFrames;
        discontinuity = other.discontinuity;
        sourceKind = other.sourceKind;
        System.arraycopy(other.pcm16, 0, pcm16, 0, other.sampleCount);
    }
}
`;

const AUDIO_FRAME_SOURCE = String.raw`interface AudioFrameSource {
    /** Fills target with the next frame. Returns false when the source has ended or failed. */
    boolean nextFrame(AudioFrame target);

    void close();
}
`;

const AUDIO_FOUNDATION_TELEMETRY = String.raw`final class AudioFoundationTelemetry {
    private long readErrors;
    private long framesDelivered;
    private long droppedFrames;

    synchronized void recordReadError() { readErrors++; }

    synchronized void recordFrameDelivered() { framesDelivered++; }

    synchronized void recordDroppedFrames(long count) { droppedFrames += count; }

    synchronized String snapshot() {
        return "readErrors=" + readErrors + " framesDelivered=" + framesDelivered
            + " droppedFrames=" + droppedFrames;
    }
}
`;

const PCM_FORMAT_CONVERTER = String.raw`final class PcmFormatConverter {
    private static final float SCALE = 1.0f / 32768.0f;

    private PcmFormatConverter() {}

    static void pcm16ToFloat(short[] input, int offset, int length, float[] output) {
        for (int i = 0; i < length; i++) {
            output[i] = input[offset + i] * SCALE;
        }
    }

    static short floatToPcm16(float value) {
        if (Float.isNaN(value)) return 0;
        float clamped = Math.max(-1.0f, Math.min(1.0f, value));
        return (short) Math.round(clamped * 32767.0f);
    }
}
`;

const LINEAR_MONO_RESAMPLER = String.raw`final class LinearMonoResampler {
    private final double step;
    private float previous;
    private double position;

    LinearMonoResampler(int inputRateHz, int outputRateHz) {
        if (inputRateHz <= 0 || outputRateHz <= 0) {
            throw new IllegalArgumentException("sample rates must be positive");
        }
        this.step = (double) inputRateHz / outputRateHz;
    }

    int maxOutputFor(int inputLength) {
        return (int) Math.ceil((inputLength + 1) / step) + 1;
    }

    /** Stateful: the last input sample and fractional phase carry into the next call. */
    int process(float[] input, int length, float[] output) {
        int written = 0;
        while (position + 1.0 < length) {
            int index = (int) Math.floor(position);
            double fraction = position - index;
            float a = index < 0 ? previous : input[index];
            float b = input[index + 1];
            output[written++] = (float) (a + (b - a) * fraction);
            position += step;
        }
        position -= length;
        if (length > 0) previous = input[length - 1];
        return written;
    }

    void reset() {
        previous = 0.0f;
        position = 0.0;
    }
}
`;

const AUDIO_FRAMER = String.raw`final class AudioFramer {
    private static final long NANOS_PER_SECOND = 1000000000L;

    private final int sampleRateHz;
    private final int frameSamples;
    private final short[] pending;
    private int pendingCount;
    private long nextSequence;
    private long samplesEmitted;
    private long baseTimestampNs;
    private boolean baseSet;
    private long pendingDropped;
    private long cumulativeDropped;

    AudioFramer(int sampleRateHz, int frameSamples) {
        this.sampleRateHz = sampleRateHz;
        this.frameSamples = frameSamples;
        this.pending = new short[frameSamples];
    }

    void recordDroppedFrames(long count) {
        pendingDropped += count;
    }

    void push(short[] input, int offset, int length, long timestampNs, java.util.List<AudioFrame> out) {
        if (!baseSet) {
            baseTimestampNs = timestampNs;
            baseSet = true;
        }
        int read = 0;
        while (read < length) {
            int take = Math.min(frameSamples - pendingCount, length - read);
            System.arraycopy(input, offset + read, pending, pendingCount, take);
            pendingCount += take;
            read += take;
            if (pendingCount == frameSamples) {
                out.add(emit());
                pendingCount = 0;
            }
        }
    }

    private AudioFrame emit() {
        AudioFrame frame = new AudioFrame(frameSamples);
        frame.sequenceNumber = nextSequence++;
        frame.timestampNs = baseTimestampNs
            + (samplesEmitted / sampleRateHz) * NANOS_PER_SECOND
            + (samplesEmitted % sampleRateHz) * NANOS_PER_SECOND / sampleRateHz;
        frame.sampleRateHz = sampleRateHz;
        frame.sampleCount = frameSamples;
        frame.droppedFramesBefore = pendingDropped;
        pendingDropped = 0;
        cumulativeDropped += frame.droppedFramesBefore;
        frame.cumulativeDroppedFrames = cumulativeDropped;
        frame.discontinuity = frame.droppedFramesBefore > 0;
        System.arraycopy(pending, 0, frame.pcm16, 0, frameSamples);
        samplesEmitted += frameSamples;
        return frame;
    }
}
`;

const AUDIO_FRAME_PIPELINE = String.raw`final class AudioFramePipeline {
    static final int OUTPUT_SAMPLE_RATE_HZ = 16000;
    static final int FRAME_SAMPLES = 512;

    private final int inputRate;
    private final int channels;
    private final LinearMonoResampler resampler;
    private final AudioFramer framer;
    private final AudioFrame.SourceKind sourceKind;
    private final java.util.ArrayDeque<AudioFrame> ready = new java.util.ArrayDeque<>();
    private final java.util.List<AudioFrame> staging = new java.util.ArrayList<>();
    private short[] monoBuffer = new short[0];
    private float[] floatBuffer = new float[0];
    private float[] resampledBuffer = new float[0];
    private short[] outputBuffer = new short[0];

    AudioFramePipeline(int inputRate, int channels, AudioFrame.SourceKind sourceKind) {
        if (channels <= 0) throw new IllegalArgumentException("channels must be positive");
        this.inputRate = inputRate;
        this.channels = channels;
        this.sourceKind = sourceKind;
        this.framer = new AudioFramer(OUTPUT_SAMPLE_RATE_HZ, FRAME_SAMPLES);
        if (inputRate == OUTPUT_SAMPLE_RATE_HZ) {
            this.resampler = null;
        } else {
            this.resampler = new LinearMonoResampler(inputRate, OUTPUT_SAMPLE_RATE_HZ);
        }
    }

    int inputRate() {
        return inputRate;
    }

    /** Single consumer only. Downmixes interleaved PCM16 to mono, resamples to 16 kHz, then frames. */
    void accept(short[] raw, int rawLength, long timestampNs) {
        int frames = rawLength / channels;
        if (monoBuffer.length < frames) monoBuffer = new short[frames];
        for (int f = 0; f < frames; f++) {
            int sum = 0;
            for (int c = 0; c < channels; c++) sum += raw[f * channels + c];
            monoBuffer[f] = (short) (sum / channels);
        }
        if (resampler == null) {
            framer.push(monoBuffer, 0, frames, timestampNs, staging);
        } else {
            if (floatBuffer.length < frames) floatBuffer = new float[frames];
            PcmFormatConverter.pcm16ToFloat(monoBuffer, 0, frames, floatBuffer);
            int capacity = resampler.maxOutputFor(frames);
            if (resampledBuffer.length < capacity) resampledBuffer = new float[capacity];
            int produced = resampler.process(floatBuffer, frames, resampledBuffer);
            if (outputBuffer.length < produced) outputBuffer = new short[produced];
            for (int i = 0; i < produced; i++) {
                outputBuffer[i] = PcmFormatConverter.floatToPcm16(resampledBuffer[i]);
            }
            framer.push(outputBuffer, 0, produced, timestampNs, staging);
        }
        ready.addAll(staging);
        staging.clear();
    }

    boolean poll(AudioFrame target) {
        AudioFrame next = ready.poll();
        if (next == null) return false;
        target.copyFrom(next);
        target.sourceKind = sourceKind;
        return true;
    }
}
`;

const PRE_ROLL_RING_BUFFER = String.raw`final class PreRollRingBuffer {
    static final int DEFAULT_FRAMES = 12;
    static final int DEFAULT_FRAME_SAMPLES = 512;

    private final AudioFrame[] slots;
    private final int frameSamples;
    private int head;
    private int size;
    private long overflowCount;
    private long gapCount;

    public PreRollRingBuffer(int frames, int frameSamples) {
        if (frames <= 0 || frameSamples <= 0) {
            throw new IllegalArgumentException("frames and frameSamples must be positive");
        }
        this.slots = new AudioFrame[frames];
        for (int i = 0; i < frames; i++) slots[i] = new AudioFrame(frameSamples);
        this.frameSamples = frameSamples;
    }

    static PreRollRingBuffer createDefault() {
        return new PreRollRingBuffer(DEFAULT_FRAMES, DEFAULT_FRAME_SAMPLES);
    }

    synchronized void add(AudioFrame frame) {
        if (size == slots.length) {
            overflowCount++;
        } else {
            size++;
        }
        slots[head].copyFrom(frame);
        head = (head + 1) % slots.length;
    }

    /** Returns copies of frames newer than afterSequence, oldest first. Counts gaps in the sequence. */
    synchronized java.util.List<AudioFrame> drainFromAfterSequence(long afterSequence) {
        java.util.List<AudioFrame> out = new java.util.ArrayList<>();
        int oldest = (head - size + slots.length) % slots.length;
        long expectedNext = afterSequence + 1;
        for (int i = 0; i < size; i++) {
            AudioFrame slot = slots[(oldest + i) % slots.length];
            if (slot.sequenceNumber <= afterSequence) continue;
            if (slot.sequenceNumber != expectedNext) gapCount++;
            AudioFrame copy = new AudioFrame(frameSamples);
            copy.copyFrom(slot);
            out.add(copy);
            expectedNext = slot.sequenceNumber + 1;
        }
        return out;
    }

    synchronized long overflowCount() { return overflowCount; }

    synchronized long gapCount() { return gapCount; }

    synchronized int size() { return size; }
}
`;

const LEGACY_PCM16_SINK_ADAPTER = String.raw`final class LegacyPcm16SinkAdapter {
    interface Pcm16Sink {
        void onPcm16(short[] samples, int length);
    }

    private final Pcm16Sink sink;

    LegacyPcm16SinkAdapter(Pcm16Sink sink) {
        this.sink = sink;
    }

    /** Hands the frame buffer to the legacy sink. The buffer is reused by the caller after return. */
    void onFrame(AudioFrame frame) {
        sink.onPcm16(frame.pcm16, frame.sampleCount);
    }

    void drain(AudioFrameSource source, AudioFrame scratch) {
        while (source.nextFrame(scratch)) {
            onFrame(scratch);
        }
    }
}
`;

const RECORDED_AUDIO_SOURCE = String.raw`final class RecordedAudioSource implements AudioFrameSource {
    private static final int CHUNK_FRAMES = 512;

    private final short[] pcm;
    private final int sampleRateHz;
    private final int channels;
    private final AudioFramePipeline pipeline;
    private final short[] chunk;
    private int cursor;

    RecordedAudioSource(short[] pcm, int sampleRateHz, int channels) {
        if (channels <= 0 || sampleRateHz <= 0) throw new IllegalArgumentException("invalid format");
        this.pcm = pcm;
        this.sampleRateHz = sampleRateHz;
        this.channels = channels;
        this.pipeline = new AudioFramePipeline(sampleRateHz, channels, AudioFrame.SourceKind.REPLAY_RECORDING);
        this.chunk = new short[CHUNK_FRAMES * channels];
    }

    /** Replay uses a synthetic clock derived from the sample cursor, so results are deterministic. */
    @Override
    public boolean nextFrame(AudioFrame target) {
        while (!pipeline.poll(target)) {
            int remaining = pcm.length - cursor;
            if (remaining < channels) return false;
            int n = Math.min(chunk.length, remaining);
            n -= n % channels;
            System.arraycopy(pcm, cursor, chunk, 0, n);
            cursor += n;
            long syntheticNs = (long) (cursor / channels) * 1000000000L / sampleRateHz;
            pipeline.accept(chunk, n, syntheticNs);
        }
        return true;
    }

    @Override
    public void close() {
    }
}
`;

const AUDIO_RECORD_OWNER = String.raw`import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.SystemClock;
import java.util.concurrent.atomic.AtomicBoolean;

final class AudioRecordOwner implements AudioFrameSource {
    static final int SAMPLE_RATE = 16000;
    static final int[] CANDIDATE_RATES_HZ = {16000, 48000, 44100, 32000, 22050, 8000};
    static volatile int lastAudioSource = -1;

    private final AudioRecord record;
    private final AudioFramePipeline pipeline;
    private final short[] readBuffer;
    private final AudioFoundationTelemetry telemetry;
    private volatile boolean closed;

    private AudioRecordOwner(AudioRecord record, int inputRate, int bufferSamples) {
        this.record = record;
        this.pipeline = new AudioFramePipeline(inputRate, 1, AudioFrame.SourceKind.LIVE_MIC);
        this.readBuffer = new short[bufferSamples];
        this.telemetry = new AudioFoundationTelemetry();
    }

    static boolean hasRecordAudioPermission(Context context) {
        if (context == null) return false;
        return context.checkSelfPermission(Manifest.permission.RECORD_AUDIO)
            == PackageManager.PERMISSION_GRANTED;
    }

    /** Opens the live microphone. Returns null when permission is missing or no candidate starts. */
    static AudioRecordOwner open(Context context, int bufferBytes) {
        if (!hasRecordAudioPermission(context)) return null;
        int[] sources = {MediaRecorder.AudioSource.VOICE_RECOGNITION,
                         MediaRecorder.AudioSource.MIC};
        for (int rate : CANDIDATE_RATES_HZ) {
            for (int source : sources) {
                AudioRecord record = buildAndStart(source, rate, bufferBytes);
                if (record != null) {
                    lastAudioSource = source;
                    return new AudioRecordOwner(record, rate, Math.max(1, bufferBytes / 2));
                }
            }
        }
        return null;
    }

    /** Legacy factory kept for the always-on service: 16 kHz mono, same source order as before. */
    static AudioRecord createRecord(int bufferBytes, AudioManager manager,
                                                  AtomicBoolean stopRequested) {
        boolean raw = false;
        if (Build.VERSION.SDK_INT >= 24 && manager != null) {
            try {
                raw = Boolean.parseBoolean(manager.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED));
            } catch (RuntimeException ignored) {}
        }
        int[] sources = {MediaRecorder.AudioSource.UNPROCESSED, MediaRecorder.AudioSource.VOICE_RECOGNITION,
                         MediaRecorder.AudioSource.MIC};
        for (int i = raw ? 0 : 1; i < sources.length && !stopRequested.get(); i++) {
            AudioRecord record = buildAndStart(sources[i], SAMPLE_RATE, bufferBytes);
            if (record != null) {
                lastAudioSource = sources[i];
                return record;
            }
        }
        return null;
    }

    private static AudioRecord buildAndStart(int source, int sampleRate, int bufferBytes) {
        AudioRecord record = null;
        try {
            record = new AudioRecord(source, sampleRate,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT, bufferBytes);
            if (record.getState() == AudioRecord.STATE_INITIALIZED) {
                record.startRecording();
                if (record.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING) {
                    return record;
                }
            }
        } catch (SecurityException ignored) {
        } catch (RuntimeException ignored) {}
        closeQuietly(record);
        return null;
    }

    private static void closeQuietly(AudioRecord record) {
        if (record == null) return;
        try {
            if (record.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING) record.stop();
        } catch (RuntimeException ignored) {}
        try {
            record.release();
        } catch (RuntimeException ignored) {}
    }

    @Override
    public boolean nextFrame(AudioFrame target) {
        while (!closed) {
            if (pipeline.poll(target)) {
                if (target.droppedFramesBefore > 0) telemetry.recordDroppedFrames(target.droppedFramesBefore);
                telemetry.recordFrameDelivered();
                return true;
            }
            int read = record.read(readBuffer, 0, readBuffer.length, AudioRecord.READ_BLOCKING);
            if (read <= 0) {
                telemetry.recordReadError();
                return false;
            }
            pipeline.accept(readBuffer, read, SystemClock.elapsedRealtimeNanos());
        }
        return false;
    }

    String telemetrySnapshot() {
        return telemetry.snapshot();
    }

    @Override
    public void close() {
        closed = true;
        closeQuietly(record);
    }
}
`;

const AUDIO_FOUNDATION_TEST = String.raw`import org.junit.Test;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

public class AudioFoundationTest {
    @Test
    public void floatToPcm16ClampsAndTreatsNaNAsSilence() {
        assertEquals(32767, PcmFormatConverter.floatToPcm16(2.0f));
        assertEquals(-32767, PcmFormatConverter.floatToPcm16(-2.0f));
        assertEquals(0, PcmFormatConverter.floatToPcm16(Float.NaN));
    }

    @Test
    public void pcm16ToFloatScalesIntoUnitRange() {
        short[] in = {Short.MIN_VALUE, 0, 16384};
        float[] out = new float[3];
        PcmFormatConverter.pcm16ToFloat(in, 0, 3, out);
        assertEquals(-1.0f, out[0], 1e-6f);
        assertEquals(0.0f, out[1], 0.0f);
        assertEquals(0.5f, out[2], 1e-6f);
    }

    @Test
    public void resamplerProducesOneThirdOfInputAt48kTo16k() {
        LinearMonoResampler resampler = new LinearMonoResampler(48000, 16000);
        float[] input = new float[300];
        Arrays.fill(input, 0.5f);
        float[] first = new float[resampler.maxOutputFor(300)];
        float[] second = new float[resampler.maxOutputFor(300)];
        int n1 = resampler.process(input, 300, first);
        int n2 = resampler.process(input, 300, second);
        assertEquals(100, n1);
        assertEquals(100, n2);
        for (int i = 0; i < n1; i++) assertEquals(0.5f, first[i], 1e-6f);
        for (int i = 0; i < n2; i++) assertEquals(0.5f, second[i], 1e-6f);
    }

    @Test
    public void framerEmitsContiguousSequencesAndMonotonicTimestamps() {
        AudioFramer framer = new AudioFramer(16000, 4);
        List<AudioFrame> out = new ArrayList<>();
        short[] in = new short[10];
        for (int i = 0; i < in.length; i++) in[i] = (short) i;
        framer.push(in, 0, in.length, 1000L, out);
        assertEquals(2, out.size());
        assertEquals(0L, out.get(0).sequenceNumber);
        assertEquals(1L, out.get(1).sequenceNumber);
        assertEquals(1000L, out.get(0).timestampNs);
        assertEquals(1000L + 250000L, out.get(1).timestampNs);
    }

    @Test
    public void pipelineResamplesTo16kFrames() {
        AudioFramePipeline pipeline = new AudioFramePipeline(48000, 1, AudioFrame.SourceKind.REPLAY_RECORDING);
        short[] in = new short[1536];
        pipeline.accept(in, in.length, 0L);
        AudioFrame frame = new AudioFrame(AudioFramePipeline.FRAME_SAMPLES);
        assertTrue(pipeline.poll(frame));
        assertEquals(16000, frame.sampleRateHz);
        assertEquals(512, frame.sampleCount);
        assertEquals(AudioFrame.SourceKind.REPLAY_RECORDING, frame.sourceKind);
    }

    @Test
    public void preRollRingKeepsNewestFramesAndCountsOverflowAndGaps() {
        PreRollRingBuffer ring = new PreRollRingBuffer(3, 4);
        for (long s = 0; s < 5; s++) {
            AudioFrame frame = new AudioFrame(4);
            frame.sequenceNumber = s;
            frame.sampleCount = 4;
            ring.add(frame);
        }
        List<AudioFrame> drained = ring.drainFromAfterSequence(-1L);
        assertEquals(3, drained.size());
        assertEquals(2L, drained.get(0).sequenceNumber);
        assertEquals(4L, drained.get(2).sequenceNumber);
        assertEquals(2L, ring.overflowCount());
        assertEquals(1L, ring.gapCount());
    }
}
`;

function withPackage(packageName, body) {
  return `package ${packageName};\n\n${body}`;
}

export async function prepareAudioFoundation(sourceDirectory, packageName) {
  const files = {
    "AudioFrame.java": AUDIO_FRAME,
    "AudioFrameSource.java": AUDIO_FRAME_SOURCE,
    "AudioFoundationTelemetry.java": AUDIO_FOUNDATION_TELEMETRY,
    "PcmFormatConverter.java": PCM_FORMAT_CONVERTER,
    "LinearMonoResampler.java": LINEAR_MONO_RESAMPLER,
    "AudioFramer.java": AUDIO_FRAMER,
    "AudioFramePipeline.java": AUDIO_FRAME_PIPELINE,
    "PreRollRingBuffer.java": PRE_ROLL_RING_BUFFER,
    "LegacyPcm16SinkAdapter.java": LEGACY_PCM16_SINK_ADAPTER,
    "RecordedAudioSource.java": RECORDED_AUDIO_SOURCE,
    "AudioRecordOwner.java": AUDIO_RECORD_OWNER,
  };

  for (const name of AUDIO_FOUNDATION_FILES) {
    await writeFile(path.join(sourceDirectory, name), withPackage(packageName, files[name]));
  }
}

// JUnit tests for the pure-Java logic. Written to the unit-test source set, not the app source set.
export async function prepareAudioFoundationUnitTests(testDirectory, packageName) {
  await writeFile(
    path.join(testDirectory, "AudioFoundationTest.java"),
    withPackage(packageName, AUDIO_FOUNDATION_TEST),
  );
}
