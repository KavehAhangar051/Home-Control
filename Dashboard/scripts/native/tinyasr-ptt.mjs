import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

function withPackage(packageName, source) {
  return source.replaceAll("__PACKAGE__", packageName);
}

const PTT_STATE = `package __PACKAGE__;

public enum PttState {
    IDLE,
    RECORDING,
    FINALIZING,
    VALIDATING,
    ERROR
}
`;

const PTT_SESSION_CONTROLLER = `package __PACKAGE__;

public final class PttSessionController {
    public static final long DEFAULT_MAX_DURATION_MS = 15_000L;

    private final TinyAsrEngine asrEngine;
    private final SimulatedCommandGuard commandGuard;
    private final VoiceCommandSink commandSink;
    private final long maxDurationMs;

    private PttState state = PttState.IDLE;
    private long startedAtNs = -1L;
    private String lastPartialTranscript = "";
    private String lastFinalTranscript = "";
    private String lastRejectReason = "";
    private String lastErrorCode = "";
    private long completedCount = 0L;
    private long dispatchedCount = 0L;
    private long rejectedCount = 0L;
    private long cancelledCount = 0L;
    private long timedOutCount = 0L;
    private int decodeBeam = 1;
    private boolean decodeLowCpu = false;
    private String activeLanguage = TinyAsrModelSpec.DEFAULT_LANGUAGE;
    private String[] contextBiasPhrases = new String[0];
    private float contextBiasWeight = 0.0f;
    // Coalesce 32ms capture frames into the engine's native chunk before crossing
    // JNI/JSON. No audio is dropped; the trailing partial chunk flushes on finish.
    private float[] pendingSamples = new float[4096];
    private int pendingCount = 0;
    private AudioFrame pushScratch = null;
    private long lastFrameSequence = -1L;
    private long lastFrameTimestampNs = -1L;

    public PttSessionController(
            TinyAsrEngine asrEngine,
            SimulatedCommandGuard commandGuard,
            VoiceCommandSink commandSink
    ) {
        this(asrEngine, commandGuard, commandSink, DEFAULT_MAX_DURATION_MS);
    }

    public PttSessionController(
            TinyAsrEngine asrEngine,
            SimulatedCommandGuard commandGuard,
            VoiceCommandSink commandSink,
            long maxDurationMs
    ) {
        if (asrEngine == null || commandGuard == null || commandSink == null) {
            throw new IllegalArgumentException("PTT dependencies are required");
        }
        if (!commandSink.isSimulatedOnly()) {
            throw new IllegalStateException("Live hardware dispatch is blocked until Phase 9 safety gate");
        }
        this.asrEngine = asrEngine;
        this.commandGuard = commandGuard;
        this.commandSink = commandSink;
        this.maxDurationMs = Math.max(1000L, maxDurationMs);
    }

    public synchronized void setDecodeParams(int beam, boolean lowCpu) {
        this.decodeBeam = Math.max(1, Math.min(4, beam));
        this.decodeLowCpu = lowCpu;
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

    public synchronized void start(long startTimestampNs) {
        if (state == PttState.RECORDING) {
            return;
        }
        lastErrorCode = "";
        lastRejectReason = "";
        lastPartialTranscript = "";
        pendingCount = 0;
        lastFrameSequence = -1L;
        lastFrameTimestampNs = -1L;
        if (!asrEngine.isModelsLoaded()) {
            state = PttState.ERROR;
            lastErrorCode = "tinyasr_models_not_loaded";
            throw new TinyAsrUnavailableException("tinyasr_models_not_loaded", "TinyASR models are not loaded");
        }
        try {
            asrEngine.startSessionWithBias(
                    activeLanguage,
                    activeLanguage,
                    decodeBeam,
                    decodeLowCpu,
                    contextBiasPhrases,
                    contextBiasWeight
            );
            startedAtNs = startTimestampNs;
            state = PttState.RECORDING;
        } catch (TinyAsrUnavailableException error) {
            state = PttState.ERROR;
            lastErrorCode = error.errorCode();
            throw error;
        } catch (RuntimeException error) {
            state = PttState.ERROR;
            lastErrorCode = "ptt_start_failed";
            throw new TinyAsrUnavailableException("ptt_start_failed", "Failed to start PTT session", error);
        }
    }

    public synchronized VoiceCommandProposal processFrame(AudioFrame frame) {
        if (state != PttState.RECORDING || frame == null) {
            return null;
        }
        try {
            lastFrameSequence = frame.sequenceNumber;
            lastFrameTimestampNs = frame.timestampNs;
            int sourceCount = Math.min(frame.sampleCount, frame.pcmFloat.length);
            int targetSamples = Math.min(pendingSamples.length, Math.max(512, (asrEngine.chunkMs() * 16)));
            int offset = 0;
            while (offset < sourceCount) {
                int copy = Math.min(sourceCount - offset, pendingSamples.length - pendingCount);
                if (copy <= 0) {
                    pushPending(targetSamples);
                    copy = Math.min(sourceCount - offset, pendingSamples.length - pendingCount);
                }
                System.arraycopy(frame.pcmFloat, offset, pendingSamples, pendingCount, copy);
                pendingCount += copy;
                offset += copy;
                if (pendingCount >= targetSamples) {
                    pushPending(targetSamples);
                }
            }
            long maxNs = maxDurationMs * 1_000_000L;
            if (startedAtNs >= 0L && frame.timestampNs >= startedAtNs && (frame.timestampNs - startedAtNs) >= maxNs) {
                timedOutCount++;
                return finish(frame.timestampNs);
            }
            return null;
        } catch (TinyAsrUnavailableException error) {
            asrEngine.cancelSession();
            state = PttState.ERROR;
            lastErrorCode = error.errorCode();
            lastPartialTranscript = "";
            pendingCount = 0;
            throw error;
        }
    }

    private void pushPending(int sampleCount) {
        if (sampleCount <= 0 || pendingCount < sampleCount) {
            return;
        }
        if (pushScratch == null || pushScratch.pcmFloat.length < sampleCount) {
            pushScratch = new AudioFrame(sampleCount);
        }
        System.arraycopy(pendingSamples, 0, pushScratch.pcmFloat, 0, sampleCount);
        pushScratch.sequenceNumber = lastFrameSequence;
        pushScratch.timestampNs = lastFrameTimestampNs;
        pushScratch.sampleRateHz = 16000;
        pushScratch.sampleCount = sampleCount;
        TinyAsrSessionSnapshot snap = asrEngine.pushFrame(pushScratch);
        lastPartialTranscript = snap.partialTranscript();
        int remaining = pendingCount - sampleCount;
        if (remaining > 0) {
            System.arraycopy(pendingSamples, sampleCount, pendingSamples, 0, remaining);
        }
        pendingCount = remaining;
    }

    private void flushPending() {
        if (pendingCount > 0) {
            pushPending(pendingCount);
        }
    }

    public synchronized VoiceCommandProposal finish(long timestampNs) {
        if (state != PttState.RECORDING) {
            return null;
        }
        state = PttState.FINALIZING;
        startedAtNs = -1L;
        TinyAsrSessionSnapshot finalSnap;
        try {
            flushPending();
            finalSnap = asrEngine.finishSession();
        } catch (RuntimeException error) {
            asrEngine.cancelSession();
            state = PttState.ERROR;
            lastErrorCode = error instanceof TinyAsrUnavailableException
                    ? ((TinyAsrUnavailableException) error).errorCode()
                    : "ptt_finish_failed";
            lastPartialTranscript = "";
            pendingCount = 0;
            return null;
        }

        String finalText = finalSnap.finalTranscript();
        lastFinalTranscript = finalText;
        lastPartialTranscript = "";
        completedCount++;

        state = PttState.VALIDATING;
        CommandGuardResult guard = commandGuard.evaluate(finalText, true, timestampNs);
        if (!guard.isAccepted()) {
            rejectedCount++;
            lastRejectReason = guard.reasonCode();
            state = PttState.IDLE;
            return null;
        }

        lastRejectReason = "";
        VoiceCommandProposal proposal = new VoiceCommandProposal(
                finalText,
                guard.normalizedCommand(),
                finalText,
                "",
                WakeWordMode.DISABLED,
                finalSnap.activeLanguage(),
                1.0f,
                timestampNs,
                "voice_ptt"
        );
        commandSink.dispatch(proposal);
        dispatchedCount++;
        state = PttState.IDLE;
        return proposal;
    }

    public synchronized void cancel() {
        asrEngine.cancelSession();
        startedAtNs = -1L;
        pendingCount = 0;
        lastPartialTranscript = "";
        if (state == PttState.RECORDING || state == PttState.FINALIZING || state == PttState.VALIDATING) {
            cancelledCount++;
            lastRejectReason = "ptt_cancelled";
        }
        state = PttState.IDLE;
    }

    public synchronized PttState state() {
        return state;
    }

    public synchronized boolean isRecording() {
        return state == PttState.RECORDING;
    }

    public synchronized String lastPartialTranscript() {
        return lastPartialTranscript;
    }

    public synchronized String lastFinalTranscript() {
        return lastFinalTranscript;
    }

    public synchronized String lastRejectReason() {
        return lastRejectReason;
    }

    public synchronized String lastErrorCode() {
        return lastErrorCode;
    }

    public synchronized long completedCount() {
        return completedCount;
    }

    public synchronized long dispatchedCount() {
        return dispatchedCount;
    }

    public synchronized long rejectedCount() {
        return rejectedCount;
    }

    public synchronized long cancelledCount() {
        return cancelledCount;
    }

    public synchronized long timedOutCount() {
        return timedOutCount;
    }
}
`;

const PTT_SESSION_CONTROLLER_TEST = `package __PACKAGE__;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.util.Collections;
import org.junit.Test;

public class PttSessionControllerTest {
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

        int loadCalls = 0;
        int startCalls = 0;
        int pushCalls = 0;
        int finishCalls = 0;
        int freeCalls = 0;
        String pushJson = "[]";
        String finishJson = "[]";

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
            return 99L;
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

    private static final class FakeVadBackend implements SileroVadBackend {
        @Override
        public int chunkSize() {
            return 512;
        }

        @Override
        public void load(byte[] onnxBytes) {
        }

        @Override
        public float evaluateChunk(float[] pcm512) {
            return 0.1f;
        }

        @Override
        public void reset() {
        }

        @Override
        public void close() {
        }
    }

    private static AudioFrame makeFrame(long seq, long timestampNs) {
        AudioFrame f = new AudioFrame(512);
        f.sequenceNumber = seq;
        f.timestampNs = timestampNs;
        f.sampleRateHz = 16000;
        f.sampleCount = 512;
        return f;
    }

    private static TinyAsrEngine loadFakeEngine(FakeAsrBackend backend) {
        TinyAsrEngine engine = new TinyAsrEngine(backend);
        byte[] asr = "asr".getBytes(StandardCharsets.UTF_8);
        byte[] vad = "vad".getBytes(StandardCharsets.UTF_8);
        engine.loadVerifiedModels(asr, asr.length, null, vad, null, 1);
        return engine;
    }

    @Test
    public void pttBypassesWakeWordAndDispatchesFinalCommandToFakeSink() {
        FakeAsrBackend backend = new FakeAsrBackend();
        TinyAsrEngine engine = loadFakeEngine(backend);
        FakeCommandSink sink = new FakeCommandSink();
        PttSessionController ptt = new PttSessionController(engine, new SimulatedCommandGuard(2500L), sink);

        ptt.start(1_000_000_000L);
        assertTrue(ptt.isRecording());
        backend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"چراغ\\",\\"start\\":0.0,\\"end\\":0.3},{\\"text\\":\\"اتاق\\",\\"start\\":0.3,\\"end\\":0.6},{\\"text\\":\\"روشن\\",\\"start\\":0.6,\\"end\\":1.0}]}]";
        VoiceCommandProposal proposal = ptt.finish(2_000_000_000L);

        assertNotNull(proposal);
        assertEquals("چراغ اتاق روشن", proposal.commandText());
        assertEquals("voice_ptt", proposal.origin());
        assertEquals(1, sink.count());
        assertEquals(PttState.IDLE, ptt.state());
        assertEquals(1, backend.loadCalls);
    }

    @Test
    public void pttPartialTranscriptNeverDispatches() {
        FakeAsrBackend backend = new FakeAsrBackend();
        TinyAsrEngine engine = loadFakeEngine(backend);
        FakeCommandSink sink = new FakeCommandSink();
        PttSessionController ptt = new PttSessionController(engine, new SimulatedCommandGuard(2500L), sink);

        ptt.start(1_000_000_000L);
        backend.pushJson = "[{\\"type\\":\\"partial\\",\\"open\\":[{\\"text\\":\\"کولر روشن\\",\\"start\\":0.0,\\"end\\":0.5}],\\"tail\\":[]}]";
        for (int i = 0; i < 5; i++) {
            ptt.processFrame(makeFrame(i, 1_100_000_000L + i * 32_000_000L));
        }
        assertEquals("کولر روشن", ptt.lastPartialTranscript());
        assertEquals(0, sink.count());

        backend.finishJson = "[]";
        assertNull(ptt.finish(1_500_000_000L));
        assertEquals(0, sink.count());
        assertEquals("empty_command", ptt.lastRejectReason());
    }

    @Test
    public void pttStreamsChunksWhileRecordingAndFinishOnlyFlushesTail() {
        FakeAsrBackend backend = new FakeAsrBackend();
        TinyAsrEngine engine = loadFakeEngine(backend);
        FakeCommandSink sink = new FakeCommandSink();
        PttSessionController ptt = new PttSessionController(engine, new SimulatedCommandGuard(2500L), sink);

        ptt.start(1_000_000_000L);
        // Five 32ms frames fill one 160ms engine chunk while the finger is still down.
        for (int i = 0; i < 5; i++) {
            ptt.processFrame(makeFrame(i, 1_100_000_000L + i * 32_000_000L));
        }
        assertEquals(1, backend.pushCalls);
        // One more frame stays buffered until release; finish flushes only that 32ms tail.
        ptt.processFrame(makeFrame(5, 1_260_000_000L));
        assertEquals(1, backend.pushCalls);
        assertEquals(0, backend.finishCalls);

        backend.finishJson = "[]";
        ptt.finish(1_500_000_000L);
        assertEquals(2, backend.pushCalls);
        assertEquals(1, backend.finishCalls);
    }

    @Test
    public void pttCancelAbortsSessionWithZeroDispatch() {
        FakeAsrBackend backend = new FakeAsrBackend();
        TinyAsrEngine engine = loadFakeEngine(backend);
        FakeCommandSink sink = new FakeCommandSink();
        PttSessionController ptt = new PttSessionController(engine, new SimulatedCommandGuard(2500L), sink);

        ptt.start(1_000_000_000L);
        ptt.cancel();
        assertEquals(PttState.IDLE, ptt.state());
        assertEquals(1L, ptt.cancelledCount());
        assertEquals(0, sink.count());
        assertEquals(1, backend.freeCalls);
    }

    @Test
    public void pttStillEnforcesSimulatedCommandGuard() {
        FakeAsrBackend backend = new FakeAsrBackend();
        TinyAsrEngine engine = loadFakeEngine(backend);
        FakeCommandSink sink = new FakeCommandSink();
        PttSessionController ptt = new PttSessionController(engine, new SimulatedCommandGuard(2500L), sink);

        ptt.start(1_000_000_000L);
        backend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"چراغ\\",\\"start\\":0.0,\\"end\\":0.3},{\\"text\\":\\"روشن\\",\\"start\\":0.3,\\"end\\":0.6},{\\"text\\":\\"نکن\\",\\"start\\":0.6,\\"end\\":1.0}]}]";
        assertNull(ptt.finish(2_000_000_000L));
        assertEquals("negation_rejected", ptt.lastRejectReason());
        assertEquals(0, sink.count());
    }

    @Test
    public void pttMaxDurationTimeoutAutoFinalizes() {
        FakeAsrBackend backend = new FakeAsrBackend();
        TinyAsrEngine engine = loadFakeEngine(backend);
        FakeCommandSink sink = new FakeCommandSink();
        PttSessionController ptt = new PttSessionController(engine, new SimulatedCommandGuard(2500L), sink, 5000L);

        ptt.start(1_000_000_000L);
        backend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"پنکه\\",\\"start\\":0.0,\\"end\\":0.3},{\\"text\\":\\"خاموش\\",\\"start\\":0.3,\\"end\\":0.8}]}]";
        VoiceCommandProposal proposal = ptt.processFrame(makeFrame(10L, 6_500_000_000L));

        assertNotNull(proposal);
        assertEquals(1L, ptt.timedOutCount());
        assertEquals(PttState.IDLE, ptt.state());
        assertEquals(1, sink.count());
    }

    @Test
    public void pttPausesAndResumesAlwaysOnWithoutConcurrentVadOrSecondEngine() {
        FakeAsrBackend asrBackend = new FakeAsrBackend();
        TinyAsrEngine sharedEngine = loadFakeEngine(asrBackend);
        StandaloneSileroVad vad = new StandaloneSileroVad(new FakeVadBackend());
        vad.loadOrFail("vad".getBytes(StandardCharsets.UTF_8), null);
        VadHandoffController handoff = new VadHandoffController();
        FakeCommandSink sink = new FakeCommandSink();
        SimulatedCommandGuard guard = new SimulatedCommandGuard(2500L);
        HybridWakeWordDetector detector = new HybridWakeWordDetector(Collections.<DedicatedKwsBackend>emptyList());
        AlwaysOnOrchestrator orchestrator = new AlwaysOnOrchestrator(
                new PreRollRingBuffer(32, 512),
                detector,
                vad,
                handoff,
                sharedEngine,
                guard,
                sink
        );
        PttSessionController ptt = new PttSessionController(sharedEngine, guard, sink);

        orchestrator.start();
        assertEquals(VoicePipelineState.STANDBY, orchestrator.state());
        assertTrue(handoff.canRunStandaloneVad());

        orchestrator.pause();
        assertFalse(handoff.canRunStandaloneVad());
        assertFalse(handoff.canRunSessionVad());

        ptt.start(1_000_000_000L);
        asrBackend.finishJson = "[{\\"type\\":\\"commit\\",\\"words\\":[{\\"text\\":\\"لامپ\\",\\"start\\":0.0,\\"end\\":0.3},{\\"text\\":\\"روشن\\",\\"start\\":0.3,\\"end\\":0.7}]}]";
        assertNotNull(ptt.finish(2_000_000_000L));

        orchestrator.resume();
        assertEquals(VoicePipelineState.STANDBY, orchestrator.state());
        assertTrue(handoff.canRunStandaloneVad());
        assertEquals(1, asrBackend.loadCalls);
        assertEquals(1, sink.count());
    }
}
`;

const PTT_SOURCES = [
  ["PttState.java", PTT_STATE],
  ["PttSessionController.java", PTT_SESSION_CONTROLLER],
];

export async function prepareTinyAsrPtt(sourceDirectory, packageName) {
  await mkdir(sourceDirectory, { recursive: true });

  for (const [fileName, template] of PTT_SOURCES) {
    await writeFile(path.join(sourceDirectory, fileName), withPackage(packageName, template));
  }
}

export async function prepareTinyAsrPttUnitTests(testDirectory, packageName) {
  await mkdir(testDirectory, { recursive: true });
  await writeFile(
    path.join(testDirectory, "PttSessionControllerTest.java"),
    withPackage(packageName, PTT_SESSION_CONTROLLER_TEST),
  );
}
