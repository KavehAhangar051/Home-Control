import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

function withPackage(packageName, source) {
  return source.replaceAll("__PACKAGE__", packageName);
}

const TINY_ASR_RUNTIME_HOLDER = `package __PACKAGE__;

import android.content.Context;

public final class TinyAsrRuntimeHolder {
    private static TinyAsrSimulationController instance = null;

    private TinyAsrRuntimeHolder() {
    }

    public static synchronized TinyAsrSimulationController get(Context context) {
        if (instance == null) {
            if (context == null) {
                throw new IllegalArgumentException("Context is required to initialize TinyAsrRuntimeHolder");
            }
            instance = new TinyAsrSimulationController(context.getApplicationContext());
        }
        return instance;
    }

    public static synchronized boolean hasInstance() {
        return instance != null;
    }
}
`;

const TINY_ASR_FOREGROUND_SERVICE = `package __PACKAGE__;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.media.AudioManager;
import android.media.AudioRecordingConfiguration;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class TinyAsrForegroundService extends Service {
    public static final String ACTION_START = "__PACKAGE__.action.TINYASR_START";
    public static final String ACTION_STOP = "__PACKAGE__.action.TINYASR_STOP";
    public static final String CHANNEL_ID = "home_control_tinyasr_always_on";
    public static final int NOTIFICATION_ID = 4102;
    private static final long WAKE_LOCK_TIMEOUT_MS = 60L * 60L * 1000L;
    private static final long WAKE_LOCK_REFRESH_MS = 15L * 60L * 1000L;
    private static final long POWER_GUARD_INTERVAL_MS = 60L * 1000L;
    private static final int POWER_GUARD_LOW_BATTERY_PERCENT = 15;

    private static volatile boolean serviceRunning = false;

    private final ExecutorService serviceExecutor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable wakeLockRefreshTask = new Runnable() {
        @Override
        public void run() {
            if (stopping || !serviceRunning) {
                return;
            }
            // The bounded lock would otherwise expire silently after an hour
            // and the device could suspend mid-listen; refresh it in a short
            // pulse while the service is running.
            refreshWakeLockBounded();
            mainHandler.postDelayed(this, WAKE_LOCK_REFRESH_MS);
        }
    };
    private final Runnable powerGuardTask = new Runnable() {
        @Override
        public void run() {
            if (stopping || !serviceRunning) {
                return;
            }
            if (shouldPauseForPowerState()) {
                if (TinyAsrRuntimeHolder.hasInstance()) {
                    TinyAsrRuntimeHolder.get(TinyAsrForegroundService.this).reportExternalError(
                            "power_guard_paused",
                            "Always-on listening stopped to protect battery or thermal state"
                    );
                }
                stopSelfSafely();
                return;
            }
            mainHandler.postDelayed(this, POWER_GUARD_INTERVAL_MS);
        }
    };
    private PowerManager.WakeLock wakeLock = null;
    private AudioManager audioManager = null;
    private Object recordingCallback = null;
    private BroadcastReceiver screenReceiver = null;
    private volatile boolean stopping = false;

    public static boolean isServiceRunning() {
        return serviceRunning;
    }

    public static Intent buildStartIntent(Context context) {
        Intent intent = new Intent(context, TinyAsrForegroundService.class);
        intent.setAction(ACTION_START);
        return intent;
    }

    public static Intent buildStopIntent(Context context) {
        Intent intent = new Intent(context, TinyAsrForegroundService.class);
        intent.setAction(ACTION_STOP);
        return intent;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        ensureNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            stopSelfSafely();
            return START_NOT_STICKY;
        }
        String action = intent.getAction();
        if (ACTION_STOP.equals(action)) {
            stopSelfSafely();
            return START_NOT_STICKY;
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            TinyAsrRuntimeHolder.get(this).reportExternalError(
                    "record_audio_permission_denied",
                    "RECORD_AUDIO permission is required"
            );
            stopSelfSafely();
            return START_NOT_STICKY;
        }
        if (!promoteToForeground()) {
            TinyAsrRuntimeHolder.get(this).reportExternalError(
                    "fgs_start_not_allowed",
                    "Could not start microphone foreground service"
            );
            stopSelfSafely();
            return START_NOT_STICKY;
        }

        stopping = false;
        serviceRunning = true;
        registerScreenReceiver();
        updateWakeLockForScreen();
        registerRecordingCallback();
        mainHandler.removeCallbacks(powerGuardTask);
        mainHandler.postDelayed(powerGuardTask, POWER_GUARD_INTERVAL_MS);

        final TinyAsrSimulationController controller = TinyAsrRuntimeHolder.get(this);
        serviceExecutor.execute(() -> {
            if (stopping) {
                return;
            }
            try {
                if (!controller.isRunning()) {
                    controller.startSimulation();
                }
            } catch (LinkageError error) {
                String detail = error.getClass().getSimpleName()
                        + (error.getMessage() == null ? "" : ": " + error.getMessage());
                controller.reportExternalError("native_library_incompatible", detail);
                stopSelfSafely();
            } catch (RuntimeException error) {
                String code = error instanceof TinyAsrUnavailableException
                        ? ((TinyAsrUnavailableException) error).errorCode()
                        : (error instanceof VadUnavailableException
                                ? ((VadUnavailableException) error).errorCode()
                                : "simulation_start_failed");
                String detail = error.getClass().getSimpleName()
                        + (error.getMessage() == null ? "" : ": " + error.getMessage());
                controller.reportExternalError(code, detail);
                stopSelfSafely();
            }
        });
        return START_NOT_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        boolean hasMicrophone = ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED;
        boolean keepAlive = WakeWordConfigStore.shouldContinueWhenAppClosed(this);
        if (!hasMicrophone || !keepAlive) {
            stopSelfSafely();
        }
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        stopSelfSafely();
        // Let a queued stopSimulation task finish instead of discarding it; the
        // worker joins must never block the main thread during service teardown.
        serviceExecutor.shutdown();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private boolean promoteToForeground() {
        Notification notification = buildNotification();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                        NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                );
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
            return true;
        } catch (SecurityException error) {
            return false;
        } catch (IllegalStateException error) {
            // Covers the API 31+ background-start restriction without referencing that API-31 class directly.
            return false;
        }
    }

    private Notification buildNotification() {
        Intent openIntent = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent contentPending = openIntent == null
                ? null
                : PendingIntent.getActivity(
                        this,
                        0,
                        openIntent,
                        PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
                );
        PendingIntent stopPending = PendingIntent.getService(
                this,
                1,
                buildStopIntent(this),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle("شنود آفلاین فعال است")
                .setContentText("TinyASR فقط در حالت شبیه‌سازی ایمن اجرا می‌شود")
                .setOngoing(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .addAction(android.R.drawable.ic_media_pause, "توقف", stopPending);
        if (contentPending != null) {
            builder.setContentIntent(contentPending);
        }
        return builder.build();
    }

    private void ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                NotificationChannel channel = new NotificationChannel(
                        CHANNEL_ID,
                        "Offline Voice Always-on",
                        NotificationManager.IMPORTANCE_LOW
                );
                channel.setDescription("Active offline voice listening service");
                channel.setShowBadge(false);
                manager.createNotificationChannel(channel);
            }
        }
    }

    private void acquireWakeLockBounded() {
        try {
            if (wakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "HomeControl:TinyAsrAlwaysOn");
                    wakeLock.setReferenceCounted(false);
                }
            }
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire(WAKE_LOCK_TIMEOUT_MS);
            }
            mainHandler.removeCallbacks(wakeLockRefreshTask);
            mainHandler.postDelayed(wakeLockRefreshTask, WAKE_LOCK_REFRESH_MS);
        } catch (RuntimeException ignored) {
        }
    }

    private void registerScreenReceiver() {
        if (screenReceiver != null) {
            return;
        }
        try {
            BroadcastReceiver receiver = new BroadcastReceiver() {
                @Override
                public void onReceive(Context context, Intent intent) {
                    if (stopping) {
                        return;
                    }
                    updateWakeLockForScreen();
                }
            };
            IntentFilter filter = new IntentFilter();
            filter.addAction(Intent.ACTION_SCREEN_ON);
            filter.addAction(Intent.ACTION_SCREEN_OFF);
            if (Build.VERSION.SDK_INT >= 33) {
                registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(receiver, filter);
            }
            screenReceiver = receiver;
        } catch (RuntimeException ignored) {
            screenReceiver = null;
        }
    }

    private void updateWakeLockForScreen() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            boolean interactive = pm != null && pm.isInteractive();
            if (interactive && screenReceiver != null) {
                // The lit screen already keeps the CPU awake; releasing the lock here
                // avoids an unnecessary partial wakelock while the user is using the phone.
                releaseWakeLockOnly();
            } else {
                // Screen off, or the screen receiver could not register: keep the old
                // always-held lock so capture never stalls silently.
                acquireWakeLockBounded();
            }
        } catch (RuntimeException ignored) {
        }
    }

    private void refreshWakeLockBounded() {
        try {
            if (wakeLock == null) {
                acquireWakeLockBounded();
                return;
            }
            if (wakeLock.isHeld()) {
                wakeLock.release();
            }
            wakeLock.acquire(WAKE_LOCK_TIMEOUT_MS);
        } catch (RuntimeException ignored) {
        }
    }

    private boolean shouldPauseForPowerState() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            // Normal Power Saver mode is intentionally allowed: only severe thermal
            // pressure or a critically low battery stops always-on listening.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && pm != null) {
                int thermal = pm.getCurrentThermalStatus();
                if (thermal >= PowerManager.THERMAL_STATUS_SEVERE) {
                    return true;
                }
            }
            Intent batteryIntent = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (batteryIntent != null) {
                int status = batteryIntent.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                boolean charging = status == BatteryManager.BATTERY_STATUS_CHARGING
                        || status == BatteryManager.BATTERY_STATUS_FULL;
                int level = batteryIntent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = batteryIntent.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
                if (!charging && level >= 0 && scale > 0
                        && (level * 100 / scale) <= POWER_GUARD_LOW_BATTERY_PERCENT) {
                    return true;
                }
            }
        } catch (RuntimeException ignored) {
            // Never let a power probe crash the listening service.
        }
        return false;
    }

    private void releaseWakeLockOnly() {
        mainHandler.removeCallbacks(wakeLockRefreshTask);
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (RuntimeException ignored) {
        }
    }

    private void releaseWakeLock() {
        mainHandler.removeCallbacks(wakeLockRefreshTask);
        mainHandler.removeCallbacks(powerGuardTask);
        releaseWakeLockOnly();
    }

    private void unregisterScreenReceiver() {
        if (screenReceiver != null) {
            try {
                unregisterReceiver(screenReceiver);
            } catch (RuntimeException ignored) {
            } finally {
                screenReceiver = null;
            }
        }
    }

    private void registerRecordingCallback() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N || audioManager == null || recordingCallback != null) {
            return;
        }
        AudioManager.AudioRecordingCallback cb = new AudioManager.AudioRecordingCallback() {
            @Override
            public void onRecordingConfigChanged(List<AudioRecordingConfiguration> configs) {
                if (stopping) {
                    return;
                }
                int mode = audioManager == null ? AudioManager.MODE_NORMAL : audioManager.getMode();
                if (mode == AudioManager.MODE_IN_CALL || mode == AudioManager.MODE_IN_COMMUNICATION) {
                    stopSelfSafely();
                    return;
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && configs != null) {
                    int activeSessionId = TinyAsrRuntimeHolder.hasInstance()
                            ? TinyAsrRuntimeHolder.get(TinyAsrForegroundService.this).activeAudioSessionId()
                            : -1;
                    if (activeSessionId > 0) {
                        for (int i = 0; i < configs.size(); i++) {
                            AudioRecordingConfiguration cfg = configs.get(i);
                            if (cfg.getClientAudioSessionId() == activeSessionId && cfg.isClientSilenced()) {
                                stopSelfSafely();
                                return;
                            }
                        }
                    }
                }
            }
        };
        try {
            audioManager.registerAudioRecordingCallback(cb, mainHandler);
            recordingCallback = cb;
        } catch (RuntimeException ignored) {
            recordingCallback = null;
        }
    }

    private void unregisterRecordingCallback() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && audioManager != null && recordingCallback != null) {
            try {
                audioManager.unregisterAudioRecordingCallback(
                        (AudioManager.AudioRecordingCallback) recordingCallback
                );
            } catch (RuntimeException ignored) {
            } finally {
                recordingCallback = null;
            }
        }
    }

    private void stopControllerOffMainThread() {
        if (!TinyAsrRuntimeHolder.hasInstance()) {
            return;
        }
        final TinyAsrSimulationController controller = TinyAsrRuntimeHolder.get(this);
        if (Looper.myLooper() == Looper.getMainLooper()) {
            try {
                serviceExecutor.execute(controller::stopSimulation);
            } catch (RuntimeException ignored) {
                // Executor already shut down: stop inline as a last resort.
                controller.stopSimulation();
            }
        } else {
            controller.stopSimulation();
        }
    }

    private void stopSelfSafely() {
        if (stopping && !serviceRunning) {
            return;
        }
        stopping = true;
        serviceRunning = false;
        try {
            unregisterRecordingCallback();
            unregisterScreenReceiver();
            stopControllerOffMainThread();
        } finally {
            releaseWakeLock();
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    stopForeground(STOP_FOREGROUND_REMOVE);
                } else {
                    stopForeground(true);
                }
            } catch (RuntimeException ignored) {
            }
            stopSelf();
        }
    }
}
`;

const TINY_ASR_FGS_SOURCES = [
  ["TinyAsrRuntimeHolder.java", TINY_ASR_RUNTIME_HOLDER],
  ["TinyAsrForegroundService.java", TINY_ASR_FOREGROUND_SERVICE],
];

export async function prepareTinyAsrForegroundService(sourceDirectory, packageName) {
  await mkdir(sourceDirectory, { recursive: true });

  for (const [fileName, template] of TINY_ASR_FGS_SOURCES) {
    await writeFile(path.join(sourceDirectory, fileName), withPackage(packageName, template));
  }
}
