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
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.AudioRecordingConfiguration;
import android.media.AudioTrack;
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
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import com.getcapacitor.JSArray;
import org.json.JSONArray;
import org.json.JSONObject;
import org.vosk.LibVosk;
import org.vosk.LogLevel;
import org.vosk.Model;
import org.vosk.Recognizer;
import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Android Foreground Service (microphone type) providing offline,
 * always-on and screen-off speech recognition with far-field room pickup:
 * - Vosk-only continuous recognition with a shared reference-counted model
 * - Adaptive AudioRecord batching (32ms while active, capped at 128ms while idle)
 * - Dynamic EAS thread priority scaling (BACKGROUND when idle, AUDIO during speech)
 * - Far-field pre-gain + Silero VAD gating without rigid raw-power blocking on neural speech
 * - 384ms (12-frame) pre-roll ring buffer, fast 1-frame onset, and pause-tolerant endpointing
 * - Offline synthesized two-note wake chime + short haptic pulse with silent/DND and echo guards
 * - Optional offline speaker verification on recognized command utterances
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
    public static final String PREF_WAKE_ALIASES_JSON = "always_on_wake_aliases_json";
    public static final String PREF_WAKE_FEEDBACK_ENABLED = "always_on_wake_feedback_enabled";
    public static final String PREF_LOW_BATTERY_GUARD = "always_on_low_battery_guard";
    public static final String PREF_CONVERSATION_GUARD = "always_on_conversation_guard";
    private static final String PREF_LAST_MODEL_PATH = "always_on_last_model_path";
    private static final String PREF_PENDING_TRANSCRIPTS = "always_on_pending_transcripts";

    private static final String CHANNEL_ID = "home-control-always-on-voice";
    private static final int NOTIFICATION_ID = 4109;
    private static final int SAMPLE_RATE = 16000;
    private static final int FRAME_SAMPLES = 512; // 32ms per sub-frame at 16 kHz
    private static final int IDLE_BATCH_FRAMES = 2; // Cap blocking idle reads at 64ms to bound onset latency
    private static final long SILERO_WARM_HOLD_MS = 450L; // Keep Silero warm briefly after any acoustic wake
    private static final int PRE_ROLL_FRAMES = 12; // 384ms ring buffer so first syllable is never clipped
    private static final int SPEECH_ONSET_FRAMES = 2; // 64ms confirmation for weak triggers; strong speech starts in 1 frame (32ms)
    private static final double FAR_FIELD_MIN_RAW_RMS = 14.0;
    private static final double MIN_SPEECH_ZCR = 0.010;
    private static final double MAX_SPEECH_ZCR = 0.52;
    private static final double MIN_SPEECH_HF_RATIO = 0.020;
    private static final double MAX_SPEECH_HF_RATIO = 1.65;
    private static final long SILENCE_END_FAST_MS = 200L; // Conservative finalize after one complete partial
    private static final long SILENCE_END_STABLE_PARTIAL_MS = 160L; // Faster only after two identical complete partials
    private static final long SILENCE_END_STANDARD_MS = 620L; // Tolerates natural pauses without sluggish 1s lag
    private static final long SILENCE_END_WAKE_ONLY_MS = 720L; // Allows natural pause after wake word
    private static final long SILENCE_END_POST_ENDPOINT_MS = 120L; // Quick exit after Kaldi acoustic endpoint
    private static final long EARLY_UNK_ABORT_MS = 2800L; // Abort continuous non-command TV/music noise earlier
    private static final long EARLY_UNK_ABORT_COOLDOWN_MS = 450L; // Briefly require stronger signal after an [unk] abort
    private static final long MAX_UTTERANCE_MS = 8500L;
    private static final long COMMAND_PARTIAL_PROBE_INTERVAL_MS = 64L;
    private static final long WAKE_PARTIAL_PROBE_INTERVAL_MS = 48L;
    private static final long WAKE_ARMED_WINDOW_MS = 5500L; // Supports natural two-breath wake word + command
    private static final int CHIME_DURATION_MS = 180;
    private static final long CHIME_ECHO_TAIL_MS = 140L;
    private static final long WAKE_VIBRATION_MS = 28L;
    private static final short[] CHIME_PCM = buildChimePcm();
    private static volatile int lastAudioSource = MediaRecorder.AudioSource.MIC;
    static final String PREF_CONTINUE = "always_on_continue_closed";
    static final String PREF_USER_STOP = "always_on_user_stopped";
    private static volatile boolean taskRemoved;
    private volatile AudioRecord liveRecorder;
    private static final long AUDIO_MODE_CHECK_INTERVAL_MS = 2000L;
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
    private volatile long ignoreMicUntilMs = 0L;
    private volatile AudioTrack activeChimeTrack = null;
    private volatile Vibrator activeVibrator = null;
    private long wakeArmedUntilMs = 0L;
    private Thread workerThread;
    private PowerManager.WakeLock wakeLock;
    private final AtomicBoolean recordingSilenced = new AtomicBoolean(false);
    private final AtomicBoolean audioModeEvent = new AtomicBoolean(false);
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private volatile AudioManager.AudioRecordingCallback recordingCallback = null;
    private volatile int captureSessionId = 0;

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
        if (intent == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // API 31+: a system restart cannot start a microphone foreground service from the background.
            notifyState(false, "paused", "background_restart_blocked");
            stopSelf();
            return START_NOT_STICKY;
        }
        SharedPreferences settings = getSharedPreferences(SPEECH_MODEL_PREFS, Context.MODE_PRIVATE);
        settings.edit().remove(PREF_PENDING_TRANSCRIPTS).apply();
        boolean keepAlive = settings.getBoolean(PREF_CONTINUE, false) && !settings.getBoolean(PREF_USER_STOP, false);
        int restartMode = keepAlive ? START_STICKY : START_NOT_STICKY;
        String action = intent == null ? (keepAlive ? ACTION_START : ACTION_STOP) : intent.getAction();
        if (ACTION_STOP.equals(action)) {
            if (intent != null && intent.getBooleanExtra("userStop", false)) {
                settings.edit().putBoolean(PREF_USER_STOP, true).apply();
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
        if (!prefs.getBoolean(PREF_CONTINUE, false) || !AudioRecordOwner.hasRecordAudioPermission(this)) {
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
        releaseWakeFeedbackResources();
        SpeakerVerification.release();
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
        unregisterRecordingCallback();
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

    /**
     * Watches the recording configuration for interruptions without taking audio focus, so standby listening never
     * ducks the user's media. A silenced same-session client or a mode change pauses capture in the worker loop.
     */
    private void registerRecordingCallback(AudioManager manager) {
        if (manager == null || recordingCallback != null || Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return;
        recordingCallback = new AudioManager.AudioRecordingCallback() {
            @Override
            public void onRecordingConfigChanged(List<AudioRecordingConfiguration> configs) {
                recordingSilenced.set(isSilencedInCaptureSession(configs));
                // Mode is read by getMode() in isPhoneCallActive on the next tick, so a call start or end is seen at once.
                audioModeEvent.set(true);
            }
        };
        try {
            manager.registerAudioRecordingCallback(recordingCallback, mainHandler);
        } catch (RuntimeException ignored) {
            recordingCallback = null;
        }
    }

    /** API 29+ only, and only for this service's own capture session. Other apps' recordings are ignored. */
    private boolean isSilencedInCaptureSession(List<AudioRecordingConfiguration> configs) {
        int sessionId = captureSessionId;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && configs != null && sessionId != 0) {
            for (AudioRecordingConfiguration config : configs) {
                if (config.getClientAudioSessionId() == sessionId) return config.isClientSilenced();
            }
        }
        return false;
    }

    private void unregisterRecordingCallback() {
        try {
            AudioManager manager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (manager != null && recordingCallback != null) {
                manager.unregisterAudioRecordingCallback(recordingCallback);
            }
        } catch (RuntimeException ignored) {
        } finally {
            recordingCallback = null;
            recordingSilenced.set(false);
        }
    }

    private void triggerWakeFeedback() {
        if (stopRequested.get()) return;
        SharedPreferences prefs = getSharedPreferences(SPEECH_MODEL_PREFS, Context.MODE_PRIVATE);
        if (!prefs.getBoolean(PREF_WAKE_FEEDBACK_ENABLED, true)) return;

        AudioManager audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (audioManager == null || isPhoneCallActive(audioManager)) return;

        int ringerMode = audioManager.getRingerMode();
        if (ringerMode == AudioManager.RINGER_MODE_SILENT) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && nm.getCurrentInterruptionFilter() != NotificationManager.INTERRUPTION_FILTER_ALL) {
                return;
            }
        }

        triggerWakeVibration();
        if (ringerMode == AudioManager.RINGER_MODE_NORMAL) {
            playOfflineWakeChime();
        }
    }

    private void triggerWakeVibration() {
        try {
            Vibrator vibrator = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) vibrator = vm.getDefaultVibrator();
            } else {
                vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vibrator == null || !vibrator.hasVibrator()) return;
            activeVibrator = vibrator;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createOneShot(WAKE_VIBRATION_MS, 90));
            } else {
                vibrator.vibrate(WAKE_VIBRATION_MS);
            }
        } catch (RuntimeException ignored) {}
    }

    private static short[] buildChimePcm() {
        int totalSamples = (SAMPLE_RATE * CHIME_DURATION_MS) / 1000;
        int firstNoteSamples = (SAMPLE_RATE * 75) / 1000;
        short[] pcm = new short[totalSamples];

        for (int i = 0; i < totalSamples; i++) {
            boolean secondNote = i >= firstNoteSamples;
            int localIdx = secondNote ? (i - firstNoteSamples) : i;
            int noteLen = secondNote ? (totalSamples - firstNoteSamples) : firstNoteSamples;
            double freq = secondNote ? 880.0 : 659.25;
            double phase = (2.0 * Math.PI * freq * localIdx) / SAMPLE_RATE;
            double env = Math.sin(Math.PI * Math.min(1.0, (double) localIdx / noteLen));
            double wave = (Math.sin(phase) + 0.18 * Math.sin(2.0 * phase)) * env * 0.22;
            pcm[i] = (short) Math.max(Short.MIN_VALUE, Math.min(Short.MAX_VALUE, wave * 32767.0));
        }
        return pcm;
    }

    private void playOfflineWakeChime() {
        releaseChimeTrack();
        short[] pcm = CHIME_PCM;

        try {
            AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
            AudioFormat format = new AudioFormat.Builder()
                .setSampleRate(SAMPLE_RATE)
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                .build();
            AudioTrack track = new AudioTrack(
                attrs,
                format,
                pcm.length * 2,
                AudioTrack.MODE_STATIC,
                AudioManager.AUDIO_SESSION_ID_GENERATE
            );
            if (track.getState() != AudioTrack.STATE_INITIALIZED) {
                track.release();
                return;
            }
            track.write(pcm, 0, pcm.length);
            activeChimeTrack = track;
            ignoreMicUntilMs = SystemClock.elapsedRealtime() + CHIME_DURATION_MS + CHIME_ECHO_TAIL_MS;
            track.play();
        } catch (RuntimeException ignored) {
            releaseChimeTrack();
        }
    }

    private void releaseChimeTrack() {
        AudioTrack track = activeChimeTrack;
        activeChimeTrack = null;
        if (track != null) {
            try {
                if (track.getPlayState() == AudioTrack.PLAYSTATE_PLAYING) {
                    track.stop();
                }
            } catch (RuntimeException ignored) {}
            try {
                track.release();
            } catch (RuntimeException ignored) {}
        }
    }

    private void releaseWakeFeedbackResources() {
        ignoreMicUntilMs = 0L;
        releaseChimeTrack();
        Vibrator vibrator = activeVibrator;
        activeVibrator = null;
        if (vibrator != null) {
            try { vibrator.cancel(); } catch (RuntimeException ignored) {}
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
        List<String> out = new ArrayList<String>();
        Set<String> seen = new HashSet<String>();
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

    private static final class ScoredCandidates {
        final List<String> texts;
        final double[] scores; // null unless every candidate has a finite Vosk log-likelihood score

        ScoredCandidates(List<String> texts, double[] scores) {
            this.texts = texts;
            this.scores = scores;
        }
    }

    private ScoredCandidates parseScoredCandidates(String payload) {
        List<String> out = new ArrayList<String>();
        List<Double> scoreList = new ArrayList<Double>();
        Set<String> seen = new HashSet<String>();
        boolean allFinite = true;
        try {
            JSONObject obj = new JSONObject(payload == null ? "{}" : payload);
            JSONArray alts = obj.optJSONArray("alternatives");
            if (alts != null) {
                for (int i = 0; i < alts.length(); i++) {
                    JSONObject item = alts.optJSONObject(i);
                    String text = item == null ? "" : cleanVoskText(item.optString("text", ""));
                    if (!text.isEmpty() && seen.add(text)) {
                        out.add(text);
                        if (item.has("confidence") && !item.isNull("confidence")) {
                            double score = item.optDouble("confidence", Double.NaN);
                            if (Double.isFinite(score)) {
                                scoreList.add(score);
                            } else {
                                allFinite = false;
                            }
                        } else {
                            allFinite = false;
                        }
                    }
                }
            }
            String text = cleanVoskText(obj.optString("text", ""));
            if (!text.isEmpty() && seen.add(text)) {
                out.add(text);
                allFinite = false;
            }
        } catch (Exception ignored) {}
        double[] scores = null;
        if (!out.isEmpty() && allFinite && scoreList.size() == out.size()) {
            scores = new double[scoreList.size()];
            for (int i = 0; i < scoreList.size(); i++) {
                scores[i] = scoreList.get(i);
            }
        }
        return new ScoredCandidates(out, scores);
    }

    private static double[] toDoubleArrayOrNull(List<Double> list, int expectedSize, boolean enabled) {
        if (!enabled || list.size() != expectedSize || expectedSize == 0) return null;
        double[] out = new double[expectedSize];
        for (int i = 0; i < expectedSize; i++) {
            out[i] = list.get(i);
        }
        return out;
    }

    private boolean isAuthorizedSpeakerForUtterance(
        short[] verifyBuf,
        int verifyLen,
        double meanPower,
        double noiseFloorSq,
        AudioManager audioManager
    ) {
        if (verifyBuf == null || verifyLen <= 0) return true;
        SpeakerVerification.VerificationDecision decision = SpeakerVerification.verifyUtterance(
            this,
            verifyBuf,
            verifyLen,
            meanPower,
            noiseFloorSq,
            speakerPlaying(audioManager)
        );
        return decision.getVerified();
    }

    private boolean handleRecognizedCandidates(
        List<String> rawCandidates,
        double[] rawScores,
        String wakeLabel,
        boolean strictConversationGuard,
        boolean armedAtOnset,
        long nowMs,
        short[] verifyBuf,
        int verifyLen,
        double meanPower,
        double noiseFloorSq,
        AudioManager audioManager
    ) {
        if (rawCandidates == null || rawCandidates.isEmpty()) return false;
        boolean hasScores = rawScores != null && rawScores.length == rawCandidates.size();

        if (wakeLabel == null || wakeLabel.isEmpty()) {
            List<String> nonHuman = new ArrayList<String>(rawCandidates.size());
            List<Double> nonHumanScoreList = new ArrayList<Double>(rawCandidates.size());
            for (int i = 0; i < rawCandidates.size(); i++) {
                String cand = rawCandidates.get(i);
                if (!shouldDropInNativeGuard(cand, strictConversationGuard)) {
                    nonHuman.add(cand);
                    if (hasScores) nonHumanScoreList.add(rawScores[i]);
                }
            }
            if (nonHuman.isEmpty()) return false;
            if (!isAuthorizedSpeakerForUtterance(verifyBuf, verifyLen, meanPower, noiseFloorSq, audioManager)) {
                return false;
            }
            dispatchCandidates(
                nonHuman,
                wakeLabel,
                false,
                nonHuman,
                toDoubleArrayOrNull(nonHumanScoreList, nonHuman.size(), hasScores)
            );
            return false;
        }

        boolean armed = armedAtOnset || nowMs < wakeArmedUntilMs;
        wakeArmedUntilMs = 0L;
        boolean wakeOnlyDetected = false;
        List<String> webCandidates = new ArrayList<String>(rawCandidates.size());
        List<String> nativeCandidates = new ArrayList<String>(rawCandidates.size());
        List<Double> nativeScoreList = new ArrayList<Double>(rawCandidates.size());
        for (int i = 0; i < rawCandidates.size(); i++) {
            String cand = rawCandidates.get(i);
            String remainder = VoiceAudioDsp.extractAfterWakeWord(cand, wakeLabel);
            if (remainder == null) {
                if (!armed) continue;
                if (!shouldDropInNativeGuard(cand, strictConversationGuard)) {
                    webCandidates.add(wakeLabel + " " + cand);
                    nativeCandidates.add(cand);
                    if (hasScores) nativeScoreList.add(rawScores[i]);
                }
            } else if (remainder.isEmpty()) {
                wakeOnlyDetected = true;
            } else if (!shouldDropInNativeGuard(remainder, strictConversationGuard)) {
                webCandidates.add(cand);
                nativeCandidates.add(remainder);
                if (hasScores) nativeScoreList.add(rawScores[i]);
            }
        }
        if (!nativeCandidates.isEmpty()) {
            if (!isAuthorizedSpeakerForUtterance(verifyBuf, verifyLen, meanPower, noiseFloorSq, audioManager)) {
                return false;
            }
            dispatchCandidates(
                webCandidates,
                wakeLabel,
                true,
                nativeCandidates,
                toDoubleArrayOrNull(nativeScoreList, nativeCandidates.size(), hasScores)
            );
            return false;
        } else if (wakeOnlyDetected) {
            // Keep the follow-up window alive when the wake phrase is recognized
            // as a standalone utterance, even if it had already been armed.
            wakeArmedUntilMs = SystemClock.elapsedRealtime() + WAKE_ARMED_WINDOW_MS;
            return true;
        }
        return false;
    }

    private void dispatchCandidates(
        List<String> candidates,
        String wakeLabel,
        boolean wakeAlreadyVerified,
        List<String> nativeCandidates,
        double[] nativeScores
    ) {
        if (candidates == null || candidates.isEmpty()) return;
        long now = System.currentTimeMillis();
        long queuedAtRealtimeMs = SystemClock.elapsedRealtime();
        EventListener target = eventListener;
        mainHandler.post(() -> {
            VoiceAudioDsp.recordAlwaysOnDispatchQueueMs(
                Math.max(0L, SystemClock.elapsedRealtime() - queuedAtRealtimeMs)
            );
            if (stopRequested.get() || System.currentTimeMillis() - now > 2000L) return;
            if (!taskRemoved && target != null && target == eventListener) {
                target.onTranscript(candidates.get(0), candidates, now);
                return;
            }
            SharedPreferences prefs = getSharedPreferences(SPEECH_MODEL_PREFS, Context.MODE_PRIVATE);
            if ((taskRemoved || eventListener == null) && prefs.getBoolean(PREF_CONTINUE, false)) {
                if (!safeTrim(prefs.getString(PREF_WAKE_LABEL, "هی خانه")).equals(wakeLabel)) return;
                ClosedVoiceDispatch.dispatchScored(
                    getApplicationContext(), nativeCandidates, nativeScores, wakeLabel, wakeAlreadyVerified);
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
        Recognizer recognizer = useGrammar ? new Recognizer(model, (float) SAMPLE_RATE, grammarJson)
            : new Recognizer(model, (float) SAMPLE_RATE);
        recognizer.setWords(false);
        recognizer.setPartialWords(false);
        recognizer.setMaxAlternatives(3);
        activeRecognizerSignature = computeRecognizerSignature(prefs);
        return recognizer;
    }

    private final class WorkerEngines implements AutoCloseable {
        private final SharedPreferences prefs;
        private String voskPath = "";
        private Model model;
        private Recognizer recognizer;

        WorkerEngines(SharedPreferences prefs) {
            this.prefs = prefs;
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

        void reload() throws IOException {
            String nextPath = selectedVoskPath();
            if (!nextPath.equals(voskPath)) {
                closeRecognizer();
                releaseSharedModel(model);
                model = null;
                voskPath = nextPath;
            }
            useVosk();
        }

        void useVosk() throws IOException {
            if (voskPath.isEmpty()) throw new IOException("No active local Vosk speech model");
            if (model == null) model = acquireSharedModel(voskPath);
            if (recognizer != null && computeRecognizerSignature(prefs).equals(activeRecognizerSignature)) {
                recognizer.reset();
                return;
            }
            closeRecognizer();
            recognizer = createRecognizer(model, prefs);
        }

        @Override public void close() {
            closeRecognizer();
            releaseSharedModel(model);
            model = null;
        }
    }

    private final class UtteranceDecoder implements AutoCloseable {
        private final WorkerEngines engines;
        private final AudioManager audioManager;
        private final short[] verifyBuf;
        private int verifyLen;
        private double verifyPowerSum;
        private int verifyFrameCount;
        private double latestNoiseFloorSq = 1024.0;
        private final String wakeLabel;
        private final Recognizer wakeRecognizer;
        private final VoiceAudioDsp.PcmRingBuffer ringBuffer;
        private final short[] replayFrame = new short[FRAME_SAMPLES];
        private boolean waitingForWake;
        private boolean armedAtOnset;
        private boolean sawCommandResult;
        private boolean finalWakeOnly;
        private boolean wakeFeedbackPlayedInCycle;
        private boolean guard;
        private String lastWakeOnlyPartial = "";
        private int stableWakeOnlyPartialHits;
        private long recognitionStartedAtRealtimeMs;
        private long wakeDetectedAtRealtimeMs;

        UtteranceDecoder(WorkerEngines engines, String label, AudioManager audioManager) throws IOException {
            this.engines = engines;
            this.audioManager = audioManager;
            wakeLabel = label;
            int maxSamples = (int) (MAX_UTTERANCE_MS * SAMPLE_RATE / 1000L) + PRE_ROLL_FRAMES * FRAME_SAMPLES;
            verifyBuf = new short[maxSamples];
            ringBuffer = label.isEmpty() ? null : new VoiceAudioDsp.PcmRingBuffer(3 * SAMPLE_RATE);
            Recognizer wake = null;
            if (!label.isEmpty() && engines.model != null) {
                try {
                    String wakeAliasesJson = safeTrim(engines.prefs.getString(PREF_WAKE_ALIASES_JSON, ""));
                    wake = new Recognizer(
                        engines.model,
                        (float) SAMPLE_RATE,
                        VoiceAudioDsp.buildWakeGrammarJson(label, wakeAliasesJson)
                    );
                    wake.setWords(false);
                    wake.setPartialWords(false);
                    wake.setMaxAlternatives(2);
                } catch (IOException | RuntimeException | LinkageError error) {
                    throw error;
                }
            }
            wakeRecognizer = wake;
        }

        private void recordWakeDetectedOnce() {
            if (wakeDetectedAtRealtimeMs == 0L) {
                wakeDetectedAtRealtimeMs = SystemClock.elapsedRealtime();
                VoiceAudioDsp.recordWakeTriggered();
            }
        }

        void begin(long nowMs, boolean conversationGuard, double noiseFloorSq) {
            // nowMs is the estimated elapsed-realtime timestamp of the VAD onset frame.
            recognitionStartedAtRealtimeMs = nowMs;
            wakeDetectedAtRealtimeMs = 0L;
            guard = conversationGuard;
            latestNoiseFloorSq = noiseFloorSq;
            armedAtOnset = nowMs < wakeArmedUntilMs;
            waitingForWake = wakeRecognizer != null && !armedAtOnset;
            sawCommandResult = false;
            finalWakeOnly = false;
            wakeFeedbackPlayedInCycle = false;
            lastWakeOnlyPartial = "";
            stableWakeOnlyPartialHits = 0;
            verifyLen = 0;
            verifyPowerSum = 0.0;
            verifyFrameCount = 0;
        }

        void recordVerificationAudio(short[] samples, int length, double rawPower, double noiseFloorSq) {
            latestNoiseFloorSq = noiseFloorSq;
            int count = Math.min(length, verifyBuf.length - verifyLen);
            if (count > 0) {
                System.arraycopy(samples, 0, verifyBuf, verifyLen, count);
                verifyLen += count;
            }
            verifyPowerSum += rawPower;
            verifyFrameCount++;
        }

        private double averageVerifyPower() {
            return verifyFrameCount > 0 ? (verifyPowerSum / verifyFrameCount) : 0.0;
        }

        private void notifyWakeFeedbackOnce() {
            if (!wakeFeedbackPlayedInCycle) {
                wakeFeedbackPlayedInCycle = true;
                if (!wakeLabel.isEmpty()) ClosedVoiceDispatch.prewarm(AlwaysOnVoiceService.this);
                triggerWakeFeedback();
            }
        }

        private void commandResult(String json, long nowMs) {
            ScoredCandidates parsed = parseScoredCandidates(json);
            if (parsed.texts.isEmpty() || interrupted()) return;
            if (recognitionStartedAtRealtimeMs > 0L) {
                VoiceAudioDsp.recordAlwaysOnRecognitionLatencyMs(
                    Math.max(0L, SystemClock.elapsedRealtime() - recognitionStartedAtRealtimeMs)
                );
                recognitionStartedAtRealtimeMs = 0L;
            }
            if (wakeDetectedAtRealtimeMs > 0L) {
                VoiceAudioDsp.recordWakeToCommandMs(
                    Math.max(0L, SystemClock.elapsedRealtime() - wakeDetectedAtRealtimeMs)
                );
                wakeDetectedAtRealtimeMs = 0L;
            }
            sawCommandResult = true;
            if (handleRecognizedCandidates(
                parsed.texts,
                parsed.scores,
                wakeLabel,
                guard,
                armedAtOnset,
                nowMs,
                verifyBuf,
                verifyLen,
                averageVerifyPower(),
                latestNoiseFloorSq,
                audioManager
            )) {
                recordWakeDetectedOnce();
                notifyWakeFeedbackOnce();
            }
            armedAtOnset = false;
        }

        private boolean feedCommand(Recognizer full, short[] samples, int length, long nowMs) {
            if (!full.acceptWaveForm(samples, length)) return false;
            commandResult(full.getResult(), nowMs);
            return true;
        }

        private boolean wakeDetected(String result) {
            for (String text : parseCandidates(result)) {
                int match = VoiceAudioDsp.evaluateWakeWordMatch(text, wakeLabel);
                if (match != 0) {
                    recordWakeDetectedOnce();
                    finalWakeOnly = match == 1;
                    if (finalWakeOnly) {
                        notifyWakeFeedbackOnce();
                    }
                    return true;
                }
            }
            return false;
        }

        private boolean replay(Recognizer full, long nowMs) {
            waitingForWake = false;
            boolean endpoint = false;
            int count;
            while (!stopRequested.get() && !configReloadRequested.get() && (count = ringBuffer.drainInto(replayFrame)) > 0) {
                endpoint |= feedCommand(full, replayFrame, count, nowMs);
            }
            return endpoint;
        }

        boolean accept(Recognizer full, short[] samples, int length, long nowMs, boolean probe) {
            if (!waitingForWake) return feedCommand(full, samples, length, nowMs);
            ringBuffer.append(samples, length);
            boolean endpoint = wakeRecognizer.acceptWaveForm(samples, length);
            String partialText = (!endpoint && probe)
                ? parsePartialText(wakeRecognizer.getPartialResult())
                : "";
            int partialMatch = partialText.isEmpty()
                ? 0
                : VoiceAudioDsp.evaluateWakeWordMatch(partialText, wakeLabel);
            if (partialMatch >= 1 && !wakeLabel.isEmpty()) {
                ClosedVoiceDispatch.prewarm(AlwaysOnVoiceService.this);
            }
            if (probe) {
                if (partialMatch == 1) {
                    String normalizedWakePartial = VoiceAudioDsp.normalizePersianFast(partialText);
                    if (normalizedWakePartial.equals(lastWakeOnlyPartial)) {
                        stableWakeOnlyPartialHits++;
                    } else {
                        lastWakeOnlyPartial = normalizedWakePartial;
                        stableWakeOnlyPartialHits = 1;
                    }
                } else {
                    lastWakeOnlyPartial = "";
                    stableWakeOnlyPartialHits = 0;
                }
            }
            boolean stableWakeOnly = partialMatch == 1 && stableWakeOnlyPartialHits >= 2;
            if (stableWakeOnly) {
                recordWakeDetectedOnce();
                wakeArmedUntilMs = SystemClock.elapsedRealtime() + WAKE_ARMED_WINDOW_MS;
                notifyWakeFeedbackOnce();
            }
            boolean wake = endpoint
                ? wakeDetected(wakeRecognizer.getResult())
                : partialMatch == 2 || stableWakeOnly;
            if (wake) {
                recordWakeDetectedOnce();
                return replay(full, nowMs);
            }
            return false;
        }

        private boolean interrupted() {
            return stopRequested.get() || configReloadRequested.get() || pausedForPushToTalk.get();
        }

        void finish(Recognizer full, long nowMs, boolean earlyAbort) throws IOException {
            if (waitingForWake) {
                if (!wakeDetected(wakeRecognizer.getFinalResult())) return;
                if (finalWakeOnly) {
                    if (!stopRequested.get() && !configReloadRequested.get()) {
                        wakeArmedUntilMs = SystemClock.elapsedRealtime() + WAKE_ARMED_WINDOW_MS;
                        notifyWakeFeedbackOnce();
                    }
                    return;
                }
                replay(full, nowMs);
            } else if (earlyAbort && (wakeRecognizer == null || armedAtOnset)) {
                return;
            }
            commandResult(full.getFinalResult(), nowMs);
            if (finalWakeOnly && !sawCommandResult && !stopRequested.get() && !configReloadRequested.get()) {
                wakeArmedUntilMs = SystemClock.elapsedRealtime() + WAKE_ARMED_WINDOW_MS;
                notifyWakeFeedbackOnce();
            }
        }

        private void clearUtterance() {
            if (verifyLen > 0) java.util.Arrays.fill(verifyBuf, 0, verifyLen, (short) 0);
            verifyLen = 0;
            verifyPowerSum = 0.0;
            verifyFrameCount = 0;
        }

        void reset(Recognizer full) {
            clearUtterance();
            if (!waitingForWake && full != null) full.reset();
            if (wakeRecognizer != null) wakeRecognizer.reset();
            if (ringBuffer != null) ringBuffer.clear();
            java.util.Arrays.fill(replayFrame, (short) 0);
            wakeFeedbackPlayedInCycle = false;
            wakeDetectedAtRealtimeMs = 0L;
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
        AudioRecord record = AudioRecordOwner.createRecord(bufferBytes, manager, stopRequested);
        if (record != null) lastAudioSource = AudioRecordOwner.lastAudioSource;
        return record;
    }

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
        AudioRecordOwner owner = null;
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
                        acquireOrRenewWakeLock(true);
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
            int recordBufferBytes = Math.max(minBuf * 4, FRAME_SAMPLES * IDLE_BATCH_FRAMES * 2 * 4);

            short[] readChunk = new short[FRAME_SAMPLES * IDLE_BATCH_FRAMES];
            short[] activeFrame = new short[FRAME_SAMPLES];
            short[] vadFrame = new short[FRAME_SAMPLES];
            short[][] preRoll = new short[PRE_ROLL_FRAMES][FRAME_SAMPLES];
            int[] preRollLen = new int[PRE_ROLL_FRAMES];
            double[] preRollPower = new double[PRE_ROLL_FRAMES];
            boolean[] preRollBand = new boolean[PRE_ROLL_FRAMES];
            boolean[] preRollDcDone = new boolean[PRE_ROLL_FRAMES];
            float[] dcBlockState = new float[2];
            double[] metrics = new double[3];
            double[] batchStats = new double[2];
            int preRollIndex = 0;
            boolean preRollWrapped = false;

            boolean inSpeech = false;
            boolean highPriorityActive = false;
            boolean hardwareAgcActive = false;
            boolean endpointDispatchedInUtterance = false;
            boolean hasRecognizedWordInUtterance = false;
            boolean partialLooksComplete = false;
            boolean sileroNeedsReset = false;
            String lastStablePartial = "";
            int stablePartialHits = 0;
            int consecutiveSpeechFrames = 0;
            long speechStartMs = 0L;
            long voicedMsInUtterance = 0L;
            long lastVoiceMs = 0L;
            long sileroWarmUntilMs = 0L;
            long abortCooldownUntilMs = 0L;
            long lastActivityMs = SystemClock.elapsedRealtime();
            long lastPartialProbeMs = 0L;
            long lastAudioModeCheckMs = 0L;
            boolean cachedPhoneCallActive = false;
            boolean lastAecEnabled = false;
            boolean batteryPaused = false;
            double noiseFloorSq = 32.0 * 32.0;
            double gain = 1.0;

            String sensitivity = prefs.getString(PREF_SENSITIVITY, "balanced");
            boolean lowBatteryGuard = prefs.getBoolean(PREF_LOW_BATTERY_GUARD, true);
            boolean grammarEnabled = prefs.getBoolean(PREF_GRAMMAR_ENABLED, true);
            boolean conversationGuard = prefs.getBoolean(PREF_CONVERSATION_GUARD, true);
            String wakeLabel = safeTrim(prefs.getString(PREF_WAKE_LABEL, "هی خانه"));
            String wakeAliasesJson = safeTrim(prefs.getString(PREF_WAKE_ALIASES_JSON, ""));
            String activeSensitivity = sensitivity;
            String activeWakeLabel = wakeLabel;
            String activeEngineSignature = "vosk:" + prefs.getString("active_model_id", "")
                + "|" + computeRecognizerSignature(prefs)
                + "|aliases:" + wakeAliasesJson;

            sileroVadGate = new SileroVadGate(this, sensitivity);
            VoiceAudioDsp.setSileroActive(sileroVadGate.isAvailable());
            engines.reload();
            decoder = new UtteranceDecoder(engines, wakeLabel, audioManager);
            notifyState(true, "listening", null);
            double minThreshold = "quiet".equals(sensitivity) ? 55.0 : ("noisy".equals(sensitivity) ? 240.0 : 120.0);
            double floorMultiplier = "quiet".equals(sensitivity) ? 1.45 : ("noisy".equals(sensitivity) ? 2.4 : 1.75);
            double minThresholdSq = minThreshold * minThreshold;
            double floorMultiplierSq = floorMultiplier * floorMultiplier;
            double dynamicThresholdSq = Math.max(minThresholdSq, noiseFloorSq * floorMultiplierSq);

            if (!cachedScreenOff) {
                releaseWakeLock();
            }

            while (!stopRequested.get() && !Thread.currentThread().isInterrupted()) {
                if (configReloadRequested.compareAndSet(true, false)) {
                    sensitivity = prefs.getString(PREF_SENSITIVITY, "balanced");
                    lowBatteryGuard = prefs.getBoolean(PREF_LOW_BATTERY_GUARD, true);
                    grammarEnabled = prefs.getBoolean(PREF_GRAMMAR_ENABLED, true);
                    conversationGuard = prefs.getBoolean(PREF_CONVERSATION_GUARD, true);
                    wakeLabel = safeTrim(prefs.getString(PREF_WAKE_LABEL, "هی خانه"));
                    wakeAliasesJson = safeTrim(prefs.getString(PREF_WAKE_ALIASES_JSON, ""));
                    minThreshold = "quiet".equals(sensitivity) ? 55.0 : ("noisy".equals(sensitivity) ? 240.0 : 120.0);
                    floorMultiplier = "quiet".equals(sensitivity) ? 1.45 : ("noisy".equals(sensitivity) ? 2.4 : 1.75);
                    minThresholdSq = minThreshold * minThreshold;
                    floorMultiplierSq = floorMultiplier * floorMultiplier;
                    dynamicThresholdSq = Math.max(minThresholdSq, noiseFloorSq * floorMultiplierSq);

                    if (!sensitivity.equals(activeSensitivity)) {
                        activeSensitivity = sensitivity;
                        sileroVadGate.close();
                        sileroVadGate = new SileroVadGate(this, sensitivity);
                        VoiceAudioDsp.setSileroActive(sileroVadGate.isAvailable());
                        sileroNeedsReset = false;
                    }

                    String nextEngineSignature = "vosk:" + prefs.getString("active_model_id", "")
                        + "|" + computeRecognizerSignature(prefs)
                        + "|aliases:" + wakeAliasesJson;
                    boolean engineOrWakeChanged = !nextEngineSignature.equals(activeEngineSignature)
                        || !wakeLabel.equals(activeWakeLabel);

                    if (engineOrWakeChanged) {
                        activeEngineSignature = nextEngineSignature;
                        activeWakeLabel = wakeLabel;
                        wakeArmedUntilMs = 0L;

                        decoder.close();
                        decoder = null;
                        engines.reload();
                        decoder = new UtteranceDecoder(engines, wakeLabel, audioManager);
                        inSpeech = false;
                        consecutiveSpeechFrames = preRollIndex = 0;
                        preRollWrapped = false;
                        gain = 1.0;
                        if (highPriorityActive) {
                            applyWorkerPriority(false);
                            highPriorityActive = false;
                        }
                    }
                }

                long loopNow = SystemClock.elapsedRealtime();
                batteryPaused = isBatteryPauseRequired(lowBatteryGuard, batteryPaused);

                if (!inSpeech && (audioModeEvent.getAndSet(false) || (loopNow - lastAudioModeCheckMs) >= AUDIO_MODE_CHECK_INTERVAL_MS)) {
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
                        if (cachedScreenOff) {
                            acquireOrRenewWakeLock(false);
                        } else {
                            releaseWakeLock();
                        }
                    }
                }

                boolean silencedByClient = recordingSilenced.get();
                boolean pausedForAudio = pausedForPushToTalk.get() || cachedPhoneCallActive || silencedByClient;
                if (pausedForAudio || batteryPaused) {
                    String pauseStatus = batteryPaused ? "battery_paused" : "paused";
                    if (audioRecord != null || !pauseStatus.equals(currentStatus)) {
                        decoder.reset(engines.recognizer);
                        sileroVadGate.reset();
                        sileroNeedsReset = false;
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
                        hardwareAgcActive = false;
                        lastAecEnabled = false;
                        releaseAudioRecord(audioRecord);
                        audioRecord = null;
                        releaseWakeLock();
                        notifyState(true, pauseStatus, silencedByClient ? "audio_silenced" : null);
                        updateForegroundNotificationIfChanged();
                    }
                    try {
                        Thread.sleep(batteryPaused ? 3000L : 220L);
                    } catch (InterruptedException interrupted) {
                        break;
                    }
                    continue;
                }

                if (audioRecord == null) {
                    if (cachedScreenOff) {
                        acquireOrRenewWakeLock(true);
                    }
                    microphoneInUse.set(true);
                    if (pausedForPushToTalk.get()) {
                        microphoneInUse.set(false);
                        continue;
                    }
                    owner = AudioRecordOwner.open(this, audioManager, recordBufferBytes, stopRequested);
                    audioRecord = owner == null ? null : owner.recorder();
                    if (audioRecord == null) {
                        microphoneInUse.set(false);
                        try {
                            Thread.sleep(600L);
                        } catch (InterruptedException interrupted) {
                            break;
                        }
                        continue;
                    }
                    if (owner.outputSampleRateHz() != AudioRecordOwner.SAMPLE_RATE) {
                        // Vosk and VAD must never see audio at the wrong rate: stop and report instead.
                        releaseAudioRecord(audioRecord);
                        owner = null;
                        audioRecord = null;
                        stopAlwaysOnInternal("error", "sample_rate_mismatch");
                        break;
                    }
                    liveRecorder = audioRecord;
                    int sessionId = owner.audioSessionId();
                    captureSessionId = sessionId;
                    registerRecordingCallback(audioManager);
                    hardwareAgcActive = false;
                    boolean cleanFarFieldSource = lastAudioSource == MediaRecorder.AudioSource.UNPROCESSED
                        || lastAudioSource == MediaRecorder.AudioSource.VOICE_RECOGNITION;
                    // On UNPROCESSED/VOICE_RECOGNITION sources skip hardware AGC (and NS unless noisy)
                    // so far-field speech is boosted cleanly by software preGain up to 10x without double-AGC clipping.
                    try {
                        if ((!cleanFarFieldSource || "noisy".equals(sensitivity)) && NoiseSuppressor.isAvailable()) {
                            noiseSuppressor = NoiseSuppressor.create(sessionId);
                            if (noiseSuppressor != null) noiseSuppressor.setEnabled(true);
                        }
                    } catch (RuntimeException ignored) {}
                    try {
                        if (!cleanFarFieldSource && AutomaticGainControl.isAvailable()) {
                            agc = AutomaticGainControl.create(sessionId);
                            if (agc != null) {
                                agc.setEnabled(true);
                                hardwareAgcActive = agc.getEnabled();
                            }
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
                        hardwareAgcActive = false;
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
                    desiredReadSamples = FRAME_SAMPLES;
                } else {
                    // Keep a bounded wake-up interval even with the screen off. The batch
                    // acoustic gate still skips costly Silero work on sustained silence.
                    desiredReadSamples = FRAME_SAMPLES * IDLE_BATCH_FRAMES;
                }

                int totalRead = owner.readPcm16(readChunk, desiredReadSamples);
                if (totalRead < 0) {
                    releaseAudioEffects(noiseSuppressor, agc, aec);
                    noiseSuppressor = null;
                    agc = null;
                    aec = null;
                    hardwareAgcActive = false;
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

                // Stage 1 Ultra-Low-Power Batch Acoustic Pre-Gate:
                // When completely idle and the entire DMA batch is pure room silence, skip DC-block,
                // preGain, per-frame metrics, and Silero ONNX inference completely (~80%+ idle CPU savings).
                if (!inSpeech && consecutiveSpeechFrames == 0 && readDoneMs >= wakeArmedUntilMs
                        && readDoneMs >= sileroWarmUntilMs && readDoneMs >= ignoreMicUntilMs) {
                    VoiceAudioDsp.computeBatchAcousticStats(readChunk, 0, totalRead, batchStats);
                    double batchMeanSq = batchStats[0];
                    double batchPeakAc = batchStats[1];
                    boolean sileroReady = sileroVadGate.isAvailable();
                    double batchQuietPowerSq = sileroReady
                        ? ("quiet".equals(sensitivity)
                            ? Math.max(72.0, noiseFloorSq * 1.12)
                            : ("noisy".equals(sensitivity)
                                ? Math.max(320.0, noiseFloorSq * 1.45)
                                : Math.max(140.0, noiseFloorSq * 1.22)))
                        : ("quiet".equals(sensitivity)
                            ? Math.max(110.0, noiseFloorSq * 1.35)
                            : ("noisy".equals(sensitivity)
                                ? Math.max(480.0, noiseFloorSq * 1.75)
                                : Math.max(225.0, noiseFloorSq * 1.50)));
                    double batchQuietPeak = Math.sqrt(batchQuietPowerSq) * (sileroReady ? 2.8 : 3.8);
                    if (batchMeanSq < batchQuietPowerSq && batchPeakAc < batchQuietPeak) {
                        VoiceAudioDsp.recordIdleBatchSkipped();
                        int framesInBatch = Math.max(1, totalRead / FRAME_SAMPLES);
                        double alpha = Math.min(0.28, 0.04 * framesInBatch);
                        noiseFloorSq = Math.max("quiet".equals(sensitivity) ? 144.0 : 400.0,
                            Math.min(1440000.0, noiseFloorSq * (1.0 - alpha) + batchMeanSq * alpha));
                        dynamicThresholdSq = Math.max(minThresholdSq, noiseFloorSq * floorMultiplierSq);
                        // Keep the last 2 raw frames in preRoll so sudden speech right after sleep has clean lead-in
                        int keepStart = Math.max(0, totalRead - FRAME_SAMPLES * 2);
                        for (int off = keepStart; off < totalRead; off += FRAME_SAMPLES) {
                            int len = Math.min(FRAME_SAMPLES, totalRead - off);
                            System.arraycopy(readChunk, off, preRoll[preRollIndex], 0, len);
                            preRollLen[preRollIndex] = len;
                            preRollPower[preRollIndex] = batchMeanSq;
                            preRollBand[preRollIndex] = false;
                            preRollDcDone[preRollIndex] = false;
                            preRollIndex = (preRollIndex + 1) % PRE_ROLL_FRAMES;
                            if (preRollIndex == 0) preRollWrapped = true;
                        }
                        gain = 1.0;
                        if (sileroNeedsReset) {
                            sileroVadGate.reset();
                            sileroNeedsReset = false;
                        }
                        continue;
                    }
                }

                VoiceAudioDsp.applyDcBlockInPlace(readChunk, 0, totalRead, dcBlockState);
                boolean useSilero = sileroVadGate.isAvailable();
                double frameSileroGateSq = "quiet".equals(sensitivity)
                    ? Math.max(100.0, noiseFloorSq * 1.25)
                    : ("noisy".equals(sensitivity)
                        ? Math.max(400.0, noiseFloorSq * 1.65)
                        : Math.max(196.0, noiseFloorSq * 1.40));
                double farFieldFloorSq = FAR_FIELD_MIN_RAW_RMS * FAR_FIELD_MIN_RAW_RMS;

                for (int offset = 0; offset < totalRead; offset += FRAME_SAMPLES) {
                    int subLen = Math.min(FRAME_SAMPLES, totalRead - offset);
                    long subNow = totalRead <= FRAME_SAMPLES
                        ? readDoneMs
                        : readDoneMs - (((long) (totalRead - (offset + subLen)) * 1000L) / SAMPLE_RATE);

                    if (subNow < ignoreMicUntilMs) {
                        // The wake-chime echo guard must never mute real speech: a
                        // single-breath command («هی خانه + فرمان») or an immediate
                        // follow-up spoken right after the chime keeps every frame, so
                        // the first utterance is captured in full. Echo cannot
                        // re-trigger the wake matcher while in speech or after the
                        // wake armed window is set (armed decoders skip wake matching),
                        // so the mute only applies while idle and unarmed.
                        if (!inSpeech && subNow >= wakeArmedUntilMs) {
                            consecutiveSpeechFrames = 0;
                            continue;
                        }
                    }

                    computeFrameMetrics(readChunk, offset, subLen, metrics);
                    double rawPower = metrics[0];
                    double zcr = metrics[1];
                    double hfRatio = metrics[2];
                    boolean speechLikeBand =
                        zcr >= MIN_SPEECH_ZCR && zcr <= MAX_SPEECH_ZCR &&
                        hfRatio >= MIN_SPEECH_HF_RATIO && hfRatio <= MAX_SPEECH_HF_RATIO;

                    if (!inSpeech) {
                        System.arraycopy(readChunk, offset, preRoll[preRollIndex], 0, subLen);
                        preRollLen[preRollIndex] = subLen;
                        preRollPower[preRollIndex] = rawPower;
                        preRollBand[preRollIndex] = speechLikeBand;
                        preRollDcDone[preRollIndex] = true;
                        preRollIndex = (preRollIndex + 1) % PRE_ROLL_FRAMES;
                        if (preRollIndex == 0) preRollWrapped = true;

                        boolean acousticallyAwake = rawPower >= frameSileroGateSq
                            || subNow < sileroWarmUntilMs
                            || consecutiveSpeechFrames > 0
                            || subNow < wakeArmedUntilMs;

                        boolean speechOnset = false;
                        if (acousticallyAwake) {
                            if (rawPower >= frameSileroGateSq) {
                                sileroWarmUntilMs = subNow + SILERO_WARM_HOLD_MS;
                            }
                            System.arraycopy(readChunk, offset, vadFrame, 0, subLen);
                            gain = VoiceAudioDsp.preGain(
                                vadFrame, 0, subLen, rawPower, noiseFloorSq, speechLikeBand, gain, hardwareAgcActive
                            );
                            if (useSilero) {
                                sileroNeedsReset = true;
                                VoiceAudioDsp.recordSileroFrameEvaluated();
                                speechOnset = sileroVadGate.acceptPcm16(vadFrame, 0, subLen);
                            } else {
                                double gainedPower = gain > 1.03 ? (rawPower * gain * gain) : rawPower;
                                boolean aboveFloor = rawPower >= farFieldFloorSq && rawPower > noiseFloorSq * 1.15;
                                speechOnset = aboveFloor && gainedPower >= dynamicThresholdSq && speechLikeBand;
                            }
                        } else {
                            gain = 1.0;
                            if (sileroNeedsReset) {
                                sileroVadGate.reset();
                                sileroNeedsReset = false;
                            }
                        }

                        boolean onsetAllowed = subNow >= abortCooldownUntilMs || rawPower >= dynamicThresholdSq * 2.0;
                        if (speechOnset && onsetAllowed) {
                            consecutiveSpeechFrames++;
                            boolean strongSpeechFrame = speechLikeBand
                                && rawPower >= Math.max(dynamicThresholdSq * 0.85, noiseFloorSq * 2.2);
                            int requiredOnset = (subNow < wakeArmedUntilMs || strongSpeechFrame) ? 1 : SPEECH_ONSET_FRAMES;

                            if (consecutiveSpeechFrames >= requiredOnset) {
                                inSpeech = true;
                                if (!cachedScreenOff) {
                                    acquireOrRenewWakeLock(true);
                                }
                                decoder.begin(subNow, conversationGuard, noiseFloorSq);
                                if (!highPriorityActive) {
                                    applyWorkerPriority(true);
                                    highPriorityActive = true;
                                }
                                consecutiveSpeechFrames = 0;
                                speechStartMs = subNow;
                                voicedMsInUtterance = 32L;
                                lastVoiceMs = subNow;
                                lastPartialProbeMs = subNow;
                                endpointDispatchedInUtterance = false;
                                hasRecognizedWordInUtterance = false;
                                partialLooksComplete = false;
                                lastStablePartial = "";
                                stablePartialHits = 0;
                                int totalPreRoll = preRollWrapped ? PRE_ROLL_FRAMES : preRollIndex;
                                int startSlot = preRollWrapped ? preRollIndex : 0;
                                double onsetGain = gain;
                                float[] rawPreRollDc = new float[2];
                                for (int i = 0; i < totalPreRoll; i++) {
                                    int slot = (startSlot + i) % PRE_ROLL_FRAMES;
                                    int len = preRollLen[slot];
                                    if (len > 0) {
                                        if (!preRollDcDone[slot]) {
                                            VoiceAudioDsp.applyDcBlockInPlace(preRoll[slot], 0, len, rawPreRollDc);
                                            computeFrameMetrics(preRoll[slot], 0, len, metrics);
                                            preRollPower[slot] = metrics[0];
                                            preRollBand[slot] =
                                                metrics[1] >= MIN_SPEECH_ZCR && metrics[1] <= MAX_SPEECH_ZCR &&
                                                metrics[2] >= MIN_SPEECH_HF_RATIO && metrics[2] <= MAX_SPEECH_HF_RATIO;
                                            preRollDcDone[slot] = true;
                                        }
                                        gain = VoiceAudioDsp.preGain(
                                            preRoll[slot], 0, len, preRollPower[slot],
                                            noiseFloorSq, preRollBand[slot], gain == 1.0 ? onsetGain : gain, hardwareAgcActive
                                        );
                                        decoder.recordVerificationAudio(preRoll[slot], len, preRollPower[slot], noiseFloorSq);
                                        endpointDispatchedInUtterance |= decoder.accept(
                                            engines.recognizer, preRoll[slot], len, subNow, false);
                                    }
                                }
                                preRollIndex = 0;
                                preRollWrapped = false;
                            }
                        } else {
                            consecutiveSpeechFrames = 0;
                            if (!useSilero || !speechLikeBand || rawPower < noiseFloorSq * 2.56) {
                                noiseFloorSq = Math.max("quiet".equals(sensitivity) ? 144.0 : 400.0,
                                    Math.min(1440000.0, noiseFloorSq * 0.96 + rawPower * 0.04));
                            }
                            dynamicThresholdSq = Math.max(minThresholdSq, noiseFloorSq * floorMultiplierSq);
                        }
                    } else {
                        gain = VoiceAudioDsp.preGain(
                            readChunk, offset, subLen, rawPower, noiseFloorSq, speechLikeBand, gain, hardwareAgcActive
                        );
                        boolean voiceActive;
                        if (useSilero) {
                            sileroNeedsReset = true;
                            VoiceAudioDsp.recordSileroFrameEvaluated();
                            voiceActive = sileroVadGate.acceptPcm16(readChunk, offset, subLen);
                        } else {
                            double gainedPower = gain > 1.03 ? (rawPower * gain * gain) : rawPower;
                            voiceActive = gainedPower >= (dynamicThresholdSq * 0.45) && speechLikeBand;
                        }
                        if (voiceActive) {
                            lastVoiceMs = subNow;
                            voicedMsInUtterance += 32L;
                            endpointDispatchedInUtterance = false;
                        }

                        short[] feedBuf;
                        if (offset == 0) {
                            feedBuf = readChunk;
                        } else {
                            System.arraycopy(readChunk, offset, activeFrame, 0, subLen);
                            feedBuf = activeFrame;
                        }

                        decoder.recordVerificationAudio(feedBuf, subLen, rawPower, noiseFloorSq);
                        long probeIntervalMs = decoder.waitingForWake
                            ? WAKE_PARTIAL_PROBE_INTERVAL_MS
                            : COMMAND_PARTIAL_PROBE_INTERVAL_MS;
                        boolean probe = subNow - lastPartialProbeMs >= probeIntervalMs;
                        if (probe) lastPartialProbeMs = subNow;
                        boolean endpointHit = decoder.accept(engines.recognizer, feedBuf, subLen, subNow, probe);
                        if (endpointHit) {
                            endpointDispatchedInUtterance = true;
                            speechStartMs = subNow;
                            hasRecognizedWordInUtterance = false;
                            partialLooksComplete = false;
                            lastStablePartial = "";
                            stablePartialHits = 0;
                        } else if (probe && engines.recognizer != null && !decoder.waitingForWake) {
                            String cleanPartial = parsePartialText(engines.recognizer.getPartialResult());
                            if (!cleanPartial.isEmpty()) {
                                hasRecognizedWordInUtterance = true;
                                boolean complete = doesPartialLookLikeCompleteCommand(cleanPartial, wakeLabel);
                                if (complete && cleanPartial.equals(lastStablePartial)) {
                                    stablePartialHits++;
                                } else {
                                    lastStablePartial = cleanPartial;
                                    stablePartialHits = complete ? 1 : 0;
                                }
                                partialLooksComplete = complete;
                            }
                        }

                        long silenceMs = subNow - lastVoiceMs;
                        long utteranceMs = subNow - speechStartMs;
                        long targetSilenceMs;
                        if (endpointDispatchedInUtterance) {
                            targetSilenceMs = SILENCE_END_POST_ENDPOINT_MS;
                        } else if (partialLooksComplete) {
                            targetSilenceMs = stablePartialHits >= 2
                                ? SILENCE_END_STABLE_PARTIAL_MS
                                : SILENCE_END_FAST_MS;
                        } else if (!wakeLabel.isEmpty() && subNow >= wakeArmedUntilMs && hasRecognizedWordInUtterance) {
                            targetSilenceMs = SILENCE_END_WAKE_ONLY_MS;
                        } else {
                            targetSilenceMs = SILENCE_END_STANDARD_MS;
                        }

                        boolean earlyUnkAbort = grammarEnabled && !hasRecognizedWordInUtterance && utteranceMs >= EARLY_UNK_ABORT_MS;
                        boolean silenceFinished = silenceMs >= targetSilenceMs;
                        boolean maxDurationHit = utteranceMs >= MAX_UTTERANCE_MS;

                        if (silenceFinished || maxDurationHit || earlyUnkAbort) {
                            decoder.finish(engines.recognizer, subNow, earlyUnkAbort);
                            if (earlyUnkAbort && !decoder.sawCommandResult && !decoder.finalWakeOnly) {
                                VoiceAudioDsp.recordEarlyUnkAbort();
                                noiseFloorSq = Math.min(1440000.0, noiseFloorSq * 1.12);
                                dynamicThresholdSq = Math.max(minThresholdSq, noiseFloorSq * floorMultiplierSq);
                                sileroWarmUntilMs = 0L;
                                abortCooldownUntilMs = subNow + EARLY_UNK_ABORT_COOLDOWN_MS;
                            } else {
                                sileroWarmUntilMs = subNow + SILERO_WARM_HOLD_MS;
                            }
                            decoder.reset(engines.recognizer);
                            sileroVadGate.reset();
                            sileroNeedsReset = false;
                            inSpeech = false;
                            endpointDispatchedInUtterance = false;
                            hasRecognizedWordInUtterance = false;
                            partialLooksComplete = false;
                            lastStablePartial = "";
                            stablePartialHits = 0;
                            voicedMsInUtterance = 0L;
                            lastActivityMs = subNow;
                            if (highPriorityActive) {
                                applyWorkerPriority(false);
                                highPriorityActive = false;
                            }
                            if (!cachedScreenOff) {
                                releaseWakeLock();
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
            releaseWakeFeedbackResources();
            SpeakerVerification.release();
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
