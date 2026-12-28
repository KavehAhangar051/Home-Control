import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

function withPackage(packageName, source) {
    return source.replaceAll("__PACKAGE__", packageName);
}

const TINY_ASR_MODEL_MANAGER = `package __PACKAGE__;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

public final class TinyAsrModelManager {
    public static final String MODELS_DIR_NAME = "tinyasr_models";
    public static final String VAD_FILE_NAME = "silero_vad.onnx";
    public static final long MAX_ASR_BYTES = 80L * 1024L * 1024L;
    public static final long MAX_VAD_BYTES = 16L * 1024L * 1024L;
    private static final int IO_BUFFER_BYTES = 8192;

    public static final class InstalledModelInfo {
        private final boolean installed;
        private final long sizeBytes;
        private final String sha256Hex;

        public InstalledModelInfo(boolean installed, long sizeBytes, String sha256Hex) {
            this.installed = installed;
            this.sizeBytes = sizeBytes;
            this.sha256Hex = sha256Hex == null ? "" : sha256Hex;
        }

        public boolean isInstalled() {
            return installed;
        }

        public long sizeBytes() {
            return sizeBytes;
        }

        public String sha256Hex() {
            return sha256Hex;
        }
    }

    public static final class ModelsStatus {
        private final InstalledModelInfo asr;
        private final InstalledModelInfo vad;

        public ModelsStatus(InstalledModelInfo asr, InstalledModelInfo vad) {
            this.asr = asr;
            this.vad = vad;
        }

        public InstalledModelInfo asr() {
            return asr;
        }

        public InstalledModelInfo vad() {
            return vad;
        }

        public boolean isReady() {
            return asr.isInstalled() && vad.isInstalled();
        }
    }

    private static final class CachedHash {
        final long sizeBytes;
        final long lastModifiedMs;
        final String sha256Hex;

        CachedHash(long sizeBytes, long lastModifiedMs, String sha256Hex) {
            this.sizeBytes = sizeBytes;
            this.lastModifiedMs = lastModifiedMs;
            this.sha256Hex = sha256Hex;
        }
    }

    private final File modelsDir;
    private final Map<String, CachedHash> hashCache = new HashMap<>();

    public TinyAsrModelManager(File appFilesDir) {
        if (appFilesDir == null) {
            throw new IllegalArgumentException("App files directory is required");
        }
        this.modelsDir = new File(appFilesDir, MODELS_DIR_NAME);
    }

    public File modelsDir() {
        return modelsDir;
    }

    public synchronized InstalledModelInfo installFromStream(
            InputStream input,
            String fileName,
            long expectedSizeBytes,
            String expectedSha256Hex,
            long maxBytes
    ) {
        return installFromStream(input, fileName, expectedSizeBytes, expectedSha256Hex, maxBytes, false);
    }

    public synchronized InstalledModelInfo installFromStream(
            InputStream input,
            String fileName,
            long expectedSizeBytes,
            String expectedSha256Hex,
            long maxBytes,
            boolean requireTzf3Magic
    ) {
        if (input == null) {
            throw new TinyAsrUnavailableException("model_stream_missing", "Model input stream is null");
        }
        if (!TinyAsrModelSpec.isSafeFileName(fileName)) {
            throw new TinyAsrUnavailableException("model_path_invalid", "Unsafe model file name");
        }
        if (maxBytes <= 0L) {
            throw new IllegalArgumentException("maxBytes must be positive");
        }
        ensureModelsDir();
        File target = resolveContainedFile(fileName);
        File staging = resolveContainedFile(".staging-" + UUID.randomUUID().toString() + ".tmp");

        boolean committed = false;
        long totalBytes = 0L;
        byte[] headBytes = new byte[4];
        String actualSha256;
        try {
            MessageDigest digest = newSha256();
            FileOutputStream out = new FileOutputStream(staging);
            try {
                byte[] buffer = new byte[IO_BUFFER_BYTES];
                int read;
                while ((read = input.read(buffer)) != -1) {
                    totalBytes += read;
                    long streamOffset = totalBytes - read;
                    for (int h = 0; h < read && streamOffset + h < 4; h++) {
                        headBytes[(int) (streamOffset + h)] = buffer[h];
                    }
                    if (totalBytes > maxBytes) {
                        throw new TinyAsrUnavailableException(
                                "model_too_large",
                                "Model exceeds maximum allowed size: " + maxBytes
                        );
                    }
                    digest.update(buffer, 0, read);
                    out.write(buffer, 0, read);
                }
                out.getFD().sync();
            } finally {
                out.close();
            }

            if (totalBytes == 0L) {
                throw new TinyAsrUnavailableException("model_empty", "Model stream was empty");
            }
            if (requireTzf3Magic && (totalBytes < 4L || !TinyAsrModelRegistry.hasTzf3Magic(headBytes))) {
                throw new TinyAsrUnavailableException("asr_model_format_invalid", "File is not a valid TZF3 model");
            }
            if (expectedSizeBytes > 0L && totalBytes != expectedSizeBytes) {
                throw new TinyAsrUnavailableException(
                        "model_size_mismatch",
                        "Expected " + expectedSizeBytes + " bytes, got " + totalBytes
                );
            }
            actualSha256 = toHex(digest.digest());
            if (expectedSha256Hex != null && !expectedSha256Hex.trim().isEmpty()) {
                String expected = expectedSha256Hex.trim().toLowerCase(Locale.US);
                if (!actualSha256.equals(expected)) {
                    throw new TinyAsrUnavailableException(
                            "model_sha256_mismatch",
                            "Model SHA-256 verification failed"
                    );
                }
            }

            if (!staging.renameTo(target)) {
                if (target.exists() && !target.delete()) {
                    throw new TinyAsrUnavailableException(
                            "model_commit_failed",
                            "Could not replace existing model file"
                    );
                }
                if (!staging.renameTo(target)) {
                    throw new TinyAsrUnavailableException(
                            "model_commit_failed",
                            "Could not move staged model into place"
                    );
                }
            }
            committed = true;
            hashCache.put(fileName, new CachedHash(totalBytes, target.lastModified(), actualSha256));
            return new InstalledModelInfo(true, totalBytes, actualSha256);
        } catch (IOException error) {
            throw new TinyAsrUnavailableException("model_io_error", "Failed writing model file", error);
        } finally {
            if (!committed && staging.exists()) {
                staging.delete();
            }
        }
    }

    /**
     * Validates a model file via streaming 64KB reads and hashCache so the JVM never
     * allocates the full ~34MB payload on heap before passing the path to Rust.
     */
    public synchronized File verifyModelFile(
            String fileName,
            long maxBytes,
            long expectedSizeBytes,
            String expectedSha256Hex,
            boolean requireTzf3Magic
    ) {
        if (!TinyAsrModelSpec.isSafeFileName(fileName)) {
            throw new TinyAsrUnavailableException("model_path_invalid", "Unsafe model file name");
        }
        File target = resolveContainedFile(fileName);
        if (!target.exists() || !target.isFile()) {
            throw new TinyAsrUnavailableException("model_not_installed", "Model file not installed: " + fileName);
        }
        long length = target.length();
        if (length <= 0L || length > maxBytes) {
            throw new TinyAsrUnavailableException("model_size_invalid", "Model file size out of range");
        }
        if (expectedSizeBytes > 0L && length != expectedSizeBytes) {
            throw new TinyAsrUnavailableException(
                    "asr_model_size_mismatch",
                    "Model size mismatch: expected " + expectedSizeBytes + " got " + length
            );
        }
        if (requireTzf3Magic) {
            byte[] head = new byte[4];
            try {
                FileInputStream in = new FileInputStream(target);
                try {
                    int read = in.read(head);
                    if (read < 4 || !TinyAsrModelRegistry.hasTzf3Magic(head)) {
                        throw new TinyAsrUnavailableException(
                                "asr_model_format_invalid",
                                "File is not a valid TZF3 model"
                        );
                    }
                } finally {
                    in.close();
                }
            } catch (IOException error) {
                throw new TinyAsrUnavailableException("model_io_error", "Failed reading model header", error);
            }
        }
        if (expectedSha256Hex != null && !expectedSha256Hex.trim().isEmpty()) {
            String expected = expectedSha256Hex.trim().toLowerCase(Locale.US);
            long modified = target.lastModified();
            CachedHash cached = hashCache.get(fileName);
            String actual;
            if (cached != null && cached.sizeBytes == length && cached.lastModifiedMs == modified) {
                actual = cached.sha256Hex;
            } else {
                try {
                    actual = hashFile(target, maxBytes);
                    hashCache.put(fileName, new CachedHash(length, modified, actual));
                } catch (IOException error) {
                    throw new TinyAsrUnavailableException("model_io_error", "Failed hashing model file", error);
                }
            }
            if (!actual.equals(expected)) {
                throw new TinyAsrUnavailableException("asr_model_sha256_mismatch", "Model SHA-256 mismatch");
            }
        }
        return target;
    }

    public synchronized byte[] readVerifiedBytes(String fileName, long maxBytes) {
        if (!TinyAsrModelSpec.isSafeFileName(fileName)) {
            throw new TinyAsrUnavailableException("model_path_invalid", "Unsafe model file name");
        }
        File target = resolveContainedFile(fileName);
        if (!target.exists() || !target.isFile()) {
            throw new TinyAsrUnavailableException("model_not_installed", "Model file not installed: " + fileName);
        }
        long length = target.length();
        if (length <= 0L || length > maxBytes) {
            throw new TinyAsrUnavailableException("model_size_invalid", "Model file size out of range");
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream((int) length);
        try {
            FileInputStream in = new FileInputStream(target);
            try {
                byte[] buffer = new byte[IO_BUFFER_BYTES];
                long readTotal = 0L;
                int read;
                while ((read = in.read(buffer)) != -1) {
                    readTotal += read;
                    if (readTotal > maxBytes) {
                        throw new TinyAsrUnavailableException("model_too_large", "Model grew beyond limit");
                    }
                    out.write(buffer, 0, read);
                }
            } finally {
                in.close();
            }
            return out.toByteArray();
        } catch (IOException error) {
            throw new TinyAsrUnavailableException("model_io_error", "Failed reading model file", error);
        }
    }

    public synchronized InstalledModelInfo inspectModelFile(String fileName, long maxBytes) {
        if (!TinyAsrModelSpec.isSafeFileName(fileName)) {
            throw new TinyAsrUnavailableException("model_path_invalid", "Unsafe model file name");
        }
        return inspectFile(fileName, maxBytes);
    }

    public synchronized void deleteModelFile(String fileName) {
        if (!TinyAsrModelSpec.isSafeFileName(fileName)) {
            throw new TinyAsrUnavailableException("model_path_invalid", "Unsafe model file name");
        }
        hashCache.remove(fileName);
        File target = resolveContainedFile(fileName);
        if (target.exists() && target.isFile() && !target.delete()) {
            throw new TinyAsrUnavailableException("model_delete_failed", "Could not delete model file");
        }
    }

    public synchronized ModelsStatus status() {
        return new ModelsStatus(
                inspectFile(TinyAsrModelSpec.MODEL_FILE, MAX_ASR_BYTES),
                inspectFile(VAD_FILE_NAME, MAX_VAD_BYTES)
        );
    }

    public synchronized void deleteAllModels() {
        hashCache.clear();
        if (!modelsDir.exists()) {
            return;
        }
        File[] children = modelsDir.listFiles();
        if (children == null) {
            return;
        }
        for (int i = 0; i < children.length; i++) {
            File child = children[i];
            if (child.isFile()) {
                child.delete();
            }
        }
    }

    private InstalledModelInfo inspectFile(String fileName, long maxBytes) {
        if (!modelsDir.exists()) {
            return new InstalledModelInfo(false, 0L, "");
        }
        File target = resolveContainedFile(fileName);
        if (!target.exists() || !target.isFile() || target.length() <= 0L || target.length() > maxBytes) {
            return new InstalledModelInfo(false, 0L, "");
        }
        try {
            long size = target.length();
            long modified = target.lastModified();
            CachedHash cached = hashCache.get(fileName);
            if (cached != null && cached.sizeBytes == size && cached.lastModifiedMs == modified) {
                return new InstalledModelInfo(true, size, cached.sha256Hex);
            }
            String sha = hashFile(target, maxBytes);
            hashCache.put(fileName, new CachedHash(size, modified, sha));
            return new InstalledModelInfo(true, size, sha);
        } catch (IOException error) {
            return new InstalledModelInfo(false, 0L, "");
        }
    }

    private String hashFile(File file, long maxBytes) throws IOException {
        MessageDigest digest = newSha256();
        FileInputStream in = new FileInputStream(file);
        try {
            byte[] buffer = new byte[IO_BUFFER_BYTES];
            long total = 0L;
            int read;
            while ((read = in.read(buffer)) != -1) {
                total += read;
                if (total > maxBytes) {
                    throw new IOException("Model exceeds limit while hashing");
                }
                digest.update(buffer, 0, read);
            }
        } finally {
            in.close();
        }
        return toHex(digest.digest());
    }

    private void ensureModelsDir() {
        if (!modelsDir.exists() && !modelsDir.mkdirs()) {
            throw new TinyAsrUnavailableException("model_dir_failed", "Could not create private models dir");
        }
    }

    private File resolveContainedFile(String fileName) {
        try {
            String base = modelsDir.getCanonicalPath() + File.separator;
            File candidate = new File(modelsDir, fileName);
            String resolved = candidate.getCanonicalPath();
            if (!resolved.startsWith(base)) {
                throw new TinyAsrUnavailableException("model_path_invalid", "Resolved path escapes models dir");
            }
            return candidate;
        } catch (IOException error) {
            throw new TinyAsrUnavailableException("model_path_invalid", "Canonical path check failed", error);
        }
    }

    private static MessageDigest newSha256() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 unavailable", error);
        }
    }

    private static String toHex(byte[] hash) {
        StringBuilder sb = new StringBuilder(hash.length * 2);
        for (int i = 0; i < hash.length; i++) {
            sb.append(String.format(Locale.US, "%02x", hash[i] & 0xff));
        }
        return sb.toString();
    }
}
`;

const TINY_ASR_SIMULATION_CONTROLLER = `package __PACKAGE__;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.os.Build;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import androidx.core.content.ContextCompat;
import java.util.Collections;
import java.util.List;
import java.util.ArrayDeque;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

public final class TinyAsrSimulationController {
    private static final int FRAME_SAMPLES = 512;

    private final Context appContext;
    private final TinyAsrModelManager modelManager;
    private final FakeCommandSink fakeSink = new FakeCommandSink();
    private final RoutingCommandSink routingSink = new RoutingCommandSink();
    private final AtomicBoolean running = new AtomicBoolean(false);
    private final AtomicBoolean stopRequested = new AtomicBoolean(false);

    private Thread workerThread = null;
    private Thread captureThread = null;
    private static final int AUDIO_QUEUE_CAPACITY = 64;
    private final AudioFrame[] audioQueue = new AudioFrame[AUDIO_QUEUE_CAPACITY];
    private final Object audioQueueLock = new Object();
    private int audioQueueHead = 0;
    private int audioQueueTail = 0;
    private int audioQueueSize = 0;
    private volatile long framesDropped = 0L;
    private AudioRecordOwner audioOwner = null;
    private StandaloneSileroVad standaloneVad = null;
    private TinyAsrEngine asrEngine = null;
    private HybridWakeWordDetector wakeDetector = null;
    private AlwaysOnOrchestrator orchestrator = null;
    private volatile long framesProcessed = 0L;
    private volatile String lastErrorCode = "";
    private volatile String lastErrorMessage = "";
    private volatile int lastEngineVersion = -1;
    private volatile String[] customBiasPhrases = new String[0];
    private volatile float customBiasWeight = DEFAULT_BIAS_WEIGHT;
    private volatile String[] knownCommandPhrases = new String[0];
    private volatile PttSessionController pttController = null;
    private volatile boolean pttOnlyMode = false;
    // Shared warm models: loaded once on the TinyAsrModelLoad thread and kept resident
    // so a PTT press never pays disk read + hash verify + native init on the press path.
    private static final int MODEL_STATE_NOT_LOADED = 0;
    private static final int MODEL_STATE_LOADING = 1;
    private static final int MODEL_STATE_READY = 2;
    private static final int MODEL_STATE_FAILED = 3;
    private static final int MODEL_AWAIT_TIMEOUT_MS = 20000;
    private static final int PTT_BUFFER_MAX_FRAMES = 150;
    private final ExecutorService modelLoadExecutor = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "TinyAsrModelLoad");
        thread.setDaemon(true);
        return thread;
    });
    private volatile int modelsState = MODEL_STATE_NOT_LOADED;
    private volatile String modelsErrorCode = "";
    private final ExecutorService hapticExecutor = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "TinyAsrWakeHaptic");
        thread.setDaemon(true);
        return thread;
    });
    private volatile boolean wakeHapticEnabled = true;
    private volatile TinyAsrEngine sharedAsrEngine = null;
    private volatile StandaloneSileroVad sharedVad = null;
    private final ArrayDeque<AudioFrame> pttBuffer = new ArrayDeque<>();
    private volatile boolean pttBuffering = false;
    private volatile long pttBufferStartNs = -1L;
    private boolean resumeAlwaysOnAfterPtt = false;
    private DeviceComputeProfile activeComputeProfile = null;
    // Cached wake-word state: the status stream fires for every partial (up to ~8x per second)
    // and each event reads shared prefs, builds the bias array and re-selects the wake mode.
    // Caching these per config change keeps the hot path O(1); they are invalidated whenever the
    // wake-word configuration or custom bias phrases change.
    private volatile WakeWordConfig cachedWakeWordConfig = null;
    private volatile String[] cachedMergedBiasPhrases = null;
    private volatile WakeWordModeSelection cachedWakeWordModeSelection = null;
    private volatile TinyAsrModelDescriptor cachedActiveModelDescriptor = null;
    private volatile boolean pendingPinBigCores = false;
    private volatile int pinnedBigCoresCount = 0;

    public TinyAsrSimulationController(Context context) {
        this.appContext = context.getApplicationContext();
        this.modelManager = new TinyAsrModelManager(this.appContext.getFilesDir());
        for (int i = 0; i < audioQueue.length; i++) {
            audioQueue[i] = new AudioFrame(FRAME_SAMPLES);
        }
    }

    public TinyAsrModelManager modelManager() {
        return modelManager;
    }

    public synchronized DeviceComputeProfile currentComputeProfile() {
        if (activeComputeProfile == null) {
            activeComputeProfile = DeviceComputeProfileResolver.resolve(
                    DeviceHardwareProbe.probe(appContext),
                    DeviceComputeProfileStore.loadPreset(appContext),
                    DeviceComputeProfileStore.loadBenchmarkedThreads(appContext)
            );
        }
        return activeComputeProfile;
    }

    public synchronized void updateComputePreset(String presetName) {
        PerformancePreset preset = DeviceComputeProfileStore.parsePreset(presetName);
        DeviceComputeProfileStore.savePreset(appContext, preset);
        DeviceComputeProfile refreshed = DeviceComputeProfileResolver.resolve(
                DeviceHardwareProbe.probe(appContext),
                preset,
                DeviceComputeProfileStore.loadBenchmarkedThreads(appContext)
        );
        activeComputeProfile = refreshed;
        if (orchestrator != null) {
            orchestrator.setDecodeParams(refreshed.alwaysOnBeam(), refreshed.lowCpu());
            // Re-apply the timing windows too: switching presets in the UI must not
            // leave a slow tier window running against the fast decode params.
            orchestrator.setTiming(refreshed.maxWakeWindowMs(), refreshed.commandWindowMs());
        }
        if (pttController != null) {
            pttController.setDecodeParams(refreshed.pttBeam(), refreshed.lowCpu());
        }
    }

    public int pinnedBigCoresCount() {
        return pinnedBigCoresCount;
    }

    private static final int MIN_PRE_ROLL_FRAMES = 22; // ~704ms @ 16kHz / 512 samples
    // Context bias weight 2.0 (was 1.5): nudges the decoder toward home device
    // names and verbs in noisy 5-10m audio without overriding clear acoustics.
    private static final float DEFAULT_BIAS_WEIGHT = 2.0f;
    private static final String[] BASE_HOME_BIAS_PHRASES = new String[] {
            "چراغ", "لامپ", "پنکه", "کولر", "پریز", "پرده", "بخاری", "تلویزیون",
            "پذیرایی", "آشپزخانه", "اتاق", "روشن", "خاموش", "باز", "بسته",
            "ببند", "روشنش", "خاموشش", "کن", "کنش", "بزن", "قطع", "وصل"
    };

    public interface StatusCallback {
        void onStatusChanged(String reason);
    }

    public interface WakeDetectedCallback {
        void onWakeDetected(long wakeEventId, long timestampNs);
    }

    public interface ProposalCallback {
        void onProposalDispatched(VoiceCommandProposal proposal);
    }

    private static final long PROPOSAL_ACK_TIMEOUT_MS = 900L;
    private static final int MAX_ACKED_PROPOSAL_KEYS = 64;
    private final ScheduledExecutorService proposalWatchdogExecutor =
            Executors.newSingleThreadScheduledExecutor(runnable -> {
                Thread thread = new Thread(runnable, "TinyAsrProposalWatchdog");
                thread.setDaemon(true);
                return thread;
            });
    private final ConcurrentHashMap<String, ScheduledFuture<?>> pendingProposalWatchdogs =
            new ConcurrentHashMap<>();
    private final ArrayDeque<String> ackedProposalKeys = new ArrayDeque<>();
    private final Object ackedProposalLock = new Object();
    private final AtomicLong backgroundFallbackCount = new AtomicLong(0L);

    private volatile StatusCallback statusCallback = null;
    private volatile WakeDetectedCallback wakeDetectedCallback = null;
    private volatile ProposalCallback proposalCallback = null;

    public synchronized void setStatusCallback(StatusCallback callback) {
        this.statusCallback = callback;
    }

    public synchronized void setProposalCallback(ProposalCallback callback) {
        this.proposalCallback = callback;
    }

    public void clearProposalCallbackIfCurrent(ProposalCallback expected) {
        if (proposalCallback == expected) {
            proposalCallback = null;
        }
    }

    /**
     * Records JS receipt of a command proposal and cancels its native fallback watchdog.
     */
    public boolean acknowledgeProposal(String key) {
        if (key == null || key.trim().isEmpty()) {
            return false;
        }
        String trimmed = key.trim();
        synchronized (ackedProposalLock) {
            if (!ackedProposalKeys.contains(trimmed)) {
                while (ackedProposalKeys.size() >= MAX_ACKED_PROPOSAL_KEYS) {
                    ackedProposalKeys.pollFirst();
                }
                ackedProposalKeys.addLast(trimmed);
            }
        }
        ScheduledFuture<?> future = pendingProposalWatchdogs.remove(trimmed);
        if (future != null) {
            future.cancel(false);
            return true;
        }
        return false;
    }

    public long backgroundFallbackCount() {
        return backgroundFallbackCount.get();
    }

    private boolean isProposalAcknowledged(String key) {
        synchronized (ackedProposalLock) {
            return ackedProposalKeys.contains(key);
        }
    }

    private void scheduleProposalFallbackWatchdog(final VoiceCommandProposal proposal) {
        final String key = proposal.timestampNs() + ":" + proposal.commandText();
        if (isProposalAcknowledged(key)) {
            return;
        }
        try {
            ScheduledFuture<?> existing = pendingProposalWatchdogs.remove(key);
            if (existing != null) {
                existing.cancel(false);
            }
            ScheduledFuture<?> future = proposalWatchdogExecutor.schedule(() -> {
                pendingProposalWatchdogs.remove(key);
                if (isProposalAcknowledged(key)) {
                    return;
                }
                // WebView was still registered but throttled/frozen and failed to ACK
                // within the deadline: hand the exact proposal to the bounded native executor.
                backgroundFallbackCount.incrementAndGet();
                TinyAsrBackgroundExecutor.dispatch(appContext, proposal);
            }, PROPOSAL_ACK_TIMEOUT_MS, TimeUnit.MILLISECONDS);
            pendingProposalWatchdogs.put(key, future);
            // Re-check in case ACK raced between the initial check and map insert.
            if (isProposalAcknowledged(key)) {
                ScheduledFuture<?> removed = pendingProposalWatchdogs.remove(key);
                if (removed != null) {
                    removed.cancel(false);
                }
            }
        } catch (RuntimeException ignored) {
            // Watchdog failure must never affect the audio thread.
        }
    }

    public synchronized void setWakeDetectedCallback(WakeDetectedCallback callback) {
        this.wakeDetectedCallback = callback;
        if (orchestrator != null) {
            orchestrator.setWakeDetectedListener(
                callback == null ? null : callback::onWakeDetected);
        }
    }

    private void notifyStatus(String reason) {
        StatusCallback cb = statusCallback;
        if (cb != null) {
            cb.onStatusChanged(reason);
        }
    }

    /**
     * Feeds proposals into the existing simulated history. Delivers the exact proposal to
     * the WebView callback when present (guarded by an ACK watchdog for frozen WebViews),
     * and dispatches directly to the bounded native executor when no WebView is attached.
     */
    private final class RoutingCommandSink implements VoiceCommandSink {
        @Override
        public boolean isSimulatedOnly() {
            return true;
        }

        @Override
        public void dispatch(VoiceCommandProposal proposal) {
            fakeSink.dispatch(proposal);
            if (proposal == null) {
                return;
            }
            ProposalCallback pcb = proposalCallback;
            if (pcb != null) {
                pcb.onProposalDispatched(proposal);
            }
            if ("voice_always_on".equals(proposal.origin())
                    && statusCallback == null) {
                TinyAsrBackgroundExecutor.dispatch(appContext, proposal);
            } else if ("voice_always_on".equals(proposal.origin())) {
                scheduleProposalFallbackWatchdog(proposal);
            }
        }
    }

    public synchronized long earlyWakeCount() {
        return orchestrator == null ? 0L : orchestrator.earlyWakeCount();
    }

    public synchronized long wakeEventCount() {
        return orchestrator == null ? 0L : orchestrator.wakeEventCount();
    }

    public synchronized long fastNoiseCancelCount() {
        return orchestrator == null ? 0L : orchestrator.fastNoiseCancelCount();
    }

    private WakeWordConfig wakeWordConfigSnapshot() {
        if (cachedWakeWordConfig == null) {
            cachedWakeWordConfig = WakeWordConfigStore.load(appContext);
        }
        return cachedWakeWordConfig;
    }

    private String[] mergedBiasPhrases() {
        if (cachedMergedBiasPhrases == null) {
            cachedMergedBiasPhrases = buildContextBiasPhrases(wakeWordConfigSnapshot());
        }
        return cachedMergedBiasPhrases;
    }

    private WakeWordModeSelection wakeWordModeSelectionSnapshot() {
        if (cachedWakeWordModeSelection == null) {
            WakeWordConfig cfg = wakeWordConfigSnapshot();
            List<DedicatedKwsBackend> available = OpenWakeWordKwsBackend.canServe(appContext, cfg)
                    ? Collections.<DedicatedKwsBackend>singletonList(new WakeModeProbeBackend(cfg.phrase()))
                    : Collections.<DedicatedKwsBackend>emptyList();
            cachedWakeWordModeSelection = WakeWordModeSelector.select(cfg, available);
        }
        return cachedWakeWordModeSelection;
    }

    /** Lightweight marker used only for mode status reporting without loading ONNX sessions. */
    private static final class WakeModeProbeBackend implements DedicatedKwsBackend {
        private final String supportedNormalized;

        WakeModeProbeBackend(String phrase) {
            this.supportedNormalized = PersianWakePhraseMatcher.normalize(phrase);
        }

        @Override
        public String backendId() {
            return OpenWakeWordAssets.BACKEND_ID;
        }

        @Override
        public boolean matchesPhrase(String normalizedPhrase) {
            return supportedNormalized.equals(normalizedPhrase);
        }

        @Override
        public float processFrame(AudioFrame frame) {
            return 0.0f;
        }

        @Override
        public void reset() {
        }

        @Override
        public void release() {
        }
    }

    private void invalidateWakeWordCaches() {
        cachedWakeWordConfig = null;
        cachedMergedBiasPhrases = null;
        cachedWakeWordModeSelection = null;
    }

    private String[] buildContextBiasPhrases(WakeWordConfig cfg) {
        java.util.LinkedHashSet<String> set = new java.util.LinkedHashSet<>();
        if (cfg != null && cfg.enabled()) {
            String phrase = cfg.phrase().trim();
            if (!phrase.isEmpty()) {
                set.add(phrase);
            }
        }
        String[] custom = customBiasPhrases;
        for (int i = 0; i < custom.length && set.size() < 64; i++) {
            String phrase = custom[i];
            if (phrase != null && !phrase.trim().isEmpty()) {
                set.add(phrase.trim());
            }
        }
        for (int i = 0; i < BASE_HOME_BIAS_PHRASES.length && set.size() < 64; i++) {
            set.add(BASE_HOME_BIAS_PHRASES[i]);
        }
        return set.toArray(new String[0]);
    }

    public synchronized void updateCustomBiasPhrases(String[] phrases, float weight) {
        if (phrases == null) {
            this.customBiasPhrases = new String[0];
        } else {
            int len = Math.min(64, phrases.length);
            String[] copy = new String[len];
            System.arraycopy(phrases, 0, copy, 0, len);
            this.customBiasPhrases = copy;
        }
        if (!Float.isNaN(weight) && !Float.isInfinite(weight) && weight > 0.0f) {
            this.customBiasWeight = Math.min(10.0f, weight);
        }
        cachedMergedBiasPhrases = null;
        String[] merged = mergedBiasPhrases();
        if (orchestrator != null) {
            orchestrator.setContextBias(merged, this.customBiasWeight);
        }
        if (pttController != null) {
            pttController.setContextBias(merged, this.customBiasWeight);
        }
    }

    /** Updates read-only command phrases used solely for streaming end-of-command detection. */
    public synchronized void updateKnownCommandPhrases(String[] phrases) {
        if (phrases == null || phrases.length == 0) {
            this.knownCommandPhrases = new String[0];
        } else {
            int len = Math.min(256, phrases.length);
            String[] copy = new String[len];
            System.arraycopy(phrases, 0, copy, 0, len);
            this.knownCommandPhrases = copy;
        }
        if (orchestrator != null) {
            orchestrator.setKnownCommandPhrases(this.knownCommandPhrases);
        }
    }

    public synchronized int activeBiasPhraseCount() {
        return mergedBiasPhrases().length;
    }

    public synchronized TinyAsrModelDescriptor activeModelDescriptor() {
        if (cachedActiveModelDescriptor == null) {
            cachedActiveModelDescriptor = TinyAsrModelRegistry.getOrDefault(
                    TinyAsrActiveModelStore.loadActiveModelId(appContext)
            );
        }
        return cachedActiveModelDescriptor;
    }

    public synchronized TinyAsrModelDescriptor setActiveModel(String modelId) {
        if (running.get() || (pttController != null && pttController.isRecording())) {
            throw new IllegalStateException("Stop active session before switching model");
        }
        TinyAsrModelDescriptor saved = TinyAsrActiveModelStore.saveActiveModelId(appContext, modelId);
        cachedActiveModelDescriptor = saved;
        clearStaleModelError();
        invalidateSharedModelsLocked();
        if (modelsState != MODEL_STATE_LOADING) {
            modelsState = MODEL_STATE_NOT_LOADED;
            modelsErrorCode = "";
        }
        preloadModelsAsync();
        return saved;
    }

    // A failed start records asr/vad_model_not_installed; once the missing file is
    // installed that error is stale and must not stick to every later status.
    public synchronized void clearStaleModelError() {
        boolean asrInstalled = modelManager.inspectModelFile(
                activeModelDescriptor().fileName(), TinyAsrModelManager.MAX_ASR_BYTES).isInstalled();
        boolean vadInstalled = modelManager.status().vad().isInstalled();
        if (("asr_model_not_installed".equals(lastErrorCode) && asrInstalled)
                || ("vad_model_not_installed".equals(lastErrorCode) && vadInstalled)) {
            lastErrorCode = "";
            lastErrorMessage = "";
        }
    }

    public synchronized void deleteModel(String modelId) {
        TinyAsrModelDescriptor descriptor = TinyAsrModelRegistry.findById(modelId);
        if (descriptor == null) {
            throw new TinyAsrUnavailableException("asr_model_unknown", "Unsupported model id: " + modelId);
        }
        if (descriptor.id().equals(activeModelDescriptor().id())
                && (running.get() || (pttController != null && pttController.isRecording()))) {
            throw new IllegalStateException("Stop active session before deleting active model");
        }
        modelManager.deleteModelFile(descriptor.fileName());
        if (descriptor.id().equals(activeModelDescriptor().id())) {
            invalidateSharedModelsLocked();
            if (modelsState != MODEL_STATE_LOADING) {
                modelsState = MODEL_STATE_NOT_LOADED;
                modelsErrorCode = "";
            }
        }
    }

    public synchronized boolean isRunning() {
        return running.get();
    }

    public synchronized String lastErrorCode() {
        return lastErrorCode;
    }

    public String lastErrorMessage() {
        return lastErrorMessage;
    }

    public int loadedEngineVersion() {
        return lastEngineVersion;
    }

    public void reportExternalError(String code, String message) {
        lastErrorCode = (code == null || code.trim().isEmpty()) ? "voice_error" : code.trim();
        lastErrorMessage = message == null ? "" : message.trim();
        StatusCallback cb = statusCallback;
        if (cb != null) {
            cb.onStatusChanged("error");
        }
    }

    private static String describeThrowable(Throwable error) {
        if (error == null) {
            return "";
        }
        String msg = error.getMessage();
        String kind = error.getClass().getSimpleName();
        return (msg == null || msg.trim().isEmpty()) ? kind : (kind + ": " + msg.trim());
    }

    public long framesProcessed() {
        return framesProcessed;
    }

    public long framesDropped() {
        return framesDropped;
    }

    public synchronized long vadChunksSkipped() {
        return standaloneVad == null ? 0L : standaloneVad.chunksSkipped();
    }

    public synchronized void setWakeHapticEnabled(boolean enabled) {
        wakeHapticEnabled = enabled;
    }

    public void setKeepAliveOnAppClosed(boolean enabled) {
        WakeWordConfigStore.setContinueWhenAppClosed(appContext, enabled);
    }

    public boolean isKeepAliveOnAppClosed() {
        return WakeWordConfigStore.shouldContinueWhenAppClosed(appContext);
    }

    // Wake acknowledgment lives in the controller (kept alive by the foreground
    // service) so the buzz fires even when the WebView/activity is gone and no
    // JS listener remains. Runs on its own thread: never blocks the audio path.
    private void vibrateSoftWake() {
        if (!wakeHapticEnabled) {
            return;
        }
        try {
            hapticExecutor.execute(() -> {
                try {
                    Vibrator vibrator = (Vibrator) appContext.getSystemService(Context.VIBRATOR_SERVICE);
                    if (vibrator != null && vibrator.hasVibrator()) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            vibrator.vibrate(VibrationEffect.createOneShot(60L, 100));
                        } else {
                            vibrator.vibrate(32L);
                        }
                    }
                } catch (RuntimeException | LinkageError ignored) {
                }
            });
        } catch (RuntimeException ignored) {
        }
    }

    public synchronized WakeWordConfig currentWakeWordConfig() {
        return wakeWordConfigSnapshot();
    }

    public synchronized WakeWordConfig.PhraseValidationResult updateWakeWordConfig(
            boolean enabled,
            String phrase,
            float sensitivity
    ) {
        WakeWordConfig.PhraseValidationResult validation = WakeWordConfig.validatePhrase(phrase);
        if (!validation.isValid()) {
            return validation;
        }
        WakeWordConfig updated = new WakeWordConfig(
                enabled,
                phrase,
                null,
                sensitivity,
                WakeWordConfig.DEFAULT_DEBOUNCE_MS,
                WakeWordConfig.DEFAULT_COMMAND_WINDOW_MS,
                WakeWordConfig.DEFAULT_PRE_ROLL_FRAMES
        );
        WakeWordConfigStore.save(appContext, updated);
        invalidateWakeWordCaches();
        if (orchestrator != null) {
            orchestrator.configureWakeWord(updated);
            // configureWakeWord resets the command window from config; re-apply the device profile timing.
            if (activeComputeProfile != null) {
                orchestrator.setTiming(activeComputeProfile.maxWakeWindowMs(), activeComputeProfile.commandWindowMs());
            }
            orchestrator.setContextBias(buildContextBiasPhrases(updated), this.customBiasWeight);
        }
        if (pttController != null) {
            pttController.setContextBias(buildContextBiasPhrases(updated), this.customBiasWeight);
        }
        return validation;
    }

    public int activeAudioSessionId() {
        AudioRecordOwner owner = this.audioOwner;
        return owner == null ? -1 : owner.audioSessionId();
    }

    public String preflightErrorCode() {
        if (ContextCompat.checkSelfPermission(appContext, Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            return "record_audio_permission_denied";
        }
        TinyAsrModelDescriptor activeModel = activeModelDescriptor();
        TinyAsrModelManager.InstalledModelInfo asrInfo =
                modelManager.inspectModelFile(activeModel.fileName(), TinyAsrModelManager.MAX_ASR_BYTES);
        if (!asrInfo.isInstalled()) {
            return "asr_model_not_installed";
        }
        if (!modelManager.status().vad().isInstalled()) {
            return "vad_model_not_installed";
        }
        return "";
    }

    public boolean isModelsReady() {
        return modelsState == MODEL_STATE_READY;
    }

    public boolean isModelsLoading() {
        return modelsState == MODEL_STATE_LOADING;
    }

    /**
     * Starts the one-time background model warm-up (disk read, hash verify and native
     * load) if it is not already running or done. Returns immediately; the audio path
     * never waits on this except the always-on service start, which awaits readiness
     * on its service thread.
     */
    public void preloadModelsAsync() {
        synchronized (this) {
            if (modelsState == MODEL_STATE_READY || modelsState == MODEL_STATE_LOADING) {
                return;
            }
            ensureSharedShellsLocked();
            modelsState = MODEL_STATE_LOADING;
            modelsErrorCode = "";
        }
        try {
            modelLoadExecutor.execute(this::loadSharedModels);
        } catch (RuntimeException rejected) {
            synchronized (this) {
                if (modelsState == MODEL_STATE_LOADING) {
                    modelsState = MODEL_STATE_NOT_LOADED;
                }
            }
        }
    }

    private void loadSharedModels() {
        TinyAsrModelDescriptor activeModel;
        String loadingModelId = "";
        TinyAsrEngine engine;
        StandaloneSileroVad vad;
        try {
            activeModel = activeModelDescriptor();
            loadingModelId = activeModel.id();
            DeviceComputeProfile profile = currentComputeProfile();
            java.io.File asrFile = modelManager.verifyModelFile(
                    activeModel.fileName(),
                    TinyAsrModelManager.MAX_ASR_BYTES,
                    activeModel.expectedSizeBytes(),
                    activeModel.hasPinnedSha256() ? activeModel.expectedSha256() : null,
                    true
            );
            java.io.File vadFile = modelManager.verifyModelFile(
                    TinyAsrModelManager.VAD_FILE_NAME,
                    TinyAsrModelManager.MAX_VAD_BYTES,
                    -1L,
                    null,
                    false
            );
            engine = sharedAsrEngine;
            vad = sharedVad;
            if (engine == null || vad == null) {
                synchronized (this) {
                    ensureSharedShellsLocked();
                    engine = sharedAsrEngine;
                    vad = sharedVad;
                }
            }
            vad.loadFromFileOrFail(vadFile);
            engine.loadVerifiedModelFiles(asrFile, vadFile, profile.pttThreads());
            try {
                lastEngineVersion = engine.engineVersion();
            } catch (LinkageError | RuntimeException ignored) {
                lastEngineVersion = -1;
            }
        } catch (LinkageError error) {
            failSharedModelLoad("native_library_incompatible", error);
            return;
        } catch (RuntimeException error) {
            String code = error instanceof TinyAsrUnavailableException
                    ? ((TinyAsrUnavailableException) error).errorCode()
                    : (error instanceof VadUnavailableException
                            ? ((VadUnavailableException) error).errorCode()
                            : "tinyasr_load_failed");
            failSharedModelLoad(code, error);
            return;
        }
        TinyAsrModelDescriptor currentModel = cachedActiveModelDescriptor;
        boolean staleLoad = currentModel == null || !loadingModelId.equals(currentModel.id());
        if (!staleLoad) {
            // Publish readiness before taking the lock so an awaiting always-on
            // start (which polls while holding it) can observe and release it.
            modelsErrorCode = "";
            modelsState = MODEL_STATE_READY;
        }
        synchronized (this) {
            if (staleLoad) {
                modelsState = MODEL_STATE_NOT_LOADED;
                modelsErrorCode = "";
                invalidateSharedModelsLocked();
            }
            this.notifyAll();
        }
        if (staleLoad) {
            // The selection changed mid-load: warm the newly selected model now.
            preloadModelsAsync();
            return;
        }
        notifyStatus("models_preloaded");
    }

    private void failSharedModelLoad(String code, Throwable error) {
        lastErrorCode = code;
        lastErrorMessage = describeThrowable(error);
        TinyAsrEngine engineToClose = sharedAsrEngine;
        StandaloneSileroVad vadToClose = sharedVad;
        try {
            if (vadToClose != null) {
                vadToClose.close();
            }
        } catch (LinkageError | RuntimeException ignored) {
        }
        try {
            if (engineToClose != null) {
                engineToClose.closeModels();
            }
        } catch (LinkageError | RuntimeException ignored) {
        }
        modelsErrorCode = code;
        modelsState = MODEL_STATE_FAILED;
        synchronized (this) {
            sharedAsrEngine = null;
            sharedVad = null;
            this.notifyAll();
        }
        StatusCallback cb = statusCallback;
        if (cb != null) {
            cb.onStatusChanged("error");
        }
    }

    private boolean awaitSharedModelsReady() {
        long deadlineNs = System.nanoTime() + (long) MODEL_AWAIT_TIMEOUT_MS * 1000000L;
        synchronized (this) {
            while (System.nanoTime() < deadlineNs) {
                int state = modelsState;
                if (state == MODEL_STATE_READY) {
                    return true;
                }
                if (state == MODEL_STATE_FAILED) {
                    return false;
                }
                long remainingMs = (deadlineNs - System.nanoTime()) / 1000000L;
                if (remainingMs <= 0L) {
                    break;
                }
                try {
                    // Release the controller monitor while waiting so status, PTT
                    // and settings calls do not block behind model loading.
                    this.wait(remainingMs);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    return false;
                }
            }
        }
        return modelsState == MODEL_STATE_READY;
    }

    private void ensureSharedShellsLocked() {
        if (sharedVad == null) {
            sharedVad = new StandaloneSileroVad(new TinyAsrVadBridge());
        }
        if (sharedAsrEngine == null) {
            sharedAsrEngine = new TinyAsrEngine(new TinyAsrEngineBridge());
        }
    }

    private void invalidateSharedModelsLocked() {
        TinyAsrEngine engineToClose = sharedAsrEngine;
        StandaloneSileroVad vadToClose = sharedVad;
        sharedAsrEngine = null;
        sharedVad = null;
        if (engineToClose != null) {
            try {
                engineToClose.closeModels();
            } catch (LinkageError | RuntimeException ignored) {
            }
        }
        if (vadToClose != null) {
            try {
                vadToClose.close();
            } catch (LinkageError | RuntimeException ignored) {
            }
        }
    }

    public void clearStatusCallbackIfCurrent(StatusCallback expected) {
        if (statusCallback == expected) {
            statusCallback = null;
        }
    }

    public void clearWakeDetectedCallbackIfCurrent(WakeDetectedCallback expected) {
        if (wakeDetectedCallback == expected) {
            wakeDetectedCallback = null;
            synchronized (this) {
                if (orchestrator != null) {
                    orchestrator.setWakeDetectedListener(null);
                }
            }
        }
    }

    public void stopUnlessForegroundServiceRunning() {
        if (!TinyAsrForegroundService.isServiceRunning()) {
            stopSimulation();
        }
    }

    public synchronized void startSimulation() {
        if (running.get()) {
            return;
        }
        TinyAsrBackgroundExecutor.restoreSnapshot(appContext);
        openPipeline(true);
        startWorker();
    }

    public synchronized void startPtt() {
        PttSessionController ptt = pttController;
        if (ptt != null && ptt.isRecording()) {
            return;
        }
        if (running.get() && !pttOnlyMode && orchestrator != null && ptt != null) {
            // Always-on simulation is running: pause it and reuse the same engine and AudioRecordOwner.
            lastErrorCode = "";
            lastErrorMessage = "";
            orchestrator.pause();
            try {
                ptt.start(SystemClock.elapsedRealtimeNanos());
            } catch (RuntimeException error) {
                lastErrorCode = pttErrorCode(error);
                orchestrator.resume();
                throw error;
            }
            resumeAlwaysOnAfterPtt = true;
            notifyStatus("ptt_started");
            return;
        }
        if (running.get()) {
            // A PTT-only session is already running.
            return;
        }
        openPipeline(false);
        pttOnlyMode = true;
        try {
            if (modelsState == MODEL_STATE_READY) {
                pttController.start(SystemClock.elapsedRealtimeNanos());
            } else {
                // Models are still warming on the loader thread: capture starts now
                // and the worker buffers frames, then starts the session backdated
                // to this press instant and replays the buffer (see runLoop).
                pttBuffer.clear();
                pttBufferStartNs = SystemClock.elapsedRealtimeNanos();
                pttBuffering = true;
            }
        } catch (RuntimeException error) {
            lastErrorCode = pttErrorCode(error);
            releaseResources();
            throw error;
        }
        startWorker();
        notifyStatus("ptt_started");
    }

    private String pttErrorCode(RuntimeException error) {
        if (error instanceof TinyAsrUnavailableException) {
            return ((TinyAsrUnavailableException) error).errorCode();
        }
        return "ptt_start_failed";
    }

    private void openPipeline(boolean alwaysOn) {
        lastErrorCode = "";
        lastErrorMessage = "";
        int permission = ContextCompat.checkSelfPermission(appContext, Manifest.permission.RECORD_AUDIO);
        if (permission != PackageManager.PERMISSION_GRANTED) {
            lastErrorCode = "record_audio_permission_denied";
            throw new IllegalStateException("RECORD_AUDIO permission is required");
        }
        TinyAsrModelDescriptor activeModel = activeModelDescriptor();
        TinyAsrModelManager.ModelsStatus status = modelManager.status();
        TinyAsrModelManager.InstalledModelInfo asrInfo =
                modelManager.inspectModelFile(activeModel.fileName(), TinyAsrModelManager.MAX_ASR_BYTES);
        if (!asrInfo.isInstalled()) {
            lastErrorCode = "asr_model_not_installed";
            throw new TinyAsrUnavailableException("asr_model_not_installed", activeModel.displayName() + " is not installed");
        }
        if (!status.vad().isInstalled()) {
            lastErrorCode = "vad_model_not_installed";
            throw new TinyAsrUnavailableException("vad_model_not_installed", "silero_vad.onnx is not installed");
        }

        DeviceComputeProfile profile = currentComputeProfile();

        // Adopt the shared warm models. The heavy disk read + hash verify + native
        // load runs once on the TinyAsrModelLoad thread (see preloadModelsAsync);
        // the always-on start awaits readiness on its service thread, while the
        // PTT path proceeds immediately and buffers mic frames until READY.
        TinyAsrEngine newAsr;
        StandaloneSileroVad newVad;
        synchronized (this) {
            ensureSharedShellsLocked();
            newAsr = sharedAsrEngine;
            newVad = sharedVad;
        }
        if (modelsState == MODEL_STATE_READY) {
            newAsr.setThreads(alwaysOn ? profile.alwaysOnThreads() : profile.pttThreads());
        } else {
            preloadModelsAsync();
            if (alwaysOn && awaitSharedModelsReady()) {
                newAsr.setThreads(profile.alwaysOnThreads());
            }
        }
        if (alwaysOn && modelsState != MODEL_STATE_READY) {
            String code = modelsErrorCode.isEmpty() ? "tinyasr_models_not_loaded" : modelsErrorCode;
            lastErrorCode = code;
            throw new TinyAsrUnavailableException(code, "TinyASR models are not loaded");
        }

        AudioManager manager = (AudioManager) appContext.getSystemService(Context.AUDIO_SERVICE);
        stopRequested.set(false);
        resetAudioQueue();
        framesDropped = 0L;
        AudioRecordOwner opened = AudioRecordOwner.open(appContext, manager, 16000 * 2, stopRequested);
        if (opened == null) {
            lastErrorCode = "audio_record_open_failed";
            throw new IllegalStateException("AudioRecordOwner failed to open microphone");
        }

        // One guard, one sink and one engine are shared by the always-on orchestrator and the PTT session.
        SimulatedCommandGuard guard = new SimulatedCommandGuard(SimulatedCommandGuard.DEFAULT_COOLDOWN_MS);
        HybridWakeWordDetector newDetector = null;
        AlwaysOnOrchestrator newOrchestrator = null;
        try {
            if (alwaysOn) {
                WakeWordConfig wakeConfig = wakeWordConfigSnapshot();
                newDetector = new HybridWakeWordDetector(
                        OpenWakeWordKwsBackend.buildBackends(appContext, wakeConfig)
                );
                newDetector.configure(wakeConfig);
                newOrchestrator = new AlwaysOnOrchestrator(
                        new PreRollRingBuffer(Math.max(MIN_PRE_ROLL_FRAMES, wakeConfig.preRollFrames()), FRAME_SAMPLES),
                        newDetector,
                        newVad,
                        new VadHandoffController(),
                        newAsr,
                        guard,
                        routingSink
                );
                newOrchestrator.configureWakeWord(wakeConfig);
                newOrchestrator.setDecodeParams(profile.alwaysOnBeam(), profile.lowCpu());
                newOrchestrator.setActiveLanguage(activeModel.defaultLanguage());
                newOrchestrator.setTiming(profile.maxWakeWindowMs(), profile.commandWindowMs());
                newOrchestrator.setContextBias(buildContextBiasPhrases(wakeConfig), customBiasWeight);
                newOrchestrator.setKnownCommandPhrases(knownCommandPhrases);
                newOrchestrator.setStatusListener(reason -> {
                    StatusCallback cb = statusCallback;
                    if (cb != null) {
                        cb.onStatusChanged(reason);
                    }
                });
                newOrchestrator.setWakeDetectedListener((wakeEventId, timestampNs) -> {
                    vibrateSoftWake();
                    WakeDetectedCallback cb = wakeDetectedCallback;
                    if (cb != null) {
                        cb.onWakeDetected(wakeEventId, timestampNs);
                    } else if (statusCallback == null) {
                        // WebView is closed: pre-warm the background executor while the user speaks the command.
                        TinyAsrBackgroundExecutor.prewarmAsync(appContext);
                    }
                });
                newOrchestrator.start();
            }
            PttSessionController newPtt = new PttSessionController(newAsr, guard, fakeSink);
            newPtt.setDecodeParams(profile.pttBeam(), profile.lowCpu());
            newPtt.setActiveLanguage(activeModel.defaultLanguage());
            newPtt.setContextBias(mergedBiasPhrases(), customBiasWeight);
            this.pttController = newPtt;
        } catch (LinkageError error) {
            lastErrorCode = "native_library_incompatible";
            lastErrorMessage = describeThrowable(error);
            try {
                if (newDetector != null) {
                    newDetector.release();
                }
                opened.close();
            } catch (LinkageError | RuntimeException ignored) {
            }
            StatusCallback cb = statusCallback;
            if (cb != null) {
                cb.onStatusChanged("error");
            }
            throw new TinyAsrUnavailableException(
                    "native_library_incompatible",
                    lastErrorMessage,
                    error
            );
        } catch (RuntimeException error) {
            if (newDetector != null) {
                newDetector.release();
            }
            opened.close();
            lastErrorCode = "simulation_start_failed";
            lastErrorMessage = describeThrowable(error);
            throw error;
        }

        this.audioOwner = opened;
        this.standaloneVad = newVad;
        this.asrEngine = newAsr;
        this.wakeDetector = newDetector;
        this.orchestrator = newOrchestrator;
        this.activeComputeProfile = profile;
        this.pendingPinBigCores = profile.pinToBigCores();
        this.pinnedBigCoresCount = 0;
        this.framesProcessed = 0L;
    }

    private boolean startBufferedPttSession(PttSessionController ptt, AudioFrame latestFrame) {
        AudioFrame tail = new AudioFrame(FRAME_SAMPLES);
        tail.copyFrom(latestFrame);
        java.util.ArrayList<AudioFrame> replay;
        long pressTimestampNs;
        synchronized (this) {
            if (pttBuffer.size() >= PTT_BUFFER_MAX_FRAMES) {
                pttBuffer.pollFirst();
            }
            pttBuffer.addLast(tail);
            replay = new java.util.ArrayList<>(pttBuffer);
            pttBuffer.clear();
            pttBuffering = false;
            pressTimestampNs = pttBufferStartNs;
            pttBufferStartNs = -1L;
        }
        if (!running.get()) {
            return false;
        }
        try {
            ptt.start(pressTimestampNs >= 0L ? pressTimestampNs : latestFrame.timestampNs);
        } catch (RuntimeException error) {
            lastErrorCode = pttErrorCode(error);
            lastErrorMessage = describeThrowable(error);
            return false;
        }
        if (!running.get()) {
            ptt.cancel();
            return false;
        }
        for (int i = 0; i < replay.size(); i++) {
            ptt.processFrame(replay.get(i));
            if (!ptt.isRecording()) {
                break;
            }
        }
        return true;
    }

    private void startWorker() {
        stopRequested.set(false);
        resetAudioQueue();
        this.running.set(true);
        // Capture runs on its own thread and hands frames through a small bounded
        // queue; VAD/ASR/final-decode work on TinyAsrSimLoop can no longer stall
        // AudioRecord reads and cause mic overruns.
        Thread capture = new Thread(this::captureLoop, "TinyAsrCapture");
        this.captureThread = capture;
        Thread thread = new Thread(this::runLoop, "TinyAsrSimLoop");
        this.workerThread = thread;
        capture.start();
        thread.start();
    }

    private void captureLoop() {
        AudioFrame captureFrame = new AudioFrame(FRAME_SAMPLES);
        try {
            while (!stopRequested.get()) {
                AudioRecordOwner owner = this.audioOwner;
                if (owner == null) {
                    break;
                }
                if (owner.outputSampleRateHz() != 16000) {
                    lastErrorCode = "sample_rate_mismatch";
                    lastErrorMessage = lastErrorCode;
                    stopRequested.set(true);
                    notifyAudioQueueWaiters();
                    StatusCallback cb = statusCallback;
                    if (cb != null) {
                        cb.onStatusChanged("error");
                    }
                    break;
                }
                if (!owner.nextFrame(captureFrame)) {
                    if (stopRequested.get() || this.audioOwner == null) {
                        break;
                    }
                    continue;
                }
                framesProcessed++;
                enqueueCapturedFrame(captureFrame);
            }
        } catch (LinkageError error) {
            lastErrorCode = "native_library_incompatible";
            lastErrorMessage = describeThrowable(error);
            stopRequested.set(true);
            notifyAudioQueueWaiters();
            StatusCallback cb = statusCallback;
            if (cb != null) {
                cb.onStatusChanged("error");
            }
        } catch (RuntimeException error) {
            lastErrorCode = "audio_capture_error";
            lastErrorMessage = describeThrowable(error);
            stopRequested.set(true);
            notifyAudioQueueWaiters();
            StatusCallback cb = statusCallback;
            if (cb != null) {
                cb.onStatusChanged("error");
            }
        }
    }

    private void enqueueCapturedFrame(AudioFrame frame) {
        synchronized (audioQueueLock) {
            if (audioQueueSize == audioQueue.length) {
                // Drop the oldest frame: fresh audio matters more than stale backlog.
                audioQueueHead = (audioQueueHead + 1) % audioQueue.length;
                audioQueueSize--;
                framesDropped++;
            }
            audioQueue[audioQueueTail].copyFrom(frame);
            audioQueueTail = (audioQueueTail + 1) % audioQueue.length;
            audioQueueSize++;
            audioQueueLock.notifyAll();
        }
    }

    private boolean takeCapturedFrame(AudioFrame target) {
        synchronized (audioQueueLock) {
            while (audioQueueSize == 0) {
                if (stopRequested.get() || !running.get()) {
                    return false;
                }
                try {
                    audioQueueLock.wait(100L);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    return false;
                }
            }
            target.copyFrom(audioQueue[audioQueueHead]);
            audioQueueHead = (audioQueueHead + 1) % audioQueue.length;
            audioQueueSize--;
            audioQueueLock.notifyAll();
            return true;
        }
    }

    private void resetAudioQueue() {
        synchronized (audioQueueLock) {
            audioQueueHead = 0;
            audioQueueTail = 0;
            audioQueueSize = 0;
            audioQueueLock.notifyAll();
        }
    }

    private void notifyAudioQueueWaiters() {
        synchronized (audioQueueLock) {
            audioQueueLock.notifyAll();
        }
    }

    private void runLoop() {
        // sched_setaffinity(0) pins the calling thread only, so pin here on TinyAsrSimLoop.
        if (pendingPinBigCores) {
            pendingPinBigCores = false;
            TinyAsrEngine engineForPin = this.asrEngine;
            if (engineForPin != null) {
                try {
                    pinnedBigCoresCount = engineForPin.pinToBigCores();
                } catch (LinkageError | RuntimeException ignored) {
                    pinnedBigCoresCount = 0;
                }
            }
        }
        AudioFrame reusable = new AudioFrame(FRAME_SAMPLES);
        try {
            while (!stopRequested.get()) {
                if (this.audioOwner == null) {
                    break;
                }
                AlwaysOnOrchestrator orch = this.orchestrator;
                PttSessionController ptt = this.pttController;
                boolean pttRecording = ptt != null && ptt.isRecording();
                boolean buffering = pttBuffering && ptt != null && !pttRecording;
                if (!pttRecording && !buffering && (pttOnlyMode || orch == null)) {
                    break;
                }
                if (!takeCapturedFrame(reusable)) {
                    if (stopRequested.get()) {
                        break;
                    }
                    continue;
                }
                if (buffering) {
                    if (modelsState == MODEL_STATE_READY) {
                        if (startBufferedPttSession(ptt, reusable)) {
                            notifyStatus("partial");
                            if (!ptt.isRecording()) {
                                notifyStatus("ptt_final");
                                if (onPttEndedInLoop()) {
                                    break;
                                }
                            }
                            continue;
                        }
                        notifyStatus("error");
                        break;
                    }
                    if (modelsState == MODEL_STATE_FAILED) {
                        lastErrorCode = modelsErrorCode.isEmpty() ? "tinyasr_models_not_loaded" : modelsErrorCode;
                        lastErrorMessage = lastErrorCode;
                        synchronized (this) {
                            pttBuffer.clear();
                            pttBuffering = false;
                            pttBufferStartNs = -1L;
                        }
                        break;
                    }
                    AudioFrame bufferedFrame = new AudioFrame(FRAME_SAMPLES);
                    bufferedFrame.copyFrom(reusable);
                    synchronized (this) {
                        if (pttBuffer.size() >= PTT_BUFFER_MAX_FRAMES) {
                            pttBuffer.pollFirst();
                        }
                        pttBuffer.addLast(bufferedFrame);
                    }
                    continue;
                }
                if (pttRecording) {
                    ptt.processFrame(reusable);
                    if (!ptt.isRecording()) {
                        notifyStatus("ptt_final");
                        if (onPttEndedInLoop()) {
                            break;
                        }
                    }
                    continue;
                }
                orch.processFrame(reusable);
                if (orch.state() == VoicePipelineState.ERROR) {
                    lastErrorCode = orch.lastErrorCode();
                    lastErrorMessage = orch.lastErrorCode();
                    StatusCallback cb = statusCallback;
                    if (cb != null) {
                        cb.onStatusChanged("error");
                    }
                    break;
                }
            }
        } catch (LinkageError error) {
            lastErrorCode = "native_library_incompatible";
            lastErrorMessage = describeThrowable(error);
            StatusCallback cb = statusCallback;
            if (cb != null) {
                cb.onStatusChanged("error");
            }
        } catch (RuntimeException error) {
            PttSessionController ptt = this.pttController;
            String pttCode = ptt == null ? "" : ptt.lastErrorCode();
            lastErrorCode = pttCode.isEmpty() ? "simulation_loop_error" : pttCode;
            lastErrorMessage = describeThrowable(error);
            StatusCallback cb = statusCallback;
            if (cb != null) {
                cb.onStatusChanged("error");
            }
        } finally {
            releaseResources();
        }
    }

    private synchronized boolean onPttEndedInLoop() {
        resumeAlwaysOnIfNeeded();
        return pttOnlyMode;
    }

    private void resumeAlwaysOnIfNeeded() {
        if (resumeAlwaysOnAfterPtt) {
            resumeAlwaysOnAfterPtt = false;
            if (orchestrator != null) {
                orchestrator.resume();
            }
        }
    }

    public void stopSimulation() {
        AudioRecordOwner ownerToClose;
        Thread threadToJoin;
        Thread captureToJoin;
        synchronized (this) {
            stopRequested.set(true);
            ownerToClose = this.audioOwner;
            threadToJoin = this.workerThread;
            captureToJoin = this.captureThread;
            notifyAudioQueueWaiters();
        }
        if (ownerToClose != null) {
            ownerToClose.close();
        }
        if (captureToJoin != null && captureToJoin != Thread.currentThread()) {
            try {
                captureToJoin.join(1000L);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
        }
        if (threadToJoin != null && threadToJoin != Thread.currentThread()) {
            try {
                threadToJoin.join(1000L);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
        }
        releaseResources();
    }

    private synchronized void releaseResources() {
        running.set(false);
        stopRequested.set(true);
        workerThread = null;
        captureThread = null;
        resetAudioQueue();
        if (orchestrator != null) {
            orchestrator.stop();
            orchestrator = null;
        }
        if (audioOwner != null) {
            audioOwner.close();
            audioOwner = null;
        }
        if (wakeDetector != null) {
            wakeDetector.release();
            wakeDetector = null;
        }
        if (pttController != null && asrEngine != null) {
            pttController.cancel();
        }
        pttOnlyMode = false;
        resumeAlwaysOnAfterPtt = false;
        // Shared engines stay warm for the next press; only detach this pipeline.
        asrEngine = null;
        standaloneVad = null;
        pttBuffer.clear();
        pttBuffering = false;
        pttBufferStartNs = -1L;
    }

    public void stopPtt() {
        boolean stopWorker;
        boolean hadProposal;
        synchronized (this) {
            PttSessionController ptt = pttController;
            if (ptt == null) {
                return;
            }
            hadProposal = ptt.finish(SystemClock.elapsedRealtimeNanos()) != null;
            resumeAlwaysOnIfNeeded();
            stopWorker = pttOnlyMode;
        }
        notifyStatus(hadProposal ? "ptt_final" : "ptt_stopped");
        if (stopWorker) {
            stopSimulation();
        }
    }

    public void cancelPtt() {
        boolean stopWorker;
        synchronized (this) {
            PttSessionController ptt = pttController;
            if (ptt == null) {
                return;
            }
            ptt.cancel();
            resumeAlwaysOnIfNeeded();
            stopWorker = pttOnlyMode;
        }
        notifyStatus("ptt_cancelled");
        if (stopWorker) {
            stopSimulation();
        }
    }

    public synchronized PttSessionController pttController() {
        return pttController;
    }

    public synchronized VoiceCommandProposal latestProposedCommand() {
        return fakeSink.lastProposal();
    }

    public synchronized long lastWakeLatencyMs() {
        return orchestrator == null ? -1L : orchestrator.lastWakeLatencyMs();
    }

    public synchronized long lastCommandLatencyMs() {
        return orchestrator == null ? -1L : orchestrator.lastCommandLatencyMs();
    }

    public synchronized long wakeLatencySamples() {
        return orchestrator == null ? 0L : orchestrator.wakeLatencySamples();
    }

    public synchronized long commandLatencySamples() {
        return orchestrator == null ? 0L : orchestrator.commandLatencySamples();
    }

    public synchronized List<AlwaysOnOrchestrator.RejectedCommand> recentRejectedCommands() {
        return orchestrator == null
                ? Collections.<AlwaysOnOrchestrator.RejectedCommand>emptyList()
                : orchestrator.recentRejectedCommands();
    }

    public synchronized AlwaysOnOrchestrator orchestrator() {
        return orchestrator;
    }

    public synchronized WakeWordModeSelection wakeModeSelection() {
        return wakeWordModeSelectionSnapshot();
    }
}
`;

const TINY_ASR_SIMULATION_PLUGIN = `package __PACKAGE__;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.InputStream;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "TinyAsrSimulation")
public final class TinyAsrSimulationPlugin extends Plugin {
    private TinyAsrSimulationController controller;
    private volatile long lastPartialEmitMs = 0L;
    private String lastEmittedProposalKey = "";
    private TinyAsrSimulationController.StatusCallback statusCallback = null;
    private TinyAsrSimulationController.WakeDetectedCallback wakeDetectedCallback = this::onControllerWakeDetected;
    private TinyAsrSimulationController.ProposalCallback proposalCallback = null;
    private volatile boolean hostVisible = true;
    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService proposalExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService wakeEventExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService hapticExecutor = Executors.newSingleThreadExecutor();

    @Override
    public void load() {
        super.load();
        controller = TinyAsrRuntimeHolder.get(getContext());
        statusCallback = this::onControllerStatus;
        proposalCallback = this::onControllerProposal;
        controller.setStatusCallback(statusCallback);
        controller.setProposalCallback(proposalCallback);
        controller.setWakeDetectedCallback(wakeDetectedCallback);
        controller.preloadModelsAsync();
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        hostVisible = true;
        if (controller != null) {
            try {
                ioExecutor.execute(() -> {
                    try {
                        notifyListeners("statusChanged", buildStatusObject(true), false);
                    } catch (RuntimeException ignored) {
                    }
                });
            } catch (RuntimeException ignored) {
            }
        }
    }

    @Override
    protected void handleOnPause() {
        hostVisible = false;
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        hostVisible = false;
        if (controller != null) {
            // Keep the always-on service alive across WebView/activity destruction.
            controller.clearStatusCallbackIfCurrent(statusCallback);
            controller.clearProposalCallbackIfCurrent(proposalCallback);
            controller.clearWakeDetectedCallbackIfCurrent(wakeDetectedCallback);
            controller.stopUnlessForegroundServiceRunning();
        }
        ioExecutor.shutdownNow();
        proposalExecutor.shutdownNow();
        wakeEventExecutor.shutdownNow();
        hapticExecutor.shutdownNow();
        super.handleOnDestroy();
    }

    private void onControllerProposal(VoiceCommandProposal proposal) {
        if (proposal == null) {
            return;
        }
        try {
            proposalExecutor.execute(() -> {
                try {
                    emitProposal(proposal);
                } catch (RuntimeException ignored) {
                    // Listener delivery must never affect the audio pipeline.
                }
            });
        } catch (RuntimeException ignored) {
            // Executor shut down during destroy.
        }
    }

    private void onControllerStatus(String reason) {
        // Runs on the simulation thread while the orchestrator lock is held: only queue work here.
        final boolean partial = "partial".equals(reason);
        if (partial) {
            long now = SystemClock.elapsedRealtime();
            // 180ms (was 120ms): still smooth transcript UI, but fewer full status
            // serializations per second while listening (less CPU/battery).
            if (now - lastPartialEmitMs < 180L) {
                return;
            }
            lastPartialEmitMs = now;
        }
        if ("ptt_final".equals(reason) || ("simulated_dispatch".equals(reason) && proposalCallback == null)) {
            // Command proposals get their own executor so they never wait behind a
            // slow buildStatusObject() task already queued on ioExecutor.
            try {
                proposalExecutor.execute(() -> {
                    try {
                        emitLatestCommandProposal();
                    } catch (RuntimeException ignored) {
                        // Listener delivery must never affect the audio pipeline.
                    }
                });
            } catch (RuntimeException ignored) {
                // Executor shut down during destroy.
            }
        }
        // Skip status bridge pushes while the Activity is backgrounded; commandProposal
        // and wakeDetected stay active and handleOnResume pushes a fresh snapshot.
        if (!hostVisible) {
            return;
        }
        try {
            ioExecutor.execute(() -> {
                try {
                    // Main's partial status merge: partial events skip static sections.
                    notifyListeners("statusChanged", buildStatusObject(!partial), false);
                } catch (RuntimeException ignored) {
                    // Listener delivery must never affect the audio pipeline.
                }
            });
        } catch (RuntimeException ignored) {
            // Executor shut down during destroy.
        }
    }

    private void emitLatestCommandProposal() {
        VoiceCommandProposal p = controller.latestProposedCommand();
        if (p == null) {
            return;
        }
        emitProposal(p);
    }

    private synchronized void emitProposal(VoiceCommandProposal p) {
        String key = p.timestampNs() + ":" + p.commandText();
        if (key.equals(lastEmittedProposalKey)) {
            return;
        }
        lastEmittedProposalKey = key;
        JSObject item = new JSObject();
        item.put("commandText", p.commandText());
        item.put("finalTranscript", p.finalTranscript());
        item.put("wakeMode", p.wakeMode().name());
        item.put("origin", p.origin());
        item.put("language", p.language());
        item.put("confidence", p.confidence());
        item.put("timestampNs", p.timestampNs());
        // Lightweight proposal event: dispatch does not wait for full status serialization.
        notifyListeners("commandProposal", item, false);
    }

    private void onControllerWakeDetected(long wakeEventId, long timestampNs) {
        // Runs on the simulation thread while the orchestrator lock is held: queue only.
        // The lightweight wake event bypasses buildStatusObject() so the soft haptic can
        // fire immediately while the ASR session keeps listening for the command.
        try {
            wakeEventExecutor.execute(() -> {
                try {
                    JSObject payload = new JSObject();
                    payload.put("wakeEventId", wakeEventId);
                    payload.put("timestampNs", timestampNs);
                    notifyListeners("wakeDetected", payload, false);
                } catch (RuntimeException ignored) {
                    // Listener delivery must never affect the audio pipeline.
                }
            });
        } catch (RuntimeException ignored) {
            // Executor shut down during destroy.
        }
    }

    @PluginMethod
    public void ackCommandProposal(PluginCall call) {
        String key = call.getString("key", "");
        boolean cancelled = controller != null && controller.acknowledgeProposal(key);
        call.resolve(new JSObject().put("acknowledged", true).put("cancelledWatchdog", cancelled));
    }

    @PluginMethod
    public void triggerSoftWakeHaptic(PluginCall call) {
        try {
            hapticExecutor.execute(() -> {
                boolean vibrated = false;
                try {
                    Vibrator vibrator = (Vibrator) getContext().getSystemService(Context.VIBRATOR_SERVICE);
                    if (vibrator != null && vibrator.hasVibrator()) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            // Low amplitude, short pulse: gentle/soft acknowledgment, never a harsh buzz.
                            vibrator.vibrate(VibrationEffect.createOneShot(60L, 100));
                        } else {
                            vibrator.vibrate(32L);
                        }
                        vibrated = true;
                    }
                } catch (RuntimeException ignored) {
                    // Haptic denial must never affect voice capture.
                }
                call.resolve(new JSObject().put("vibrated", vibrated));
            });
        } catch (RuntimeException ignored) {
            call.resolve(new JSObject().put("vibrated", false));
        }
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        ioExecutor.execute(() -> {
            try {
                call.resolve(buildStatusObject());
            } catch (Exception error) {
                call.reject(error.getMessage(), "status_failed", error);
            }
        });
    }

    @PluginMethod
    public void setWakeWordConfig(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", WakeWordConfig.DEFAULT_ENABLED));
        String phrase = call.getString("phrase", WakeWordConfig.DEFAULT_PHRASE);
        float sensitivity = call.getFloat("sensitivity", WakeWordConfig.DEFAULT_SENSITIVITY);
        ioExecutor.execute(() -> {
            try {
                WakeWordConfig.PhraseValidationResult result = controller.updateWakeWordConfig(enabled, phrase, sensitivity);
                JSObject payload = buildStatusObject();
                payload.put("valid", result.isValid());
                payload.put("validationError", result.errorCode());
                payload.put("shortPhraseWarning", result.hasShortPhraseWarning());
                call.resolve(payload);
            } catch (Exception error) {
                call.reject(error.getMessage(), "wake_word_config_failed", error);
            }
        });
    }

    @PluginMethod
    public void importAsrModel(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        startActivityForResult(call, intent, "onAsrFilePicked");
    }

    @PluginMethod
    public void importVadModel(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        startActivityForResult(call, intent, "onVadFilePicked");
    }

    @ActivityCallback
    private void onAsrFilePicked(PluginCall call, ActivityResult result) {
        String requestedId = call.getString("modelId", null);
        TinyAsrModelDescriptor descriptor = requestedId == null
                ? controller.activeModelDescriptor()
                : TinyAsrModelRegistry.findById(requestedId);
        if (descriptor == null) {
            call.reject("Unsupported model id", "asr_model_unknown");
            return;
        }
        handlePickedModel(
                call,
                result,
                descriptor.fileName(),
                descriptor.expectedSizeBytes(),
                descriptor.hasPinnedSha256() ? descriptor.expectedSha256() : null,
                TinyAsrModelManager.MAX_ASR_BYTES,
                true
        );
    }

    @ActivityCallback
    private void onVadFilePicked(PluginCall call, ActivityResult result) {
        String expectedSha = call.getString("expectedSha256", null);
        handlePickedModel(
                call,
                result,
                TinyAsrModelManager.VAD_FILE_NAME,
                -1L,
                expectedSha,
                TinyAsrModelManager.MAX_VAD_BYTES,
                false
        );
    }

    private void handlePickedModel(
            final PluginCall call,
            ActivityResult result,
            final String fileName,
            final long expectedSize,
            final String expectedSha,
            final long maxBytes,
            final boolean requireTzf3Magic
    ) {
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("model_import_cancelled");
            return;
        }
        final Uri uri = result.getData().getData();
        if (uri == null) {
            call.reject("model_uri_missing");
            return;
        }
        ioExecutor.execute(() -> {
            try {
                InputStream stream = getContext().getContentResolver().openInputStream(uri);
                try {
                    controller.modelManager().installFromStream(
                            stream,
                            fileName,
                            expectedSize,
                            expectedSha,
                            maxBytes,
                            requireTzf3Magic
                    );
                } finally {
                    if (stream != null) {
                        stream.close();
                    }
                }
                controller.clearStaleModelError();
                call.resolve(buildStatusObject());
            } catch (Exception error) {
                String code = error instanceof TinyAsrUnavailableException
                        ? ((TinyAsrUnavailableException) error).errorCode()
                        : "model_import_failed";
                call.reject(error.getMessage(), code, error);
            }
        });
    }

    @PluginMethod
    public void startSimulation(PluginCall call) {
        ioExecutor.execute(() -> {
            try {
                String preflightError = controller.preflightErrorCode();
                if (!preflightError.isEmpty()) {
                    call.reject(preflightError, preflightError);
                    return;
                }
                ContextCompat.startForegroundService(
                        getContext(),
                        TinyAsrForegroundService.buildStartIntent(getContext())
                );
                call.resolve(buildStatusObject());
            } catch (SecurityException | IllegalStateException error) {
                call.reject("Foreground service start blocked", "fgs_start_not_allowed", error);
            } catch (Exception error) {
                call.reject(error.getMessage(), "simulation_start_failed", error);
            }
        });
    }

    @PluginMethod
    public void stopSimulation(PluginCall call) {
        ioExecutor.execute(() -> {
            try {
                if (TinyAsrForegroundService.isServiceRunning()) {
                    try {
                        getContext().startService(TinyAsrForegroundService.buildStopIntent(getContext()));
                    } catch (RuntimeException ignored) {
                    }
                }
                controller.stopSimulation();
                call.resolve(buildStatusObject());
            } catch (Exception error) {
                call.reject(error.getMessage(), "simulation_stop_failed", error);
            }
        });
    }

    @PluginMethod
    public void preloadModels(PluginCall call) {
        ioExecutor.execute(() -> {
            try {
                controller.preloadModelsAsync();
                call.resolve(buildStatusObject());
            } catch (Exception error) {
                call.reject(error.getMessage(), "model_preload_failed", error);
            }
        });
    }

    @PluginMethod
    public void setWakeHapticEnabled(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled");
        ioExecutor.execute(() -> {
            try {
                controller.setWakeHapticEnabled(enabled == null || enabled);
                call.resolve(buildStatusObject());
            } catch (Exception error) {
                call.reject(error.getMessage(), "wake_haptic_failed", error);
            }
        });
    }

    static String readRouteValue(Object value) {
        return value instanceof String ? (String) value : "";
    }

    @PluginMethod
    public void setBackgroundCommandRoutes(PluginCall call) {
        String host = call.getString("host", "");
        long expiresAtMs = call.getData().optLong("expiresAtMs", 0L);
        JSArray phrases = call.getArray("phrases", new JSArray());
        JSArray actions = call.getArray("actions", new JSArray());
        if (phrases == null) {
            phrases = new JSArray();
        }
        if (actions == null) {
            actions = new JSArray();
        }
        int count = Math.min(phrases.length(), actions.length());
        String[] phraseValues = new String[count];
        String[] actionValues = new String[count];
        for (int i = 0; i < count; i++) {
            phraseValues[i] = readRouteValue(phrases.opt(i));
            actionValues[i] = readRouteValue(actions.opt(i));
        }
        final String safeHost = host == null ? "" : host;
        ioExecutor.execute(() -> {
            try {
                TinyAsrBackgroundExecutor.updateSnapshot(
                        getContext(),
                        safeHost,
                        expiresAtMs,
                        phraseValues,
                        actionValues
                );
                if (phraseValues.length > 0) {
                    controller.updateKnownCommandPhrases(phraseValues);
                }
                call.resolve(buildStatusObject());
            } catch (Exception error) {
                call.reject(error.getMessage(), "background_routes_failed", error);
            }
        });
    }

    @PluginMethod
    public void setKeepAliveOnAppClosed(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled", true);
        ioExecutor.execute(() -> {
            try {
                controller.setKeepAliveOnAppClosed(enabled == null || enabled);
                call.resolve(buildStatusObject());
            } catch (Exception error) {
                call.reject(error.getMessage(), "keep_alive_failed", error);
            }
        });
    }

    @PluginMethod
    public void startPtt(PluginCall call) {
        ioExecutor.execute(() -> {
            try {
                controller.startPtt();
                call.resolve(buildStatusObject());
            } catch (Exception error) {
                String code = error instanceof TinyAsrUnavailableException
                        ? ((TinyAsrUnavailableException) error).errorCode()
                        : (controller.lastErrorCode().isEmpty() ? "ptt_start_failed" : controller.lastErrorCode());
                call.reject(error.getMessage(), code, error);
            }
        });
    }

    @PluginMethod
    public void setComputePreset(PluginCall call) {
        String preset = call.getString("preset", "AUTO");
        ioExecutor.execute(() -> {
            try {
                controller.updateComputePreset(preset);
                call.resolve(buildStatusObject());
            } catch (Exception error) {
                call.reject(error.getMessage(), "compute_preset_failed", error);
            }
        });
    }

    @PluginMethod
    public void setContextBiasPhrases(PluginCall call) {
        ioExecutor.execute(() -> {
            try {
                JSArray arr = call.getArray("phrases", new JSArray());
                float weight = call.getFloat("weight", 2.0f);
                int len = Math.min(64, arr.length());
                String[] phrases = new String[len];
                for (int i = 0; i < len; i++) {
                    phrases[i] = readRouteValue(arr.opt(i));
                }
                controller.updateCustomBiasPhrases(phrases, weight);
                call.resolve(buildStatusObject());
            } catch (Exception error) {
                call.reject(error.getMessage(), "context_bias_failed", error);
            }
        });
    }

    @PluginMethod
    public void setKnownCommandPhrases(PluginCall call) {
        ioExecutor.execute(() -> {
            try {
                JSArray arr = call.getArray("phrases", new JSArray());
                int len = Math.min(256, arr.length());
                String[] phrases = new String[len];
                for (int i = 0; i < len; i++) {
                    phrases[i] = readRouteValue(arr.opt(i));
                }
                controller.updateKnownCommandPhrases(phrases);
                call.resolve(buildStatusObject());
            } catch (Exception error) {
                call.reject(error.getMessage(), "known_commands_failed", error);
            }
        });
    }

    @PluginMethod
    public void setActiveAsrModel(PluginCall call) {
        String modelId = call.getString("modelId", "");
        ioExecutor.execute(() -> {
            try {
                controller.setActiveModel(modelId);
                call.resolve(buildStatusObject());
            } catch (Exception error) {
                String code = error instanceof TinyAsrUnavailableException
                        ? ((TinyAsrUnavailableException) error).errorCode()
                        : "asr_model_switch_failed";
                call.reject(error.getMessage(), code, error);
            }
        });
    }

    @PluginMethod
    public void deleteAsrModel(PluginCall call) {
        String modelId = call.getString("modelId", "");
        ioExecutor.execute(() -> {
            try {
                controller.deleteModel(modelId);
                call.resolve(buildStatusObject());
            } catch (Exception error) {
                String code = error instanceof TinyAsrUnavailableException
                        ? ((TinyAsrUnavailableException) error).errorCode()
                        : "asr_model_delete_failed";
                call.reject(error.getMessage(), code, error);
            }
        });
    }

    @PluginMethod
    public void stopPtt(PluginCall call) {
        ioExecutor.execute(() -> {
            try {
                controller.stopPtt();
                call.resolve(buildStatusObject());
            } catch (Exception error) {
                call.reject(error.getMessage(), "ptt_stop_failed", error);
            }
        });
    }

    @PluginMethod
    public void cancelPtt(PluginCall call) {
        ioExecutor.execute(() -> {
            try {
                controller.cancelPtt();
                call.resolve(buildStatusObject());
            } catch (Exception error) {
                call.reject(error.getMessage(), "ptt_cancel_failed", error);
            }
        });
    }

    private JSObject buildStatusObject() {
        return buildStatusObject(true);
    }

    /**
     * Partial transcript updates send only fields that change during listening. Static model,
     * wake-word and compute-profile sections are omitted so partial events do no file checks
     * and carry a small payload; the TS layer merges them into its last full status.
     */
    private JSObject buildStatusObject(boolean includeStatic) {
        JSObject obj = new JSObject();
        AlwaysOnOrchestrator orch = controller.orchestrator();
        PttSessionController ptt = controller.pttController();
        JSObject pttObj = new JSObject();
        pttObj.put("state", ptt == null ? PttState.IDLE.name() : ptt.state().name());
        pttObj.put("recording", ptt != null && ptt.isRecording());
        pttObj.put("lastPartialTranscript", ptt == null ? "" : ptt.lastPartialTranscript());
        pttObj.put("lastFinalTranscript", ptt == null ? "" : ptt.lastFinalTranscript());
        pttObj.put("lastRejectReason", ptt == null ? "" : ptt.lastRejectReason());
        pttObj.put("lastErrorCode", ptt == null ? "" : ptt.lastErrorCode());
        pttObj.put("dispatchedCount", ptt == null ? 0L : ptt.dispatchedCount());
        pttObj.put("rejectedCount", ptt == null ? 0L : ptt.rejectedCount());
        pttObj.put("cancelledCount", ptt == null ? 0L : ptt.cancelledCount());
        pttObj.put("timedOutCount", ptt == null ? 0L : ptt.timedOutCount());
        obj.put("ptt", pttObj);
        obj.put("running", controller.isRunning());
        obj.put("foregroundServiceRunning", TinyAsrForegroundService.isServiceRunning());
        obj.put("continueWhenAppClosed", controller.isKeepAliveOnAppClosed());
        obj.put("backgroundRouteCount", TinyAsrBackgroundExecutor.routeCount(getContext()));
        obj.put("backgroundDispatchCount", TinyAsrBackgroundExecutor.dispatchCount());
        obj.put("backgroundFallbackCount", controller.backgroundFallbackCount());
        obj.put("lastBackgroundDispatchResult", TinyAsrBackgroundExecutor.lastDispatchResult());
        obj.put("framesProcessed", controller.framesProcessed());
        obj.put("framesDropped", controller.framesDropped());
        obj.put("vadChunksSkipped", controller.vadChunksSkipped());
        obj.put("lastWakeLatencyMs", controller.lastWakeLatencyMs());
        obj.put("lastCommandLatencyMs", controller.lastCommandLatencyMs());
        obj.put("wakeLatencySamples", controller.wakeLatencySamples());
        obj.put("commandLatencySamples", controller.commandLatencySamples());
        obj.put("lastErrorCode", controller.lastErrorCode());
        obj.put("lastErrorMessage", controller.lastErrorMessage());
        obj.put("modelsReady", controller.isModelsReady());
        obj.put("modelsLoading", controller.isModelsLoading());
        obj.put("biasPhraseCount", controller.activeBiasPhraseCount());
        obj.put("state", orch == null ? VoicePipelineState.STOPPED.name() : orch.state().name());
        obj.put("lastPartialTranscript", orch == null ? "" : orch.lastPartialTranscript());
        obj.put("lastFinalTranscript", orch == null ? "" : orch.lastFinalTranscript());
        obj.put("lastRejectReason", orch == null ? "" : orch.lastRejectReason());
        obj.put("wakeOnlyCount", orch == null ? 0L : orch.wakeOnlyCount());
        obj.put("falseWakeFilteredCount", orch == null ? 0L : orch.falseWakeFilteredCount());
        obj.put("earlyWakeCount", controller.earlyWakeCount());
        obj.put("wakeEventCount", controller.wakeEventCount());
        obj.put("fastNoiseCancelCount", controller.fastNoiseCancelCount());
        obj.put("partial", !includeStatic);
        if (!includeStatic) {
            return obj;
        }

        JSArray rejections = new JSArray();
        List<AlwaysOnOrchestrator.RejectedCommand> rejected = controller.recentRejectedCommands();
        for (int i = 0; i < rejected.size(); i++) {
            AlwaysOnOrchestrator.RejectedCommand r = rejected.get(i);
            JSObject item = new JSObject();
            item.put("finalTranscript", r.finalTranscript());
            item.put("reasonCode", r.reasonCode());
            item.put("timestampNs", r.timestampNs());
            rejections.put(item);
        }
        obj.put("recentRejections", rejections);

        TinyAsrModelDescriptor activeModel = controller.activeModelDescriptor();
        TinyAsrModelManager.InstalledModelInfo vadInfo = controller.modelManager().inspectModelFile(
                TinyAsrModelManager.VAD_FILE_NAME, TinyAsrModelManager.MAX_VAD_BYTES);
        TinyAsrModelManager.InstalledModelInfo activeInfo = null;
        JSArray registryArr = new JSArray();
        for (TinyAsrModelDescriptor d : TinyAsrModelRegistry.all()) {
            TinyAsrModelManager.InstalledModelInfo info =
                    controller.modelManager().inspectModelFile(d.fileName(), TinyAsrModelManager.MAX_ASR_BYTES);
            if (d.id().equals(activeModel.id())) {
                activeInfo = info;
            }
            JSObject item = new JSObject();
            item.put("id", d.id());
            item.put("displayName", d.displayName());
            item.put("fileName", d.fileName());
            item.put("license", d.license());
            item.put("defaultLanguage", d.defaultLanguage());
            item.put("pinnedHash", d.hasPinnedSha256());
            item.put("installed", info.isInstalled());
            item.put("sizeBytes", info.sizeBytes());
            item.put("sha256", info.sha256Hex());
            item.put("active", d.id().equals(activeModel.id()));
            registryArr.put(item);
        }
        if (activeInfo == null) {
            activeInfo = controller.modelManager().inspectModelFile(
                    activeModel.fileName(), TinyAsrModelManager.MAX_ASR_BYTES);
        }
        JSObject asrObj = new JSObject();
        asrObj.put("modelId", activeModel.id());
        asrObj.put("installed", activeInfo.isInstalled());
        asrObj.put("sizeBytes", activeInfo.sizeBytes());
        asrObj.put("sha256", activeInfo.sha256Hex());

        JSObject vadObj = new JSObject();
        vadObj.put("installed", vadInfo.isInstalled());
        vadObj.put("sizeBytes", vadInfo.sizeBytes());
        vadObj.put("sha256", vadInfo.sha256Hex());

        WakeWordConfig wakeCfg = controller.currentWakeWordConfig();
        WakeWordModeSelection selection = controller.wakeModeSelection();
        JSObject wakeObj = new JSObject();
        wakeObj.put("enabled", wakeCfg.enabled());
        wakeObj.put("phrase", wakeCfg.phrase());
        wakeObj.put("sensitivity", wakeCfg.sensitivity());
        wakeObj.put("activeMode", selection.mode().name());
        wakeObj.put("higherStandbyPowerExpected", selection.higherStandbyPowerExpected());

        JSObject speakerPlaceholder = new JSObject();
        speakerPlaceholder.put("status", "coming_soon");
        speakerPlaceholder.put("enabled", false);

        obj.put("simulatedOnly", true);
        obj.put("engine", TinyAsrModelSpec.ENGINE_ID);
        obj.put("modelId", TinyAsrModelSpec.MODEL_ID);
        obj.put("engineVersion", controller.loadedEngineVersion());
        obj.put("asrModel", asrObj);
        obj.put("vadModel", vadObj);
        obj.put("activeModelId", activeModel.id());
        obj.put("models", registryArr);
        obj.put("wakeWord", wakeObj);
        obj.put("speakerVerification", speakerPlaceholder);
        DeviceComputeProfile computeProfile = controller.currentComputeProfile();
        JSObject computeObj = new JSObject();
        computeObj.put("preset", computeProfile.preset().name());
        computeObj.put("socTier", computeProfile.socTier());
        computeObj.put("alwaysOnThreads", computeProfile.alwaysOnThreads());
        computeObj.put("pttThreads", computeProfile.pttThreads());
        computeObj.put("alwaysOnBeam", computeProfile.alwaysOnBeam());
        computeObj.put("pttBeam", computeProfile.pttBeam());
        computeObj.put("lowCpu", computeProfile.lowCpu());
        computeObj.put("pinToBigCores", computeProfile.pinToBigCores());
        computeObj.put("pinnedBigCoresCount", controller.pinnedBigCoresCount());
        computeObj.put("maxWakeWindowMs", computeProfile.maxWakeWindowMs());
        computeObj.put("commandWindowMs", computeProfile.commandWindowMs());
        computeObj.put("benchmarkedThreads", computeProfile.benchmarkedThreads());
        obj.put("computeProfile", computeObj);
        return obj;
    }
}
`;

const TINY_ASR_MODEL_MANAGER_TEST = `package __PACKAGE__;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.nio.charset.StandardCharsets;
import org.junit.Test;

public class TinyAsrModelManagerTest {
    private static File makeTempDir(String prefix) throws Exception {
        File tmp = File.createTempFile(prefix, "");
        assertTrue(tmp.delete());
        assertTrue(tmp.mkdirs());
        return tmp;
    }

    private static void deleteTree(File dir) {
        if (dir == null || !dir.exists()) {
            return;
        }
        File[] files = dir.listFiles();
        if (files != null) {
            for (int i = 0; i < files.length; i++) {
                deleteTree(files[i]);
            }
        }
        dir.delete();
    }

    @Test
    public void installsValidModelAtomicallyAndReadsBack() throws Exception {
        File root = makeTempDir("tinyasr-mm-ok-");
        try {
            TinyAsrModelManager manager = new TinyAsrModelManager(root);
            byte[] payload = "lombalo-test-payload".getBytes(StandardCharsets.UTF_8);
            String sha = StandaloneSileroVad.sha256Hex(payload);

            TinyAsrModelManager.InstalledModelInfo info = manager.installFromStream(
                    new ByteArrayInputStream(payload),
                    TinyAsrModelSpec.MODEL_FILE,
                    payload.length,
                    sha,
                    1024L
            );
            assertTrue(info.isInstalled());
            assertEquals(payload.length, info.sizeBytes());
            assertEquals(sha, info.sha256Hex());

            byte[] loaded = manager.readVerifiedBytes(TinyAsrModelSpec.MODEL_FILE, 1024L);
            assertArrayEquals(payload, loaded);
        } finally {
            deleteTree(root);
        }
    }

    @Test
    public void rejectsPathTraversalOversizedAndWrongChecksumAndCleansStaging() throws Exception {
        File root = makeTempDir("tinyasr-mm-err-");
        try {
            TinyAsrModelManager manager = new TinyAsrModelManager(root);
            byte[] payload = "1234567890".getBytes(StandardCharsets.UTF_8);

            try {
                manager.installFromStream(new ByteArrayInputStream(payload), "../escape.tzf", -1L, null, 100L);
                fail("Expected traversal rejection");
            } catch (TinyAsrUnavailableException expected) {
                assertEquals("model_path_invalid", expected.errorCode());
            }

            try {
                manager.installFromStream(new ByteArrayInputStream(payload), TinyAsrModelSpec.MODEL_FILE, -1L, null, 5L);
                fail("Expected size limit rejection");
            } catch (TinyAsrUnavailableException expected) {
                assertEquals("model_too_large", expected.errorCode());
            }

            try {
                manager.installFromStream(
                        new ByteArrayInputStream(payload),
                        TinyAsrModelSpec.MODEL_FILE,
                        payload.length,
                        "deadbeef",
                        100L
                );
                fail("Expected checksum rejection");
            } catch (TinyAsrUnavailableException expected) {
                assertEquals("model_sha256_mismatch", expected.errorCode());
            }

            File[] remaining = manager.modelsDir().listFiles();
            assertTrue(remaining == null || remaining.length == 0);
        } finally {
            deleteTree(root);
        }
    }

    @Test
    public void tzf3GuardRejectsNonTzf3AndCleansStagingAndDeleteKeepsOtherModels() throws Exception {
        File root = makeTempDir("tinyasr-mm-tzf3-");
        try {
            TinyAsrModelManager manager = new TinyAsrModelManager(root);
            byte[] other = "TZF3-other-model".getBytes(StandardCharsets.UTF_8);
            manager.installFromStream(new ByteArrayInputStream(other), "other-asr.tzf", -1L, null, 1024L, true);

            byte[] wrong = "NOT_A_TZF_FILE".getBytes(StandardCharsets.UTF_8);
            try {
                manager.installFromStream(new ByteArrayInputStream(wrong), "custom-asr.tzf", -1L, null, 1024L, true);
                fail("Expected TZF3 format rejection");
            } catch (TinyAsrUnavailableException expected) {
                assertEquals("asr_model_format_invalid", expected.errorCode());
            }
            assertFalse(new File(manager.modelsDir(), "custom-asr.tzf").exists());
            File[] children = manager.modelsDir().listFiles();
            if (children != null) {
                for (File child : children) {
                    assertFalse(child.getName().startsWith(".staging-"));
                }
            }

            byte[] valid = "TZF3-custom-model".getBytes(StandardCharsets.UTF_8);
            manager.installFromStream(new ByteArrayInputStream(valid), "custom-asr.tzf", -1L, null, 1024L, true);
            manager.deleteModelFile("custom-asr.tzf");
            assertFalse(new File(manager.modelsDir(), "custom-asr.tzf").exists());
            assertTrue(new File(manager.modelsDir(), "other-asr.tzf").exists());
        } finally {
            deleteTree(root);
        }
    }

    @Test
    public void hashCacheReturnsStableDigestAndIsClearedOnDelete() throws Exception {
        File root = makeTempDir("tinyasr-mm-cache-");
        try {
            TinyAsrModelManager manager = new TinyAsrModelManager(root);
            byte[] first = "cache-first-payload".getBytes(StandardCharsets.UTF_8);
            String firstSha = StandaloneSileroVad.sha256Hex(first);
            manager.installFromStream(
                    new ByteArrayInputStream(first),
                    TinyAsrModelManager.VAD_FILE_NAME,
                    first.length,
                    firstSha,
                    1024L
            );
            assertEquals(firstSha, manager.status().vad().sha256Hex());
            assertEquals(firstSha, manager.status().vad().sha256Hex());

            manager.deleteAllModels();
            assertFalse(manager.status().vad().isInstalled());

            byte[] second = "cache-second-payload".getBytes(StandardCharsets.UTF_8);
            manager.installFromStream(
                    new ByteArrayInputStream(second),
                    TinyAsrModelManager.VAD_FILE_NAME,
                    second.length,
                    StandaloneSileroVad.sha256Hex(second),
                    1024L
            );
            assertEquals(StandaloneSileroVad.sha256Hex(second), manager.status().vad().sha256Hex());
        } finally {
            deleteTree(root);
        }
    }

    @Test
    public void statusAndDeleteWorkOfflineWithoutThrowing() throws Exception {
        File root = makeTempDir("tinyasr-mm-stat-");
        try {
            TinyAsrModelManager manager = new TinyAsrModelManager(root);
            assertFalse(manager.status().isReady());

            byte[] vad = "silero-bytes".getBytes(StandardCharsets.UTF_8);
            manager.installFromStream(
                    new ByteArrayInputStream(vad),
                    TinyAsrModelManager.VAD_FILE_NAME,
                    vad.length,
                    StandaloneSileroVad.sha256Hex(vad),
                    1024L
            );
            assertTrue(manager.status().vad().isInstalled());
            assertFalse(manager.status().asr().isInstalled());

            manager.deleteAllModels();
            assertFalse(manager.status().vad().isInstalled());
        } finally {
            deleteTree(root);
        }
    }

    @Test
    public void backgroundRouteReaderAcceptsOnlyStrings() {
        assertEquals("چراغ پذیرایی", TinyAsrSimulationPlugin.readRouteValue("چراغ پذیرایی"));
        assertEquals("", TinyAsrSimulationPlugin.readRouteValue(42));
        assertEquals("", TinyAsrSimulationPlugin.readRouteValue(Boolean.TRUE));
        assertEquals("", TinyAsrSimulationPlugin.readRouteValue(null));
    }

}
`;

const MODEL_MANAGER_SOURCES = [
    ["TinyAsrModelManager.java", TINY_ASR_MODEL_MANAGER],
    ["TinyAsrSimulationController.java", TINY_ASR_SIMULATION_CONTROLLER],
    ["TinyAsrSimulationPlugin.java", TINY_ASR_SIMULATION_PLUGIN],
];

export async function prepareTinyAsrModelManager(sourceDirectory, packageName) {
    await mkdir(sourceDirectory, { recursive: true });

    for (const [fileName, template] of MODEL_MANAGER_SOURCES) {
        await writeFile(path.join(sourceDirectory, fileName), withPackage(packageName, template));
    }
}

export async function prepareTinyAsrModelManagerUnitTests(testDirectory, packageName) {
    await mkdir(testDirectory, { recursive: true });
    await writeFile(
        path.join(testDirectory, "TinyAsrModelManagerTest.java"),
        withPackage(packageName, TINY_ASR_MODEL_MANAGER_TEST),
    );
}
