import { prepareClosedVoiceDispatch } from "./closed-voice-dispatch.mjs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const ALWAYS_ON_SERVICE_CLASS = "AlwaysOnVoiceService";

export async function prepareAlwaysOnVoiceService(sourceDirectory, packageName) {
  await prepareClosedVoiceDispatch(sourceDirectory, packageName);
  const servicePath = path.join(sourceDirectory, `${ALWAYS_ON_SERVICE_CLASS}.java`);
  const serviceSource = String.raw`package ${packageName};

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.media.audiofx.AcousticEchoCanceler;
import android.media.audiofx.AutomaticGainControl;
import android.media.audiofx.NoiseSuppressor;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.Process;
import android.os.SystemClock;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import org.json.JSONArray;
import org.json.JSONObject;
import org.vosk.LibVosk;
import org.vosk.LogLevel;
import org.vosk.Model;
import org.vosk.Recognizer;
import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Android Foreground Service (microphone type) providing ultra-low-power, offline,
 * always-on and screen-off offline speech recognition with:
 * - Shared reference-counted Vosk Model pool (zero duplicate native RAM with push-to-talk)
 * - Tri-cadence adaptive AudioRecord DMA batching (32ms active / 128ms idle / 192ms deep-idle)
 * - Dynamic EAS thread priority scaling (BACKGROUND on LITTLE cores when idle, AUDIO during speech)
 * - Integer-only single-pass RMS + ZCR + lag-1 spectral ratio VAD with 320ms pre-roll ring buffer
 * - Event-driven battery, power-saver, and screen-state BroadcastReceiver (zero polling IPCs)
 * - Dynamic AcousticEchoCanceler gating (enabled only while device speaker output is active)
 * - Adaptive fast endpointing, early pure-[unk] noise abort, and native Java wake-word/chatter filtering
 */
public class AlwaysOnVoiceService extends Service {
    public static final String ACTION_START = "com.homecontrol.dashboard.action.START_ALWAYS_ON_VOICE";
    public static final String ACTION_STOP = "com.homecontrol.dashboard.action.STOP_ALWAYS_ON_VOICE";
    public static final String ACTION_RELOAD_CONFIG = "com.homecontrol.dashboard.action.RELOAD_ALWAYS_ON_VOICE";
    public static final String EXTRA_MODEL_PATH = "model_path";

    public static final String SPEECH_MODEL_PREFS = "home-control-speech-models";
    public static final String PREF_GRAMMAR_JSON = "always_on_grammar_json";
    public static final String PREF_GRAMMAR_ENABLED = "always_on_grammar_enabled";
    public static final String PREF_SENSITIVITY = "always_on_sensitivity";
    public static final String PREF_WAKE_LABEL = "always_on_wake_label";
    public static final String PREF_LOW_BATTERY_GUARD = "always_on_low_battery_guard";
    public static final String PREF_CONVERSATION_GUARD = "always_on_conversation_guard";
    private static final String PREF_LAST_MODEL_PATH = "always_on_last_model_path";
    private static final String PREF_PENDING_TRANSCRIPTS = "always_on_pending_transcripts";

    private static final String CHANNEL_ID = "home-control-always-on-voice";
    private static final int NOTIFICATION_ID = 4109;
    private static final int SAMPLE_RATE = 16000;
    private static final int FRAME_SAMPLES = 512; // 32ms per sub-frame at 16 kHz
    private static final int IDLE_BATCH_FRAMES = 4; // 128ms read batch during short idle (7.8 Hz wakeups)
    private static final int DEEP_IDLE_BATCH_FRAMES = 6; // 192ms read batch during deep silence (5.2 Hz wakeups)
    private static final long DEEP_IDLE_DELAY_SCREEN_OFF_MS = 4000L;
    private static final long DEEP_IDLE_DELAY_SCREEN_ON_MS = 10000L;
    private static final int PRE_ROLL_FRAMES = 10; // 320ms ring buffer so first syllable is never clipped
    private static final int SPEECH_ONSET_FRAMES = 2; // 64ms consecutive speech-like frames to reject clicks/knocks
    private static final double MIN_SPEECH_ZCR = 0.012;
    private static final double MAX_SPEECH_ZCR = 0.48;
    private static final double MIN_SPEECH_HF_RATIO = 0.025; // Rejects low-frequency fan/AC/fridge hum
    private static final double MAX_SPEECH_HF_RATIO = 1.55; // Rejects high-frequency hiss/clatter
    private static final long SILENCE_END_FAST_MS = 380L; // Fast finalize when partial already forms a command
    private static final long SILENCE_END_STANDARD_MS = 560L; // Standard silence finalize
    private static final long SILENCE_END_WAKE_ONLY_MS = 640L; // Allows natural pause after wake word
    private static final long SILENCE_END_POST_ENDPOINT_MS = 160L; // Fast exit after Kaldi acoustic endpoint
    private static final long EARLY_UNK_ABORT_MS = 4200L; // Abort continuous non-command TV/music noise early
    private static final long MAX_UTTERANCE_MS = 7000L;
    private static final long PARTIAL_PROBE_INTERVAL_MS = 240L;
    private static final long WAKE_ARMED_WINDOW_MS = 5000L; // Supports natural two-breath wake word + command
    static final String PREF_CONTINUE = "always_on_continue_closed";
    static final String PREF_USER_STOP = "always_on_user_stopped";
    private static volatile boolean taskRemoved;
    private volatile AudioRecord liveRecorder;
    private static final long AUDIO_MODE_CHECK_INTERVAL_MS = 1200L;
    private static final long WAKE_LOCK_TIMEOUT_MS = 10L * 60L * 1000L;
    private static final long WAKE_LOCK_RENEW_INTERVAL_MS = 5L * 60L * 1000L;
    private static final int LOW_BATTERY_PAUSE_PCT = 15;
    private static final int LOW_BATTERY_RESUME_PCT = 18;

    public interface EventListener {
        void onTranscript(String transcript, List<String> alternatives, long timestampMs);
        void onStateChanged(boolean running, String status, String error);
    }

    private static final Object MODEL_POOL_LOCK = new Object();
    private static Model sharedModel = null;
    private static String sharedModelPath = "";
    private static int sharedModelRefCount = 0;

    private static final Handler mainHandler = new Handler(Looper.getMainLooper());
    private static final AtomicBoolean runningFlag = new AtomicBoolean(false);
    private static final AtomicBoolean pausedForPushToTalk = new AtomicBoolean(false);
    private static volatile String currentStatus = "stopped";
    private static volatile EventListener eventListener = null;

    private final AtomicBoolean stopRequested = new AtomicBoolean(false);
    private static final AtomicBoolean configReloadRequested = new AtomicBoolean(false);
    private static final AtomicBoolean microphoneInUse = new AtomicBoolean(false);
    private volatile String activeRecognizerSignature = "";
    private volatile String lastNotificationSignature = "";
    private volatile int cachedBatteryPct = 100;
    private volatile boolean cachedCharging = false;
    private volatile boolean cachedPowerSaveMode = false;
    private volatile boolean cachedScreenOff = false;
    private volatile long wakeLockLastAcquiredMs = 0L;
    private long wakeArmedUntilMs = 0L;
    private Thread workerThread;
    private PowerManager.WakeLock wakeLock;

    /**
     * Acquires a shared, reference-counted Vosk Model so Always-On listening and
     * Push-to-Talk never hold duplicate 50-150 MB native model copies in RAM.
     */
    public static Model acquireSharedModel(String modelPath) throws IOException {
        synchronized (MODEL_POOL_LOCK) {
            if (sharedModel != null && modelPath.equals(sharedModelPath)) {
                sharedModelRefCount++;
                return sharedModel;
            }
            Model loaded = new Model(modelPath);
            if (sharedModel != null && sharedModelRefCount <= 0) {
                try { sharedModel.close(); } catch (RuntimeException ignored) {}
                sharedModel = null;
                sharedModelPath = "";
            }
            if (sharedModel == null) {
                sharedModel = loaded;
                sharedModelPath = modelPath;
                sharedModelRefCount = 1;
                return loaded;
            }
            return loaded;
        }
    }

    public static void releaseSharedModel(Model model) {
        if (model == null) return;
        synchronized (MODEL_POOL_LOCK) {
            if (model == sharedModel) {
                sharedModelRefCount = Math.max(0, sharedModelRefCount - 1);
                if (sharedModelRefCount == 0) {
                    Model toClose = sharedModel;
                    sharedModel = null;
                    sharedModelPath = "";
                    try { toClose.close(); } catch (RuntimeException ignored) {}
                }
                return;
            }
        }
        try { model.close(); } catch (RuntimeException ignored) {}
    }

    public static boolean hasSharedModelForPath(File modelDirectory) {
        if (modelDirectory == null) return false;
        try {
            String canonical = modelDirectory.getCanonicalPath();
            synchronized (MODEL_POOL_LOCK) {
                return sharedModel != null && sharedModelRefCount > 0 && canonical.equals(sharedModelPath);
            }
        } catch (IOException ignored) {
            return false;
        }
    }

    public static boolean isRunning() {
        return runningFlag.get();
    }

    // Same-process model changes use the reload signal directly, never starting a stopped service.
    public static void requestConfigReload() {
        if (isRunning()) configReloadRequested.set(true);
    }

    public static String getStatus() {
        return currentStatus;
    }

    public static void setEventListener(EventListener listener) {
        taskRemoved = false;
        eventListener = listener;
    }

    public static void clearEventListener(EventListener listener) {
        if (eventListener == listener) {
            eventListener = null;
        }
    }

    public static void setPausedForPushToTalk(boolean paused) {
        pausedForPushToTalk.set(paused);
    }

    public static JSArray drainPendingTranscripts(Context context) {
        JSArray output = new JSArray();
        if (context == null) return output;
        SharedPreferences prefs = context.getSharedPreferences(SPEECH_MODEL_PREFS, Context.MODE_PRIVATE);
        // Compatibility with older WebViews: discard the legacy queue, never replay it.
        prefs.edit().remove(PREF_PENDING_TRANSCRIPTS).apply();
        return output;
    }

    private static void notifyState(boolean running, String status, String error) {
        runningFlag.set(running);
        currentStatus = status;
        EventListener listener = eventListener;
        if (listener != null) {
            mainHandler.post(() -> {
                EventListener current = eventListener;
                if (current != null) {
                    current.onStateChanged(running, status, error);
                }
            });
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        SharedPreferences settings = getSharedPreferences(SPEECH_MODEL_PREFS, Context.MODE_PRIVATE);
        settings.edit().remove(PREF_PENDING_TRANSCRIPTS).apply();
        boolean keepAlive = settings.getBoolean(PREF_CONTINUE, false) && !settings.getBoolean(PREF_USER_STOP, false);
        int restartMode = keepAlive ? START_STICKY : START_NOT_STICKY;
        // Android delivers a null intent on sticky restart; never replay a command.
        String action = intent == null ? (keepAlive ? ACTION_START : ACTION_STOP) : intent.getAction();
        if (ACTION_STOP.equals(action)) {
            if (intent != null && intent.getBooleanExtra("userStop", false)) {
                settings.edit().putBoolean(PREF_USER_STOP,true).apply();
            }
            stopAlwaysOnInternal("stopped", null);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_RELOAD_CONFIG.equals(action)) {
            if (runningFlag.get()) {
                configReloadRequested.set(true);
                updateForegroundNotificationIfChanged();
                return restartMode;
            }
            stopSelf();
            return START_NOT_STICKY;
        }

        SharedPreferences prefs = getSharedPreferences(SPEECH_MODEL_PREFS, Context.MODE_PRIVATE);
        String requestedPath = intent == null ? null : intent.getStringExtra(EXTRA_MODEL_PATH);
        if (requestedPath != null) prefs.edit().putString(PREF_LAST_MODEL_PATH, requestedPath).apply();
        // A Sherpa-only start (including sticky restart) has no Vosk path. Resolve both on the worker.
        try {
            startForegroundWithNotification();
        } catch (RuntimeException error) {
            stopAlwaysOnInternal("error", "اندروید اجازه اجرای سرویس میکروفون در پس‌زمینه را نداد.");
            stopSelf();
            return START_NOT_STICKY;
        }

        acquireOrRenewWakeLock(true);
        if (workerThread != null && workerThread.isAlive()) {
            configReloadRequested.set(true);
            return restartMode;
        }

        stopRequested.set(false);
        configReloadRequested.set(false);
        notifyState(true, "starting", null);

        workerThread = new Thread(this::runRecognitionLoop, "HomeControl-AlwaysOnVoice");
        workerThread.setDaemon(true);
        workerThread.start();
        return restartMode;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        taskRemoved = true;
        pausedForPushToTalk.set(false);
        SharedPreferences prefs = getSharedPreferences(SPEECH_MODEL_PREFS, Context.MODE_PRIVATE);
        prefs.edit().remove(PREF_PENDING_TRANSCRIPTS).apply();
        if (!prefs.getBoolean(PREF_CONTINUE,false)) {
            stopAlwaysOnInternal("stopped", null);
            stopSelf();
        }
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        stopAlwaysOnInternal("stopped", null);
        super.onDestroy();
    }

    private void stopAlwaysOnInternal(String status, String error) {
        stopRequested.set(true);
        ClosedVoiceDispatch.configure(this, null);
        AudioRecord recorder = liveRecorder;
        if (recorder != null) {
            try { recorder.stop(); } catch (RuntimeException ignored) {}
        }
        Thread thread = workerThread;
        workerThread = null;
        if (thread != null && thread != Thread.currentThread()) {
            thread.interrupt();
            try {
                thread.join(900L);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
        }
        releaseWakeLock();
        lastNotificationSignature = "";
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (RuntimeException ignored) {}
        notifyState(false, status, error);
    }

    private synchronized void acquireOrRenewWakeLock(boolean force) {
        long now = SystemClock.elapsedRealtime();
        if (!force && wakeLock != null && wakeLock.isHeld() && (now - wakeLockLastAcquiredMs) < WAKE_LOCK_RENEW_INTERVAL_MS) {
            return;
        }
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                if (wakeLock == null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, getPackageName() + ":AlwaysOnVoice");
                    wakeLock.setReferenceCounted(false);
                }
                wakeLock.acquire(WAKE_LOCK_TIMEOUT_MS);
                wakeLockLastAcquiredMs = now;
            }
        } catch (RuntimeException ignored) {}
    }

    private synchronized void releaseWakeLock() {
        PowerManager.WakeLock lock = wakeLock;
        wakeLock = null;
        wakeLockLastAcquiredMs = 0L;
        if (lock != null) {
            try {
                if (lock.isHeld()) lock.release();
            } catch (RuntimeException ignored) {}
        }
    }

    private Notification buildForegroundNotification(String statusSnapshot, String wakeLabel) {
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager != null) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "گوش دادن همیشگی صوتی",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("تشخیص آفلاین فرمان‌های صوتی خانه هوشمند در پس‌زمینه و حالت صفحه خاموش");
            channel.setShowBadge(false);
            channel.setSound(null, null);
            manager.createNotificationChannel(channel);
        }

        String title = "گوش دادن همیشگی فعال است";
        String contentText;
        if ("battery_paused".equals(statusSnapshot)) {
            title = "گوش دادن همیشگی موقتاً متوقف شد";
            contentText = "صرفه‌جویی باتری (زیر ۱۵٪) · پس از شارژ به‌طور خودکار ادامه می‌یابد";
        } else if ("paused".equals(statusSnapshot)) {
            contentText = "موقتاً متوقف به‌دلیل تماس تلفنی یا ضبط دستی";
        } else if (wakeLabel != null && !wakeLabel.isEmpty()) {
            contentText = "آماده شنیدن «" + wakeLabel + "» (آفلاین)";
        } else {
            contentText = "آماده شنیدن فرمان صوتی مستقیم (آفلاین)";
        }

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);

        builder
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle(title)
            .setContentText(contentText)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(Notification.CATEGORY_SERVICE);

        Intent launchIntent = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launchIntent != null) {
            PendingIntent openPending = PendingIntent.getActivity(
                this,
                NOTIFICATION_ID,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            builder.setContentIntent(openPending);
        }

        Intent stopIntent = new Intent(this, AlwaysOnVoiceService.class);
        stopIntent.setAction(ACTION_STOP).putExtra("userStop", true);
        PendingIntent stopPending = PendingIntent.getService(
            this,
            NOTIFICATION_ID + 1,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        builder.addAction(new Notification.Action.Builder(
            android.R.drawable.ic_media_pause,
            "توقف",
            stopPending
        ).build());

        return builder.build();
    }

    private void startForegroundWithNotification() {
        SharedPreferences prefs = getSharedPreferences(SPEECH_MODEL_PREFS, Context.MODE_PRIVATE);
        String wakeLabel = safeTrim(prefs.getString(PREF_WAKE_LABEL, "هی خانه"));
        String statusSnapshot = currentStatus;
        lastNotificationSignature = statusSnapshot + "|" + wakeLabel;
        Notification notification = buildForegroundNotification(statusSnapshot, wakeLabel);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private void updateForegroundNotificationIfChanged() {
        SharedPreferences prefs = getSharedPreferences(SPEECH_MODEL_PREFS, Context.MODE_PRIVATE);
        String wakeLabel = safeTrim(prefs.getString(PREF_WAKE_LABEL, "هی خانه"));
        String statusSnapshot = currentStatus;
        String nextSignature = statusSnapshot + "|" + wakeLabel;
        if (nextSignature.equals(lastNotificationSignature)) {
            return;
        }
        lastNotificationSignature = nextSignature;
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            try {
                manager.notify(NOTIFICATION_ID, buildForegroundNotification(statusSnapshot, wakeLabel));
            } catch (RuntimeException ignored) {}
        }
    }

    private static String safeTrim(String value) {
        return value == null ? "" : value.trim();
    }

    private static boolean shouldDropInNativeGuard(String rawTranscript, boolean strictConversationGuard) {
        return VoiceAudioDsp.shouldDropInNativeGuard(rawTranscript, strictConversationGuard);
    }

    private static boolean doesPartialLookLikeCompleteCommand(String cleanPartial, String wakeLabel) {
        return VoiceAudioDsp.doesPartialLookLikeCompleteCommand(cleanPartial, wakeLabel);
    }

    /**
     * Delegates to zero-regex Kotlin [unk]-noise filter so low-information ambient noise
     * never wakes Chromium WebView while preserving genuine Persian phrases.
     */
    private String cleanVoskText(String raw) {
        return VoiceAudioDsp.cleanVoskText(raw);
    }

    private String parsePartialText(String payload) {
        if (payload == null || payload.isEmpty()) return "";
        try {
            JSONObject obj = new JSONObject(payload);
            return cleanVoskText(obj.optString("partial", ""));
        } catch (Exception ignored) {
            return "";
        }
    }

    private List<String> parseCandidates(String payload) {
        List<String> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        try {
            JSONObject obj = new JSONObject(payload == null ? "{}" : payload);
            JSONArray alts = obj.optJSONArray("alternatives");
            if (alts != null) {
                for (int i = 0; i < alts.length(); i++) {
                    JSONObject item = alts.optJSONObject(i);
                    String text = item == null ? "" : cleanVoskText(item.optString("text", ""));
                    if (!text.isEmpty() && seen.add(text)) {
                        out.add(text);
                    }
                }
            }
            String text = cleanVoskText(obj.optString("text", ""));
            if (!text.isEmpty() && seen.add(text)) {
                out.add(text);
            }
        } catch (Exception ignored) {}
        return out;
    }

    /**
     * Native pre-filter executed before waking Chromium WebView:
     * 1. Drops definitely human-addressed/emotional speech (preserving N-best rescue if another hypothesis is clean).
     * 2. When wake word is active, drops non-wake-word room conversation completely in Java and supports
     *    both single-breath ("هی خانه لامپ روشن کن") and two-breath ("هی خانه" ... 5s window ... "لامپ روشن کن") speech.
     */
    private void handleRecognizedCandidates(
        List<String> rawCandidates,
        String wakeLabel,
        boolean strictConversationGuard,
        boolean armedAtOnset,
        long nowMs
    ) {
        if (rawCandidates == null || rawCandidates.isEmpty()) return;

        List<String> nonHuman = new ArrayList<>(rawCandidates.size());
        for (String cand : rawCandidates) {
            if (!shouldDropInNativeGuard(cand, strictConversationGuard)) {
                nonHuman.add(cand);
            }
        }
        if (nonHuman.isEmpty()) return;

        if (wakeLabel == null || wakeLabel.isEmpty()) {
            dispatchCandidates(nonHuman, wakeLabel, false, nonHuman);
            return;
        }

        boolean armed = armedAtOnset || nowMs < wakeArmedUntilMs;
        wakeArmedUntilMs = 0L;
        boolean wakeOnlyDetected = false;
        List<String> webCandidates = new ArrayList<>(nonHuman.size());
        List<String> nativeCandidates = new ArrayList<>(nonHuman.size());
        for (String cand : nonHuman) {
            // Extract once: classification and the exact native command must use the same boundary.
            String remainder = VoiceAudioDsp.extractAfterWakeWord(cand, wakeLabel);
            if (remainder == null) {
                if (!armed) continue;
                webCandidates.add(wakeLabel + " " + cand);
                nativeCandidates.add(cand);
            } else if (remainder.isEmpty()) {
                wakeOnlyDetected = true;
            } else if (!shouldDropInNativeGuard(remainder, strictConversationGuard)) {
                webCandidates.add(cand);
                nativeCandidates.add(remainder);
            }
        }
        if (!nativeCandidates.isEmpty()) {
            dispatchCandidates(webCandidates, wakeLabel, true, nativeCandidates);
        } else if (!armed && wakeOnlyDetected) {
            wakeArmedUntilMs = nowMs + WAKE_ARMED_WINDOW_MS;
        }
    }

    private void dispatchCandidates(List<String> candidates, String wakeLabel,
                                    boolean wakeAlreadyVerified, List<String> nativeCandidates) {
        if (candidates == null || candidates.isEmpty()) return;
        // Both lists are owned by this result and no longer mutated.
        long now = System.currentTimeMillis();
        EventListener target = eventListener;
        mainHandler.post(() -> {
            if (stopRequested.get() || System.currentTimeMillis() - now > 2000L) return;
            if (!taskRemoved && target != null && target == eventListener) {
                target.onTranscript(candidates.get(0), candidates, now);
                return;
            }
            SharedPreferences prefs = getSharedPreferences(SPEECH_MODEL_PREFS, Context.MODE_PRIVATE);
            if ((taskRemoved || eventListener == null) && prefs.getBoolean(PREF_CONTINUE, false)) {
                if (!safeTrim(prefs.getString(PREF_WAKE_LABEL, "هی خانه")).equals(wakeLabel)) return;
                ClosedVoiceDispatch.dispatch(getApplicationContext(), nativeCandidates, wakeLabel, wakeAlreadyVerified);
            }
        });
    }

    private String activeGrammar(SharedPreferences prefs, boolean enabled) {
        if (!enabled) return "";
        String grammar = prefs.getString(PREF_GRAMMAR_JSON, "");
        return grammar == null || grammar.isEmpty() || "[]".equals(grammar) ? VoiceAudioDsp.FALLBACK_GRAMMAR : grammar;
    }

    private String computeRecognizerSignature(SharedPreferences prefs) {
        boolean useGrammar = prefs.getBoolean(PREF_GRAMMAR_ENABLED, true);
        String grammarJson = activeGrammar(prefs, useGrammar);
        return VoiceAudioDsp.computeGrammarSignature(useGrammar, grammarJson);
    }

    private Recognizer createRecognizer(Model model, SharedPreferences prefs) throws IOException {
        boolean useGrammar = prefs.getBoolean(PREF_GRAMMAR_ENABLED, true);
        String grammarJson = activeGrammar(prefs, useGrammar);
        // A grammar-incompatible model must not silently enable open vocabulary.
        Recognizer recognizer = useGrammar ? new Recognizer(model, (float) SAMPLE_RATE, grammarJson)
            : new Recognizer(model, (float) SAMPLE_RATE);
        recognizer.setWords(false);
        recognizer.setPartialWords(false);
        recognizer.setMaxAlternatives(3);
        activeRecognizerSignature = computeRecognizerSignature(prefs);
        return recognizer;
    }

    /** Owns native handles on the recognition thread. Never pass a Sherpa path to Vosk. */
    private final class WorkerEngines implements AutoCloseable {
        private final SharedPreferences prefs;
        private final SherpaModelStore store;
        private String voskPath = "";
        private Model model;
        private Recognizer recognizer;
        private SherpaAsrEngine sherpaAsrEngine;

        WorkerEngines(SharedPreferences prefs) {
            this.prefs = prefs;
            store = new SherpaModelStore(getFilesDir(), prefs);
        }

        private String selectedVoskPath() throws IOException {
            String id = prefs.getString("active_model_id", "");
            if (id == null || id.isEmpty() || id.startsWith(".") || id.contains("/") || id.contains("\\")) return "";
            File root = new File(getFilesDir(), "speech-models");
            File dir = new File(root, id).getCanonicalFile();
            return root.getCanonicalFile().equals(dir.getParentFile()) && new File(dir, "model.json").isFile()
                ? dir.getPath() : "";
        }

        private void closeRecognizer() {
            if (recognizer != null) try { recognizer.close(); } catch (RuntimeException ignored) {}
            recognizer = null;
        }

        void reload(String label) throws IOException {
            SherpaSessions.release(sherpaAsrEngine);
            sherpaAsrEngine = null;
            String nextPath = selectedVoskPath();
            if (!nextPath.equals(voskPath)) {
                closeRecognizer();
                releaseSharedModel(model);
                model = null;
                voskPath = nextPath;
            }
            File sherpaModelDir = store.selectedDirectory();
            if (sherpaModelDir != null) {
                closeRecognizer();
                sherpaAsrEngine = SherpaSessions.acquire(sherpaModelDir);
            }
            if (sherpaAsrEngine == null) {
                useVosk();
            } else if (!label.isEmpty() && model == null && !voskPath.isEmpty()) {
                // Optional acceleration: a broken Vosk install must not prevent Sherpa-only decoding.
                try { model = acquireSharedModel(voskPath); }
                catch (IOException | RuntimeException | LinkageError ignored) {}
            }
        }

        void useVosk() throws IOException {
            SherpaSessions.release(sherpaAsrEngine);
            sherpaAsrEngine = null;
            if (voskPath.isEmpty()) throw new IOException("No local speech engine available");
            if (model == null) model = acquireSharedModel(voskPath);
            if (recognizer != null && computeRecognizerSignature(prefs).equals(activeRecognizerSignature)) {
                recognizer.reset();
                return;
            }
            closeRecognizer();
            recognizer = createRecognizer(model, prefs);
        }

        @Override public void close() {
            SherpaSessions.release(sherpaAsrEngine);
            sherpaAsrEngine = null;
            closeRecognizer();
            releaseSharedModel(model);
            model = null;
        }
    }

    /** Per-worker two-pass decoder. Only full-grammar results can reach command dispatch. */
    private final class UtteranceDecoder implements AutoCloseable {
        private final WorkerEngines engines;
        private final short[] utteranceBuf;
        private int utteranceLen;
        private final String wakeLabel;
        private final Recognizer wakeRecognizer;
        private final VoiceAudioDsp.PcmRingBuffer ringBuffer;
        private final short[] replayFrame = new short[FRAME_SAMPLES];
        private boolean waitingForWake;
        private boolean directPreRoll;
        private boolean armedAtOnset;
        private boolean sawCommandResult;
        private boolean finalWakeOnly;
        private boolean guard;

        UtteranceDecoder(WorkerEngines engines, String label) throws IOException {
            this.engines = engines;
            wakeLabel = label;
            utteranceBuf = engines.sherpaAsrEngine == null ? null
                : new short[(int) (MAX_UTTERANCE_MS * SAMPLE_RATE / 1000L) + PRE_ROLL_FRAMES * FRAME_SAMPLES];
            ringBuffer = label.isEmpty() && utteranceBuf == null ? null : new VoiceAudioDsp.PcmRingBuffer(5 * SAMPLE_RATE);
            Recognizer wake = null;
            if (!label.isEmpty() && engines.model != null) {
                try {
                    wake = new Recognizer(engines.model, (float) SAMPLE_RATE, VoiceAudioDsp.buildWakeGrammarJson(label));
                } catch (IOException | RuntimeException | LinkageError error) {
                    if (engines.sherpaAsrEngine == null) throw error;
                }
            }
            wakeRecognizer = wake;
        }

        void begin(long nowMs, boolean conversationGuard) {
            guard = conversationGuard;
            armedAtOnset = nowMs < wakeArmedUntilMs;
            waitingForWake = wakeRecognizer != null && !armedAtOnset;
            directPreRoll = !waitingForWake && engines.sherpaAsrEngine != null;
            sawCommandResult = false;
            finalWakeOnly = false;
        }

        private void commandResult(String json, long nowMs) {
            List<String> candidates = parseCandidates(json);
            if (candidates.isEmpty() || interrupted()) return;
            sawCommandResult = true;
            // A command that started inside the armed window may finish just after it.
            handleRecognizedCandidates(candidates, wakeLabel, guard, armedAtOnset, nowMs);
            armedAtOnset = false;
        }

        private boolean feedCommand(Recognizer full, short[] samples, int length, long nowMs) {
            if (engines.sherpaAsrEngine != null) {
                int count = Math.min(length, utteranceBuf.length - utteranceLen);
                System.arraycopy(samples, 0, utteranceBuf, utteranceLen, count);
                utteranceLen += count;
                return false;
            }
            if (!full.acceptWaveForm(samples, length)) return false;
            commandResult(full.getResult(), nowMs);
            return true;
        }

        private boolean wakeDetected(String result) {
            for (String text : parseCandidates(result)) {
                int match = VoiceAudioDsp.evaluateWakeWordMatch(text, wakeLabel);
                if (match != 0) {
                    finalWakeOnly = match == 1 && !result.contains("[unk]");
                    return true;
                }
            }
            return false;
        }

        private boolean replay(Recognizer full, long nowMs) {
            waitingForWake = false;
            boolean endpoint = false;
            int count;
            // Includes the triggering frame: never feed it a second time after promotion.
            while (!stopRequested.get() && !configReloadRequested.get() && (count = ringBuffer.drainInto(replayFrame)) > 0) {
                endpoint |= feedCommand(full, replayFrame, count, nowMs);
            }
            return endpoint;
        }

        boolean accept(Recognizer full, short[] samples, int length, long nowMs, boolean probe) {
            if (directPreRoll) {
                ringBuffer.append(samples, length);
                return false;
            }
            if (!waitingForWake) return feedCommand(full, samples, length, nowMs);
            ringBuffer.append(samples, length);
            boolean endpoint = wakeRecognizer.acceptWaveForm(samples, length);
            boolean wake = endpoint ? wakeDetected(wakeRecognizer.getResult())
                : probe && VoiceAudioDsp.evaluateWakeWordMatch(
                    parsePartialText(wakeRecognizer.getPartialResult()), wakeLabel) != 0;
            // Partials may start full decoding but can never arm the next breath or dispatch.
            return wake && replay(full, nowMs);
        }

        void endPreRoll(long nowMs) {
            if (!directPreRoll) return;
            directPreRoll = false;
            replay(engines.recognizer, nowMs);
        }

        private boolean interrupted() {
            return stopRequested.get() || configReloadRequested.get() || pausedForPushToTalk.get();
        }

        void finish(Recognizer full, long nowMs, boolean earlyAbort) throws IOException {
            if (waitingForWake) {
                if (!wakeDetected(wakeRecognizer.getFinalResult())) return;
                replay(full, nowMs);
            } else if (earlyAbort && (wakeRecognizer == null || armedAtOnset)) {
                return;
            }
            SherpaAsrEngine sherpaAsrEngine = engines.sherpaAsrEngine;
            if (sherpaAsrEngine != null) {
                if (utteranceLen == 0 || interrupted()) return;
                String text = sherpaAsrEngine.transcribePcm16(utteranceBuf, 0, utteranceLen);
                if (interrupted()) return;
                if (sherpaAsrEngine.isAvailable()) {
                    if (!text.isEmpty()) {
                        handleRecognizedCandidates(java.util.Collections.singletonList(text), wakeLabel, guard,
                            armedAtOnset, SystemClock.elapsedRealtime());
                    }
                    return;
                }
                // JNI failed, not a valid empty result. Rescue this utterance once, then stay on Vosk.
                engines.useVosk();
                full = engines.recognizer;
                for (int pos = 0; pos < utteranceLen && !interrupted(); pos += FRAME_SAMPLES) {
                    int count = Math.min(FRAME_SAMPLES, utteranceLen - pos);
                    System.arraycopy(utteranceBuf, pos, replayFrame, 0, count);
                    feedCommand(full, replayFrame, count, nowMs);
                }
                if (interrupted()) return;
            }
            commandResult(full.getFinalResult(), nowMs);
            if (finalWakeOnly && !sawCommandResult && !stopRequested.get() && !configReloadRequested.get()) {
                wakeArmedUntilMs = nowMs + WAKE_ARMED_WINDOW_MS;
            }
        }

        private void clearUtterance() {
            if (utteranceLen > 0) java.util.Arrays.fill(utteranceBuf, 0, utteranceLen, (short) 0);
            utteranceLen = 0;
        }

        void reset(Recognizer full) {
            clearUtterance();
            if (!waitingForWake && full != null) full.reset();
            if (wakeRecognizer != null) wakeRecognizer.reset();
            if (ringBuffer != null) ringBuffer.clear();
            java.util.Arrays.fill(replayFrame, (short) 0);
        }

        @Override public void close() {
            clearUtterance();
            if (ringBuffer != null) ringBuffer.clear();
            java.util.Arrays.fill(replayFrame, (short) 0);
            if (wakeRecognizer != null) try { wakeRecognizer.close(); } catch (RuntimeException ignored) {}
        }
    }

    private boolean isPhoneCallActive(AudioManager audioManager) {
        if (audioManager == null) return false;
        int mode = audioManager.getMode();
        return mode == AudioManager.MODE_IN_CALL
            || mode == AudioManager.MODE_IN_COMMUNICATION
            || mode == AudioManager.MODE_RINGTONE;
    }

    private void updateBatterySnapshotFromIntent(Intent battery) {
        if (battery == null) return;
        int status = battery.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
        cachedCharging = status == BatteryManager.BATTERY_STATUS_CHARGING
            || status == BatteryManager.BATTERY_STATUS_FULL;
        int level = battery.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = battery.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
        if (level >= 0 && scale > 0) {
            cachedBatteryPct = (level * 100) / scale;
        }
    }

    private boolean isBatteryPauseRequired(boolean lowBatteryGuard, boolean currentlyBatteryPaused) {
        if (!lowBatteryGuard) return false;
        if (cachedPowerSaveMode) return true;
        if (cachedCharging) return false;
        int pct = cachedBatteryPct;
        return currentlyBatteryPaused ? pct < LOW_BATTERY_RESUME_PCT : pct <= LOW_BATTERY_PAUSE_PCT;
    }

    private boolean speakerPlaying(AudioManager manager) {
        try {
            return manager != null && manager.isMusicActive() && !manager.isWiredHeadsetOn()
                && !manager.isBluetoothA2dpOn() && !manager.isBluetoothScoOn();
        } catch (RuntimeException ignored) { return false; }
    }

    static boolean microphoneBusy() { return microphoneInUse.get(); }

    static AudioRecord createAudioRecord(int bufferBytes, AudioManager manager, AtomicBoolean stopRequested) {
        boolean raw = false;
        if (Build.VERSION.SDK_INT >= 24 && manager != null) {
            try {
                raw = Boolean.parseBoolean(manager.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED));
            } catch (RuntimeException ignored) {}
        }
        int[] sources = {MediaRecorder.AudioSource.UNPROCESSED, MediaRecorder.AudioSource.VOICE_RECOGNITION,
                         MediaRecorder.AudioSource.MIC};
        for (int i = raw ? 0 : 1; i < sources.length && !stopRequested.get(); i++) {
            AudioRecord record = null;
            try {
                record = new AudioRecord(sources[i], SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT, bufferBytes);
                if (record.getState() == AudioRecord.STATE_INITIALIZED) {
                    record.startRecording();
                    if (record.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING) return record;
                }
            } catch (RuntimeException ignored) {}
            closeRecorder(record);
        }
        return null;
    }

    /**
     * Delegates PCM frame analysis to zero-allocation Kotlin VoiceAudioDsp.
     */
    private static void computeFrameMetrics(short[] buffer, int offset, int length, double[] outMetrics) {
        VoiceAudioDsp.analyzePcmFrame(buffer, offset, length, outMetrics);
    }

    private static void applyWorkerPriority(boolean highPriority) {
        try {
            Process.setThreadPriority(highPriority ? Process.THREAD_PRIORITY_AUDIO : Process.THREAD_PRIORITY_BACKGROUND);
        } catch (RuntimeException ignored) {}
    }

    private void runRecognitionLoop() {
        applyWorkerPriority(false);
        try {
            LibVosk.setLogLevel(LogLevel.WARNINGS);
        } catch (Throwable ignored) {}

        WorkerEngines engines = null;
        SileroVadGate sileroVadGate = null;
        UtteranceDecoder decoder = null;
        AudioRecord audioRecord = null;
        NoiseSuppressor noiseSuppressor = null;
        AutomaticGainControl agc = null;
        AcousticEchoCanceler aec = null;
        BroadcastReceiver systemStateReceiver = null;

        try {
            SharedPreferences prefs = getSharedPreferences(SPEECH_MODEL_PREFS, Context.MODE_PRIVATE);
            PowerManager powerManager = (PowerManager) getSystemService(Context.POWER_SERVICE);
            AudioManager audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);

            if (powerManager != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    cachedPowerSaveMode = powerManager.isPowerSaveMode();
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT_WATCH) {
                    cachedScreenOff = !powerManager.isInteractive();
                }
            }
            try {
                updateBatterySnapshotFromIntent(registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED)));
            } catch (RuntimeException ignored) {}

            systemStateReceiver = new BroadcastReceiver() {
                @Override
                public void onReceive(Context context, Intent intent) {
                    if (intent == null) return;
                    String action = intent.getAction();
                    if (Intent.ACTION_BATTERY_CHANGED.equals(action)) {
                        updateBatterySnapshotFromIntent(intent);
                    } else if (PowerManager.ACTION_POWER_SAVE_MODE_CHANGED.equals(action)) {
                        if (powerManager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                            cachedPowerSaveMode = powerManager.isPowerSaveMode();
                        }
                    } else if (Intent.ACTION_SCREEN_OFF.equals(action)) {
                        cachedScreenOff = true;
                    } else if (Intent.ACTION_SCREEN_ON.equals(action)) {
                        cachedScreenOff = false;
                    }
                }
            };
            try {
                IntentFilter filter = new IntentFilter();
                filter.addAction(Intent.ACTION_BATTERY_CHANGED);
                filter.addAction(Intent.ACTION_SCREEN_ON);
                filter.addAction(Intent.ACTION_SCREEN_OFF);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    filter.addAction(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED);
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    registerReceiver(systemStateReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
                } else {
                    registerReceiver(systemStateReceiver, filter);
                }
            } catch (RuntimeException ignored) {
                systemStateReceiver = null;
            }

            engines = new WorkerEngines(prefs);

            int minBuf = AudioRecord.getMinBufferSize(
                SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT
            );
            // ~768ms DMA ring buffer lets the CPU sleep up to 192ms between idle reads without overruns
            int recordBufferBytes = Math.max(minBuf * 4, FRAME_SAMPLES * DEEP_IDLE_BATCH_FRAMES * 2 * 4);

            short[] readChunk = new short[FRAME_SAMPLES * DEEP_IDLE_BATCH_FRAMES];
            short[] activeFrame = new short[FRAME_SAMPLES];
            short[][] preRoll = new short[PRE_ROLL_FRAMES][FRAME_SAMPLES];
            int[] preRollLen = new int[PRE_ROLL_FRAMES];
            double[] preRollPower = new double[PRE_ROLL_FRAMES];
            boolean[] preRollBand = new boolean[PRE_ROLL_FRAMES];
            float[] dcBlockState = new float[2];
            double[] metrics = new double[3];
            int preRollIndex = 0;
            boolean preRollWrapped = false;

            boolean inSpeech = false;
            boolean highPriorityActive = false;
            boolean endpointDispatchedInUtterance = false;
            boolean hasRecognizedWordInUtterance = false;
            boolean partialLooksComplete = false;
            int consecutiveSpeechFrames = 0;
            long speechStartMs = 0L;
            long lastVoiceMs = 0L;
            long lastActivityMs = SystemClock.elapsedRealtime();
            long lastPartialProbeMs = 0L;
            long lastAudioModeCheckMs = 0L;
            boolean cachedPhoneCallActive = false;
            boolean lastAecEnabled = false;
            boolean batteryPaused = false;
            double noiseFloorSq = 60.0 * 60.0;
            double gain = 1.0;

            String sensitivity = prefs.getString(PREF_SENSITIVITY, "quiet");
            boolean lowBatteryGuard = prefs.getBoolean(PREF_LOW_BATTERY_GUARD, true);
            boolean grammarEnabled = prefs.getBoolean(PREF_GRAMMAR_ENABLED, true);
            boolean conversationGuard = prefs.getBoolean(PREF_CONVERSATION_GUARD, true);
            String wakeLabel = safeTrim(prefs.getString(PREF_WAKE_LABEL, "هی خانه"));
            sileroVadGate = new SileroVadGate(this, sensitivity);
            engines.reload(wakeLabel);
            decoder = new UtteranceDecoder(engines, wakeLabel);
            notifyState(true, "listening", null);
            double minThreshold = "quiet".equals(sensitivity) ? 105.0 : ("noisy".equals(sensitivity) ? 580.0 : 360.0);
            double floorMultiplier = "quiet".equals(sensitivity) ? 1.75 : ("noisy".equals(sensitivity) ? 3.2 : 2.6);
            double minThresholdSq = minThreshold * minThreshold;
            double floorMultiplierSq = floorMultiplier * floorMultiplier;
            double dynamicThresholdSq = Math.max(minThresholdSq, noiseFloorSq * floorMultiplierSq);

            while (!stopRequested.get() && !Thread.currentThread().isInterrupted()) {
                if (configReloadRequested.compareAndSet(true, false)) {
                    // The model may have been installed, replaced or deleted at the same sensitivity.
                    sensitivity = prefs.getString(PREF_SENSITIVITY, "quiet");
                    sileroVadGate.close();
                    sileroVadGate = new SileroVadGate(this, sensitivity);
                    lowBatteryGuard = prefs.getBoolean(PREF_LOW_BATTERY_GUARD, true);
                    grammarEnabled = prefs.getBoolean(PREF_GRAMMAR_ENABLED, true);
                    conversationGuard = prefs.getBoolean(PREF_CONVERSATION_GUARD, true);
                    wakeLabel = safeTrim(prefs.getString(PREF_WAKE_LABEL, "هی خانه"));
                    minThreshold = "quiet".equals(sensitivity) ? 105.0 : ("noisy".equals(sensitivity) ? 580.0 : 360.0);
                    floorMultiplier = "quiet".equals(sensitivity) ? 1.75 : ("noisy".equals(sensitivity) ? 3.2 : 2.6);
                    minThresholdSq = minThreshold * minThreshold;
                    floorMultiplierSq = floorMultiplier * floorMultiplier;
                    dynamicThresholdSq = Math.max(minThresholdSq, noiseFloorSq * floorMultiplierSq);
                    wakeArmedUntilMs = 0L;

                    // Avoid decoding stale microphone backlog while an ONNX session is loading.
                    if (engines.sherpaAsrEngine != null || engines.store.selectedDirectory() != null) {
                        releaseAudioEffects(noiseSuppressor, agc, aec);
                        noiseSuppressor = null;
                        agc = null;
                        aec = null;
                        releaseAudioRecord(audioRecord);
                        audioRecord = null;
                        Arrays.fill(dcBlockState, 0f);
                    }
                    decoder.close();
                    decoder = null;
                    engines.reload(wakeLabel);
                    decoder = new UtteranceDecoder(engines, wakeLabel);
                    inSpeech = false;
                    consecutiveSpeechFrames = preRollIndex = 0;
                    preRollWrapped = false;
                    gain = 1.0;
                    if (highPriorityActive) {
                        applyWorkerPriority(false);
                        highPriorityActive = false;
                    }
                }

                long loopNow = SystemClock.elapsedRealtime();
                batteryPaused = isBatteryPauseRequired(lowBatteryGuard, batteryPaused);

                if (!inSpeech && (loopNow - lastAudioModeCheckMs) >= AUDIO_MODE_CHECK_INTERVAL_MS) {
                    lastAudioModeCheckMs = loopNow;
                    cachedPhoneCallActive = isPhoneCallActive(audioManager);
                    if (aec != null && audioManager != null) {
                        boolean speakerActive = speakerPlaying(audioManager);
                        if (speakerActive != lastAecEnabled) {
                            try {
                                aec.setEnabled(speakerActive);
                                lastAecEnabled = speakerActive;
                            } catch (RuntimeException ignored) {}
                        }
                    }
                    if (!batteryPaused && !cachedPhoneCallActive && !pausedForPushToTalk.get()) {
                        acquireOrRenewWakeLock(false);
                    }
                }

                boolean pausedForAudio = pausedForPushToTalk.get() || cachedPhoneCallActive;
                if (pausedForAudio || batteryPaused) {
                    String pauseStatus = batteryPaused ? "battery_paused" : "paused";
                    if (audioRecord != null || !pauseStatus.equals(currentStatus)) {
                        decoder.reset(engines.recognizer);
                        sileroVadGate.reset();
                        inSpeech = false;
                        consecutiveSpeechFrames = preRollIndex = 0;
                        preRollWrapped = false;
                        gain = 1.0;
                        if (highPriorityActive) {
                            applyWorkerPriority(false);
                            highPriorityActive = false;
                        }
                        wakeArmedUntilMs = 0L;
                        releaseAudioEffects(noiseSuppressor, agc, aec);
                        noiseSuppressor = null;
                        agc = null;
                        aec = null;
                        lastAecEnabled = false;
                        releaseAudioRecord(audioRecord);
                        audioRecord = null;
                        releaseWakeLock();
                        notifyState(true, pauseStatus, null);
                        updateForegroundNotificationIfChanged();
                    }
                    try {
                        Thread.sleep(batteryPaused ? 2500L : 220L);
                    } catch (InterruptedException interrupted) {
                        break;
                    }
                    continue;
                }

                if (audioRecord == null) {
                    acquireOrRenewWakeLock(true);
                    microphoneInUse.set(true);
                    if (pausedForPushToTalk.get()) {
                        microphoneInUse.set(false);
                        continue;
                    }
                    audioRecord = createAudioRecord(recordBufferBytes, audioManager, stopRequested);
                    if (audioRecord == null) {
                        microphoneInUse.set(false);
                        try {
                            Thread.sleep(600L);
                        } catch (InterruptedException interrupted) {
                            break;
                        }
                        continue;
                    }
                    liveRecorder = audioRecord;
                    int sessionId = audioRecord.getAudioSessionId();
                    // Recheck each recorder: fallback or resume may have selected a different source.
                    boolean unprocessed = audioRecord.getAudioSource() == MediaRecorder.AudioSource.UNPROCESSED;
                    try {
                        if (!unprocessed && NoiseSuppressor.isAvailable()) {
                            noiseSuppressor = NoiseSuppressor.create(sessionId);
                            if (noiseSuppressor != null) noiseSuppressor.setEnabled(true);
                        }
                    } catch (RuntimeException ignored) {}
                    try {
                        if (!unprocessed && AutomaticGainControl.isAvailable()) {
                            agc = AutomaticGainControl.create(sessionId);
                            if (agc != null) agc.setEnabled(true);
                        }
                    } catch (RuntimeException ignored) {}
                    try {
                        if (AcousticEchoCanceler.isAvailable()) {
                            aec = AcousticEchoCanceler.create(sessionId);
                            if (aec != null) {
                                boolean speakerActive = speakerPlaying(audioManager);
                                aec.setEnabled(speakerActive);
                                lastAecEnabled = speakerActive;
                            }
                        }
                    } catch (RuntimeException ignored) {}

                    try {
                        if (stopRequested.get()) break;
                        lastActivityMs = SystemClock.elapsedRealtime();
                        notifyState(true, "listening", null);
                        updateForegroundNotificationIfChanged();
                    } catch (RuntimeException startErr) {
                        releaseAudioEffects(noiseSuppressor, agc, aec);
                        noiseSuppressor = null;
                        agc = null;
                        aec = null;
                        lastAecEnabled = false;
                        releaseAudioRecord(audioRecord);
                        audioRecord = null;
                        try {
                            Thread.sleep(600L);
                        } catch (InterruptedException interrupted) {
                            break;
                        }
                        continue;
                    }
                }

                int desiredReadSamples;
                if (inSpeech || consecutiveSpeechFrames > 0 || loopNow < wakeArmedUntilMs) {
                    desiredReadSamples = FRAME_SAMPLES; // 32ms low-latency streaming
                } else {
                    long silentForMs = loopNow - lastActivityMs;
                    long deepIdleThreshold = cachedScreenOff ? DEEP_IDLE_DELAY_SCREEN_OFF_MS : DEEP_IDLE_DELAY_SCREEN_ON_MS;
                    desiredReadSamples = silentForMs >= deepIdleThreshold
                        ? (FRAME_SAMPLES * DEEP_IDLE_BATCH_FRAMES)
                        : (FRAME_SAMPLES * IDLE_BATCH_FRAMES);
                }

                int totalRead = audioRecord.read(readChunk, 0, desiredReadSamples);
                if (totalRead < 0) {
                    releaseAudioEffects(noiseSuppressor, agc, aec);
                    noiseSuppressor = null;
                    agc = null;
                    aec = null;
                    releaseAudioRecord(audioRecord);
                    audioRecord = null;
                }
                if (totalRead <= 0) {
                    try {
                        Thread.sleep(25L);
                    } catch (InterruptedException interrupted) {
                        break;
                    }
                    continue;
                }

                long readDoneMs = SystemClock.elapsedRealtime();
                VoiceAudioDsp.applyDcBlockInPlace(readChunk, 0, totalRead, dcBlockState);
                for (int offset = 0; offset < totalRead; offset += FRAME_SAMPLES) {
                    int subLen = Math.min(FRAME_SAMPLES, totalRead - offset);
                    long subNow = totalRead <= FRAME_SAMPLES
                        ? readDoneMs
                        : readDoneMs - (((long) (totalRead - (offset + subLen)) * 1000L) / SAMPLE_RATE);

                    computeFrameMetrics(readChunk, offset, subLen, metrics);
                    double meanSq = metrics[0];
                    double zcr = metrics[1];
                    double hfRatio = metrics[2];
                    boolean speechLikeBand =
                        zcr >= MIN_SPEECH_ZCR && zcr <= MAX_SPEECH_ZCR &&
                        hfRatio >= MIN_SPEECH_HF_RATIO && hfRatio <= MAX_SPEECH_HF_RATIO;

                    double rawPower = meanSq;
                    if (!inSpeech) {
                        // Keep raw, DC-blocked samples: the VAD probe below mutates readChunk in place.
                        System.arraycopy(readChunk, offset, preRoll[preRollIndex], 0, subLen);
                        preRollLen[preRollIndex] = subLen;
                        preRollPower[preRollIndex] = rawPower;
                        preRollBand[preRollIndex] = speechLikeBand;
                        preRollIndex = (preRollIndex + 1) % PRE_ROLL_FRAMES;
                        if (preRollIndex == 0) preRollWrapped = true;
                    }
                    gain = VoiceAudioDsp.preGain(readChunk, offset, subLen, rawPower, noiseFloorSq, speechLikeBand, gain);
                    if (gain > 1.0) {
                        computeFrameMetrics(readChunk, offset, subLen, metrics);
                        meanSq = metrics[0];
                    }
                    boolean neuralSpeech = sileroVadGate.isAvailable()
                        && sileroVadGate.acceptPcm16(readChunk, offset, subLen);
                    // Recheck after inference: a JNI failure falls back on this very frame.
                    boolean useSilero = sileroVadGate.isAvailable();
                    boolean aboveFloor = rawPower >= 40.0 * 40.0 && rawPower > noiseFloorSq;
                    boolean speechOnset = useSilero ? neuralSpeech && aboveFloor
                        : meanSq >= dynamicThresholdSq && speechLikeBand;
                    if (!inSpeech) {
                        if (speechOnset) {
                            consecutiveSpeechFrames++;

                            if (consecutiveSpeechFrames >= SPEECH_ONSET_FRAMES) {
                                inSpeech = true;
                                decoder.begin(subNow, conversationGuard);
                                if (!highPriorityActive) {
                                    applyWorkerPriority(true);
                                    highPriorityActive = true;
                                }
                                consecutiveSpeechFrames = 0;
                                speechStartMs = subNow;
                                lastVoiceMs = subNow;
                                lastPartialProbeMs = subNow;
                                endpointDispatchedInUtterance = false;
                                hasRecognizedWordInUtterance = false;
                                partialLooksComplete = false;
                                // Flush 320ms circular pre-roll so the first syllable is preserved
                                int totalPreRoll = preRollWrapped ? PRE_ROLL_FRAMES : preRollIndex;
                                int startSlot = preRollWrapped ? preRollIndex : 0;
                                double onsetGain = gain;
                                for (int i = 0; i < totalPreRoll; i++) {
                                    int slot = (startSlot + i) % PRE_ROLL_FRAMES;
                                    int len = preRollLen[slot];
                                    if (len > 0) {
                                        gain = VoiceAudioDsp.preGain(preRoll[slot], 0, len, preRollPower[slot],
                                            noiseFloorSq, preRollBand[slot], gain == 1.0 ? onsetGain : gain);
                                        endpointDispatchedInUtterance |= decoder.accept(
                                            engines.recognizer, preRoll[slot], len, subNow, false);
                                    }
                                }
                                decoder.endPreRoll(subNow);
                                preRollIndex = 0;
                                preRollWrapped = false;
                            }
                        } else {
                            // Silence or non-speech hum/hiss: update squared ambient floor without Math.sqrt and skip Kaldi
                            consecutiveSpeechFrames = 0;
                            // At 1.6x ambient RMS, a 25 RMS floor lets the 40 RMS gate work in quiet rooms.
                            // Do not learn the first syllable as ambient during Silero's onset delay.
                            if (!useSilero || !speechLikeBand || rawPower < noiseFloorSq * 2.56) {
                                noiseFloorSq = Math.max("quiet".equals(sensitivity) ? 625.0 : 3600.0,
                                    Math.min(1440000.0, noiseFloorSq * 0.96 + rawPower * 0.04));
                            }
                            dynamicThresholdSq = Math.max(minThresholdSq, noiseFloorSq * floorMultiplierSq);
                        }
                    } else {
                        boolean voiceActive = useSilero ? neuralSpeech && aboveFloor
                            : meanSq >= (dynamicThresholdSq * 0.52) && speechLikeBand;
                        if (voiceActive) {
                            lastVoiceMs = subNow;
                            endpointDispatchedInUtterance = false;
                        }

                        short[] feedBuf;
                        if (offset == 0) {
                            feedBuf = readChunk;
                        } else {
                            System.arraycopy(readChunk, offset, activeFrame, 0, subLen);
                            feedBuf = activeFrame;
                        }

                        boolean probe = subNow - lastPartialProbeMs >= PARTIAL_PROBE_INTERVAL_MS;
                        if (probe) lastPartialProbeMs = subNow;
                        boolean endpointHit = decoder.accept(engines.recognizer, feedBuf, subLen, subNow, probe);
                        if (endpointHit) {
                            endpointDispatchedInUtterance = true;
                            speechStartMs = subNow;
                            hasRecognizedWordInUtterance = false;
                            partialLooksComplete = false;
                        } else if (probe && engines.recognizer != null && !decoder.waitingForWake) {
                            String cleanPartial = parsePartialText(engines.recognizer.getPartialResult());
                            if (!cleanPartial.isEmpty()) {
                                hasRecognizedWordInUtterance = true;
                                partialLooksComplete = doesPartialLookLikeCompleteCommand(cleanPartial, wakeLabel);
                            }
                        }

                        long silenceMs = subNow - lastVoiceMs;
                        long utteranceMs = subNow - speechStartMs;
                        long targetSilenceMs;
                        if (endpointDispatchedInUtterance) {
                            targetSilenceMs = SILENCE_END_POST_ENDPOINT_MS;
                        } else if (partialLooksComplete) {
                            targetSilenceMs = SILENCE_END_FAST_MS;
                        } else if (!wakeLabel.isEmpty() && subNow >= wakeArmedUntilMs && hasRecognizedWordInUtterance) {
                            targetSilenceMs = SILENCE_END_WAKE_ONLY_MS;
                        } else {
                            targetSilenceMs = SILENCE_END_STANDARD_MS;
                        }

                        boolean earlyUnkAbort = engines.sherpaAsrEngine == null && grammarEnabled && !hasRecognizedWordInUtterance && utteranceMs >= EARLY_UNK_ABORT_MS;
                        boolean silenceFinished = silenceMs >= targetSilenceMs;
                        boolean maxDurationHit = utteranceMs >= MAX_UTTERANCE_MS;

                        if (silenceFinished || maxDurationHit || earlyUnkAbort) {
                            decoder.finish(engines.recognizer, subNow, earlyUnkAbort);
                            if (earlyUnkAbort && !decoder.sawCommandResult) {
                                // Continuous pure-[unk] room noise (TV/music): nudge ambient floor up gently
                                noiseFloorSq = Math.min(1440000.0, noiseFloorSq * 1.12);
                                dynamicThresholdSq = Math.max(minThresholdSq, noiseFloorSq * floorMultiplierSq);
                            }
                            decoder.reset(engines.recognizer);
                            sileroVadGate.reset();
                            inSpeech = false;
                            endpointDispatchedInUtterance = false;
                            hasRecognizedWordInUtterance = false;
                            partialLooksComplete = false;
                            lastActivityMs = subNow;
                            if (highPriorityActive) {
                                applyWorkerPriority(false);
                                highPriorityActive = false;
                            }
                        }
                    }
                }
            }
        } catch (Exception | LinkageError error) {
            notifyState(false, "error", "موتور گوش دادن همیشگی متوقف شد؛ مدل فعال را بررسی کنید.");
            stopSelf();
        } finally {
            if (systemStateReceiver != null) {
                try { unregisterReceiver(systemStateReceiver); } catch (RuntimeException ignored) {}
            }
            releaseAudioEffects(noiseSuppressor, agc, aec);
            releaseAudioRecord(audioRecord);
            releaseWakeLock();
            if (sileroVadGate != null) sileroVadGate.close();
            if (decoder != null) decoder.close();
            if (engines != null) engines.close();
        }
    }

    private void releaseAudioEffects(NoiseSuppressor ns, AutomaticGainControl agc, AcousticEchoCanceler aec) {
        if (ns != null) try { ns.release(); } catch (RuntimeException ignored) {}
        if (agc != null) try { agc.release(); } catch (RuntimeException ignored) {}
        if (aec != null) try { aec.release(); } catch (RuntimeException ignored) {}
    }

    private void releaseAudioRecord(AudioRecord record) {
        if (record == null) return;
        if (liveRecorder == record) liveRecorder = null;
        closeRecorder(record);
        microphoneInUse.set(false);
    }

    static void closeRecorder(AudioRecord record) {
        if (record == null) return;
        try {
            if (record.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING) {
                record.stop();
            }
        } catch (RuntimeException ignored) {}
        try {
            record.release();
        } catch (RuntimeException ignored) {}
    }
}
`;

  let existing = null;
  try {
    existing = await readFile(servicePath, "utf8");
  } catch {
    // Generated Android project does not yet contain AlwaysOnVoiceService.java.
  }

  if (existing !== serviceSource) {
    await writeFile(servicePath, serviceSource);
    console.info("[Android] Generated AlwaysOnVoiceService foreground speech service.");
  } else {
    console.info("[Android] AlwaysOnVoiceService is already current.");
  }
}
