package com.homecontrol.dashboard;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.media.ToneGenerator;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.Process;
import android.os.SystemClock;

import com.getcapacitor.JSObject;


import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.ArrayDeque;

/**
 * سرویس پس‌زمینهٔ شنود فرمان صوتی (Foreground از نوع microphone).
 *
 * صدا را در فریم‌های ۴۰ms به نشست tinyasr می‌دهد. سکوت ۳۰۰ms خودمان روی re-decode وقفهٔ موتور
 * (مسیر F1) و سکوت ۶۰۰ms با finish اجباری (F2) متن کاندید را به JS می‌فرستد؛ این مدل head ندارد
 * پس انتظار commit (۱٫۶s) هرگز در مسیر عادی استفاده نمی‌شود.
 */
public class VoiceListenService extends Service {
    private static final String CHANNEL_ID = "voice-control";
    private static final int NOTIFICATION_ID = 7912;
    private static final int SAMPLE_RATE = 16000;
    private static final int FRAME_SAMPLES = 640; // ۴۰ms در 16kHz
    private static final String MODEL_NAME = "shenava-rizeh-v1.6.tzf";
    private static final String VAD_NAME = "silero_vad.onnx";
    private static final long F1_SILENCE_MS = 300;
    private static final long F2_SILENCE_MS = 600;
    private static final long WAKE_WINDOW_MS = 5000;
    private static final long MUTE_MS = 900;

    private static volatile boolean running = false;
    private static volatile String wakeWord = "هی خانه";
    private static volatile String sensitivity = "balanced";
    private static volatile boolean feedbackEnabled = true;

    private Thread audioThread;
    private AudioRecord recorder;
    private PowerManager.WakeLock wakeLock;
    private ToneGenerator toneGenerator;
    private long models = 0;
    private long session = 0;

    /** پوشهٔ فایل‌های صوتی داخل حافظهٔ داخلی اپ. */
    public static File voiceDir(Context context) {
        File dir = new File(context.getFilesDir(), "voice");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        return dir;
    }

    /** مسیر فایل مدل واردشده توسط کاربر. */
    public static File modelFile(Context context) {
        return new File(voiceDir(context), MODEL_NAME);
    }

    /** سرویس در حال اجراست؟ */
    public static boolean isRunning() {
        return running;
    }

    /** به‌روزرسانی پیکربندی از پلاگین Capacitor. */
    public static void applyConfig(String wake, String sens, boolean feedback) {
        if (wake != null && !wake.trim().isEmpty()) wakeWord = wake.trim();
        if ("quiet".equals(sens) || "balanced".equals(sens) || "noisy".equals(sens)) {
            sensitivity = sens;
        }
        feedbackEnabled = feedback;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        startForegroundCompat();
        if (audioThread != null && audioThread.isAlive()) {
            return START_STICKY;
        }
        running = true;
        audioThread = new Thread(this::runAudioLoop, "VoiceAsrAudio");
        audioThread.setDaemon(false);
        audioThread.start();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        if (recorder != null) {
            try {
                recorder.stop();
            } catch (RuntimeException ignored) {
            }
        }
        if (audioThread != null) {
            audioThread.interrupt();
        }
        releaseWakeLock();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager =
                (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "کنترل صوتی", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("شنود فرمان صوتی آفلاین خانه");
        manager.createNotificationChannel(channel);
    }

    private void startForegroundCompat() {
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        builder.setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle("کنترل صوتی روشن است")
                .setContentText("در حال شنیدن فرمان… «" + wakeWord + "»");
        Notification notification = builder.build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification,
                    android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    /** حلقهٔ اصلی صدا: ضبط، تغذیهٔ موتور، ماشه‌های سکوت F1/F2 و ارسال کاندید. */
    private void runAudioLoop() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO);
        try {
            int bigCores = TinyAsrJni.isLoaded() ? TinyAsrJni.nativePinBigCores() : 0;

            File model = modelFile(this);
            if (!model.isFile()) {
                emitError("فایل مدل صوتی پیدا نشد؛ ابتدا مدل را وارد کنید.");
                stopSelf();
                return;
            }
            File vad = ensureVadFile();
            if (!TinyAsrJni.isLoaded()) {
                emitError("کتابخانهٔ صوتی داخل بیلد نیست؛ scripts/build-voice-engine.mjs را اجرا کنید.");
                stopSelf();
                return;
            }
            long loaded = TinyAsrJni.nativeLoad(model.getAbsolutePath(), vad.getAbsolutePath());
            if (loaded == 0) {
                emitError("لود مدل ناموفق بود: " + TinyAsrJni.nativeLastError());
                stopSelf();
                return;
            }
            models = loaded;
            TinyAsrJni.nativeSetThreads(models, bigCores > 0 ? bigCores : 2);

            int minBuffer = AudioRecord.getMinBufferSize(
                    SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_FLOAT);
            if (minBuffer <= 0) {
                emitError("میکروفون دستگاه آماده نیست.");
                stopSelf();
                return;
            }
            recorder = new AudioRecord(
                    MediaRecorder.AudioSource.VOICE_RECOGNITION,
                    SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_FLOAT,
                    minBuffer * 2);
            if (recorder.getState() != AudioRecord.STATE_INITIALIZED) {
                emitError("باز کردن میکروفون ناموفق بود.");
                stopSelf();
                return;
            }

            acquireWakeLock();
            emitState(true);
            recorder.startRecording();

            ArrayDeque<float[]> preRoll = new ArrayDeque<>();
            float[] accumulator = new float[FRAME_SAMPLES];
            int filled = 0;
            boolean inUtterance = false;
            long lastVoicedEnd = 0;
            long awaitingUntil = 0;
            long mutedUntil = 0;
            String lastPartialText = "";
            long lastPartialAt = 0;
            boolean tailEmpty = true;
            String lastEmittedPartial = "";

            while (running) {
                float[] chunk = new float[FRAME_SAMPLES];
                int read = recorder.read(chunk, 0, FRAME_SAMPLES, AudioRecord.READ_BLOCKING);
                if (read <= 0) {
                    if (read < 0) break;
                    continue;
                }
                int offset = 0;
                while (offset < read && running) {
                    int take = Math.min(FRAME_SAMPLES - filled, read - offset);
                    System.arraycopy(chunk, offset, accumulator, filled, take);
                    filled += take;
                    offset += take;
                    if (filled < FRAME_SAMPLES) continue;

                    float[] frame = accumulator.clone();
                    filled = 0;
                    long now = SystemClock.elapsedRealtime();

                    if (now < mutedUntil) {
                        preRoll.clear();
                        continue;
                    }

                    boolean voiced = VoiceTextParser.rms(frame) > silenceThreshold();
                    preRoll.addLast(frame);
                    while (preRoll.size() > 8) preRoll.removeFirst();

                    if (!inUtterance) {
                        if (awaitingUntil > 0 && now > awaitingUntil) awaitingUntil = 0;
                        if (!voiced) continue;
                        session = TinyAsrJni.nativeNewSession(models);
                        if (session == 0) {
                            emitError("ساخت نشست تشخیص ناموفق بود: " + TinyAsrJni.nativeLastError());
                            stopSelf();
                            return;
                        }
                        inUtterance = true;
                        lastPartialText = "";
                        lastPartialAt = 0;
                        tailEmpty = true;
                        for (float[] pre : preRoll) {
                            VoiceTextParser.Parsed parsed = VoiceTextParser.parseEvents(TinyAsrJni.nativePush(session, pre));
                            if (parsed.hasPartial) {
                                lastPartialText = parsed.openText;
                                lastPartialAt = now;
                                tailEmpty = parsed.tailEmpty;
                            }
                        }
                        lastVoicedEnd = now;
                        continue;
                    }

                    VoiceTextParser.Parsed parsed = VoiceTextParser.parseEvents(TinyAsrJni.nativePush(session, frame));
                    if (parsed.hasPartial) {
                        lastPartialText = parsed.openText;
                        lastPartialAt = now;
                        tailEmpty = parsed.tailEmpty;
                        String heard = parsed.heardText;
                        if (!heard.isEmpty() && !heard.equals(lastEmittedPartial)) {
                            lastEmittedPartial = heard;
                            emitPartial(heard);
                        }
                    }
                    if (voiced) {
                        lastVoicedEnd = now;
                    } else {
                        long silence = now - lastVoicedEnd;
                        if (silence >= F2_SILENCE_MS) {
                            String commit = VoiceTextParser.parseCommit(TinyAsrJni.nativeFinish(session));
                            TinyAsrJni.nativeFreeSession(session);
                            session = 0;
                            inUtterance = false;
                            String text = !commit.trim().isEmpty() ? commit : lastPartialText;
                            awaitingUntil = handleCandidate(text, "F2", now, awaitingUntil);
                            mutedUntil = SystemClock.elapsedRealtime() + MUTE_MS;
                        } else if (silence >= F1_SILENCE_MS && tailEmpty
                                && lastPartialAt > lastVoicedEnd && !lastPartialText.trim().isEmpty()) {
                            String text = lastPartialText;
                            TinyAsrJni.nativeFreeSession(session);
                            session = 0;
                            inUtterance = false;
                            awaitingUntil = handleCandidate(text, "F1", now, awaitingUntil);
                            mutedUntil = SystemClock.elapsedRealtime() + MUTE_MS;
                        }
                    }
                }
            }
        } catch (RuntimeException error) {
            emitError("خطای شنود صوتی: " + error.getMessage());
        } finally {
            running = false;
            if (recorder != null) {
                try {
                    recorder.release();
                } catch (RuntimeException ignored) {
                }
                recorder = null;
            }
            if (session != 0) {
                TinyAsrJni.nativeFreeSession(session);
                session = 0;
            }
            if (models != 0) {
                TinyAsrJni.nativeFreeModels(models);
                models = 0;
            }
            releaseWakeLock();
            emitState(false);
        }
    }

    /**
     * گیت بیدارباش روی کاندید: بی‌ربطِ بدون «هی خانه» وقتی در پنجرهٔ بیدارباش نیستیم دور ریخته می‌شود.
     * خروجی: مهلت جدید پنجرهٔ بیدارباش (۰ یعنی بسته).
     */
    private long handleCandidate(String text, String path, long now, long awaitingUntil) {
        if (text == null || text.trim().isEmpty()) return 0;
        String compactText = VoiceTextParser.compact(text);
        String compactWake = VoiceTextParser.compact(wakeWord);
        boolean wakeOnly = !compactWake.isEmpty() && compactText.equals(compactWake);
        boolean hasWake = !compactWake.isEmpty() && compactText.startsWith(compactWake);
        boolean armed = now <= awaitingUntil;
        if (!hasWake && !armed) {
            return 0;
        }

        JSObject event = new JSObject();
        event.put("text", text.trim());
        event.put("path", path);
        VoiceAsrPlugin.emitEvent("candidate", event);

        if (wakeOnly) {
            JSObject wakeEvent = new JSObject();
            wakeEvent.put("text", text.trim());
            VoiceAsrPlugin.emitEvent("wake", wakeEvent);
            beep();
            return now + WAKE_WINDOW_MS;
        }
        return 0;
    }

    /** بوق کوتاه تأیید بیدارباش (اگر بازخورد صوتی روشن باشد). */
    private void beep() {
        if (!feedbackEnabled) return;
        try {
            if (toneGenerator == null) {
                toneGenerator = new ToneGenerator(AudioManager.STREAM_MUSIC, 70);
            }
            toneGenerator.startTone(ToneGenerator.TONE_PROP_BEEP, 150);
        } catch (RuntimeException ignored) {
        }
    }

    /** آستانهٔ RMS بر اساس حساسیت تنظیم‌شده. */
    private float silenceThreshold() {
        switch (sensitivity) {
            case "quiet":
                return 0.008f;
            case "noisy":
                return 0.02f;
            default:
                return 0.012f;
        }
    }

    /** کپی فایل VAD از asset داخل APK به حافظهٔ داخلی (موتور مسیر فایل می‌خواهد). */
    private File ensureVadFile() {
        File vad = new File(voiceDir(this), VAD_NAME);
        if (vad.isFile() && vad.length() > 0) return vad;
        try (InputStream input = getAssets().open("voice/" + VAD_NAME);
             FileOutputStream output = new FileOutputStream(vad)) {
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = input.read(buffer)) > 0) {
                output.write(buffer, 0, read);
            }
        } catch (Exception ignored) {
            // نبود VAD موقع لود مدل با خطای روشن موتور گزارش می‌شود.
        }
        return vad;
    }

    private void acquireWakeLock() {
        PowerManager manager = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (manager == null) return;
        wakeLock = manager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "homecontrol:voice-listen");
        wakeLock.setReferenceCounted(false);
        wakeLock.acquire(6 * 60 * 60 * 1000L);
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        } catch (RuntimeException ignored) {
        }
        wakeLock = null;
    }

    private void emitPartial(String text) {
        JSObject event = new JSObject();
        event.put("text", text);
        VoiceAsrPlugin.emitEvent("partial", event);
    }

    private void emitState(boolean listening) {
        JSObject event = new JSObject();
        event.put("listening", listening);
        VoiceAsrPlugin.emitEvent("state", event);
    }

    private void emitError(String message) {
        JSObject event = new JSObject();
        event.put("message", message);
        VoiceAsrPlugin.emitEvent("error", event);
    }
}
