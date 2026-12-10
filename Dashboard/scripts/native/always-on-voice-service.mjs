import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const ALWAYS_ON_SERVICE_CLASS = "AlwaysOnVoiceService";

export async function prepareAlwaysOnVoiceService(sourceDirectory, packageName) {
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
 * always-on and screen-off Vosk speech recognition with:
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
    private static final long PENDING_FRESHNESS_MS = 8000L;
    private static final long AUDIO_MODE_CHECK_INTERVAL_MS = 1200L;
    private static final long WAKE_LOCK_TIMEOUT_MS = 10L * 60L * 1000L;
    private static final long WAKE_LOCK_RENEW_INTERVAL_MS = 5L * 60L * 1000L;
    private static final int LOW_BATTERY_PAUSE_PCT = 15;
    private static final int LOW_BATTERY_RESUME_PCT = 18;

    private static final Set<String> HUMAN_ADDRESSED_WORDS = new HashSet<>(Arrays.asList(
        "عزیزم", "عزیز", "عزیزیم", "عزیزجان", "عشقم", "نفسم", "گلم",
        "جونم", "جانم", "فدات", "قربونت", "دورت", "جیگرم", "خوشگلم",
        "مامان", "مادر", "بابا", "پدر", "داداش", "ابجی", "خواهر", "برادر",
        "همسر", "خانم", "اقا", "رفیق", "داش", "پسر", "دختر"
    ));

    private static final Set<String> CONVERSATION_GUARD_BLOCK_WORDS = new HashSet<>(Arrays.asList(
        "نکن", "نکنی", "نکنید", "نکنیم", "نشه", "نشو", "نشود", "نمیشه", "نمیشود",
        "نزن", "نزنید", "نبند", "نبندید", "نمیخوام", "نمیخواهم", "نباشه", "نباشد",
        "دیروز", "پریروز", "دیشب", "پریشب", "پارسال", "قبلا", "یادمه",
        "کردم", "کردی", "کرد", "کردیم", "کردند", "شدم", "شدی", "شد", "شدیم", "شدند",
        "بود", "بودم", "بودی", "بودیم", "بودند", "میشد", "نشد", "نشده",
        "نکردم", "نکردی", "نکرد", "نبود", "گفتم", "گفتی", "گفت", "گفتیم",
        "اگه", "اگر", "شاید", "احتمالا", "کاش", "کاشکی"
    ));

    private static final Set<String> ACTION_HINT_WORDS = new HashSet<>(Arrays.asList(
        "روشن", "روشنش", "روشنشو", "روشنشون", "روشنه", "روشنشه",
        "خاموش", "خاموشش", "خاموششو", "خاموششون", "خاموشه", "خاموششه",
        "فعال", "فعالش", "غیرفعال", "غیرفعالش", "وصل", "وصلش", "قطع", "قطعش",
        "باز", "بازش", "بسته", "ببند", "ببندش",
        "کن", "کنی", "کنید", "کنین", "بکن", "بکنید", "بکنین",
        "بشه", "بشود", "شود", "شه", "میشه", "میشود", "بزن", "بزنید", "بزنین"
    ));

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
    private final AtomicBoolean configReloadRequested = new AtomicBoolean(false);
    private volatile String activeModelPath = "";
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

    public static String getStatus() {
        return currentStatus;
    }

    public static void setEventListener(EventListener listener) {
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
        String raw = prefs.getString(PREF_PENDING_TRANSCRIPTS, "");
        if (raw == null || raw.isEmpty()) return output;
        prefs.edit().remove(PREF_PENDING_TRANSCRIPTS).apply();
        long now = System.currentTimeMillis();
        try {
            JSONArray stored = new JSONArray(raw);
            for (int i = 0; i < stored.length(); i++) {
                JSONObject item = stored.optJSONObject(i);
                if (item == null) continue;
                long ts = item.optLong("timestamp", 0L);
                if (now - ts > PENDING_FRESHNESS_MS) continue;
                JSObject ev = new JSObject();
                ev.put("transcript", item.optString("transcript", ""));
                ev.put("timestamp", ts);
                JSArray alts = new JSArray();
                JSONArray storedAlts = item.optJSONArray("alternatives");
                if (storedAlts != null) {
                    for (int j = 0; j < storedAlts.length(); j++) {
                        String val = storedAlts.optString(j, "").trim();
                        if (!val.isEmpty()) alts.put(val);
                    }
                }
                ev.put("alternatives", alts);
                output.put(ev);
            }
        } catch (Exception ignored) {}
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
        String action = intent == null ? ACTION_START : intent.getAction();
        if (ACTION_STOP.equals(action)) {
            stopAlwaysOnInternal("stopped", null);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_RELOAD_CONFIG.equals(action)) {
            if (runningFlag.get()) {
                configReloadRequested.set(true);
                updateForegroundNotificationIfChanged();
            }
            return START_STICKY;
        }

        SharedPreferences prefs = getSharedPreferences(SPEECH_MODEL_PREFS, Context.MODE_PRIVATE);
        String requestedPath = intent == null ? null : intent.getStringExtra(EXTRA_MODEL_PATH);
        if (requestedPath != null && !requestedPath.trim().isEmpty()) {
            activeModelPath = requestedPath.trim();
            prefs.edit().putString(PREF_LAST_MODEL_PATH, activeModelPath).apply();
        } else if (activeModelPath.isEmpty()) {
            activeModelPath = prefs.getString(PREF_LAST_MODEL_PATH, "");
        }
        if (activeModelPath == null || activeModelPath.trim().isEmpty()) {
            stopAlwaysOnInternal("error", "مسیر مدل فعال Vosk مشخص نیست.");
            stopSelf();
            return START_NOT_STICKY;
        }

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
            return START_STICKY;
        }

        stopRequested.set(false);
        configReloadRequested.set(false);
        notifyState(true, "starting", null);

        workerThread = new Thread(this::runRecognitionLoop, "HomeControl-AlwaysOnVosk");
        workerThread.setDaemon(true);
        workerThread.start();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        stopAlwaysOnInternal("stopped", null);
        super.onDestroy();
    }

    private void stopAlwaysOnInternal(String status, String error) {
        stopRequested.set(true);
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
            contentText = "آماده شنیدن «" + wakeLabel + "» (آفلاین · Vosk)";
        } else {
            contentText = "آماده شنیدن فرمان صوتی مستقیم (آفلاین · Vosk)";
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
        stopIntent.setAction(ACTION_STOP);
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
        String wakeLabel = safeTrim(prefs.getString(PREF_WAKE_LABEL, ""));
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
        String wakeLabel = safeTrim(prefs.getString(PREF_WAKE_LABEL, ""));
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

    /**
     * Zero-regex fast Persian normalizer matching TypeScript normalizeStrictVoicePhrase
     * for low-overhead native pre-filtering (wake-word gate & human-addressed rejection).
     */
    private static String normalizePersianFast(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        int len = raw.length();
        StringBuilder sb = new StringBuilder(len);
        boolean prevSpace = true;
        for (int i = 0; i < len; i++) {
            char c = raw.charAt(i);
            if (c <= ' ' || c == '\u200c' || c == '\u200d' || c == '\u00a0' || c == '\u060c' || c == '\u061b' || c == '\u061f') {
                if (!prevSpace) {
                    sb.append(' ');
                    prevSpace = true;
                }
                continue;
            }
            if ((c >= '\u064b' && c <= '\u065f') || c == '\u0670') {
                continue;
            }
            if (c == '\u064a' || c == '\u0649') c = '\u06cc'; // ي/ى -> ی
            else if (c == '\u0643') c = '\u06a9'; // ك -> ک
            else if (c == '\u0629' || c == '\u06c0') c = '\u0647'; // ة/ۀ -> ه
            else if (c == '\u0623' || c == '\u0625' || c == '\u0622') c = '\u0627'; // أ/إ/آ -> ا
            else if (c >= 'A' && c <= 'Z') c = (char) (c + 32);
            sb.append(c);
            prevSpace = false;
        }
        int outLen = sb.length();
        if (outLen > 0 && sb.charAt(outLen - 1) == ' ') {
            sb.setLength(outLen - 1);
        }
        return sb.toString();
    }

    private static String foldPersianPhonetics(String normalized) {
        if (normalized.isEmpty()) return "";
        StringBuilder sb = new StringBuilder(normalized.length());
        for (int i = 0; i < normalized.length(); i++) {
            char c = normalized.charAt(i);
            switch (c) {
                case '\u063a': sb.append('\u0642'); break; // غ -> ق
                case '\u0635':
                case '\u062b': sb.append('\u0633'); break; // ص/ث -> س
                case '\u0636':
                case '\u0638':
                case '\u0630': sb.append('\u0632'); break; // ض/ظ/ذ -> ز
                case '\u0647': sb.append('\u062d'); break; // ه -> ح
                case '\u0637': sb.append('\u062a'); break; // ط -> ت
                default: sb.append(c); break;
            }
        }
        return sb.toString();
    }

    private static String foldColloquialWord(String word) {
        if ("خونه".equals(word) || "خون".equals(word)) return "خانه";
        if (word.endsWith("خونه") && word.length() > 4) {
            return word.substring(0, word.length() - 4) + "خانه";
        }
        return word;
    }

    private static boolean shouldDropInNativeGuard(String rawTranscript, boolean strictConversationGuard) {
        String normalized = normalizePersianFast(rawTranscript);
        if (normalized.isEmpty()) return true;
        int start = 0;
        int len = normalized.length();
        for (int i = 0; i <= len; i++) {
            if (i == len || normalized.charAt(i) == ' ') {
                if (i > start) {
                    String token = normalized.substring(start, i);
                    if (HUMAN_ADDRESSED_WORDS.contains(token)) return true;
                    if (strictConversationGuard && CONVERSATION_GUARD_BLOCK_WORDS.contains(token)) return true;
                }
                start = i + 1;
            }
        }
        return false;
    }

    private static double boundedSimilarity(String a, String b, double minThreshold) {
        if (a.equals(b)) return 1.0;
        int lenA = a.length();
        int lenB = b.length();
        if (lenA == 0 || lenB == 0) return 0.0;
        if (lenA > lenB) {
            String tmp = a; a = b; b = tmp;
            int t = lenA; lenA = lenB; lenB = t;
        }
        int maxLen = lenB;
        if (((double) lenA / maxLen) < minThreshold) return 0.0;
        int maxDist = (int) Math.floor(maxLen * (1.0 - minThreshold) + 1e-9);
        int[] row = new int[lenA + 1];
        for (int j = 0; j <= lenA; j++) row[j] = j;
        for (int i = 1; i <= lenB; i++) {
            int prevDiag = row[0];
            row[0] = i;
            int prevLeft = i;
            int rowMin = i;
            char cb = b.charAt(i - 1);
            for (int j = 1; j <= lenA; j++) {
                int temp = row[j];
                int cost = a.charAt(j - 1) == cb ? prevDiag : prevDiag + 1;
                int del = temp + 1;
                int ins = prevLeft + 1;
                int best = Math.min(cost, Math.min(del, ins));
                row[j] = best;
                prevLeft = best;
                prevDiag = temp;
                if (best < rowMin) rowMin = best;
            }
            if (rowMin > maxDist) return 0.0;
        }
        return (double) (maxLen - row[lenA]) / maxLen;
    }

    /**
     * Native wake-word match result:
     * 0 = no match, 1 = wake word only (arm 5s command window), 2 = wake word + command remainder.
     */
    private static int evaluateWakeWordMatch(String transcript, String wakeLabel) {
        String cleanWake = normalizePersianFast(wakeLabel);
        if (cleanWake.isEmpty()) return 2;
        String cleanTranscript = normalizePersianFast(transcript);
        if (cleanTranscript.isEmpty()) return 0;

        String[] wakeRaw = cleanWake.split(" ");
        String[] transRaw = cleanTranscript.split(" ");
        if (wakeRaw.length == 0 || transRaw.length < wakeRaw.length) return 0;

        StringBuilder wakeSb = new StringBuilder(cleanWake.length());
        for (int i = 0; i < wakeRaw.length; i++) {
            if (i > 0) wakeSb.append(' ');
            wakeSb.append(foldColloquialWord(wakeRaw[i]));
        }
        String wakePhonetic = foldPersianPhonetics(wakeSb.toString());
        String wakeCompact = wakePhonetic.replace(" ", "");
        double threshold = wakePhonetic.length() <= 5 ? 0.78 : 0.80;

        int minWindow = Math.max(1, wakeRaw.length - 1);
        int maxWindow = Math.min(transRaw.length, wakeRaw.length + 1);

        for (int start = 0; start < transRaw.length; start++) {
            for (int len = maxWindow; len >= minWindow; len--) {
                if (start + len > transRaw.length) continue;
                StringBuilder sliceSb = new StringBuilder();
                for (int k = 0; k < len; k++) {
                    if (k > 0) sliceSb.append(' ');
                    sliceSb.append(foldColloquialWord(transRaw[start + k]));
                }
                String slicePhonetic = foldPersianPhonetics(sliceSb.toString());
                double score = boundedSimilarity(wakePhonetic, slicePhonetic, threshold);
                if (score < threshold) {
                    String sliceCompact = slicePhonetic.replace(" ", "");
                    score = boundedSimilarity(wakeCompact, sliceCompact, threshold);
                }
                if (score >= threshold) {
                    boolean hasRemainder = (start + len) < transRaw.length;
                    return hasRemainder ? 2 : 1;
                }
            }
        }
        return 0;
    }

    private static boolean doesPartialLookLikeCompleteCommand(String cleanPartial, String wakeLabel) {
        if (cleanPartial == null || cleanPartial.isEmpty()) return false;
        String normalized = normalizePersianFast(cleanPartial);
        if (normalized.isEmpty()) return false;
        if (wakeLabel != null && !wakeLabel.isEmpty()) {
            int wakeMatch = evaluateWakeWordMatch(cleanPartial, wakeLabel);
            if (wakeMatch == 1) return false; // User only said wake word so far; keep waiting for command
        }
        String[] parts = normalized.split(" ");
        if (parts.length < 2) return false;
        String last = parts[parts.length - 1];
        String prev = parts[parts.length - 2];
        return ACTION_HINT_WORDS.contains(last) || ACTION_HINT_WORDS.contains(prev);
    }

    /**
     * Filters out [unk]-dominated background chatter inside Java so WebView is never woken
     * by low-information ambient noise, while preserving genuine Persian phrases.
     */
    private String cleanVoskText(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        String[] parts = raw.trim().split("\\s+");
        int unkCount = 0;
        int wordCount = 0;
        StringBuilder sb = new StringBuilder(raw.length());
        for (String token : parts) {
            if (token.isEmpty()) continue;
            if ("[unk]".equals(token)) {
                unkCount++;
                continue;
            }
            if (sb.length() > 0) sb.append(' ');
            sb.append(token);
            wordCount++;
        }
        if (wordCount == 0) return "";
        if (unkCount >= 2 && wordCount <= 1) return "";
        String cleaned = sb.toString().trim();
        return cleaned.length() < 2 ? "" : cleaned;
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
            dispatchCandidates(nonHuman);
            return;
        }

        if (nowMs < wakeArmedUntilMs) {
            wakeArmedUntilMs = 0L;
            List<String> armed = new ArrayList<>(nonHuman.size());
            for (String cand : nonHuman) {
                int match = evaluateWakeWordMatch(cand, wakeLabel);
                if (match == 2) {
                    armed.add(cand);
                } else if (match == 0) {
                    armed.add(wakeLabel + " " + cand);
                }
            }
            if (!armed.isEmpty()) {
                dispatchCandidates(armed);
            }
            return;
        }

        List<String> wakeWithCommand = new ArrayList<>(nonHuman.size());
        boolean wakeOnlyDetected = false;
        for (String cand : nonHuman) {
            int match = evaluateWakeWordMatch(cand, wakeLabel);
            if (match == 2) {
                wakeWithCommand.add(cand);
            } else if (match == 1) {
                wakeOnlyDetected = true;
            }
        }

        if (!wakeWithCommand.isEmpty()) {
            wakeArmedUntilMs = 0L;
            dispatchCandidates(wakeWithCommand);
        } else if (wakeOnlyDetected) {
            wakeArmedUntilMs = nowMs + WAKE_ARMED_WINDOW_MS;
        }
    }

    private void dispatchCandidates(List<String> candidates) {
        if (candidates == null || candidates.isEmpty()) return;
        String primary = candidates.get(0);
        long now = System.currentTimeMillis();
        EventListener listener = eventListener;
        if (listener != null) {
            final List<String> copy = new ArrayList<>(candidates);
            mainHandler.post(() -> {
                EventListener current = eventListener;
                if (current != null) {
                    current.onTranscript(primary, copy, now);
                } else {
                    storePendingTranscript(primary, copy, now);
                }
            });
            return;
        }
        storePendingTranscript(primary, candidates, now);
    }

    private void storePendingTranscript(String primary, List<String> alternatives, long timestampMs) {
        try {
            SharedPreferences prefs = getSharedPreferences(SPEECH_MODEL_PREFS, Context.MODE_PRIVATE);
            JSONArray queue = new JSONArray();
            String existing = prefs.getString(PREF_PENDING_TRANSCRIPTS, "");
            if (existing != null && !existing.isEmpty()) {
                JSONArray prev = new JSONArray(existing);
                int start = Math.max(0, prev.length() - 2);
                for (int i = start; i < prev.length(); i++) {
                    JSONObject old = prev.optJSONObject(i);
                    if (old != null && timestampMs - old.optLong("timestamp", 0L) <= PENDING_FRESHNESS_MS) {
                        queue.put(old);
                    }
                }
            }
            JSONObject entry = new JSONObject();
            entry.put("transcript", primary);
            entry.put("timestamp", timestampMs);
            JSONArray altJson = new JSONArray();
            for (String alt : alternatives) {
                altJson.put(alt);
            }
            entry.put("alternatives", altJson);
            queue.put(entry);
            prefs.edit().putString(PREF_PENDING_TRANSCRIPTS, queue.toString()).apply();
        } catch (Exception ignored) {}
    }

    private String computeRecognizerSignature(SharedPreferences prefs) {
        boolean useGrammar = prefs.getBoolean(PREF_GRAMMAR_ENABLED, true);
        String grammarJson = useGrammar ? prefs.getString(PREF_GRAMMAR_JSON, "") : "";
        return (useGrammar ? "1:" : "0:") + (grammarJson == null ? 0 : grammarJson.hashCode())
            + ":" + (grammarJson == null ? 0 : grammarJson.length());
    }

    private Recognizer createRecognizer(Model model, SharedPreferences prefs) throws IOException {
        boolean useGrammar = prefs.getBoolean(PREF_GRAMMAR_ENABLED, true);
        String grammarJson = useGrammar ? prefs.getString(PREF_GRAMMAR_JSON, "") : "";
        Recognizer recognizer = null;
        if (grammarJson != null && !grammarJson.isEmpty()) {
            try {
                recognizer = new Recognizer(model, (float) SAMPLE_RATE, grammarJson);
            } catch (RuntimeException ignored) {
                recognizer = null;
            }
        }
        if (recognizer == null) {
            recognizer = new Recognizer(model, (float) SAMPLE_RATE);
        }
        recognizer.setWords(false);
        recognizer.setPartialWords(false);
        recognizer.setMaxAlternatives(3);
        activeRecognizerSignature = computeRecognizerSignature(prefs);
        return recognizer;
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

    private AudioRecord createAudioRecord(int bufferBytes) {
        AudioRecord record = null;
        try {
            record = new AudioRecord(
                MediaRecorder.AudioSource.VOICE_RECOGNITION,
                SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                bufferBytes
            );
            if (record.getState() == AudioRecord.STATE_INITIALIZED) {
                return record;
            }
            record.release();
        } catch (RuntimeException ignored) {
            if (record != null) try { record.release(); } catch (RuntimeException ignored2) {}
        }

        try {
            record = new AudioRecord(
                MediaRecorder.AudioSource.MIC,
                SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                bufferBytes
            );
            if (record.getState() == AudioRecord.STATE_INITIALIZED) {
                return record;
            }
            record.release();
        } catch (RuntimeException ignored) {
            if (record != null) try { record.release(); } catch (RuntimeException ignored2) {}
        }
        return null;
    }

    /**
     * Zero-allocation integer-only single-pass frame analyzer returning [meanSq, zcr, hfRatio].
     * Avoids floating-point math and Math.sqrt inside the 512-sample hot loop while separating
     * human speech band energy from low-frequency fan/AC hum and high-frequency hiss/clatter.
     */
    private static void computeFrameMetrics(short[] buffer, int offset, int length, double[] outMetrics) {
        if (length <= 0) {
            outMetrics[0] = 0.0;
            outMetrics[1] = 0.0;
            outMetrics[2] = 0.0;
            return;
        }
        long sumSq = 0L;
        long diffSumSq = 0L;
        int crossings = 0;
        int prev = buffer[offset];
        sumSq += (long) prev * prev;
        int end = offset + length;
        for (int i = offset + 1; i < end; i++) {
            int cur = buffer[i];
            sumSq += (long) cur * cur;
            int diff = cur - prev;
            diffSumSq += (long) diff * diff;
            if ((prev >= 0 && cur < 0) || (prev < 0 && cur >= 0)) {
                crossings++;
            }
            prev = cur;
        }
        outMetrics[0] = (double) sumSq / length;
        outMetrics[1] = length > 1 ? ((double) crossings / (length - 1)) : 0.0;
        outMetrics[2] = sumSq > 0L ? ((double) diffSumSq / (double) sumSq) : 0.0;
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

        Model model = null;
        Recognizer recognizer = null;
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

            model = acquireSharedModel(activeModelPath);
            recognizer = createRecognizer(model, prefs);
            notifyState(true, "listening", null);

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
            double noiseFloorSq = 180.0 * 180.0;

            String sensitivity = prefs.getString(PREF_SENSITIVITY, "balanced");
            boolean lowBatteryGuard = prefs.getBoolean(PREF_LOW_BATTERY_GUARD, true);
            boolean grammarEnabled = prefs.getBoolean(PREF_GRAMMAR_ENABLED, true);
            boolean conversationGuard = prefs.getBoolean(PREF_CONVERSATION_GUARD, true);
            String wakeLabel = safeTrim(prefs.getString(PREF_WAKE_LABEL, ""));
            double minThreshold = "quiet".equals(sensitivity) ? 220.0 : ("noisy".equals(sensitivity) ? 580.0 : 360.0);
            double floorMultiplier = "quiet".equals(sensitivity) ? 2.1 : ("noisy".equals(sensitivity) ? 3.2 : 2.6);
            double minThresholdSq = minThreshold * minThreshold;
            double floorMultiplierSq = floorMultiplier * floorMultiplier;
            double dynamicThresholdSq = Math.max(minThresholdSq, noiseFloorSq * floorMultiplierSq);

            while (!stopRequested.get() && !Thread.currentThread().isInterrupted()) {
                if (configReloadRequested.compareAndSet(true, false)) {
                    sensitivity = prefs.getString(PREF_SENSITIVITY, "balanced");
                    lowBatteryGuard = prefs.getBoolean(PREF_LOW_BATTERY_GUARD, true);
                    grammarEnabled = prefs.getBoolean(PREF_GRAMMAR_ENABLED, true);
                    conversationGuard = prefs.getBoolean(PREF_CONVERSATION_GUARD, true);
                    wakeLabel = safeTrim(prefs.getString(PREF_WAKE_LABEL, ""));
                    minThreshold = "quiet".equals(sensitivity) ? 220.0 : ("noisy".equals(sensitivity) ? 580.0 : 360.0);
                    floorMultiplier = "quiet".equals(sensitivity) ? 2.1 : ("noisy".equals(sensitivity) ? 3.2 : 2.6);
                    minThresholdSq = minThreshold * minThreshold;
                    floorMultiplierSq = floorMultiplier * floorMultiplier;
                    dynamicThresholdSq = Math.max(minThresholdSq, noiseFloorSq * floorMultiplierSq);
                    wakeArmedUntilMs = 0L;

                    String nextSignature = computeRecognizerSignature(prefs);
                    if (!nextSignature.equals(activeRecognizerSignature)) {
                        if (recognizer != null) {
                            try { recognizer.close(); } catch (RuntimeException ignored) {}
                        }
                        recognizer = createRecognizer(model, prefs);
                        inSpeech = false;
                        consecutiveSpeechFrames = 0;
                        if (highPriorityActive) {
                            applyWorkerPriority(false);
                            highPriorityActive = false;
                        }
                    }
                }

                long loopNow = SystemClock.elapsedRealtime();
                batteryPaused = isBatteryPauseRequired(lowBatteryGuard, batteryPaused);

                if (!inSpeech && (loopNow - lastAudioModeCheckMs) >= AUDIO_MODE_CHECK_INTERVAL_MS) {
                    lastAudioModeCheckMs = loopNow;
                    cachedPhoneCallActive = isPhoneCallActive(audioManager);
                    if (aec != null && audioManager != null) {
                        boolean speakerActive = audioManager.isMusicActive();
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
                        if (inSpeech && recognizer != null) {
                            try { recognizer.reset(); } catch (RuntimeException ignored) {}
                            inSpeech = false;
                            consecutiveSpeechFrames = 0;
                        }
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
                    audioRecord = createAudioRecord(recordBufferBytes);
                    if (audioRecord == null) {
                        try {
                            Thread.sleep(600L);
                        } catch (InterruptedException interrupted) {
                            break;
                        }
                        continue;
                    }
                    int sessionId = audioRecord.getAudioSessionId();
                    try {
                        if (NoiseSuppressor.isAvailable()) {
                            noiseSuppressor = NoiseSuppressor.create(sessionId);
                            if (noiseSuppressor != null) noiseSuppressor.setEnabled(true);
                        }
                    } catch (RuntimeException ignored) {}
                    try {
                        if (AutomaticGainControl.isAvailable()) {
                            agc = AutomaticGainControl.create(sessionId);
                            if (agc != null) agc.setEnabled(true);
                        }
                    } catch (RuntimeException ignored) {}
                    try {
                        if (AcousticEchoCanceler.isAvailable()) {
                            aec = AcousticEchoCanceler.create(sessionId);
                            if (aec != null) {
                                boolean speakerActive = audioManager != null && audioManager.isMusicActive();
                                aec.setEnabled(speakerActive);
                                lastAecEnabled = speakerActive;
                            }
                        }
                    } catch (RuntimeException ignored) {}

                    try {
                        audioRecord.startRecording();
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
                if (totalRead <= 0) {
                    try {
                        Thread.sleep(25L);
                    } catch (InterruptedException interrupted) {
                        break;
                    }
                    continue;
                }

                long readDoneMs = SystemClock.elapsedRealtime();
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

                    if (!inSpeech) {
                        if (meanSq >= dynamicThresholdSq && speechLikeBand) {
                            consecutiveSpeechFrames++;
                            System.arraycopy(readChunk, offset, preRoll[preRollIndex], 0, subLen);
                            preRollLen[preRollIndex] = subLen;
                            preRollIndex = (preRollIndex + 1) % PRE_ROLL_FRAMES;
                            if (preRollIndex == 0) preRollWrapped = true;

                            if (consecutiveSpeechFrames >= SPEECH_ONSET_FRAMES) {
                                inSpeech = true;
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
                                for (int i = 0; i < totalPreRoll; i++) {
                                    int slot = (startSlot + i) % PRE_ROLL_FRAMES;
                                    int len = preRollLen[slot];
                                    if (len > 0) {
                                        if (recognizer.acceptWaveForm(preRoll[slot], len)) {
                                            List<String> preCands = parseCandidates(recognizer.getResult());
                                            if (!preCands.isEmpty()) {
                                                handleRecognizedCandidates(preCands, wakeLabel, conversationGuard, subNow);
                                                endpointDispatchedInUtterance = true;
                                            }
                                        }
                                    }
                                }
                                preRollIndex = 0;
                                preRollWrapped = false;
                            }
                        } else {
                            // Silence or non-speech hum/hiss: update squared ambient floor without Math.sqrt and skip Kaldi
                            consecutiveSpeechFrames = 0;
                            noiseFloorSq = Math.max(3600.0, Math.min(1440000.0, noiseFloorSq * 0.96 + meanSq * 0.04));
                            dynamicThresholdSq = Math.max(minThresholdSq, noiseFloorSq * floorMultiplierSq);
                            System.arraycopy(readChunk, offset, preRoll[preRollIndex], 0, subLen);
                            preRollLen[preRollIndex] = subLen;
                            preRollIndex = (preRollIndex + 1) % PRE_ROLL_FRAMES;
                            if (preRollIndex == 0) preRollWrapped = true;
                        }
                    } else {
                        boolean voiceActive = meanSq >= (dynamicThresholdSq * 0.52) && speechLikeBand;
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

                        boolean endpointHit = recognizer.acceptWaveForm(feedBuf, subLen);
                        if (endpointHit) {
                            List<String> cands = parseCandidates(recognizer.getResult());
                            if (!cands.isEmpty()) {
                                handleRecognizedCandidates(cands, wakeLabel, conversationGuard, subNow);
                            }
                            endpointDispatchedInUtterance = true;
                            speechStartMs = subNow;
                            hasRecognizedWordInUtterance = false;
                            partialLooksComplete = false;
                        } else if ((subNow - lastPartialProbeMs) >= PARTIAL_PROBE_INTERVAL_MS) {
                            lastPartialProbeMs = subNow;
                            String cleanPartial = parsePartialText(recognizer.getPartialResult());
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

                        boolean earlyUnkAbort = grammarEnabled && !hasRecognizedWordInUtterance && utteranceMs >= EARLY_UNK_ABORT_MS;
                        boolean silenceFinished = silenceMs >= targetSilenceMs;
                        boolean maxDurationHit = utteranceMs >= MAX_UTTERANCE_MS;

                        if (silenceFinished || maxDurationHit || earlyUnkAbort) {
                            if (!earlyUnkAbort) {
                                List<String> finalCands = parseCandidates(recognizer.getFinalResult());
                                if (!finalCands.isEmpty()) {
                                    handleRecognizedCandidates(finalCands, wakeLabel, conversationGuard, subNow);
                                }
                            } else {
                                // Continuous pure-[unk] room noise (TV/music): nudge ambient floor up gently
                                noiseFloorSq = Math.min(1440000.0, noiseFloorSq * 1.12);
                                dynamicThresholdSq = Math.max(minThresholdSq, noiseFloorSq * floorMultiplierSq);
                            }
                            recognizer.reset();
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
        } catch (Exception error) {
            notifyState(false, "error", "موتور گوش دادن همیشگی Vosk متوقف شد؛ مدل فعال را بررسی کنید.");
            stopSelf();
        } finally {
            if (systemStateReceiver != null) {
                try { unregisterReceiver(systemStateReceiver); } catch (RuntimeException ignored) {}
            }
            releaseAudioEffects(noiseSuppressor, agc, aec);
            releaseAudioRecord(audioRecord);
            releaseWakeLock();
            if (recognizer != null) try { recognizer.close(); } catch (RuntimeException ignored) {}
            releaseSharedModel(model);
        }
    }

    private void releaseAudioEffects(NoiseSuppressor ns, AutomaticGainControl agc, AcousticEchoCanceler aec) {
        if (ns != null) try { ns.release(); } catch (RuntimeException ignored) {}
        if (agc != null) try { agc.release(); } catch (RuntimeException ignored) {}
        if (aec != null) try { aec.release(); } catch (RuntimeException ignored) {}
    }

    private void releaseAudioRecord(AudioRecord record) {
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
