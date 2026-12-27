import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

// Android native audio foundation (Milestone 1.5).
// One live microphone owner (AudioRecordOwner) feeds a float32 pipeline:
// PCM16 -> mono float -> 16 kHz float -> 512-sample frames -> pre-roll ring.
// The always-on service reads through AudioRecordOwner.readPcm16, which converts to PCM16 only at the legacy boundary.
// Pure-Java logic is covered by AudioFoundationTest.java in the unit-test source set.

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
    /** Mono samples normalized to [-1.0f, 1.0f]. Capacity is fixed at construction. */
    final float[] pcmFloat;

    AudioFrame(int capacitySamples) {
        pcmFloat = new float[capacitySamples];
    }

    void copyFrom(AudioFrame other) {
        if (other.sampleCount > pcmFloat.length) {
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
        System.arraycopy(other.pcmFloat, 0, pcmFloat, 0, other.sampleCount);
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
    private static final float PCM16_SCALE = 1.0f / 32768.0f;

    private PcmFormatConverter() {}

    /** Downmixes interleaved PCM16 to mono float in one pass. No intermediate buffer. */
    static void downmixPcm16(short[] raw, int rawOffset, int frames, int channels, float[] out) {
        if (channels == 1) {
            for (int i = 0; i < frames; i++) {
                out[i] = raw[rawOffset + i] * PCM16_SCALE;
            }
            return;
        }
        float inverse = 1.0f / channels;
        for (int f = 0; f < frames; f++) {
            float sum = 0.0f;
            int base = rawOffset + f * channels;
            for (int c = 0; c < channels; c++) {
                sum += raw[base + c];
            }
            out[f] = sum * PCM16_SCALE * inverse;
        }
    }

    /** Downmixes interleaved float samples to mono float. */
    static void downmixFloat(float[] raw, int rawOffset, int frames, int channels, float[] out) {
        if (channels == 1) {
            System.arraycopy(raw, rawOffset, out, 0, frames);
            return;
        }
        float inverse = 1.0f / channels;
        for (int f = 0; f < frames; f++) {
            float sum = 0.0f;
            int base = rawOffset + f * channels;
            for (int c = 0; c < channels; c++) {
                sum += raw[base + c];
            }
            out[f] = sum * inverse;
        }
    }

    /** Only used at the legacy PCM16 boundary. Clamps to the 16-bit range and maps NaN to silence. */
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

    /** Stateful across calls: the last input value and the fractional phase carry over. */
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

    /**
     * Emits the held-back tail at EOF. process() only emits samples that have a right-hand neighbour,
     * so the final input sample is held until here and output with its last value. Returns the count written.
     */
    int flush(float[] output, int offset) {
        int written = 0;
        while (position < 0.0) {
            output[offset + written++] = previous;
            position += step;
        }
        return written;
    }

    void reset() {
        previous = 0.0f;
        position = 0.0;
    }
}
`;

const AUDIO_FRAMER = String.raw`final class AudioFramer {
    interface FrameSink {
        /** The frame is reused after this call returns. Copy it if it must outlive the call. */
        void onFrame(AudioFrame frame);
    }

    private static final long NANOS_PER_SECOND = 1000000000L;

    private final int sampleRateHz;
    private final int frameSamples;
    private final float[] pending;
    private final AudioFrame emitFrame;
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
        this.pending = new float[frameSamples];
        this.emitFrame = new AudioFrame(frameSamples);
    }

    void recordDroppedFrames(long count) {
        pendingDropped += count;
    }

    void push(float[] input, int offset, int length, long timestampNs, FrameSink sink) {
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
                emit(frameSamples, sink);
                pendingCount = 0;
            }
        }
    }

    /** Emits a partial trailing frame at end of stream. Its sampleCount is the real sample count. */
    void flush(FrameSink sink) {
        if (pendingCount == 0) return;
        java.util.Arrays.fill(pending, pendingCount, frameSamples, 0.0f);
        emit(pendingCount, sink);
        pendingCount = 0;
    }

    private void emit(int count, FrameSink sink) {
        emitFrame.sequenceNumber = nextSequence++;
        emitFrame.timestampNs = baseTimestampNs
            + (samplesEmitted / sampleRateHz) * NANOS_PER_SECOND
            + (samplesEmitted % sampleRateHz) * NANOS_PER_SECOND / sampleRateHz;
        emitFrame.sampleRateHz = sampleRateHz;
        emitFrame.sampleCount = count;
        emitFrame.droppedFramesBefore = pendingDropped;
        emitFrame.discontinuity = pendingDropped > 0;
        pendingDropped = 0;
        cumulativeDropped += emitFrame.droppedFramesBefore;
        emitFrame.cumulativeDroppedFrames = cumulativeDropped;
        System.arraycopy(pending, 0, emitFrame.pcmFloat, 0, frameSamples);
        samplesEmitted += count;
        sink.onFrame(emitFrame);
    }
}
`;

const AUDIO_FRAME_PIPELINE = String.raw`final class AudioFramePipeline {
    static final int OUTPUT_SAMPLE_RATE_HZ = 16000;
    static final int FRAME_SAMPLES = 512;
    static final int QUEUE_CAPACITY = 64;

    private final int inputRate;
    private final int channels;
    private final LinearMonoResampler resampler;
    private final AudioFramer framer;
    private final AudioFrame.SourceKind sourceKind;
    private final AudioFrame[] queue;
    private final AudioFramer.FrameSink enqueueSink = this::enqueue;
    private int head;
    private int tail;
    private int size;
    private long pendingDrops;
    private long cumulativeDrops;
    private float[] monoBuffer = new float[0];
    private float[] resampledBuffer = new float[0];
    private long lastTimestampNs;

    AudioFramePipeline(int inputRate, int channels, AudioFrame.SourceKind sourceKind) {
        if (channels <= 0) throw new IllegalArgumentException("channels must be positive");
        this.inputRate = inputRate;
        this.channels = channels;
        this.sourceKind = sourceKind;
        this.framer = new AudioFramer(OUTPUT_SAMPLE_RATE_HZ, FRAME_SAMPLES);
        this.queue = new AudioFrame[QUEUE_CAPACITY];
        for (int i = 0; i < QUEUE_CAPACITY; i++) {
            queue[i] = new AudioFrame(FRAME_SAMPLES);
        }
        if (inputRate == OUTPUT_SAMPLE_RATE_HZ) {
            this.resampler = null;
        } else {
            this.resampler = new LinearMonoResampler(inputRate, OUTPUT_SAMPLE_RATE_HZ);
        }
    }

    int inputRate() {
        return inputRate;
    }

    /** Device PCM16, interleaved. Single consumer only. */
    void accept(short[] raw, int rawOffset, int rawLength, long timestampNs) {
        int frames = rawLength / channels;
        ensureMono(frames);
        PcmFormatConverter.downmixPcm16(raw, rawOffset, frames, channels, monoBuffer);
        process(monoBuffer, frames, timestampNs);
    }

    /** Float32 interleaved input, used by replay sources. */
    void acceptFloat(float[] raw, int rawOffset, int rawLength, long timestampNs) {
        int frames = rawLength / channels;
        ensureMono(frames);
        PcmFormatConverter.downmixFloat(raw, rawOffset, frames, channels, monoBuffer);
        process(monoBuffer, frames, timestampNs);
    }

    private void ensureMono(int frames) {
        if (monoBuffer.length < frames) monoBuffer = new float[frames];
    }

    private void process(float[] mono, int frames, long timestampNs) {
        lastTimestampNs = timestampNs;
        if (resampler == null) {
            framer.push(mono, 0, frames, timestampNs, enqueueSink);
            return;
        }
        int capacity = resampler.maxOutputFor(frames);
        if (resampledBuffer.length < capacity) resampledBuffer = new float[capacity];
        int produced = resampler.process(mono, frames, resampledBuffer);
        framer.push(resampledBuffer, 0, produced, timestampNs, enqueueSink);
    }

    /** Drains the resampler tail (the final input sample), then emits the partial trailing frame, if any. */
    void flush() {
        if (resampler != null) {
            int capacity = resampler.maxOutputFor(0);
            if (resampledBuffer.length < capacity) resampledBuffer = new float[capacity];
            int produced = resampler.flush(resampledBuffer, 0);
            framer.push(resampledBuffer, 0, produced, lastTimestampNs, enqueueSink);
        }
        framer.flush(enqueueSink);
    }

    /** Marks that frames were lost upstream (read failure or restart). The next delivered frame carries the count. */
    void markDiscontinuity(long droppedFrames) {
        pendingDrops += droppedFrames;
    }

    private void enqueue(AudioFrame frame) {
        if (size == queue.length) {
            pendingDrops++;
            cumulativeDrops++;
            return;
        }
        AudioFrame slot = queue[tail];
        slot.copyFrom(frame);
        slot.sourceKind = sourceKind;
        slot.droppedFramesBefore = frame.droppedFramesBefore + pendingDrops;
        slot.cumulativeDroppedFrames = frame.cumulativeDroppedFrames + cumulativeDrops;
        slot.discontinuity = slot.droppedFramesBefore > 0;
        pendingDrops = 0;
        tail = (tail + 1) % queue.length;
        size++;
    }

    boolean poll(AudioFrame target) {
        if (size == 0) return false;
        target.copyFrom(queue[head]);
        head = (head + 1) % queue.length;
        size--;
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

    int capacity() {
        return slots.length;
    }

    synchronized void add(AudioFrame frame) {
        if (frame.sampleCount > frameSamples) {
            throw new IllegalArgumentException("frame larger than ring slot: " + frame.sampleCount);
        }
        if (size == slots.length) {
            overflowCount++;
        } else {
            size++;
        }
        slots[head].copyFrom(frame);
        head = (head + 1) % slots.length;
    }

    /** Drops buffered frames only. Gap and overflow counters are preserved. */
    synchronized void clear() {
        head = 0;
        size = 0;
    }

    /**
     * Read-only snapshot. Appends copies of frames newer than afterSequence to out, oldest first,
     * and returns the number of sequence gaps inside this snapshot. Does not change any counter.
     */
    synchronized int copyFromAfterSequence(long afterSequence, java.util.List<AudioFrame> out) {
        int oldest = (head - size + slots.length) % slots.length;
        long expected = afterSequence + 1;
        int gaps = 0;
        for (int i = 0; i < size; i++) {
            AudioFrame slot = slots[(oldest + i) % slots.length];
            if (slot.sequenceNumber <= afterSequence) continue;
            if (slot.sequenceNumber != expected) gaps++;
            AudioFrame copy = new AudioFrame(frameSamples);
            copy.copyFrom(slot);
            out.add(copy);
            expected = slot.sequenceNumber + 1;
        }
        return gaps;
    }

    /** Frames overwritten because the ring was full. These are the only real gaps the ring can create. */
    synchronized long overflowCount() {
        return overflowCount;
    }

    synchronized int size() {
        return size;
    }
}
`;

const LEGACY_PCM16_SINK_ADAPTER = String.raw`final class LegacyPcm16SinkAdapter {
    private final short[] outBuffer;

    LegacyPcm16SinkAdapter(int capacitySamples) {
        this.outBuffer = new short[capacitySamples];
    }

    /** Converts one float frame to PCM16 into dst at offset. Does not allocate. */
    void writeTo(AudioFrame frame, short[] dst, int offset) {
        for (int i = 0; i < frame.sampleCount; i++) {
            dst[offset + i] = PcmFormatConverter.floatToPcm16(frame.pcmFloat[i]);
        }
    }

    /** Converts into the adapter's reusable buffer. The returned array is valid until the next call. */
    short[] toPcm16(AudioFrame frame) {
        writeTo(frame, outBuffer, 0);
        return outBuffer;
    }
}
`;

const RECORDED_AUDIO_SOURCE = String.raw`import java.nio.ByteBuffer;
import java.nio.ByteOrder;

final class RecordedAudioSource implements AudioFrameSource {
    private static final int CHUNK_FRAMES = 512;

    private final float[] samples;
    private final int sampleRateHz;
    private final int channels;
    private final AudioFramePipeline pipeline;
    private int cursor;
    private boolean flushed;

    RecordedAudioSource(float[] samples, int sampleRateHz, int channels) {
        if (channels <= 0 || sampleRateHz <= 0) throw new IllegalArgumentException("invalid format");
        if (samples.length % channels != 0) throw new IllegalArgumentException("samples not frame aligned");
        this.samples = samples;
        this.sampleRateHz = sampleRateHz;
        this.channels = channels;
        this.pipeline = new AudioFramePipeline(sampleRateHz, channels, AudioFrame.SourceKind.REPLAY_RECORDING);
    }

    /**
     * Parses a RIFF/WAVE file with PCM16 (format 1) or IEEE float32 (format 3), mono or stereo.
     * Rejects anything else explicitly, including truncated chunks and misaligned data.
     */
    static RecordedAudioSource fromWavBytes(byte[] wavBytes) {
        if (wavBytes == null || wavBytes.length < 12) throw new IllegalArgumentException("WAV too short");
        if (!fourCc(wavBytes, 0, "RIFF") || !fourCc(wavBytes, 8, "WAVE")) {
            throw new IllegalArgumentException("not a RIFF/WAVE file");
        }
        ByteBuffer buf = ByteBuffer.wrap(wavBytes).order(ByteOrder.LITTLE_ENDIAN);
        boolean haveFmt = false;
        int format = 0;
        int channels = 0;
        int rate = 0;
        int blockAlign = 0;
        int bits = 0;
        int pos = 12;
        while (pos + 8 <= wavBytes.length) {
            long size = buf.getInt(pos + 4) & 0xFFFFFFFFL;
            int body = pos + 8;
            if (fourCc(wavBytes, pos, "fmt ")) {
                if (size < 16 || body + 16 > wavBytes.length) throw new IllegalArgumentException("fmt chunk truncated");
                format = buf.getShort(body) & 0xFFFF;
                channels = buf.getShort(body + 2) & 0xFFFF;
                rate = buf.getInt(body + 4);
                blockAlign = buf.getShort(body + 12) & 0xFFFF;
                bits = buf.getShort(body + 14) & 0xFFFF;
                haveFmt = true;
            } else if (fourCc(wavBytes, pos, "data")) {
                if (!haveFmt) throw new IllegalArgumentException("data chunk before fmt chunk");
                if (body + size > wavBytes.length) throw new IllegalArgumentException("data chunk truncated");
                boolean pcm16 = format == 1 && bits == 16;
                boolean float32 = format == 3 && bits == 32;
                if (!pcm16 && !float32) throw new IllegalArgumentException("unsupported WAV format " + format + "/" + bits);
                if (channels < 1 || channels > 2) throw new IllegalArgumentException("unsupported channel count " + channels);
                if (rate <= 0) throw new IllegalArgumentException("invalid sample rate");
                if (blockAlign != channels * (bits / 8)) throw new IllegalArgumentException("inconsistent block align");
                if (size % blockAlign != 0) throw new IllegalArgumentException("data not frame aligned");
                int count = (int) size / (bits / 8);
                float[] samples = new float[count];
                for (int i = 0; i < count; i++) {
                    if (pcm16) {
                        samples[i] = buf.getShort(body + i * 2) / 32768.0f;
                    } else {
                        float value = buf.getFloat(body + i * 4);
                        if (Float.isNaN(value)) throw new IllegalArgumentException("NaN sample in float WAV");
                        samples[i] = Math.max(-1.0f, Math.min(1.0f, value));
                    }
                }
                return new RecordedAudioSource(samples, rate, channels);
            }
            long next = body + size + (size & 1L);
            if (next > wavBytes.length) break;
            pos = (int) next;
        }
        throw new IllegalArgumentException("no data chunk");
    }

    private static boolean fourCc(byte[] bytes, int offset, String tag) {
        if (offset + 4 > bytes.length) return false;
        for (int i = 0; i < 4; i++) {
            if (bytes[offset + i] != (byte) tag.charAt(i)) return false;
        }
        return true;
    }

    /** Replay uses a synthetic clock derived from the sample cursor, so results are deterministic. */
    @Override
    public boolean nextFrame(AudioFrame target) {
        while (!pipeline.poll(target)) {
            if (cursor >= samples.length) {
                if (flushed) return false;
                pipeline.flush();
                flushed = true;
                continue;
            }
            int n = Math.min(CHUNK_FRAMES * channels, samples.length - cursor);
            long syntheticNs = (long) (cursor / channels) * 1000000000L / sampleRateHz;
            pipeline.acceptFloat(samples, cursor, n, syntheticNs);
            cursor += n;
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
import android.media.audiofx.AcousticEchoCanceler;
import android.media.audiofx.NoiseSuppressor;
import android.os.Build;
import android.os.SystemClock;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Single owner of the live microphone. minSdk is 24 (see docs/VOICE_AI_PHASE0_AUDIT.md section 10),
 * so checkSelfPermission and the 4-argument blocking read need no SDK guard.
 */
final class AudioRecordOwner implements AudioFrameSource {
    static final int SAMPLE_RATE = 16000;
    static final int[] CANDIDATE_RATES_HZ = {16000, 48000, 44100, 32000, 22050, 8000};
    static volatile int lastAudioSource = -1;
    // Read one 512-sample (32ms) frame per blocking AudioRecord call so wake and
    // command audio enters the pipeline immediately instead of waiting 64ms.
    private static final int READ_SAMPLES = 512;

    private final AudioRecord record;
    private final int captureRateHz;
    private final AudioFramePipeline pipeline;
    private final short[] readBuffer;
    private final AudioFrame scratch = new AudioFrame(AudioFramePipeline.FRAME_SAMPLES);
    private final PreRollRingBuffer ring = PreRollRingBuffer.createDefault();
    private final LegacyPcm16SinkAdapter adapter = new LegacyPcm16SinkAdapter(AudioFramePipeline.FRAME_SAMPLES);
    private final AudioFoundationTelemetry telemetry = new AudioFoundationTelemetry();
    private final AtomicBoolean reading = new AtomicBoolean(false);
    private final AtomicBoolean released = new AtomicBoolean(false);
    private volatile boolean closed;
    private AcousticEchoCanceler echoCanceler;
    private NoiseSuppressor noiseSuppressor;

    private AudioRecordOwner(
            AudioRecord record,
            int inputRate,
            AcousticEchoCanceler echoCanceler,
            NoiseSuppressor noiseSuppressor
    ) {
        this.record = record;
        this.captureRateHz = inputRate;
        this.readBuffer = new short[READ_SAMPLES];
        this.pipeline = new AudioFramePipeline(inputRate, 1, AudioFrame.SourceKind.LIVE_MIC);
        this.echoCanceler = echoCanceler;
        this.noiseSuppressor = noiseSuppressor;
    }

    /**
     * Attaches echo cancellation and noise suppression for processed sources only.
     * VOICE_RECOGNITION is preferred for far-field capture because Android's speech
     * pre-processing stack is tuned for distant talkers; UNPROCESSED already delivers
     * raw samples, so effects stay off there. AGC is never attached because it
     * audibly distorts VOICE_RECOGNITION captures. Best-effort only: any failure leaves
     * the plain recording untouched.
     */
    private static AudioRecordOwner createOwner(AudioRecord record, int inputRate, int source) {
        AcousticEchoCanceler aec = null;
        NoiseSuppressor ns = null;

        if (source != MediaRecorder.AudioSource.UNPROCESSED) {
            try {
                if (AcousticEchoCanceler.isAvailable()) {
                    aec = AcousticEchoCanceler.create(record.getAudioSessionId());
                    if (aec != null) aec.setEnabled(true);
                }
            } catch (RuntimeException ignored) {
                if (aec != null) {
                    try {
                        aec.release();
                    } catch (RuntimeException ignoredAgain) {}
                }
                aec = null;
            }
            try {
                if (NoiseSuppressor.isAvailable()) {
                    ns = NoiseSuppressor.create(record.getAudioSessionId());
                    if (ns != null) ns.setEnabled(true);
                }
            } catch (RuntimeException ignored) {
                if (ns != null) {
                    try {
                        ns.release();
                    } catch (RuntimeException ignoredAgain) {}
                }
                ns = null;
            }
        }

        return new AudioRecordOwner(record, inputRate, aec, ns);
    }

    static boolean hasRecordAudioPermission(Context context) {
        if (context == null) return false;
        return context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    /**
     * Opens the live microphone. Permission is checked before any AudioRecord is constructed.
     * VOICE_RECOGNITION is tried first so platform far-field speech pre-processing (AEC/NS)
     * is active; UNPROCESSED and plain MIC remain fallbacks for devices that reject or lack it.
     * The rate is chosen per source from the candidate list, and the device minimum buffer is
     * honoured. Returns null when nothing starts.
     */
    static AudioRecordOwner open(Context context, AudioManager manager, int bufferBytes, AtomicBoolean stopRequested) {
        if (!hasRecordAudioPermission(context)) return null;
        boolean raw = false;
        if (Build.VERSION.SDK_INT >= 24 && manager != null) {
            try {
                raw = Boolean.parseBoolean(manager.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED));
            } catch (RuntimeException ignored) {}
        }
        int[] order = raw
            ? new int[] {MediaRecorder.AudioSource.VOICE_RECOGNITION, MediaRecorder.AudioSource.UNPROCESSED, MediaRecorder.AudioSource.MIC}
            : new int[] {MediaRecorder.AudioSource.VOICE_RECOGNITION, MediaRecorder.AudioSource.MIC};
        for (int source : order) {
            for (int rate : CANDIDATE_RATES_HZ) {
                if (stopRequested != null && stopRequested.get()) return null;
                int minBytes = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
                if (minBytes <= 0) continue;
                AudioRecord record = buildAndStart(source, rate, Math.max(bufferBytes, minBytes * 2));
                if (record != null) {
                    lastAudioSource = source;
                    return createOwner(record, rate, source);
                }
            }
        }
        return null;
    }

    private static AudioRecord buildAndStart(int source, int sampleRate, int bufferBytes) {
        AudioRecord record = null;
        try {
            record = new AudioRecord(source, sampleRate, AudioFormat.CHANNEL_IN_MONO,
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

    AudioRecord recorder() {
        return record;
    }

    /** Rate the device captures at. May differ from SAMPLE_RATE; readPcm16 always returns SAMPLE_RATE frames. */
    int captureSampleRateHz() {
        return captureRateHz;
    }

    /** Rate of the frames readPcm16 returns, which the Vosk and VAD paths consume. */
    int outputSampleRateHz() {
        return AudioFramePipeline.OUTPUT_SAMPLE_RATE_HZ;
    }

    int audioSessionId() {
        return record.getAudioSessionId();
    }

    PreRollRingBuffer preRoll() {
        return ring;
    }

    /**
     * Fills dst with exactly wantSamples PCM16 samples (a multiple of FRAME_SAMPLES), blocking like AudioRecord.read.
     * Every frame passes through the pre-roll ring. Returns -1 on end or error.
     */
    int readPcm16(short[] dst, int wantSamples) {
        if (wantSamples <= 0 || wantSamples % AudioFramePipeline.FRAME_SAMPLES != 0 || wantSamples > dst.length) {
            throw new IllegalArgumentException("wantSamples must be a positive multiple of the frame size");
        }
        int total = 0;
        while (total < wantSamples) {
            if (!nextFrame(scratch)) return total > 0 ? total : -1;
            ring.add(scratch);
            adapter.writeTo(scratch, dst, total);
            total += scratch.sampleCount;
        }
        return total;
    }

    @Override
    public boolean nextFrame(AudioFrame target) {
        while (!closed) {
            if (pipeline.poll(target)) {
                if (target.droppedFramesBefore > 0) telemetry.recordDroppedFrames(target.droppedFramesBefore);
                telemetry.recordFrameDelivered();
                return true;
            }
            int read;
            reading.set(true);
            try {
                read = record.read(readBuffer, 0, readBuffer.length, AudioRecord.READ_BLOCKING);
            } catch (RuntimeException error) {
                read = -1;
            }
            reading.set(false);
            if (closed) {
                releaseRecord();
                return false;
            }
            if (read <= 0) {
                telemetry.recordReadError();
                pipeline.markDiscontinuity(1);
                return false;
            }
            pipeline.accept(readBuffer, 0, read, SystemClock.elapsedRealtimeNanos());
        }
        return false;
    }

    String telemetrySnapshot() {
        return telemetry.snapshot();
    }

    /** Stops the record so a blocked read returns. The record is released by the reader, or here if no read is active. */
    @Override
    public void close() {
        closed = true;
        try {
            if (record.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING) record.stop();
        } catch (RuntimeException ignored) {}
        if (!reading.get()) releaseRecord();
    }

    private void releaseRecord() {
        if (!released.compareAndSet(false, true)) return;
        releaseEffects();
        try {
            record.release();
        } catch (RuntimeException ignored) {}
    }

    private void releaseEffects() {
        if (echoCanceler != null) {
            try {
                echoCanceler.release();
            } catch (RuntimeException ignored) {}
            echoCanceler = null;
        }
        if (noiseSuppressor != null) {
            try {
                noiseSuppressor.release();
            } catch (RuntimeException ignored) {}
            noiseSuppressor = null;
        }
    }
}
`;

const AUDIO_FOUNDATION_TEST = String.raw`import org.junit.Test;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotSame;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

public class AudioFoundationTest {
    private interface Action {
        void run() throws Exception;
    }

    private static void expectIllegalArgument(Action action) {
        try {
            action.run();
            fail("expected IllegalArgumentException");
        } catch (IllegalArgumentException expected) {
            // expected
        } catch (Exception other) {
            fail("unexpected exception: " + other);
        }
    }

    private static AudioFrame copyOf(AudioFrame frame) {
        AudioFrame copy = new AudioFrame(frame.pcmFloat.length);
        copy.copyFrom(frame);
        return copy;
    }

    private static float[] sine(int rate, int n, double hz) {
        float[] s = new float[n];
        for (int i = 0; i < n; i++) s[i] = (float) (0.5 * Math.sin(2.0 * Math.PI * hz * i / rate));
        return s;
    }

    /** Resamples in chunks of the given sizes, cycling through sizes, and returns the concatenated output. */
    private static float[] resampleChunks(int inRate, float[] in, int[] sizes) {
        LinearMonoResampler resampler = new LinearMonoResampler(inRate, 16000);
        float[] out = new float[resampler.maxOutputFor(in.length) + sizes.length + 8];
        int written = 0;
        int pos = 0;
        int k = 0;
        while (pos < in.length) {
            int n = Math.min(sizes[k % sizes.length], in.length - pos);
            k++;
            float[] chunk = Arrays.copyOfRange(in, pos, pos + n);
            float[] tmp = new float[resampler.maxOutputFor(n)];
            int produced = resampler.process(chunk, n, tmp);
            System.arraycopy(tmp, 0, out, written, produced);
            written += produced;
            pos += n;
        }
        return Arrays.copyOf(out, written);
    }

    private static byte[] wav(int format, int channels, int rate, int bits, byte[] data, int declaredDataSize) {
        int blockAlign = channels * (bits / 8);
        ByteBuffer b = ByteBuffer.allocate(44 + data.length).order(ByteOrder.LITTLE_ENDIAN);
        b.put("RIFF".getBytes(StandardCharsets.US_ASCII));
        b.putInt(36 + data.length);
        b.put("WAVE".getBytes(StandardCharsets.US_ASCII));
        b.put("fmt ".getBytes(StandardCharsets.US_ASCII));
        b.putInt(16);
        b.putShort((short) format);
        b.putShort((short) channels);
        b.putInt(rate);
        b.putInt(rate * blockAlign);
        b.putShort((short) blockAlign);
        b.putShort((short) bits);
        b.put("data".getBytes(StandardCharsets.US_ASCII));
        b.putInt(declaredDataSize);
        b.put(data);
        return b.array();
    }

    private static byte[] pcm16Bytes(short... samples) {
        ByteBuffer b = ByteBuffer.allocate(samples.length * 2).order(ByteOrder.LITTLE_ENDIAN);
        for (short s : samples) b.putShort(s);
        return b.array();
    }

    @Test
    public void floatToPcm16ClampsAndTreatsNaNAsSilence() {
        assertEquals(32767, PcmFormatConverter.floatToPcm16(2.0f));
        assertEquals(-32767, PcmFormatConverter.floatToPcm16(-2.0f));
        assertEquals(0, PcmFormatConverter.floatToPcm16(Float.NaN));
    }

    @Test
    public void downmixPcm16ScalesIntoUnitRangeInOnePass() {
        short[] in = {Short.MIN_VALUE, 0, 16384};
        float[] out = new float[3];
        PcmFormatConverter.downmixPcm16(in, 0, 3, 1, out);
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
    public void sineResamples48kTo16kWithContinuousPhase() {
        float[] in = sine(48000, 4800, 1000.0);
        float[] single = resampleChunks(48000, in, new int[] {in.length});
        float[] chunked = resampleChunks(48000, in, new int[] {100, 333, 777, 1, 2048});
        assertTrue("chunk counts differ by more than one", Math.abs(single.length - chunked.length) <= 1);
        for (int i = 0; i < Math.min(single.length, chunked.length); i++) {
            assertEquals(single[i], chunked[i], 1e-5f);
        }
        for (int i = 1; i < single.length; i++) {
            double expected = 0.5 * Math.sin(2.0 * Math.PI * 1000.0 * i / 16000.0);
            assertEquals(expected, single[i], 0.02);
        }
    }

    @Test
    public void sineResamples44100To16kAcrossUnevenChunks() {
        float[] in = sine(44100, 4410, 1000.0);
        float[] single = resampleChunks(44100, in, new int[] {in.length});
        float[] chunked = resampleChunks(44100, in, new int[] {97, 1000, 13, 4096, 250});
        assertTrue("chunk counts differ by more than one", Math.abs(single.length - chunked.length) <= 1);
        for (int i = 0; i < Math.min(single.length, chunked.length); i++) {
            assertEquals(single[i], chunked[i], 1e-5f);
        }
        for (int i = 1; i < single.length; i++) {
            double expected = 0.5 * Math.sin(2.0 * Math.PI * 1000.0 * i / 16000.0);
            assertEquals(expected, single[i], 0.02);
        }
    }

    @Test
    public void framerEmitsContiguousSequencesAndMonotonicTimestamps() {
        AudioFramer framer = new AudioFramer(16000, 4);
        List<AudioFrame> out = new ArrayList<>();
        float[] in = new float[10];
        for (int i = 0; i < in.length; i++) in[i] = i / 10.0f;
        framer.push(in, 0, in.length, 1000L, frame -> out.add(copyOf(frame)));
        assertEquals(2, out.size());
        assertEquals(0L, out.get(0).sequenceNumber);
        assertEquals(1L, out.get(1).sequenceNumber);
        assertEquals(1000L, out.get(0).timestampNs);
        assertEquals(1000L + 250000L, out.get(1).timestampNs);
    }

    @Test
    public void framerFlushEmitsPartialTrailingFrameWithRealCount() {
        AudioFramer framer = new AudioFramer(16000, 4);
        List<AudioFrame> out = new ArrayList<>();
        framer.push(new float[10], 0, 10, 0L, frame -> out.add(copyOf(frame)));
        framer.flush(frame -> out.add(copyOf(frame)));
        assertEquals(3, out.size());
        assertEquals(2, out.get(2).sampleCount);
        assertEquals(2L, out.get(2).sequenceNumber);
    }

    @Test
    public void pipelineResamplesTo16kFrames() {
        AudioFramePipeline pipeline = new AudioFramePipeline(48000, 1, AudioFrame.SourceKind.REPLAY_RECORDING);
        short[] in = new short[1536];
        pipeline.accept(in, 0, in.length, 0L);
        AudioFrame frame = new AudioFrame(AudioFramePipeline.FRAME_SAMPLES);
        assertTrue(pipeline.poll(frame));
        assertEquals(16000, frame.sampleRateHz);
        assertEquals(512, frame.sampleCount);
        assertEquals(AudioFrame.SourceKind.REPLAY_RECORDING, frame.sourceKind);
    }

    @Test
    public void replayFlushesPartialFinalFrame() {
        float[] samples = new float[700];
        RecordedAudioSource source = new RecordedAudioSource(samples, 16000, 1);
        AudioFrame frame = new AudioFrame(AudioFramePipeline.FRAME_SAMPLES);
        assertTrue(source.nextFrame(frame));
        assertEquals(512, frame.sampleCount);
        assertTrue(source.nextFrame(frame));
        assertEquals(188, frame.sampleCount);
        assertEquals(false, source.nextFrame(frame));
    }

    @Test
    public void fromWavBytesAcceptsMonoPcm16() {
        short[] pcm = new short[512];
        pcm[0] = 16384;
        RecordedAudioSource source = RecordedAudioSource.fromWavBytes(
            wav(1, 1, 16000, 16, pcm16Bytes(pcm), pcm.length * 2));
        AudioFrame frame = new AudioFrame(AudioFramePipeline.FRAME_SAMPLES);
        assertTrue(source.nextFrame(frame));
        assertEquals(512, frame.sampleCount);
        assertEquals(0.5f, frame.pcmFloat[0], 1e-6f);
        assertEquals(false, source.nextFrame(frame));
    }

    @Test
    public void fromWavBytesAcceptsStereoPcm16() {
        short[] pcm = new short[1024];
        for (int i = 0; i < pcm.length; i += 2) {
            pcm[i] = 16384;
            pcm[i + 1] = 0;
        }
        RecordedAudioSource source = RecordedAudioSource.fromWavBytes(
            wav(1, 2, 16000, 16, pcm16Bytes(pcm), pcm.length * 2));
        AudioFrame frame = new AudioFrame(AudioFramePipeline.FRAME_SAMPLES);
        assertTrue(source.nextFrame(frame));
        assertEquals(0.25f, frame.pcmFloat[0], 1e-6f);
    }

    @Test
    public void fromWavBytesRejectsTruncatedData() {
        byte[] data = pcm16Bytes((short) 1, (short) 2);
        expectIllegalArgument(() -> RecordedAudioSource.fromWavBytes(wav(1, 1, 16000, 16, data, 1000)));
    }

    @Test
    public void fromWavBytesRejectsUnsupportedFormatAndNotWave() {
        byte[] data = pcm16Bytes((short) 1, (short) 2);
        expectIllegalArgument(() -> RecordedAudioSource.fromWavBytes(wav(2, 1, 16000, 8, data, data.length)));
        expectIllegalArgument(() -> RecordedAudioSource.fromWavBytes(new byte[44]));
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
        List<AudioFrame> drained = new ArrayList<>();
        int gaps = ring.copyFromAfterSequence(-1L, drained);
        assertEquals(3, drained.size());
        assertEquals(2L, drained.get(0).sequenceNumber);
        assertEquals(4L, drained.get(2).sequenceNumber);
        assertEquals(1, gaps);
        assertEquals(2L, ring.overflowCount());
    }

    @Test
    public void ringReadsDoNotChangeCounters() {
        PreRollRingBuffer ring = new PreRollRingBuffer(3, 4);
        for (long s = 0; s < 5; s++) {
            AudioFrame frame = new AudioFrame(4);
            frame.sequenceNumber = s;
            frame.sampleCount = 4;
            ring.add(frame);
        }
        List<AudioFrame> first = new ArrayList<>();
        List<AudioFrame> second = new ArrayList<>();
        int gapsFirst = ring.copyFromAfterSequence(-1L, first);
        long overflowBefore = ring.overflowCount();
        int gapsSecond = ring.copyFromAfterSequence(-1L, second);
        assertEquals(gapsFirst, gapsSecond);
        assertEquals(overflowBefore, ring.overflowCount());
        assertEquals(first.size(), second.size());
        for (int i = 1; i < second.size(); i++) {
            assertTrue(second.get(i).sequenceNumber > second.get(i - 1).sequenceNumber);
        }
    }

    @Test
    public void legacyAdapterReusesBuffer() {
        LegacyPcm16SinkAdapter adapter = new LegacyPcm16SinkAdapter(4);
        AudioFrame a = new AudioFrame(4);
        a.sampleCount = 4;
        AudioFrame b = new AudioFrame(4);
        b.sampleCount = 4;
        b.pcmFloat[0] = 1.0f;
        short[] first = adapter.toPcm16(a);
        short[] second = adapter.toPcm16(b);
        assertSame(first, second);
        assertEquals(32767, second[0]);
        assertNotSame(a.pcmFloat, b.pcmFloat);
    }

    @Test
    public void resamplerFlushEmitsFinalSample() {
        LinearMonoResampler resampler = new LinearMonoResampler(16000, 16000);
        float[] in = {0.1f, 0.2f, 0.3f, 0.4f};
        float[] out = new float[16];
        int n = resampler.process(in, in.length, out);
        int m = resampler.flush(out, n);
        assertEquals(4, n + m);
        assertEquals(0.4f, out[n + m - 1], 1e-6f);
        assertEquals(0, resampler.flush(out, n + m));
    }

    @Test
    public void resamplerFlushCountsDownsampledTail() {
        LinearMonoResampler resampler = new LinearMonoResampler(32000, 16000);
        float[] in = new float[1001];
        for (int i = 0; i < in.length; i++) in[i] = i / 1000.0f;
        float[] out = new float[resampler.maxOutputFor(in.length) + 4];
        int n = resampler.process(in, in.length, out);
        assertEquals(500, n);
        int m = resampler.flush(out, n);
        assertEquals(1, m);
        assertEquals(1.0f, out[n + m - 1], 1e-6f);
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

    await mkdir(sourceDirectory, { recursive: true });

    for (const name of AUDIO_FOUNDATION_FILES) {
        await writeFile(path.join(sourceDirectory, name), withPackage(packageName, files[name]));
    }
}

// JUnit tests for the pure-Java logic. Written to the unit-test source set, not the app source set.
export async function prepareAudioFoundationUnitTests(testDirectory, packageName) {
    await mkdir(testDirectory, { recursive: true });
    await writeFile(
        path.join(testDirectory, "AudioFoundationTest.java"),
        withPackage(packageName, AUDIO_FOUNDATION_TEST),
    );
}
