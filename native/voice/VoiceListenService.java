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
import java.util.ArrayList;

/**
 * سرویس پس‌زمینهٔ شنود آفلاین با Silero VAD زنده و دیکد تک‌مرحله‌ای ContextGraph.
 *
 * هنگام سکوت فقط Silero VAD روی فریم‌های ۳۲ms اجرا می‌شود (CPU بسیار کم) و بلافاصله
 * پس از ~۲۲۴ms سکوت پایان جمله، کل فرمان یک‌جا با beam=2 و گراف عبارت‌های کاربر دیکد می‌شود.
 * پس از شنیدن «هی خانه» هیچ سکوت/میوت اجباری روی میکروفون اعمال نمی‌شود تا فرمان بلافاصله گرفته شود.
 */
public class VoiceListenService extends Service {
    private static final String CHANNEL_ID = "voice-control";
    private static final int NOTIFICATION_ID = 7912;
    private static final int SAMPLE_RATE = 16000;
    private static final int VAD_CHUNK_SAMPLES = 512; // ۳۲ms: اندازه دقیق فریم Silero VAD
    private static final int PRE_ROLL_CHUNKS = 13;    // ~۴۱۶ms پیش‌ضبط برای ازدست‌نرفتن اول کلمه
    private static final int SILENCE_CHUNKS = 7;      // ~۲۲۴ms سکوت واقعی VAD برای پایان جمله
    private static final int MAX_UTTERANCE_CHUNKS = 220; // سقف ~۷ ثانیه برای یک فرمان
    private static final int BEAM_WIDTH = 2;          // حداقل ۲ برای فعال‌ماندن ContextGraph
    private static final float CONTEXT_SCORE = 1.6f;
    private static final long WAKE_WINDOW_MS = 5500;
    private static final long EXEC_COOLDOWN_MS = 250;
    private static final String WAKE_WORD = "هی خانه";
    private static final String MODEL_NAME = "shenava-rizeh-v1.6.tzf";
    private static final String VAD_NAME = "silero_vad.onnx";

    private static volatile boolean running = false;
    private static volatile String contextPhrases = WAKE_WORD;
    private static volatile boolean contextDirty = true;

    private Thread audioThread;
    private AudioRecord recorder;
    private PowerManager.WakeLock wakeLock;
    private ToneGenerator toneGenerator;
    private long models = 0;
    private long fastDecoder = 0;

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
                CHANNEL_ID, "دستیار هوش مصنوعی", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("شنود آفلاین فرمان‌های صوتی خانه");
        manager.createNotificationChannel(channel);
    }

    private void startForegroundCompat() {
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        builder.setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle("دستیار هوش مصنوعی فعال است")
                .setContentText("بگویید «هی خانه» و فرمان خود را بدهید");
        Notification notification = builder.build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification,
                    android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    /** حلقهٔ اصلی صدا: ضبط ۳۲ms، Silero VAD زنده، و دیکد تک‌مرحله‌ای روی سکوت پایان جمله. */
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
            TinyAsrJni.nativeSetThreads(models, Math.max(2, bigCores));

            fastDecoder = TinyAsrJni.nativeFastNew(models, BEAM_WIDTH);
            if (fastDecoder == 0) {
                emitError("ساخت دیکودر صوتی ناموفق بود: " + TinyAsrJni.nativeLastError());
                stopSelf();
                return;
            }
            TinyAsrJni.nativeFastSetContext(fastDecoder, contextPhrases, CONTEXT_SCORE);
            contextDirty = false;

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
                    Math.max(minBuffer * 2, VAD_CHUNK_SAMPLES * 8 * 4));
            if (recorder.getState() != AudioRecord.STATE_INITIALIZED) {
                emitError("باز کردن میکروفون ناموفق بود.");
                stopSelf();
                return;
            }

            acquireWakeLock();
            emitState(true);
            recorder.startRecording();

            ArrayDeque<float[]> preRoll = new ArrayDeque<>(PRE_ROLL_CHUNKS);
            ArrayList<float[]> utterance = new ArrayList<>(64);
            float[] accumulator = new float[VAD_CHUNK_SAMPLES];
            int filled = 0;
            boolean inUtterance = false;
            int quietChunks = 0;
            long awaitingUntil = 0;
            long cooldownUntil = 0;

            while (running) {
                if (contextDirty) {
                    contextDirty = false;
                    TinyAsrJni.nativeFastSetContext(fastDecoder, contextPhrases, CONTEXT_SCORE);
                }

                float[] readBuf = new float[VAD_CHUNK_SAMPLES];
                int read = recorder.read(readBuf, 0, VAD_CHUNK_SAMPLES, AudioRecord.READ_BLOCKING);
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

                    float[] frame = accumulator.clone();
                    filled = 0;
                    long now = SystemClock.elapsedRealtime();

                    if (now < cooldownUntil) {
                        preRoll.clear();
                        continue;
                    }

                    boolean voiced = TinyAsrJni.nativeFastVad(fastDecoder, frame) == 1;

                    if (!inUtterance) {
                        if (awaitingUntil > 0 && now > awaitingUntil) {
                            awaitingUntil = 0;
                        }
                        preRoll.addLast(frame);
                        while (preRoll.size() > PRE_ROLL_CHUNKS) preRoll.removeFirst();

                        if (voiced) {
                            inUtterance = true;
                            quietChunks = 0;
                            utterance.clear();
                            utterance.addAll(preRoll);
                        }
                        continue;
                    }

                    utterance.add(frame);
                    if (voiced) {
                        quietChunks = 0;
                    } else {
                        quietChunks++;
                    }

                    if (quietChunks >= SILENCE_CHUNKS || utterance.size() >= MAX_UTTERANCE_CHUNKS) {
                        float[] pcm = flattenChunks(utterance);
                        utterance.clear();
                        preRoll.clear();
                        inUtterance = false;
                        quietChunks = 0;
                        TinyAsrJni.nativeFastResetVad(fastDecoder);

                        long decodeStart = SystemClock.elapsedRealtime();
                        String text = TinyAsrJni.nativeFastDecode(fastDecoder, pcm);
                        long decodeMs = SystemClock.elapsedRealtime() - decodeStart;

                        long prevAwaiting = awaitingUntil;
                        awaitingUntil = handleCandidate(text, decodeMs, SystemClock.elapsedRealtime(), prevAwaiting);
                        // فقط بعد از اجرای فرمان یک وقفه بسیار کوتاه بگذار؛ بعد از بیدارباش «هی خانه» مکث نکن!
                        if (awaitingUntil == 0 && prevAwaiting > 0) {
                            cooldownUntil = SystemClock.elapsedRealtime() + EXEC_COOLDOWN_MS;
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
            if (fastDecoder != 0) {
                TinyAsrJni.nativeFastFree(fastDecoder);
                fastDecoder = 0;
            }
            if (models != 0) {
                TinyAsrJni.nativeFreeModels(models);
                models = 0;
            }
            releaseWakeLock();
            emitState(false);
        }
    }

    private static float[] flattenChunks(ArrayList<float[]> chunks) {
        int total = chunks.size() * VAD_CHUNK_SAMPLES;
        float[] out = new float[total];
        int pos = 0;
        for (int i = 0; i < chunks.size(); i++) {
            float[] c = chunks.get(i);
            System.arraycopy(c, 0, out, pos, c.length);
            pos += c.length;
        }
        return out;
    }

    /**
     * گیت بیدارباش «هی خانه»: جمله‌های بی‌ربطِ بدون بیدارباش بیرون از پنجرهٔ ۵٫۵ ثانیه‌ای نادیده گرفته می‌شوند.
     */
    private long handleCandidate(String text, long decodeMs, long now, long awaitingUntil) {
        if (text == null || text.trim().isEmpty()) return awaitingUntil > now ? awaitingUntil : 0;
        String trimmed = text.trim();
        String compactText = VoiceTextParser.compact(trimmed);
        String compactWake = VoiceTextParser.compact(WAKE_WORD);
        boolean wakeOnly = compactText.equals(compactWake);
        boolean hasWake = compactText.startsWith(compactWake);
        boolean armed = now <= awaitingUntil;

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

        JSObject event = new JSObject();
        event.put("text", trimmed);
        event.put("decodeMs", decodeMs);
        VoiceAsrPlugin.emitEvent("candidate", event);
        return 0;
    }

    /** بوق کوتاه تأیید بیدارباش. */
    private void beep() {
        try {
            if (toneGenerator == null) {
                toneGenerator = new ToneGenerator(AudioManager.STREAM_MUSIC, 75);
            }
            toneGenerator.startTone(ToneGenerator.TONE_PROP_BEEP, 120);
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
