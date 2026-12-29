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
import java.util.Arrays;
import java.util.concurrent.ArrayBlockingQueue;

/**
 * سرویس پس‌زمینهٔ شنود آفلاین با معماری دو-ترده (ضبط + Silero VAD جدا از ترد دیکد).
 *
 * ترد ضبط با اولویت صوتی و بدون تخصیص حافظه در فریم‌های ۳۲ms صدا را می‌خواند تا در زمان دیکد
 * هیچ سرریز بافر میکروفون رخ ندهد. ترد دیکد روی کلاستر هسته‌های بزرگ چفت می‌شود و
 * با تنظیمات پیشنهادی tinyasr و Shenava-Rizeh-v1.6 (beam=4, ContextGraph score=1.3) فرمان را
 * استخراج می‌کند. پس از «هی خانه» هیچ میوت اجباری اعمال نمی‌شود.
 */
public class VoiceListenService extends Service {
    private static final String CHANNEL_ID = "voice-control";
    private static final int NOTIFICATION_ID = 7912;
    private static final int SAMPLE_RATE = 16000;
    private static final int VAD_CHUNK_SAMPLES = 512; // ۳۲ms: اندازه دقیق فریم Silero VAD
    private static final int PRE_ROLL_CHUNKS = 8;     // ~۲۵۶ms پیش‌ضبط برای حفظ اول کلمه
    private static final int SILENCE_CHUNKS = 10;     // ~۳۲۰ms سکوت VAD (هم‌تراز PAUSE=0.32s در tinyasr)
    private static final int KEEP_TRAILING_CHUNKS = 2; // ۶۴ms دنباله واقعی پیش از TAIL انکودر
    private static final int MIN_VOICED_CHUNKS = 3;   // حداقل ~۹۶ms گفتار واقعی برای نادیده‌گرفتن تیک/نویز
    private static final int MAX_UTTERANCE_CHUNKS = 220; // سقف ~۷ ثانیه برای یک فرمان
    private static final int BEAM_WIDTH = 4;          // مقدار پیشنهادی tinyasr و Shenava-Rizeh-v1.6
    private static final float CONTEXT_SCORE = 1.3f;  // نقطهٔ بهینهٔ ContextGraph برای beam=4
    private static final long WAKE_WINDOW_MS = 5500;
    private static final long EXEC_COOLDOWN_MS = 250;
    private static final float[] STOP_SIGNAL = new float[0];
    private static final String WAKE_WORD = "هی خانه";
    private static final String MODEL_NAME = "shenava-rizeh-v1.6.tzf";
    private static final String VAD_NAME = "silero_vad.onnx";

    private static volatile boolean running = false;
    private static volatile String contextPhrases = WAKE_WORD;
    private static volatile boolean contextDirty = true;

    private Thread audioThread;
    private Thread decodeThread;
    private volatile AudioRecord recorder;
    private PowerManager.WakeLock wakeLock;
    private ToneGenerator toneGenerator;
    private final ArrayBlockingQueue<float[]> decodeQueue = new ArrayBlockingQueue<>(2);
    private volatile long models = 0;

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

    /** به‌روزرسانی لیست عبارات فرمان برای ContextGraph موتور. */
    public static void applyContextPhrases(String phrasesNewline) {
        String trimmed = phrasesNewline == null ? "" : phrasesNewline.trim();
        contextPhrases = trimmed.isEmpty() ? WAKE_WORD : (WAKE_WORD + "\n" + trimmed);
        contextDirty = true;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!startForegroundCompat()) {
            running = false;
            emitError("مجوز میکروفون برای سرویس شنود تایید نشده است.");
            stopSelf();
            return START_NOT_STICKY;
        }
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
        AudioRecord activeRecorder = recorder;
        if (activeRecorder != null) {
            try {
                activeRecorder.stop();
            } catch (RuntimeException ignored) {
            }
        }
        decodeQueue.clear();
        decodeQueue.offer(STOP_SIGNAL);
        if (audioThread != null) {
            audioThread.interrupt();
        }
        if (decodeThread != null) {
            decodeThread.interrupt();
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
                CHANNEL_ID, "دستیار هوش مصنوعی", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("شنود آفلاین فرمان‌های صوتی خانه");
        manager.createNotificationChannel(channel);
    }

    private boolean startForegroundCompat() {
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        builder.setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle("دستیار هوش مصنوعی فعال است")
                .setContentText("بگویید «هی خانه» و فرمان خود را بدهید");
        Notification notification = builder.build();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, notification,
                        android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
            return true;
        } catch (SecurityException error) {
            return false;
        }
    }

    /** ترد ضبط صدا: فقط AudioRecord + Silero VAD با بافر ازپیش‌تخصیص‌یافته (بدون GC churn). */
    private void runAudioLoop() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO);
        long vadHandle = 0;
        try {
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

            vadHandle = TinyAsrJni.nativeVadNew(models);
            if (vadHandle == 0) {
                emitError("ساخت VAD صوتی ناموفق بود.");
                stopSelf();
                return;
            }

            int minBuffer = AudioRecord.getMinBufferSize(
                    SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_FLOAT);
            if (minBuffer <= 0) {
                emitError("میکروفون دستگاه آماده نیست.");
                stopSelf();
                return;
            }
            AudioRecord audioRecord = new AudioRecord(
                    MediaRecorder.AudioSource.VOICE_RECOGNITION,
                    SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_FLOAT,
                    Math.max(minBuffer * 2, VAD_CHUNK_SAMPLES * 8 * 4));
            if (audioRecord.getState() != AudioRecord.STATE_INITIALIZED) {
                audioRecord.release();
                emitError("باز کردن میکروفون ناموفق بود.");
                stopSelf();
                return;
            }
            recorder = audioRecord;

            decodeQueue.clear();
            decodeThread = new Thread(this::runDecodeLoop, "VoiceAsrDecode");
            decodeThread.setDaemon(false);
            decodeThread.start();

            acquireWakeLock();
            emitState(true);
            audioRecord.startRecording();

            float[] readBuf = new float[VAD_CHUNK_SAMPLES];
            float[] accumulator = new float[VAD_CHUNK_SAMPLES];
            float[][] preRollRing = new float[PRE_ROLL_CHUNKS][VAD_CHUNK_SAMPLES];
            float[] utteranceBuf = new float[MAX_UTTERANCE_CHUNKS * VAD_CHUNK_SAMPLES];

            int filled = 0;
            int preRollWrite = 0;
            int preRollCount = 0;
            int utteranceFrames = 0;
            int voicedChunks = 0;
            int quietChunks = 0;
            boolean inUtterance = false;

            while (running) {
                int read = audioRecord.read(readBuf, 0, VAD_CHUNK_SAMPLES, AudioRecord.READ_BLOCKING);
                if (read <= 0) {
                    if (read < 0) break;
                    continue;
                }

                int offset = 0;
                while (offset < read && running) {
                    int take = Math.min(VAD_CHUNK_SAMPLES - filled, read - offset);
                    System.arraycopy(readBuf, offset, accumulator, filled, take);
                    filled += take;
                    offset += take;
                    if (filled < VAD_CHUNK_SAMPLES) continue;

                    filled = 0;
                    boolean voiced = TinyAsrJni.nativeVadPush(vadHandle, accumulator) == 1;

                    if (!inUtterance) {
                        System.arraycopy(accumulator, 0, preRollRing[preRollWrite], 0, VAD_CHUNK_SAMPLES);
                        preRollWrite = (preRollWrite + 1) % PRE_ROLL_CHUNKS;
                        if (preRollCount < PRE_ROLL_CHUNKS) preRollCount++;

                        if (voiced) {
                            inUtterance = true;
                            voicedChunks = 1;
                            quietChunks = 0;
                            utteranceFrames = 0;
                            int startIdx = (preRollWrite - preRollCount + PRE_ROLL_CHUNKS) % PRE_ROLL_CHUNKS;
                            for (int i = 0; i < preRollCount; i++) {
                                float[] slot = preRollRing[(startIdx + i) % PRE_ROLL_CHUNKS];
                                System.arraycopy(slot, 0, utteranceBuf,
                                        utteranceFrames * VAD_CHUNK_SAMPLES, VAD_CHUNK_SAMPLES);
                                utteranceFrames++;
                            }
                            preRollCount = 0;
                            preRollWrite = 0;
                        }
                        continue;
                    }

                    if (utteranceFrames < MAX_UTTERANCE_CHUNKS) {
                        System.arraycopy(accumulator, 0, utteranceBuf,
                                utteranceFrames * VAD_CHUNK_SAMPLES, VAD_CHUNK_SAMPLES);
                        utteranceFrames++;
                    }
                    if (voiced) {
                        voicedChunks++;
                        quietChunks = 0;
                    } else {
                        quietChunks++;
                    }

                    if (quietChunks >= SILENCE_CHUNKS || utteranceFrames >= MAX_UTTERANCE_CHUNKS) {
                        int trim = Math.max(0, quietChunks - KEEP_TRAILING_CHUNKS);
                        int sendFrames = Math.max(0, utteranceFrames - trim);
                        if (voicedChunks >= MIN_VOICED_CHUNKS && sendFrames > 0) {
                            float[] pcm = Arrays.copyOf(utteranceBuf, sendFrames * VAD_CHUNK_SAMPLES);
                            enqueueUtterance(pcm);
                        }
                        inUtterance = false;
                        utteranceFrames = 0;
                        voicedChunks = 0;
                        quietChunks = 0;
                        preRollCount = 0;
                        preRollWrite = 0;
                        TinyAsrJni.nativeVadReset(vadHandle);
                    }
                }
            }
        } catch (RuntimeException error) {
            emitError("خطای شنود صوتی: " + error.getMessage());
        } finally {
            running = false;
            AudioRecord activeRecorder = recorder;
            recorder = null;
            if (activeRecorder != null) {
                try {
                    activeRecorder.stop();
                } catch (RuntimeException ignored) {
                }
                try {
                    activeRecorder.release();
                } catch (RuntimeException ignored) {
                }
            }
            if (vadHandle != 0) {
                TinyAsrJni.nativeVadFree(vadHandle);
            }
            decodeQueue.clear();
            decodeQueue.offer(STOP_SIGNAL);
            if (decodeThread != null) {
                try {
                    decodeThread.join(3000);
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                }
                decodeThread = null;
            }
            long loadedModels = models;
            models = 0;
            if (loadedModels != 0) {
                TinyAsrJni.nativeFreeModels(loadedModels);
            }
            releaseWakeLock();
            emitState(false);
        }
    }

    private void enqueueUtterance(float[] pcm) {
        if (!decodeQueue.offer(pcm)) {
            decodeQueue.poll();
            decodeQueue.offer(pcm);
        }
    }

    /** ترد محاسباتی دیکد: چفت‌شده به کلاستر هسته‌های بزرگ برای اجرای سریع Zipformer2 + ContextGraph. */
    private void runDecodeLoop() {
        long fastDecoder = 0;
        try {
            int bigCores = TinyAsrJni.nativePinBigCores();
            // توصیهٔ رسمی tinyasr.h: تعداد ترد دقیقاً برابر هسته‌های بزرگ کلاستر (یا ۱ در صورت نامشخص‌بودن).
            TinyAsrJni.nativeSetThreads(models, bigCores > 0 ? bigCores : 1);

            fastDecoder = TinyAsrJni.nativeFastNew(models, BEAM_WIDTH);
            if (fastDecoder == 0) {
                emitError("ساخت دیکودر صوتی ناموفق بود: " + TinyAsrJni.nativeLastError());
                running = false;
                return;
            }
            TinyAsrJni.nativeFastSetContext(fastDecoder, contextPhrases, CONTEXT_SCORE);
            contextDirty = false;

            long awaitingUntil = 0;
            long cooldownUntil = 0;

            while (running) {
                float[] pcm = decodeQueue.take();
                if (pcm == STOP_SIGNAL || pcm.length == 0) {
                    break;
                }
                long now = SystemClock.elapsedRealtime();
                if (now < cooldownUntil) {
                    continue;
                }
                if (contextDirty) {
                    contextDirty = false;
                    TinyAsrJni.nativeFastSetContext(fastDecoder, contextPhrases, CONTEXT_SCORE);
                }

                long decodeStart = SystemClock.elapsedRealtime();
                String text = TinyAsrJni.nativeFastDecode(fastDecoder, pcm);
                long decodeMs = SystemClock.elapsedRealtime() - decodeStart;

                long prevAwaiting = awaitingUntil;
                awaitingUntil = handleCandidate(text, decodeMs, SystemClock.elapsedRealtime(), prevAwaiting);
                if (awaitingUntil == 0 && prevAwaiting > 0) {
                    cooldownUntil = SystemClock.elapsedRealtime() + EXEC_COOLDOWN_MS;
                }
            }
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
        } catch (RuntimeException error) {
            emitError("خطای دیکد صوتی: " + error.getMessage());
        } finally {
            if (fastDecoder != 0) {
                TinyAsrJni.nativeFastFree(fastDecoder);
            }
            if (toneGenerator != null) {
                try {
                    toneGenerator.release();
                } catch (RuntimeException ignored) {
                }
                toneGenerator = null;
            }
        }
    }

    /**
     * گیت بیدارباش «هی خانه»: جمله‌های بی‌ربطِ بدون بیدارباش بیرون از پنجرهٔ ۵٫۵ ثانیه‌ای نادیده گرفته می‌شوند
     * و در حالت مسلح، تک‌صدای خیلی کوتاه (<۲ کاراکتر) پنجرهٔ انتظار را خراب نمی‌کند.
     */
    private long handleCandidate(String text, long decodeMs, long now, long awaitingUntil) {
        if (text == null || text.trim().isEmpty()) {
            return awaitingUntil > now ? awaitingUntil : 0;
        }
        String trimmed = text.trim();
        String compactText = VoiceTextParser.compact(trimmed);
        String compactWake = VoiceTextParser.compact(WAKE_WORD);
        boolean armed = now <= awaitingUntil;

        if (compactText.length() < 2) {
            return armed ? awaitingUntil : 0;
        }

        int wakeIdx = VoiceTextParser.findWakeIndex(compactText, compactWake);
        boolean hasWake = wakeIdx >= 0;
        boolean wakeOnly = hasWake && compactText.substring(wakeIdx).equals(compactWake);

        if (!hasWake && !armed) {
            return 0;
        }

        if (wakeOnly) {
            JSObject wakeEvent = new JSObject();
            wakeEvent.put("text", trimmed);
            wakeEvent.put("decodeMs", decodeMs);
            VoiceAsrPlugin.emitEvent("wake", wakeEvent);
            beep();
            return now + WAKE_WINDOW_MS;
        }

        String normalizedOut = trimmed;
        if (hasWake && wakeIdx > 0) {
            // اگر ابتدای پیش‌ضبط چند هجای اضافه قبل از «هی خانه» گرفته شده باشد، از «هی خانه» به بعد را نگه می‌داریم.
            normalizedOut = trimmed.replaceFirst("^.*?هی[\\s\\u200c]*(?:خانه|خونه)", "هی خانه").trim();
        }

        JSObject event = new JSObject();
        event.put("text", normalizedOut);
        event.put("decodeMs", decodeMs);
        VoiceAsrPlugin.emitEvent("candidate", event);
        return 0;
    }

    /** بوق کوتاه تأیید بیدارباش. */
    private void beep() {
        try {
            if (toneGenerator == null) {
                toneGenerator = new ToneGenerator(AudioManager.STREAM_MUSIC, 65);
            }
            toneGenerator.startTone(ToneGenerator.TONE_PROP_BEEP, 110);
        } catch (RuntimeException ignored) {
        }
    }

    /** کپی فایل VAD از asset داخل APK به حافظهٔ داخلی. */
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
