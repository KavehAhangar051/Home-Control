import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const NATIVE_PLUGIN_CLASS = "AndroidRuntimePermissionsPlugin";

export async function prepareNativePermissionsPlugin(sourceDirectory, packageName) {
  const pluginPath = path.join(sourceDirectory, `${NATIVE_PLUGIN_CLASS}.java`);
  const pluginSource = String.raw`package ${packageName};

import android.Manifest;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.app.Activity;
import android.app.ActivityManager;
import android.content.ComponentCallbacks2;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.database.Cursor;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.annotation.ActivityCallback;
import android.os.PowerManager;
import org.json.JSONArray;
import org.json.JSONObject;
import org.vosk.LibVosk;
import org.vosk.LogLevel;
import org.vosk.Model;
import org.vosk.Recognizer;
import org.vosk.android.SpeechService;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.RouteInfo;
import android.net.Uri;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.net.wifi.WifiManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.os.SystemClock;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.content.pm.PackageInfo;
import androidx.webkit.WebViewCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Queue;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(
    name = "AndroidRuntimePermissions",
    permissions = {
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }),
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
    }
)
public class AndroidRuntimePermissionsPlugin extends Plugin {
    private static final String NOTIFICATION_CHANNEL_ID = "home-control-events";
    private ConnectivityManager.NetworkCallback wifiNetworkCallback;
    private String lastNetworkSignature = "";
    private SpeechRecognizer speechRecognizer;
    private PluginCall pendingSpeechStopCall;
    private volatile SherpaPushToTalk manualSherpa;
    private String lastPartialSpeechTranscript = "";
    private String lastFinalSpeechTranscript = "";
    private volatile int speechSessionGeneration = 0;
    private volatile int speechClientSessionId = 0;
    private static final String SPEECH_MODEL_PREFS = "home-control-speech-models";
    private static final String ACTIVE_SPEECH_MODEL_ID = "active_model_id";
    private static final long MAX_MODEL_EXPANDED_BYTES = 1500000000L;
    private static final int MAX_MODEL_ZIP_ENTRIES = 30000;
    private static final int MODEL_IO_BUFFER_BYTES = 65536;
    private static final long VOSK_BACKGROUND_RELEASE_DELAY_MS = 45000L;
    private static final long VOSK_MIN_WARMUP_AVAILABLE_BYTES = 256L * 1024L * 1024L;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final AtomicBoolean voskLogConfigured = new AtomicBoolean(false);
    private final ExecutorService speechModelExecutor = Executors.newSingleThreadExecutor(task -> new Thread(task, "HomeControl-SpeechModel"));
    private final ExecutorService voskExecutor = Executors.newSingleThreadExecutor(task -> new Thread(task, "HomeControl-Vosk"));
    private volatile Model voskModel;
    private volatile Recognizer voskRecognizer;
    private volatile SpeechService voskSpeechService;
    private volatile String loadedVoskModelPath = "";
    private volatile String loadedVoskGrammarKey = "";
    private volatile String voskEngineState = "unloaded";
    private volatile long lastVoskLoadDurationMs = 0L;
    private volatile long voskStopRequestedAtMs = 0L;
    private volatile boolean activeSpeechModelCacheValid = false;
    private volatile String cachedActiveModelId = "";
    private volatile File cachedActiveModelDir = null;
    private volatile String lastEmittedPartialTranscript = "";
    private volatile List<String> lastFinalSpeechAlternatives = new ArrayList<>();
    private AlwaysOnVoiceService.EventListener alwaysOnEventListener;
    private ComponentCallbacks2 memoryCallbacks;
    private final Runnable backgroundReleaseRunnable = () -> {
        if (voskSpeechService == null && speechClientSessionId == 0) {
            submitVoskTask(this::releaseLoadedVoskModel);
        }
    };
    private final Runnable delayedWarmupRunnable = () -> {
        if (voskSpeechService != null || speechClientSessionId != 0) {
            return;
        }
        File activeModelDirectory = getActiveSpeechModelDirectory();
        if (activeModelDirectory == null || selectedSherpaDirectory() != null || isDeviceUnderMemoryPressure()) {
            return;
        }
        final String warmupGrammarJson = getPersistedWarmupGrammarJson();
        submitVoskTask(() -> {
            if (voskSpeechService != null || speechClientSessionId != 0) {
                return;
            }
            try {
                ensureVoskModelAndRecognizerLoaded(activeModelDirectory, false, warmupGrammarJson);
            } catch (Exception ignored) {
                // Warmup is best-effort; errors are surfaced when recognition explicitly starts.
            }
        });
    };
    private boolean speechPermissionRequestPending = false;
    private boolean cancelPendingSpeechPermissionRequest = false;
    private boolean speechRecognizerReady = false;
    private boolean stopRequestedBeforeReady = false;

    @Override
    public void load() {
        super.load();
        registerWifiNetworkCallback();
        registerMemoryCallbacks();
        registerAlwaysOnVoiceListener();
        VoiceAudioDsp.setGrammarPrewarmListener((nextGrammarJson, useGrammarBias) -> {
            if (voskSpeechService != null || speechClientSessionId != 0) {
                return;
            }
            File activeModelDirectory = getActiveSpeechModelDirectory();
            if (activeModelDirectory == null || selectedSherpaDirectory() != null || (!useGrammarBias && voskModel == null)) {
                return;
            }
            if (voskModel == null && isDeviceUnderMemoryPressure()) {
                return;
            }
            String desired = !useGrammarBias ? "" : nextGrammarJson == null || nextGrammarJson.isEmpty()
                ? VoiceAudioDsp.FALLBACK_GRAMMAR : nextGrammarJson;
            String desiredKey = VoiceAudioDsp.computeGrammarSignature(useGrammarBias && !desired.isEmpty(), desired);
            if (voskRecognizer != null && desiredKey.equals(loadedVoskGrammarKey)) {
                return;
            }
            submitVoskTask(() -> {
                if (voskSpeechService != null || speechClientSessionId != 0) {
                    return;
                }
                try {
                    ensureVoskModelAndRecognizerLoaded(activeModelDirectory, false, desired);
                } catch (Exception ignored) {
                    // Best-effort background grammar prewarm.
                }
            });
        });
        if (!AlwaysOnVoiceService.isRunning()) {
            scheduleSpeechModelWarmup(false, 1200L);
        }
    }

    @Override
    protected void handleOnStart() {
        super.handleOnStart();
        mainHandler.removeCallbacks(backgroundReleaseRunnable);
        if (voskModel == null && getActiveSpeechModelDirectory() != null && !AlwaysOnVoiceService.isRunning()) {
            scheduleSpeechModelWarmup(false, 900L);
        }
    }

    @Override
    protected void handleOnStop() {
        if (manualSherpa != null) cancelActiveSpeechRecognition();
        mainHandler.removeCallbacks(delayedWarmupRunnable);
        mainHandler.removeCallbacks(backgroundReleaseRunnable);
        if (voskModel != null) {
            mainHandler.postDelayed(backgroundReleaseRunnable, VOSK_BACKGROUND_RELEASE_DELAY_MS);
        }
        super.handleOnStop();
    }

    @Override
    protected void handleOnDestroy() {
        mainHandler.removeCallbacks(delayedWarmupRunnable);
        mainHandler.removeCallbacks(backgroundReleaseRunnable);
        VoiceAudioDsp.setGrammarPrewarmListener(null);
        unregisterAlwaysOnVoiceListener();
        unregisterMemoryCallbacks();
        unregisterWifiNetworkCallback();
        if (speechPermissionRequestPending) {
            cancelPendingSpeechPermissionRequest = true;
        }
        cancelActiveSpeechRecognition();
        submitVoskTask(this::releaseLoadedVoskModel);
        voskExecutor.shutdown();
        speechModelExecutor.shutdownNow();
        super.handleOnDestroy();
    }

    private void registerAlwaysOnVoiceListener() {
        alwaysOnEventListener = new AlwaysOnVoiceService.EventListener() {
            @Override
            public void onTranscript(String transcript, List<String> alternatives, long timestampMs) {
                JSObject event = new JSObject();
                event.put("transcript", transcript == null ? "" : transcript);
                JSArray altArray = new JSArray();
                if (alternatives != null) {
                    for (String alt : alternatives) {
                        if (alt != null && !alt.trim().isEmpty()) {
                            altArray.put(alt.trim());
                        }
                    }
                }
                event.put("alternatives", altArray);
                event.put("timestamp", timestampMs);
                notifyListeners("alwaysOnVoiceTranscript", event);
            }

            @Override
            public void onStateChanged(boolean running, String status, String error) {
                JSObject event = new JSObject();
                event.put("running", running);
                event.put("status", status == null ? "stopped" : status);
                if (error != null && !error.isEmpty()) {
                    event.put("error", error);
                }
                event.put("userStopped", speechModelPreferences().getBoolean(AlwaysOnVoiceService.PREF_USER_STOP, false));
                notifyListeners("alwaysOnVoiceStateChanged", event);
            }
        };
        AlwaysOnVoiceService.setEventListener(alwaysOnEventListener);
    }

    private void unregisterAlwaysOnVoiceListener() {
        AlwaysOnVoiceService.clearEventListener(alwaysOnEventListener);
        alwaysOnEventListener = null;
    }

    private void submitVoskTask(Runnable task) {
        if (voskExecutor.isShutdown()) {
            return;
        }
        try {
            voskExecutor.execute(task);
        } catch (RuntimeException ignored) {
            // Executor is shutting down.
        }
    }

    private void registerMemoryCallbacks() {
        if (memoryCallbacks != null || getContext() == null) {
            return;
        }
        Context appContext = getContext().getApplicationContext();
        if (appContext == null) {
            return;
        }
        memoryCallbacks = new ComponentCallbacks2() {
            @Override
            public void onTrimMemory(int level) {
                boolean underMemoryPressure =
                    level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW ||
                    level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL ||
                    level >= ComponentCallbacks2.TRIM_MEMORY_BACKGROUND;
                if (underMemoryPressure && voskSpeechService == null && speechClientSessionId == 0) {
                    mainHandler.removeCallbacks(delayedWarmupRunnable);
                    submitVoskTask(AndroidRuntimePermissionsPlugin.this::releaseLoadedVoskModel);
                }
            }

            @Override
            public void onConfigurationChanged(Configuration newConfig) {}

            @Override
            public void onLowMemory() {
                if (voskSpeechService == null && speechClientSessionId == 0) {
                    mainHandler.removeCallbacks(delayedWarmupRunnable);
                    submitVoskTask(AndroidRuntimePermissionsPlugin.this::releaseLoadedVoskModel);
                }
            }
        };
        try {
            appContext.registerComponentCallbacks(memoryCallbacks);
        } catch (RuntimeException ignored) {
            memoryCallbacks = null;
        }
    }

    private void unregisterMemoryCallbacks() {
        if (memoryCallbacks == null || getContext() == null) {
            return;
        }
        try {
            Context appContext = getContext().getApplicationContext();
            if (appContext != null) {
                appContext.unregisterComponentCallbacks(memoryCallbacks);
            }
        } catch (RuntimeException ignored) {
            // Ignore cleanup failure when context is already torn down.
        } finally {
            memoryCallbacks = null;
        }
    }

    private void registerWifiNetworkCallback() {
        if (wifiNetworkCallback != null) {
            return;
        }
        ConnectivityManager cm =
            (ConnectivityManager) getContext().getApplicationContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) {
            return;
        }
        wifiNetworkCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network network) {
                emitNetworkChangeIfNeeded(cm);
            }

            @Override
            public void onLost(Network network) {
                emitNetworkChangeIfNeeded(cm);
            }

            @Override
            public void onCapabilitiesChanged(Network network, NetworkCapabilities caps) {
                emitNetworkChangeIfNeeded(cm);
            }

            @Override
            public void onLinkPropertiesChanged(Network network, LinkProperties linkProperties) {
                emitNetworkChangeIfNeeded(cm);
            }
        };
        try {
            NetworkRequest request = new NetworkRequest.Builder()
                .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                .build();
            cm.registerNetworkCallback(request, wifiNetworkCallback);
        } catch (RuntimeException ignored) {
            wifiNetworkCallback = null;
        }
    }

    private void unregisterWifiNetworkCallback() {
        if (wifiNetworkCallback == null) {
            return;
        }
        try {
            ConnectivityManager cm =
                (ConnectivityManager) getContext().getApplicationContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm != null) {
                cm.unregisterNetworkCallback(wifiNetworkCallback);
            }
        } catch (RuntimeException ignored) {
            // Ignore cleanup failure when system service is already torn down.
        } finally {
            wifiNetworkCallback = null;
        }
    }

    private void emitNetworkChangeIfNeeded(ConnectivityManager cm) {
        JSObject info = buildLocalNetworkInfo(cm);
        String signature =
            info.optBoolean("isWifi", false) + "|" +
            info.optBoolean("hasInternet", false) + "|" +
            info.optString("ipv4", "") + "|" +
            info.optInt("prefixLength", 0) + "|" +
            info.optString("gateway", "");
        if (!signature.equals(lastNetworkSignature)) {
            lastNetworkSignature = signature;
            notifyListeners("networkChanged", info);
        }
    }

    private JSObject buildLocalNetworkInfo(ConnectivityManager cm) {
        JSObject info = new JSObject();
        boolean isWifi = false;
        boolean hasInternet = false;
        String ipv4 = "";
        int prefixLength = 0;
        String gateway = "";

        if (cm != null) {
            Network targetWifiNetwork = null;
            Network active = cm.getActiveNetwork();
            if (active != null) {
                NetworkCapabilities activeCaps = cm.getNetworkCapabilities(active);
                if (activeCaps != null && activeCaps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                    targetWifiNetwork = active;
                    hasInternet = activeCaps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
                }
            }
            if (targetWifiNetwork == null) {
                Network[] allNetworks = cm.getAllNetworks();
                for (Network net : allNetworks) {
                    NetworkCapabilities caps = cm.getNetworkCapabilities(net);
                    if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                        targetWifiNetwork = net;
                        hasInternet = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
                        break;
                    }
                }
            }
            if (targetWifiNetwork != null) {
                isWifi = true;
                LinkProperties lp = cm.getLinkProperties(targetWifiNetwork);
                if (lp != null) {
                    for (LinkAddress linkAddr : lp.getLinkAddresses()) {
                        InetAddress addr = linkAddr.getAddress();
                        if (addr instanceof Inet4Address && !addr.isLoopbackAddress()) {
                            String hostAddr = addr.getHostAddress();
                            ipv4 = hostAddr != null ? hostAddr : "";
                            prefixLength = linkAddr.getPrefixLength();
                            break;
                        }
                    }
                    for (RouteInfo route : lp.getRoutes()) {
                        if (route.isDefaultRoute() && route.getGateway() instanceof Inet4Address) {
                            String gw = route.getGateway().getHostAddress();
                            if (gw != null && !"0.0.0.0".equals(gw)) {
                                gateway = gw;
                                break;
                            }
                        }
                    }
                }
            }
        }

        info.put("isWifi", isWifi);
        info.put("hasInternet", hasInternet);
        info.put("ipv4", ipv4);
        info.put("prefixLength", prefixLength);
        info.put("gateway", gateway);
        return info;
    }

    @PluginMethod
    public void getLocalNetworkInfo(PluginCall call) {
        ConnectivityManager cm =
            (ConnectivityManager) getContext().getApplicationContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        call.resolve(buildLocalNetworkInfo(cm));
    }

    @PluginMethod
    public void discoverLocalEspHosts(PluginCall call) {
        int requestedTimeout = call.getInt("timeoutMs", 2200);
        final int timeoutMs = Math.max(800, Math.min(4000, requestedTimeout));
        final Context context = getContext().getApplicationContext();
        final NsdManager nsdManager = (NsdManager) context.getSystemService(Context.NSD_SERVICE);

        if (nsdManager == null) {
            JSObject empty = new JSObject();
            empty.put("hosts", new JSArray());
            call.resolve(empty);
            return;
        }

        ExecutorService executor = Executors.newSingleThreadExecutor(task -> {
            Thread thread = new Thread(task, "HomeControl-NsdDiscovery");
            thread.setDaemon(true);
            return thread;
        });

        executor.execute(() -> {
            WifiManager.MulticastLock multicastLock = null;
            final Object lock = new Object();
            final Queue<NsdServiceInfo> pendingResolves = new ArrayDeque<>();
            final List<JSObject> foundHosts = new ArrayList<>();
            final Set<String> seenHosts = new HashSet<>();
            final CountDownLatch firstMatchLatch = new CountDownLatch(1);
            final AtomicBoolean stopped = new AtomicBoolean(false);
            final boolean[] resolving = new boolean[] { false };
            NsdManager.DiscoveryListener discoveryListener = null;

            try {
                WifiManager wifiManager = (WifiManager) context.getSystemService(Context.WIFI_SERVICE);
                if (wifiManager != null) {
                    multicastLock = wifiManager.createMulticastLock("HomeControl-NsdDiscovery");
                    multicastLock.setReferenceCounted(false);
                    multicastLock.acquire();
                }

                final Runnable[] pumpNextResolve = new Runnable[1];
                pumpNextResolve[0] = () -> {
                    NsdServiceInfo nextService = null;
                    synchronized (lock) {
                        if (stopped.get() || resolving[0] || pendingResolves.isEmpty()) {
                            return;
                        }
                        nextService = pendingResolves.poll();
                        resolving[0] = true;
                    }
                    if (nextService == null) {
                        return;
                    }
                    try {
                        nsdManager.resolveService(nextService, new NsdManager.ResolveListener() {
                            @Override
                            public void onResolveFailed(NsdServiceInfo serviceInfo, int errorCode) {
                                synchronized (lock) {
                                    resolving[0] = false;
                                }
                                pumpNextResolve[0].run();
                            }

                            @Override
                            public void onServiceResolved(NsdServiceInfo resolved) {
                                try {
                                    Map<String, byte[]> attrs = resolved.getAttributes();
                                    byte[] appBytes = attrs != null ? attrs.get("app") : null;
                                    boolean isAppMatch = appBytes != null &&
                                        "home-control".equalsIgnoreCase(new String(appBytes, StandardCharsets.UTF_8));
                                    String serviceName = resolved.getServiceName() != null ? resolved.getServiceName() : "";
                                    boolean isNameMatch = serviceName.toLowerCase(Locale.ROOT).contains("achaemenid");
                                    InetAddress host = resolved.getHost();
                                    if ((isAppMatch || isNameMatch) && host instanceof Inet4Address) {
                                        String ip = host.getHostAddress();
                                        if (ip != null && !ip.isEmpty() && !"0.0.0.0".equals(ip)) {
                                            int port = resolved.getPort() > 0 ? resolved.getPort() : 81;
                                            synchronized (lock) {
                                                if (seenHosts.add(ip + ":" + port)) {
                                                    JSObject item = new JSObject();
                                                    item.put("host", ip);
                                                    item.put("port", port);
                                                    item.put("serviceName", serviceName);
                                                    foundHosts.add(item);
                                                }
                                            }
                                            firstMatchLatch.countDown();
                                        }
                                    }
                                } finally {
                                    synchronized (lock) {
                                        resolving[0] = false;
                                    }
                                    pumpNextResolve[0].run();
                                }
                            }
                        });
                    } catch (RuntimeException ignored) {
                        synchronized (lock) {
                            resolving[0] = false;
                        }
                        pumpNextResolve[0].run();
                    }
                };

                discoveryListener = new NsdManager.DiscoveryListener() {
                    @Override
                    public void onStartDiscoveryFailed(String serviceType, int errorCode) {
                        stopped.set(true);
                        firstMatchLatch.countDown();
                    }

                    @Override
                    public void onStopDiscoveryFailed(String serviceType, int errorCode) {}

                    @Override
                    public void onDiscoveryStarted(String serviceType) {}

                    @Override
                    public void onDiscoveryStopped(String serviceType) {}

                    @Override
                    public void onServiceFound(NsdServiceInfo serviceInfo) {
                        if (stopped.get()) {
                            return;
                        }
                        synchronized (lock) {
                            if (pendingResolves.size() < 12) {
                                pendingResolves.add(serviceInfo);
                            }
                        }
                        pumpNextResolve[0].run();
                    }

                    @Override
                    public void onServiceLost(NsdServiceInfo serviceInfo) {}
                };

                nsdManager.discoverServices("_ws._tcp.", NsdManager.PROTOCOL_DNS_SD, discoveryListener);
                boolean gotMatch = firstMatchLatch.await(timeoutMs, TimeUnit.MILLISECONDS);
                if (gotMatch) {
                    Thread.sleep(150);
                }
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            } catch (RuntimeException ignored) {
                // Discovery unavailable on the current network; return collected hosts safely.
            } finally {
                stopped.set(true);
                if (discoveryListener != null) {
                    try {
                        nsdManager.stopServiceDiscovery(discoveryListener);
                    } catch (RuntimeException ignored) {}
                }
                if (multicastLock != null && multicastLock.isHeld()) {
                    try {
                        multicastLock.release();
                    } catch (RuntimeException ignored) {}
                }
                executor.shutdown();
            }

            JSArray hostsArray = new JSArray();
            synchronized (lock) {
                for (JSObject item : foundHosts) {
                    hostsArray.put(item);
                }
            }
            JSObject result = new JSObject();
            result.put("hosts", hostsArray);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void getDeviceInfo(PluginCall call) {
        JSObject result = new JSObject();
        result.put("androidApiLevel", Build.VERSION.SDK_INT);
        result.put("androidVersion", Build.VERSION.RELEASE);
        result.put("manufacturer", Build.MANUFACTURER);
        result.put("model", Build.MODEL);
        result.put("packageName", getContext().getPackageName());
        String installerPackageName = "";
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                installerPackageName = getContext().getPackageManager()
                    .getInstallSourceInfo(getContext().getPackageName()).getInstallingPackageName();
            } else {
                installerPackageName = getContext().getPackageManager()
                    .getInstallerPackageName(getContext().getPackageName());
            }
        } catch (Exception ignored) {
            // Installer metadata is optional on devices that do not expose it.
        }
        result.put("installerPackageName", installerPackageName == null ? "" : installerPackageName);
        boolean is64BitRuntime = android.os.Process.is64Bit();
        result.put("is64BitRuntime", is64BitRuntime);
        String[] processAbis = is64BitRuntime ? Build.SUPPORTED_64_BIT_ABIS : Build.SUPPORTED_32_BIT_ABIS;
        result.put("processAbi", processAbis.length > 0 ? processAbis[0] : "");

        PackageInfo webViewPackage = WebViewCompat.getCurrentWebViewPackage(getContext());
        result.put("webViewPackageName", webViewPackage != null ? webViewPackage.packageName : "");
        result.put("webViewVersion", webViewPackage != null && webViewPackage.versionName != null ? webViewPackage.versionName : "");


        JSArray supportedAbis = new JSArray();
        for (String abi : Build.SUPPORTED_ABIS) {
            supportedAbis.put(abi);
        }
        result.put("supportedAbis", supportedAbis);

        ActivityManager activityManager =
            (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
        if (activityManager != null) {
            ActivityManager.MemoryInfo memoryInfo = new ActivityManager.MemoryInfo();
            activityManager.getMemoryInfo(memoryInfo);
            result.put("totalMemoryBytes", memoryInfo.totalMem);
            result.put("availableMemoryBytes", memoryInfo.availMem);
            result.put("lowMemory", memoryInfo.lowMemory);
            result.put("lowRamDevice", activityManager.isLowRamDevice());
        } else {
            result.put("totalMemoryBytes", 0);
            result.put("availableMemoryBytes", 0);
            result.put("lowMemory", false);
            result.put("lowRamDevice", false);
        }

        call.resolve(result);
    }

    @PluginMethod
    public void checkPermissions(PluginCall call) {
        JSObject result = new JSObject();
        result.put("notifications", notificationStatus());
        result.put("microphone", permissionStatus("microphone"));
        call.resolve(result);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        String alias = call.getString("alias");

        if (!"notifications".equals(alias) && !"microphone".equals(alias)) {
            call.reject("Unsupported Android permission alias.");
            return;
        }

        if ("notifications".equals(alias) && Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            resolvePermission(call, alias);
            return;
        }

        if (getPermissionState(alias) == PermissionState.GRANTED) {
            resolvePermission(call, alias);
            return;
        }

        requestPermissionForAlias(alias, call, "permissionRequestCallback");
    }

    @PermissionCallback
    private void permissionRequestCallback(PluginCall call) {
        String alias = call.getString("alias");

        if (alias == null) {
            call.reject("Missing Android permission alias.");
            return;
        }

        resolvePermission(call, alias);
    }

    private String permissionStatus(String alias) {
        return getPermissionState(alias).toString().toLowerCase(Locale.ROOT);
    }

    private String notificationStatus() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            String permission = permissionStatus("notifications");
            if (!"granted".equals(permission)) {
                return permission;
            }
        }

        NotificationManager manager =
            (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);

        if (manager == null || !manager.areNotificationsEnabled()) {
            return "denied";
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = manager.getNotificationChannel(NOTIFICATION_CHANNEL_ID);
            if (channel != null && channel.getImportance() == NotificationManager.IMPORTANCE_NONE) {
                return "denied";
            }
        }

        return "granted";
    }

    private void resolvePermission(PluginCall call, String alias) {
        JSObject result = new JSObject();
        result.put("status", "notifications".equals(alias) ? notificationStatus() : permissionStatus(alias));
        call.resolve(result);
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        runOnMainThread(call, () -> {
            try {
                Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.fromParts("package", getContext().getPackageName(), null));
                getActivity().startActivity(intent);
                JSObject result = new JSObject();
                result.put("opened", true);
                call.resolve(result);
            } catch (RuntimeException error) {
                call.reject("Could not open Android application settings.");
            }
        });
    }

    private void runOnMainThread(PluginCall call, Runnable action) {
        android.app.Activity activity = getActivity();
        if (activity == null) {
            call.reject("Android activity is unavailable.");
            return;
        }
        activity.runOnUiThread(action);
    }

    private File selectedSherpaDirectory() {
        return new SherpaModelStore(getContext().getFilesDir(), speechModelPreferences()).selectedDirectory();
    }

    private boolean hasActiveModel() {
        return getActiveSpeechModelDirectory() != null;
    }

    private boolean hasSpeechRecognitionService() {
        return selectedSherpaDirectory() != null || hasActiveModel() || SpeechRecognizer.isRecognitionAvailable(getContext()) ||
            (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext()));
    }

    @PluginMethod
    public void isSpeechRecognitionAvailable(PluginCall call) {
        runOnMainThread(call, () -> {
        JSObject result = new JSObject();
        result.put("available", hasSpeechRecognitionService());
        call.resolve(result);

        });
    }

    @PluginMethod
    public void startSpeechRecognition(PluginCall call) {
        runOnMainThread(call, () -> {
        if (!hasSpeechRecognitionService()) {
            call.reject("Android speech recognition service is unavailable and no local model is active.");
            return;
        }

        if (speechPermissionRequestPending) {
            call.reject("A microphone permission request is already in progress.");
            return;
        }

        Integer requestedSessionId = call.getInt("sessionId");
        if (requestedSessionId == null) {
            call.reject("A voice recognition session ID is required.");
            return;
        }
        speechClientSessionId = requestedSessionId;

        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            speechPermissionRequestPending = true;
            cancelPendingSpeechPermissionRequest = false;
            try {
                requestPermissionForAlias("microphone", call, "speechRecognitionPermissionCallback");
            } catch (RuntimeException error) {
                speechPermissionRequestPending = false;
                call.reject("Could not request microphone permission.");
            }
            return;
        }

        startSpeechRecognitionAfterPermission(call);

        });
    }

    @PermissionCallback
    private void speechRecognitionPermissionCallback(PluginCall call) {
        runOnMainThread(call, () -> {
        speechPermissionRequestPending = false;

        if (cancelPendingSpeechPermissionRequest) {
            cancelPendingSpeechPermissionRequest = false;
            call.reject("Speech recognition start was cancelled.");
            return;
        }

        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            call.reject("Microphone permission is required for voice commands.");
            return;
        }

        startSpeechRecognitionAfterPermission(call);

        });
    }

    private void startSpeechRecognitionAfterPermission(PluginCall call) {
        runOnMainThread(call, () -> {
        File activeModelDirectory = getActiveSpeechModelDirectory();
        if (activeModelDirectory == null && !hasSpeechRecognitionService()) {
            call.reject("Android speech recognition service is unavailable and no local model is active.");
            return;
        }

        Integer requestedSessionId = call.getInt("sessionId");
        if (requestedSessionId == null || requestedSessionId != speechClientSessionId) {
            call.reject("Speech recognition start was cancelled.");
            return;
        }
        final int clientSessionId = requestedSessionId;

        cancelActiveSpeechRecognition();
        AlwaysOnVoiceService.setPausedForPushToTalk(true);
        speechClientSessionId = clientSessionId;
        lastPartialSpeechTranscript = "";
        lastFinalSpeechTranscript = "";
        lastFinalSpeechAlternatives = new ArrayList<>();
        lastEmittedPartialTranscript = "";
        final int sessionId = ++speechSessionGeneration;
        File sherpaDir = selectedSherpaDirectory();
        if (sherpaDir != null) {
            mainHandler.removeCallbacks(delayedWarmupRunnable);
            SherpaPushToTalk session = new SherpaPushToTalk(call, sessionId, clientSessionId, sherpaDir);
            manualSherpa = session;
            submitVoskTask(session);
            return;
        }
        if (activeModelDirectory != null) {
            startVoskSpeechRecognition(call, clientSessionId, sessionId, activeModelDirectory);
            return;
        }
        String language = call.getString("language");
        if (language == null || language.trim().isEmpty()) {
            language = "fa-IR";
        }

        boolean preferOfflineRecognition = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext());

        try {
            if (preferOfflineRecognition) {
                try {
                    speechRecognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
                } catch (RuntimeException unavailableOfflineService) {
                    preferOfflineRecognition = false;
                    speechRecognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                }
            } else {
                speechRecognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
            }
            speechRecognizer.setRecognitionListener(new RecognitionListener() {
                @Override
                public void onReadyForSpeech(Bundle params) {
                    speechRecognizerReady = true;
                    stopSpeechRecognitionWhenReady();
                }

                @Override
                public void onBeginningOfSpeech() {
                    speechRecognizerReady = true;
                    stopSpeechRecognitionWhenReady();
                }

                @Override
                public void onRmsChanged(float rmsdB) {}

                @Override
                public void onBufferReceived(byte[] buffer) {}

                @Override
                public void onEndOfSpeech() {}

                @Override
                public void onError(int errorCode) {
                    if (sessionId != speechSessionGeneration || clientSessionId != speechClientSessionId) {
                        return;
                    }

                    String message = speechRecognitionErrorMessage(errorCode);
                    JSObject error = new JSObject();
                    error.put("code", errorCode);
                    error.put("error", message);
                    error.put("sessionId", clientSessionId);
                    notifyListeners("speechRecognitionError", error);
                    rejectPendingSpeechStopCall(message);
                    speechSessionGeneration++;
                    speechClientSessionId = 0;
                    destroySpeechRecognizer();
                }

                @Override
                public void onResults(Bundle results) {
                    if (sessionId != speechSessionGeneration || clientSessionId != speechClientSessionId) {
                        return;
                    }

                    lastFinalSpeechTranscript = extractSpeechTranscript(results);
                    if (!lastFinalSpeechTranscript.isEmpty()) {
                        JSObject result = new JSObject();
                        result.put("transcript", lastFinalSpeechTranscript);
                        result.put("sessionId", clientSessionId);
                        notifyListeners("speechRecognitionResult", result);
                    }

                    resolvePendingSpeechStopCall(lastFinalSpeechTranscript);
                    speechSessionGeneration++;
                    speechClientSessionId = 0;
                    destroySpeechRecognizer();
                }

                @Override
                public void onPartialResults(Bundle partialResults) {
                    if (sessionId != speechSessionGeneration || clientSessionId != speechClientSessionId) {
                        return;
                    }

                    lastPartialSpeechTranscript = extractSpeechTranscript(partialResults);
                    if (!lastPartialSpeechTranscript.isEmpty()) {
                        JSObject result = new JSObject();
                        result.put("transcript", lastPartialSpeechTranscript);
                        result.put("sessionId", clientSessionId);
                        notifyListeners("speechRecognitionPartialResult", result);
                    }
                }

                @Override
                public void onEvent(int eventType, Bundle params) {}
            });

            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, language);
            intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            JSArray contextualPhrases = call.getArray("contextualPhrases");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && contextualPhrases != null) {
                ArrayList<String> biasingStrings = new ArrayList<>();
                for (int i = 0; i < contextualPhrases.length(); i++) {
                    String phrase = contextualPhrases.optString(i, "").trim();
                    if (!phrase.isEmpty()) biasingStrings.add(phrase);
                }
                if (!biasingStrings.isEmpty()) {
                    intent.putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, biasingStrings);
                }
            }
            intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, preferOfflineRecognition);
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
            speechRecognizer.startListening(intent);

            JSObject result = new JSObject();
            result.put("started", true);
            result.put("sessionId", clientSessionId);
            call.resolve(result);
        } catch (RuntimeException error) {
            speechSessionGeneration++;
            destroySpeechRecognizer();
            call.reject("Could not start Android speech recognition.");
        }

        });
    }

    @PluginMethod
    public void stopSpeechRecognition(PluginCall call) {
        runOnMainThread(call, () -> {
        SherpaPushToTalk manual = manualSherpa;
        if (manual != null) {
            if (pendingSpeechStopCall != null) { call.reject("درخواست توقف قبلاً ثبت شده است."); return; }
            pendingSpeechStopCall = call;
            manual.requestStop();
            return;
        }
        if (voskSpeechService != null) {
            if (pendingSpeechStopCall != null) { call.reject("A speech recognition stop request is already pending."); return; }
            pendingSpeechStopCall = call;
            voskStopRequestedAtMs = SystemClock.elapsedRealtime();
            SpeechService service = voskSpeechService;
            submitVoskTask(() -> {
                if (!service.stop()) {
                    Activity activity = getActivity();
                    if (activity != null) activity.runOnUiThread(() -> resolvePendingSpeechStopCall(lastFinalSpeechTranscript));
                    else resolvePendingSpeechStopCall(lastFinalSpeechTranscript);
                }
            });
            return;
        }
        if (speechRecognizer == null) {
            JSObject result = new JSObject();
            result.put("transcript", lastFinalSpeechTranscript);
            call.resolve(result);
            return;
        }

        if (pendingSpeechStopCall != null) {
            call.reject("A speech recognition stop request is already pending.");
            return;
        }

        pendingSpeechStopCall = call;
        stopRequestedBeforeReady = true;
        stopSpeechRecognitionWhenReady();

        });
    }

    @PluginMethod
    public void cancelSpeechRecognition(PluginCall call) {
        runOnMainThread(call, () -> {
        if (speechPermissionRequestPending) {
            cancelPendingSpeechPermissionRequest = true;
        }

        cancelActiveSpeechRecognition();
        JSObject result = new JSObject();
        result.put("cancelled", true);
        call.resolve(result);

        });
    }

    private void stopSpeechRecognitionWhenReady() {
        if (!stopRequestedBeforeReady || !speechRecognizerReady || speechRecognizer == null) {
            return;
        }

        stopRequestedBeforeReady = false;
        try {
            speechRecognizer.stopListening();
        } catch (RuntimeException error) {
            rejectPendingSpeechStopCall("Could not stop Android speech recognition.");
            speechSessionGeneration++;
            destroySpeechRecognizer();
        }
    }

    private void resolvePendingSpeechStopCall(String transcript) {
        if (pendingSpeechStopCall == null) {
            return;
        }

        JSObject result = new JSObject();
        result.put("transcript", transcript == null ? "" : transcript);
        JSArray altArray = new JSArray();
        List<String> alts = lastFinalSpeechAlternatives;
        if (alts != null) {
            for (String alt : alts) {
                if (alt != null && !alt.trim().isEmpty()) {
                    altArray.put(alt.trim());
                }
            }
        }
        result.put("alternatives", altArray);
        pendingSpeechStopCall.resolve(result);
        pendingSpeechStopCall = null;
        AlwaysOnVoiceService.setPausedForPushToTalk(false);
    }

    private void rejectPendingSpeechStopCall(String message) {
        if (pendingSpeechStopCall == null) {
            AlwaysOnVoiceService.setPausedForPushToTalk(false);
            return;
        }

        pendingSpeechStopCall.reject(message);
        pendingSpeechStopCall = null;
        AlwaysOnVoiceService.setPausedForPushToTalk(false);
    }

    private void cancelActiveSpeechRecognition() {
        SherpaPushToTalk manual = manualSherpa;
        manualSherpa = null;
        if (manual != null) manual.requestStop();
        speechSessionGeneration++;
        speechClientSessionId = 0;
        rejectPendingSpeechStopCall("Speech recognition was cancelled.");
        SpeechService activeVoskService = voskSpeechService;
        voskSpeechService = null;
        if (activeVoskService != null) {
            submitVoskTask(() -> {
                try { activeVoskService.cancel(); } catch (RuntimeException ignored) {}
                try { activeVoskService.shutdown(); } catch (RuntimeException ignored) {}
                Recognizer warmRecognizer = voskRecognizer;
                if (warmRecognizer != null && voskSpeechService == null) {
                    try { warmRecognizer.reset(); } catch (RuntimeException ignored) {}
                }
            });
        }

        if (speechRecognizer != null) {
            try {
                speechRecognizer.cancel();
            } catch (RuntimeException ignored) {
                // The recognizer may already have ended.
            }
            destroySpeechRecognizer();
        }

        lastPartialSpeechTranscript = "";
        lastFinalSpeechTranscript = "";
        lastFinalSpeechAlternatives = new ArrayList<>();
        lastEmittedPartialTranscript = "";
        AlwaysOnVoiceService.setPausedForPushToTalk(false);
    }

    private void destroySpeechRecognizer() {
        speechRecognizerReady = false;
        stopRequestedBeforeReady = false;

        if (speechRecognizer == null) {
            return;
        }

        try {
            speechRecognizer.destroy();
        } catch (RuntimeException ignored) {
            // Ignore cleanup errors after the recognizer has stopped.
        } finally {
            speechRecognizer = null;
        }
    }

    private String extractSpeechTranscript(Bundle results) {
        if (results == null) {
            return "";
        }

        ArrayList<String> matches = results.getStringArrayList(RecognizerIntent.EXTRA_RESULTS);
        if (matches == null || matches.isEmpty() || matches.get(0) == null) {
            return "";
        }

        return matches.get(0).trim();
    }

    private String speechRecognitionErrorMessage(int errorCode) {
        switch (errorCode) {
            case SpeechRecognizer.ERROR_AUDIO:
                return "میکروفون در دسترس نیست یا دریافت صدا با خطا مواجه شد.";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                return "دسترسی به میکروفون داده نشده است.";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
            case SpeechRecognizer.ERROR_SERVER:
            case SpeechRecognizer.ERROR_SERVER_DISCONNECTED:
                return "سرویس تشخیص گفتار در دسترس نیست؛ اتصال اینترنت را بررسی کنید.";
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
            case SpeechRecognizer.ERROR_NO_MATCH:
                return "صدایی دریافت نشد. دوباره صحبت کنید.";
            case SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED:
            case SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE:
                return "تشخیص گفتار فارسی روی سرویس این دستگاه در دسترس نیست.";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
                return "سرویس تشخیص گفتار مشغول است؛ چند لحظه بعد دوباره تلاش کنید.";
            default:
                return "تشخیص فرمان صوتی ناموفق بود. دوباره تلاش کنید.";
        }
    }


    private File getSpeechModelsRoot() throws IOException {
        File root = new File(getContext().getFilesDir(), "speech-models");
        if (!root.exists() && !root.mkdirs()) throw new IOException("Could not create speech model storage.");
        return root;
    }
    private SharedPreferences speechModelPreferences() {
        return getContext().getSharedPreferences(SPEECH_MODEL_PREFS, Context.MODE_PRIVATE);
    }
    private boolean hasValidVoskGraphFiles(File graphRoot) {
        if (graphRoot == null || !graphRoot.isDirectory()) return false;
        boolean hasStaticGraph = new File(graphRoot, "HCLG.fst").isFile();
        boolean hasDynamicGraph =
            new File(graphRoot, "HCLr.fst").isFile() &&
            new File(graphRoot, "Gr.fst").isFile() &&
            new File(graphRoot, "disambig_tid.int").isFile();
        return hasStaticGraph || hasDynamicGraph;
    }
    private boolean containsValidVoskV2Files(File directory) {
        if (directory == null || !directory.isDirectory()) return false;
        boolean hasAcoustic = new File(directory, "am/final.mdl").isFile();
        boolean hasModelConf = new File(directory, "conf/model.conf").isFile();
        boolean hasFeatureConf =
            new File(directory, "conf/mfcc.conf").isFile() ||
            new File(directory, "conf/fbank.conf").isFile();
        return hasAcoustic && hasModelConf && hasFeatureConf && hasValidVoskGraphFiles(new File(directory, "graph"));
    }
    private boolean containsValidVoskV1Files(File directory) {
        if (directory == null || !directory.isDirectory()) return false;
        return new File(directory, "final.mdl").isFile() &&
            new File(directory, "mfcc.conf").isFile() &&
            hasValidVoskGraphFiles(directory);
    }
    private boolean containsValidVoskModelFiles(File directory) {
        return containsValidVoskV2Files(directory) || containsValidVoskV1Files(directory);
    }
    private void invalidateActiveSpeechModelCache() {
        activeSpeechModelCacheValid = false;
        cachedActiveModelId = "";
        cachedActiveModelDir = null;
    }
    private File getActiveSpeechModelDirectory() {
        String id = getActiveSpeechModelId();
        if (id.isEmpty() || id.contains("/") || id.contains("\\")) {
            cachedActiveModelId = "";
            cachedActiveModelDir = null;
            activeSpeechModelCacheValid = true;
            return null;
        }
        if (activeSpeechModelCacheValid && id.equals(cachedActiveModelId)) {
            File cached = cachedActiveModelDir;
            if (cached == null || cached.isDirectory()) return cached;
        }
        try {
            File directory = new File(getSpeechModelsRoot(), id);
            File resolved = containsValidVoskModelFiles(directory) && new File(directory, "model.json").isFile()
                ? directory
                : null;
            cachedActiveModelId = id;
            cachedActiveModelDir = resolved;
            activeSpeechModelCacheValid = true;
            return resolved;
        } catch (IOException error) { return null; }
    }
    private String getActiveSpeechModelId() {
        String id = speechModelPreferences().getString(ACTIVE_SPEECH_MODEL_ID, "");
        return id == null ? "" : id;
    }
    private boolean isDeviceUnderMemoryPressure() {
        Context context = getContext();
        if (context == null) return false;
        ActivityManager activityManager = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
        if (activityManager == null) return false;
        ActivityManager.MemoryInfo memoryInfo = new ActivityManager.MemoryInfo();
        activityManager.getMemoryInfo(memoryInfo);
        return activityManager.isLowRamDevice() || memoryInfo.lowMemory || memoryInfo.availMem < VOSK_MIN_WARMUP_AVAILABLE_BYTES;
    }
    private void configureVoskLoggingOnce() {
        if (voskLogConfigured.compareAndSet(false, true)) {
            try { LibVosk.setLogLevel(LogLevel.WARNINGS); } catch (Throwable ignored) {}
        }
    }
    private void emitSpeechModelState(String status, String activeModelId, long loadDurationMs) {
        JSObject event = new JSObject();
        event.put("status", status);
        event.put("activeModelId", activeModelId == null ? "" : activeModelId);
        event.put("loadDurationMs", loadDurationMs);
        notifyListeners("speechModelStateChanged", event);
    }
    private void scheduleSpeechModelWarmup(boolean force, long delayMs) {
        mainHandler.removeCallbacks(delayedWarmupRunnable);
        if (getActiveSpeechModelDirectory() == null) return;
        if (!force && isDeviceUnderMemoryPressure()) return;
        if (delayMs <= 0L) mainHandler.post(delayedWarmupRunnable);
        else mainHandler.postDelayed(delayedWarmupRunnable, delayMs);
    }
    private byte[] readAllBytes(InputStream input) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int count;
        while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
        return output.toByteArray();
    }
    private JSONObject readSpeechModelMetadata(File directory) throws Exception {
        try (InputStream input = new java.io.FileInputStream(new File(directory, "model.json"))) {
            return new JSONObject(new String(readAllBytes(input), StandardCharsets.UTF_8));
        }
    }
    private JSObject speechModelInfo(File directory) throws Exception {
        JSONObject metadata = readSpeechModelMetadata(directory);
        JSObject info = new JSObject();
        info.put("id", metadata.optString("id", directory.getName()));
        info.put("name", metadata.optString("name", directory.getName()));
        info.put("language", metadata.optString("language", "und"));
        info.put("sizeBytes", metadata.optLong("sizeBytes", 0));
        info.put("installedAt", metadata.optLong("installedAt", 0));
        return info;
    }
    private JSObject buildSpeechModelsState() throws Exception {
        JSObject result = new JSObject();
        JSArray models = new JSArray();
        File[] directories = getSpeechModelsRoot().listFiles();
        if (directories != null) for (File directory : directories) {
            if (!directory.isDirectory() || !containsValidVoskModelFiles(directory) || !new File(directory, "model.json").isFile()) continue;
            try { models.put(speechModelInfo(directory)); } catch (Exception ignored) {}
        }
        String activeId = getActiveSpeechModelId();
        result.put("models", models);
        result.put("activeModelId", activeId);
        result.put("engineStatus", activeId.isEmpty() ? "unloaded" : voskEngineState);
        result.put("loadDurationMs", lastVoskLoadDurationMs);
        return result;
    }
    @PluginMethod public void getSpeechModels(PluginCall call) {
        try { call.resolve(buildSpeechModelsState()); }
        catch (Exception error) { call.reject("خواندن فهرست مدل‌های تشخیص گفتار ناموفق بود.", null, error); }
    }
    @PluginMethod public void warmupSpeechModel(PluginCall call) {
        boolean force = Boolean.TRUE.equals(call.getBoolean("force", false));
        File activeModelDirectory = getActiveSpeechModelDirectory();
        String activeId = getActiveSpeechModelId();
        if (activeModelDirectory == null || activeId.isEmpty() || selectedSherpaDirectory() != null) {
            JSObject result = new JSObject();
            result.put("status", "unloaded");
            result.put("activeModelId", "");
            result.put("loadDurationMs", 0L);
            call.resolve(result);
            return;
        }
        String warmupGrammarJson;
        if (call.hasOption("grammarPhrases") || call.hasOption("useGrammarBias")) {
            boolean useGrammarBias = Boolean.TRUE.equals(call.getBoolean("useGrammarBias", true));
            warmupGrammarJson = useGrammarBias ? buildVoskGrammarJson(call.getArray("grammarPhrases")) : "";
            SharedPreferences.Editor editor = speechModelPreferences().edit();
            editor.putBoolean(AlwaysOnVoiceService.PREF_GRAMMAR_ENABLED, useGrammarBias);
            if (call.hasOption("grammarPhrases")) {
                editor.putString(AlwaysOnVoiceService.PREF_GRAMMAR_JSON, warmupGrammarJson);
            }
            editor.apply();
        } else {
            warmupGrammarJson = getPersistedWarmupGrammarJson();
        }
        if (AlwaysOnVoiceService.isRunning() && AlwaysOnVoiceService.hasSharedModelForPath(activeModelDirectory)) {
            voskEngineState = "ready";
            JSObject result = new JSObject();
            result.put("status", "ready");
            result.put("activeModelId", activeId);
            result.put("loadDurationMs", lastVoskLoadDurationMs);
            call.resolve(result);
            return;
        }
        if (!force && voskModel == null && isDeviceUnderMemoryPressure()) {
            JSObject result = new JSObject();
            result.put("status", voskEngineState);
            result.put("activeModelId", activeId);
            result.put("loadDurationMs", lastVoskLoadDurationMs);
            call.resolve(result);
            return;
        }
        mainHandler.removeCallbacks(backgroundReleaseRunnable);
        mainHandler.removeCallbacks(delayedWarmupRunnable);
        final String targetGrammarJson = warmupGrammarJson;
        submitVoskTask(() -> {
            try {
                ensureVoskModelAndRecognizerLoaded(activeModelDirectory, false, targetGrammarJson);
                JSObject result = new JSObject();
                result.put("status", voskEngineState);
                result.put("activeModelId", activeId);
                result.put("loadDurationMs", lastVoskLoadDurationMs);
                call.resolve(result);
            } catch (Exception error) {
                JSObject result = new JSObject();
                result.put("status", "unloaded");
                result.put("activeModelId", activeId);
                result.put("loadDurationMs", 0L);
                call.resolve(result);
            }
        });
    }
    private JSObject sileroState() {
        SileroVadGate.ModelInfo info = SileroVadGate.modelInfo(getContext());
        JSObject state = new JSObject();
        state.put("installed", !"none".equals(info.getSource()));
        state.put("source", info.getSource());
        state.put("sizeBytes", info.getSizeBytes());
        state.put("version", info.getVersion());
        state.put("recommendedVersion", SileroVadGate.RECOMMENDED_VERSION);
        return state;
    }

    @PluginMethod public void getSileroVadState(PluginCall call) {
        speechModelExecutor.execute(() -> {
            try { call.resolve(sileroState()); }
            catch (Exception error) { call.reject("بررسی مدل تشخیص گفتار عصبی ناموفق بود."); }
        });
    }

    @PluginMethod public void pickSileroVadModel(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        startActivityForResult(call, intent, "sileroVadFilePicked");
    }

    @ActivityCallback private void sileroVadFilePicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result == null || result.getResultCode() != Activity.RESULT_OK || result.getData() == null
                || result.getData().getData() == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }
        Uri uri = result.getData().getData();
        speechModelExecutor.execute(() -> {
            InputStream stream = null;
            try {
                if ("content".equals(uri.getScheme())) {
                    stream = getContext().getContentResolver().openInputStream(uri);
                }
                if (stream == null || !SileroVadGate.installModel(getContext(), stream)) {
                    call.reject("فایل انتخاب‌شده معتبر نیست؛ فایل silero_vad.onnx نسخهٔ v6.3 یا v5.1.2 را انتخاب کنید.");
                    return;
                }
                AlwaysOnVoiceService.requestConfigReload();
                JSObject state = sileroState();
                state.put("cancelled", false);
                call.resolve(state);
            } catch (Exception error) {
                call.reject("خواندن یا ذخیرهٔ فایل تشخیص گفتار عصبی ناموفق بود.");
            } finally {
                if (stream != null) try { stream.close(); } catch (IOException ignored) {}
            }
        });
    }

    @PluginMethod public void deleteSileroVadModel(PluginCall call) {
        speechModelExecutor.execute(() -> {
            try {
                SileroVadGate.deleteModel(getContext());
                AlwaysOnVoiceService.requestConfigReload();
                call.resolve(sileroState());
            } catch (Exception error) {
                call.reject("حذف مدل تشخیص گفتار عصبی ناموفق بود.");
            }
        });
    }

    private interface SherpaAction {
        void run(SherpaModelStore store) throws Exception;
    }

    private void withSherpaModels(PluginCall call, SherpaAction action) {
        speechModelExecutor.execute(() -> {
            try {
                SherpaModelStore store = new SherpaModelStore(getContext().getFilesDir(), speechModelPreferences());
                if (action != null) {
                    action.run(store);
                    reloadVoiceConfigIfRunning();
                }
                JSArray models = new JSArray();
                for (SherpaModelStore.Model model : store.models()) {
                    JSObject item = new JSObject();
                    item.put("id", model.getId());
                    item.put("name", model.getName());
                    item.put("kind", model.getKind());
                    item.put("sizeBytes", model.getSizeBytes());
                    item.put("active", model.getActive());
                    models.put(item);
                }
                JSObject state = new JSObject();
                state.put("models", models);
                state.put("activeEngine", store.activeEngine());
                state.put("supportsRecognition", true);
                call.resolve(state);
            } catch (IllegalArgumentException invalid) {
                call.reject(invalid.getMessage());
            } catch (Exception error) {
                call.reject("مدیریت مدل Sherpa-ONNX ناموفق بود؛ فایل و فضای خالی گوشی را بررسی کنید.");
            }
        });
    }

    @PluginMethod public void getSherpaModelsState(PluginCall call) {
        withSherpaModels(call, null);
    }
    @PluginMethod public void setSpeechEngine(PluginCall call) {
        withSherpaModels(call, store -> store.setEngine(call.getString("engine", "")));
    }
    @PluginMethod public void setActiveSherpaModel(PluginCall call) {
        withSherpaModels(call, store -> store.activate(call.getString("modelId", ""), getActiveSpeechModelDirectory() != null));
    }
    @PluginMethod public void deleteSherpaModel(PluginCall call) {
        withSherpaModels(call, store -> store.delete(call.getString("modelId", "")));
    }
    @PluginMethod public void pickSherpaModel(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        startActivityForResult(call, intent, "sherpaZipPicked");
    }
    @PluginMethod public void pickSherpaModelFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        startActivityForResult(call, intent, "sherpaFolderPicked");
    }
    @ActivityCallback private void sherpaZipPicked(PluginCall call, ActivityResult result) {
        importSherpa(call, result, false);
    }
    @ActivityCallback private void sherpaFolderPicked(PluginCall call, ActivityResult result) {
        importSherpa(call, result, true);
    }
    private void importSherpa(PluginCall call, ActivityResult result, boolean folder) {
        if (call == null) return;
        if (result == null || result.getResultCode() != Activity.RESULT_OK || result.getData() == null
                || result.getData().getData() == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }
        Uri uri = result.getData().getData();
        if (!"content".equals(uri.getScheme())) {
            call.reject("مسیر مدل انتخاب‌شده معتبر نیست.");
            return;
        }
        withSherpaModels(call, store -> {
            File staging = store.staging();
            try {
                String name = folder ? stageModelFolder(uri, staging) : stageModelZip(uri, staging);
                store.install(staging, name, Boolean.TRUE.equals(call.getBoolean("activate", false)),
                    getActiveSpeechModelDirectory() != null);
            } finally {
                deleteRecursively(staging);
            }
        });
    }

    @PluginMethod public void pickSpeechModel(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        startActivityForResult(call, intent, "speechModelFilePicked");
    }
    @ActivityCallback private void speechModelFilePicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result == null || result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject cancelled = new JSObject(); cancelled.put("cancelled", true); call.resolve(cancelled); return;
        }
        Uri selectedUri = result.getData().getData();
        boolean activate = Boolean.TRUE.equals(call.getBoolean("activate", false));
        speechModelExecutor.execute(() -> {
            try { JSObject imported = importSpeechModel(selectedUri, activate); imported.put("cancelled", false); call.resolve(imported); }
            catch (Exception error) { call.reject(error.getMessage() == null ? "واردکردن فایل ZIP مدل Vosk ناموفق بود." : error.getMessage(), null, error); }
        });
    }
    @PluginMethod public void pickSpeechModelFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        startActivityForResult(call, intent, "speechModelFolderPicked");
    }
    @ActivityCallback private void speechModelFolderPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result == null || result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject cancelled = new JSObject(); cancelled.put("cancelled", true); call.resolve(cancelled); return;
        }
        Uri treeUri = result.getData().getData();
        boolean activate = Boolean.TRUE.equals(call.getBoolean("activate", false));
        speechModelExecutor.execute(() -> {
            try { JSObject imported = importSpeechModelFolder(treeUri, activate); imported.put("cancelled", false); call.resolve(imported); }
            catch (Exception error) { call.reject(error.getMessage() == null ? "واردکردن پوشه مدل Vosk ناموفق بود." : error.getMessage(), null, error); }
        });
    }
    private String getDocumentDisplayName(Uri uri) {
        try (Cursor cursor = getContext().getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (index >= 0) return cursor.getString(index);
            }
        } catch (RuntimeException ignored) {}
        String segment = uri.getLastPathSegment();
        return segment == null ? "vosk-model" : segment;
    }
    private String getDocumentTreeDisplayName(Uri treeUri, String rootDocumentId) {
        try {
            Uri rootDocUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, rootDocumentId);
            String name = getDocumentDisplayName(rootDocUri);
            if (name != null && !name.trim().isEmpty()) return name.trim();
        } catch (RuntimeException ignored) {}
        if (rootDocumentId != null) {
            int cut = Math.max(rootDocumentId.lastIndexOf('/'), rootDocumentId.lastIndexOf(':'));
            String tail = cut >= 0 ? rootDocumentId.substring(cut + 1) : rootDocumentId;
            if (!tail.trim().isEmpty()) return tail.trim();
        }
        return "vosk-model";
    }
    private String safeModelId(String name) {
        String base = name == null ? "" : name.replaceFirst("(?i)\\.zip$", "").toLowerCase(Locale.ROOT)
            .replaceAll("[^a-z0-9_-]+", "-").replaceAll("^-+|-+$", "");
        return base.isEmpty() ? "vosk-model-" + System.currentTimeMillis() : base;
    }
    private String inferSpeechModelLanguage(String name) {
        if (name == null || name.isEmpty()) return "und";
        String padded = " " + name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", " ") + " ";
        if (padded.contains(" fa ") || padded.contains(" fa ir ") || padded.contains(" farsi ") || padded.contains(" persian ")) return "fa-IR";
        if (padded.contains(" en ") || padded.contains(" en us ") || padded.contains(" en gb ") || padded.contains(" english ")) return "en-US";
        return "und";
    }
    private File findVoskModelRoot(File directory, int maxDepth) {
        if (directory == null || !directory.isDirectory()) return null;
        if (containsValidVoskModelFiles(directory)) return directory;
        if (maxDepth <= 0) return null;
        File[] children = directory.listFiles();
        if (children == null) return null;
        for (File child : children) {
            if (!child.isDirectory()) continue;
            String name = child.getName();
            if ("__MACOSX".equals(name) || name.startsWith(".")) continue;
            File found = findVoskModelRoot(child, maxDepth - 1);
            if (found != null) return found;
        }
        return null;
    }
    private long directorySize(File directory) {
        long size = 0;
        File[] children = directory.listFiles();
        if (children != null) for (File child : children) size += child.isDirectory() ? directorySize(child) : child.length();
        return size;
    }
    private void cancelSpeechRecognitionOnMainThread() {
        Activity activity = getActivity();
        if (activity != null) activity.runOnUiThread(this::cancelActiveSpeechRecognition);
        else cancelActiveSpeechRecognition();
    }
    private JSObject finalizeImportedSpeechModel(File modelsRoot, File staging, String fallbackName, boolean activate) throws Exception {
        File modelRoot = findVoskModelRoot(staging, 3);
        if (modelRoot == null) {
            throw new IOException("این فایل یا پوشه یک مدل معتبر Vosk نیست. فایل‌های مدل آکوستیک (final.mdl)، پیکربندی (conf) و گراف تشخیص گفتار (graph) پیدا نشدند.");
        }
        String displayName = modelRoot == staging ? fallbackName : modelRoot.getName();
        String cleanName = displayName == null ? "vosk-model" : displayName.replaceFirst("(?i)\\.zip$", "").trim();
        if (cleanName.isEmpty()) cleanName = "vosk-model";
        String id = safeModelId(cleanName);
        File destination = new File(modelsRoot, id); int suffix = 2;
        while (destination.exists()) destination = new File(modelsRoot, id + "-" + suffix++);
        if (!modelRoot.renameTo(destination)) throw new IOException("انتقال مدل به حافظه خصوصی برنامه ناموفق بود.");
        deleteRecursively(staging);
        JSONObject metadata = new JSONObject();
        metadata.put("id", destination.getName());
        metadata.put("name", cleanName);
        metadata.put("language", inferSpeechModelLanguage(cleanName));
        metadata.put("sizeBytes", directorySize(destination));
        metadata.put("installedAt", System.currentTimeMillis());
        try (FileOutputStream output = new FileOutputStream(new File(destination, "model.json"))) {
            output.write(metadata.toString().getBytes(StandardCharsets.UTF_8));
        }
        if (activate) {
            speechModelPreferences().edit().putString(ACTIVE_SPEECH_MODEL_ID, destination.getName()).apply();
            AlwaysOnVoiceService.requestConfigReload();
            invalidateActiveSpeechModelCache();
            cancelSpeechRecognitionOnMainThread();
            submitVoskTask(this::releaseLoadedVoskModel);
            scheduleSpeechModelWarmup(false, 250L);
        } else {
            invalidateActiveSpeechModelCache();
        }
        return speechModelInfo(destination);
    }
    private JSObject importSpeechModel(Uri uri, boolean activate) throws Exception {
        File modelsRoot = getSpeechModelsRoot();
        File staging = new File(modelsRoot, ".import-" + UUID.randomUUID().toString());
        if (!staging.mkdirs()) throw new IOException("آماده‌سازی فضای موقت مدل ناموفق بود.");
        try {
            return finalizeImportedSpeechModel(modelsRoot, staging, stageModelZip(uri, staging), activate);
        } catch (Exception error) { deleteRecursively(staging); throw error; }
    }
    private String stageModelZip(Uri uri, File staging) throws IOException {
        long expandedBytes = 0;
        int entryCount = 0;
        try (InputStream source = getContext().getContentResolver().openInputStream(uri)) {
            if (source == null) throw new IOException("باز کردن فایل انتخاب‌شده ناموفق بود.");
            try (ZipInputStream zip = new ZipInputStream(new BufferedInputStream(source, MODEL_IO_BUFFER_BYTES))) {
                ZipEntry entry; byte[] buffer = new byte[MODEL_IO_BUFFER_BYTES];
                String stagingPath = staging.getCanonicalPath() + File.separator;
                while ((entry = zip.getNextEntry()) != null) {
                    if (++entryCount > MAX_MODEL_ZIP_ENTRIES) throw new IOException("تعداد فایل‌های داخل ZIP بیش از حد مجاز است.");
                    String entryName = entry.getName() == null ? "" : entry.getName().replace('\\', '/');
                    while (entryName.startsWith("./")) entryName = entryName.substring(2);
                    if (entryName.isEmpty() || ".".equals(entryName)) { zip.closeEntry(); continue; }
                    if (entryName.startsWith("/") || entryName.matches("^[A-Za-z]:.*")) throw new IOException("فایل ZIP شامل مسیر ناامن است.");
                    if (entryName.split("/", 33).length > 32) throw new IOException("مسیر مدل بیش از حد طولانی است.");
                    for (String part : entryName.split("/")) if ("..".equals(part)) throw new IOException("فایل ZIP شامل مسیر ناامن است.");
                    File target = new File(staging, entryName);
                    if (!target.getCanonicalPath().startsWith(stagingPath)) throw new IOException("فایل ZIP شامل مسیر خارج از پوشه مدل است.");
                    if (entry.isDirectory()) {
                        if (!target.isDirectory() && !target.mkdirs()) throw new IOException("ساخت پوشه موقت برای مدل ناموفق بود.");
                    } else {
                        File parent = target.getParentFile();
                        if (parent != null && !parent.isDirectory() && !parent.mkdirs()) throw new IOException("ساخت پوشه موقت برای مدل ناموفق بود.");
                        try (BufferedOutputStream output = new BufferedOutputStream(new FileOutputStream(target), MODEL_IO_BUFFER_BYTES)) {
                            int count;
                            while ((count = zip.read(buffer)) != -1) {
                                expandedBytes += count;
                                if (expandedBytes > MAX_MODEL_EXPANDED_BYTES) throw new IOException("حجم مدل استخراج‌شده از سقف مجاز ۱.۵ گیگابایت بیشتر است.");
                                output.write(buffer, 0, count);
                            }
                        }
                    }
                    zip.closeEntry();
                }
            }
            if (entryCount == 0) throw new IOException("فایل انتخاب‌شده یک آرشیو ZIP معتبر نیست یا خالی است.");
            return getDocumentDisplayName(uri);
        }
    }
    private void copyDocumentTree(Uri treeUri, String documentId, File targetDirectory, String stagingPath, int[] counters, long[] copiedBytes, int depth) throws IOException {
        if (depth > 32) throw new IOException("تعداد پوشه‌های تو‌در‌تو بیش از حد مجاز است.");
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, documentId);
        String[] projection = new String[] {
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE
        };
        try (Cursor cursor = getContext().getContentResolver().query(childrenUri, projection, null, null, null)) {
            if (cursor == null) return;
            int idIndex = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID);
            int nameIndex = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
            int mimeIndex = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE);
            byte[] buffer = new byte[MODEL_IO_BUFFER_BYTES];
            while (cursor.moveToNext()) {
                if (++counters[0] > MAX_MODEL_ZIP_ENTRIES) throw new IOException("تعداد فایل‌های داخل پوشه مدل بیش از حد مجاز است.");
                String childId = idIndex >= 0 ? cursor.getString(idIndex) : null;
                String childName = nameIndex >= 0 ? cursor.getString(nameIndex) : null;
                String mimeType = mimeIndex >= 0 ? cursor.getString(mimeIndex) : "";
                if (childId == null || childName == null || childName.isEmpty() || ".".equals(childName) || "..".equals(childName) || childName.contains("/") || childName.contains("\\") || "__MACOSX".equals(childName)) continue;
                File target = new File(targetDirectory, childName);
                if (!target.getCanonicalPath().startsWith(stagingPath)) throw new IOException("پوشه انتخاب‌شده شامل مسیر نامعتبر است.");
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mimeType)) {
                    if (!target.isDirectory() && !target.mkdirs()) throw new IOException("ساخت پوشه موقت برای مدل ناموفق بود.");
                    copyDocumentTree(treeUri, childId, target, stagingPath, counters, copiedBytes, depth + 1);
                } else {
                    Uri fileUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, childId);
                    try (InputStream rawInput = getContext().getContentResolver().openInputStream(fileUri)) {
                        if (rawInput == null) continue;
                        try (
                            BufferedInputStream input = new BufferedInputStream(rawInput, MODEL_IO_BUFFER_BYTES);
                            BufferedOutputStream output = new BufferedOutputStream(new FileOutputStream(target), MODEL_IO_BUFFER_BYTES)
                        ) {
                            int count;
                            while ((count = input.read(buffer)) != -1) {
                                copiedBytes[0] += count;
                                if (copiedBytes[0] > MAX_MODEL_EXPANDED_BYTES) throw new IOException("حجم مدل از سقف مجاز ۱.۵ گیگابایت بیشتر است.");
                                output.write(buffer, 0, count);
                            }
                        }
                    }
                }
            }
        }
    }
    private JSObject importSpeechModelFolder(Uri treeUri, boolean activate) throws Exception {
        File modelsRoot = getSpeechModelsRoot();
        File staging = new File(modelsRoot, ".import-" + UUID.randomUUID().toString());
        if (!staging.mkdirs()) throw new IOException("آماده‌سازی فضای موقت مدل ناموفق بود.");
        try {
            return finalizeImportedSpeechModel(modelsRoot, staging, stageModelFolder(treeUri, staging), activate);
        } catch (Exception error) { deleteRecursively(staging); throw error; }
    }
    private String stageModelFolder(Uri treeUri, File staging) throws IOException {
        String rootDocumentId = DocumentsContract.getTreeDocumentId(treeUri);
        if (rootDocumentId == null || rootDocumentId.isEmpty()) throw new IOException("پوشه انتخاب‌شده قابل خواندن نیست.");
        String stagingPath = staging.getCanonicalPath() + File.separator;
        int[] counters = new int[] { 0 };
        copyDocumentTree(treeUri, rootDocumentId, staging, stagingPath, counters, new long[] { 0L }, 0);
        if (counters[0] == 0) throw new IOException("پوشه انتخاب‌شده خالی است.");
        return getDocumentTreeDisplayName(treeUri, rootDocumentId);
    }
    private void deleteRecursively(File file) {
        if (file == null || !file.exists()) return;
        File[] children = file.listFiles();
        if (children != null) for (File child : children) deleteRecursively(child);
        file.delete();
    }
    private void stopAlwaysOnServiceQuietly() {
        if (!AlwaysOnVoiceService.isRunning()) return;
        Context context = getContext();
        if (context == null) return;
        try {
            Intent stopIntent = new Intent(context, AlwaysOnVoiceService.class);
            stopIntent.setAction(AlwaysOnVoiceService.ACTION_STOP);
            context.startService(stopIntent);
        } catch (RuntimeException ignored) {
            try {
                context.stopService(new Intent(context, AlwaysOnVoiceService.class));
            } catch (RuntimeException ignoredAgain) {}
        }
    }
    @PluginMethod public void setActiveSpeechModel(PluginCall call) {
        String modelId = call.getString("modelId", "");
        if (modelId == null) modelId = "";
        if (!modelId.isEmpty()) {
            if (modelId.contains("/") || modelId.contains("\\") || modelId.startsWith(".")) { call.reject("شناسه مدل گفتار نامعتبر است."); return; }
            try {
                File directory = new File(getSpeechModelsRoot(), modelId);
                if (!containsValidVoskModelFiles(directory) || !new File(directory, "model.json").isFile()) { call.reject("مدل انتخاب‌شده نصب نیست یا فایل‌های آن ناقص است."); return; }
            } catch (IOException error) { call.reject("دسترسی به حافظه مدل‌های گفتار ناموفق بود.", null, error); return; }
            speechModelPreferences().edit().putString(ACTIVE_SPEECH_MODEL_ID, modelId).apply();
        } else speechModelPreferences().edit().remove(ACTIVE_SPEECH_MODEL_ID).apply();
        invalidateActiveSpeechModelCache();
        if (selectedSherpaDirectory() != null) AlwaysOnVoiceService.requestConfigReload();
        else stopAlwaysOnServiceQuietly();
        cancelSpeechRecognitionOnMainThread();
        submitVoskTask(this::releaseLoadedVoskModel);
        if (!modelId.isEmpty()) {
            scheduleSpeechModelWarmup(false, 250L);
        }
        JSObject result = new JSObject(); result.put("activeModelId", modelId); call.resolve(result);
    }
    @PluginMethod public void deleteSpeechModel(PluginCall call) {
        String modelId = call.getString("modelId");
        if (modelId == null || modelId.isEmpty() || modelId.contains("/") || modelId.contains("\\") || modelId.startsWith(".")) { call.reject("شناسه مدل گفتار نامعتبر است."); return; }
        boolean wasActive = modelId.equals(getActiveSpeechModelId());
        if (wasActive) {
            speechModelPreferences().edit().remove(ACTIVE_SPEECH_MODEL_ID).apply();
            if (selectedSherpaDirectory() != null) AlwaysOnVoiceService.requestConfigReload();
            else stopAlwaysOnServiceQuietly();
        }
        invalidateActiveSpeechModelCache();
        cancelSpeechRecognitionOnMainThread();
        submitVoskTask(() -> {
            if (wasActive || loadedVoskModelPath.endsWith(File.separator + modelId)) {
                releaseLoadedVoskModel();
            }
            try { deleteRecursively(new File(getSpeechModelsRoot(), modelId)); call.resolve(buildSpeechModelsState()); }
            catch (Exception error) { call.reject("حذف مدل گفتار ناموفق بود.", null, error); }
        });
    }
    private String getPersistedWarmupGrammarJson() {
        SharedPreferences prefs = speechModelPreferences();
        if (!prefs.getBoolean(AlwaysOnVoiceService.PREF_GRAMMAR_ENABLED, true)) {
            return "";
        }
        String stored = prefs.getString(AlwaysOnVoiceService.PREF_GRAMMAR_JSON, "");
        return stored == null || stored.isEmpty() || "[]".equals(stored) ? VoiceAudioDsp.FALLBACK_GRAMMAR : stored;
    }
    private String cleanVoskText(String raw) {
        return VoiceAudioDsp.cleanVoskText(raw);
    }
    private String parseVoskTranscript(String payload, String field) {
        try {
            JSONObject obj = new JSONObject(payload == null ? "{}" : payload);
            if ("text".equals(field)) {
                JSONArray alts = obj.optJSONArray("alternatives");
                if (alts != null && alts.length() > 0) {
                    for (int i = 0; i < alts.length(); i++) {
                        JSONObject item = alts.optJSONObject(i);
                        String text = item == null ? "" : cleanVoskText(item.optString("text", ""));
                        if (!text.isEmpty()) return text;
                    }
                }
            }
            return cleanVoskText(obj.optString(field, ""));
        } catch (Exception ignored) { return ""; }
    }
    private List<String> parseVoskAlternatives(String payload) {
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
            String fallback = cleanVoskText(obj.optString("text", ""));
            if (!fallback.isEmpty() && seen.add(fallback)) {
                out.add(fallback);
            }
        } catch (Exception ignored) {}
        return out;
    }
    private String buildVoskGrammarJson(JSArray phrases) {
        return VoiceAudioDsp.buildGrammarJson(phrases);
    }
    private Recognizer createConfiguredVoskRecognizer(Model model, String grammarJson) throws IOException {
        Recognizer recognizer = grammarJson != null && !grammarJson.isEmpty()
            ? new Recognizer(model, 16000.0f, grammarJson) : new Recognizer(model, 16000.0f);
        recognizer.setWords(false);
        recognizer.setPartialWords(false);
        recognizer.setMaxAlternatives(5);
        return recognizer;
    }
    private void ensureVoskModelAndRecognizerLoaded(File modelDirectory, boolean forActiveRecognition, String grammarJson) throws IOException {
        try {
            Process.setThreadPriority(forActiveRecognition ? Process.THREAD_PRIORITY_AUDIO : Process.THREAD_PRIORITY_BACKGROUND);
        } catch (RuntimeException ignored) {}
        configureVoskLoggingOnce();
        String modelPath = modelDirectory.getCanonicalPath();
        String activeId = getActiveSpeechModelId();
        String desiredGrammar = grammarJson == null ? "" : grammarJson;
        boolean hasGrammar = !desiredGrammar.isEmpty();
        String desiredSignature = VoiceAudioDsp.computeGrammarSignature(hasGrammar, desiredGrammar);
        if (voskModel != null && modelPath.equals(loadedVoskModelPath)) {
            if (voskRecognizer != null && desiredSignature.equals(loadedVoskGrammarKey)) {
                if (forActiveRecognition) {
                    voskRecognizer.reset();
                }
            } else {
                Recognizer prevRecognizer = voskRecognizer;
                voskRecognizer = null;
                if (prevRecognizer != null) {
                    try { prevRecognizer.close(); } catch (RuntimeException ignored) {}
                }
                long buildStart = SystemClock.elapsedRealtime();
                voskRecognizer = createConfiguredVoskRecognizer(voskModel, desiredGrammar);
                loadedVoskGrammarKey = desiredSignature;
                VoiceAudioDsp.recordWarmGrammarState(hasGrammar, Math.max(0L, SystemClock.elapsedRealtime() - buildStart));
            }
            if (!"ready".equals(voskEngineState)) {
                voskEngineState = "ready";
                emitSpeechModelState("ready", activeId, lastVoskLoadDurationMs);
            }
            return;
        }
        releaseLoadedVoskModelInternal(false);
        voskEngineState = "loading";
        emitSpeechModelState("loading", activeId, 0L);
        long startedAt = SystemClock.elapsedRealtime();
        Model loadedModel = null;
        Recognizer loadedRecognizer = null;
        try {
            loadedModel = AlwaysOnVoiceService.acquireSharedModel(modelPath);
            long buildStart = SystemClock.elapsedRealtime();
            loadedRecognizer = createConfiguredVoskRecognizer(loadedModel, desiredGrammar);
            VoiceAudioDsp.recordWarmGrammarState(hasGrammar, Math.max(0L, SystemClock.elapsedRealtime() - buildStart));
            voskModel = loadedModel;
            voskRecognizer = loadedRecognizer;
            loadedVoskModelPath = modelPath;
            loadedVoskGrammarKey = desiredSignature;
            lastVoskLoadDurationMs = Math.max(1L, SystemClock.elapsedRealtime() - startedAt);
            voskEngineState = "ready";
            emitSpeechModelState("ready", activeId, lastVoskLoadDurationMs);
        } catch (Exception error) {
            if (loadedRecognizer != null) try { loadedRecognizer.close(); } catch (RuntimeException ignored) {}
            if (loadedModel != null) AlwaysOnVoiceService.releaseSharedModel(loadedModel);
            voskRecognizer = null;
            voskModel = null;
            loadedVoskModelPath = "";
            loadedVoskGrammarKey = "";
            lastVoskLoadDurationMs = 0L;
            VoiceAudioDsp.recordWarmGrammarState(false, 0L);
            voskEngineState = "unloaded";
            emitSpeechModelState("unloaded", activeId, 0L);
            if (error instanceof IOException) throw (IOException) error;
            throw new IOException("Could not initialize Vosk speech model.", error);
        }
    }
    /** Serialized with Vosk work so a failed offline decode can retry the same PCM, not reopen the mic. */
    private final class SherpaPushToTalk implements Runnable {
        final AtomicBoolean stop = new AtomicBoolean(false);
        final PluginCall startCall;
        final int generation, client;
        final File directory;
        final String grammar;
        volatile AudioRecord activeRecord;
        boolean started;

        SherpaPushToTalk(PluginCall call, int generation, int client, File directory) {
            this.startCall = call;
            this.generation = generation;
            this.client = client;
            this.directory = directory;
            grammar = Boolean.TRUE.equals(call.getBoolean("useGrammarBias", true))
                ? buildVoskGrammarJson(call.getArray("grammarPhrases")) : "";
        }

        private boolean current() {
            return manualSherpa == this && generation == speechSessionGeneration && client == speechClientSessionId;
        }

        void requestStop() {
            stop.set(true);
            AudioRecord rec = activeRecord;
            if (rec != null) {
                try { rec.stop(); } catch (RuntimeException ignored) {}
            }
        }

        private void capture(VoiceAudioDsp.ManualPcm pcm) throws Exception {
            long deadline = SystemClock.elapsedRealtime() + 2000L;
            while (current() && AlwaysOnVoiceService.microphoneBusy() && SystemClock.elapsedRealtime() < deadline) {
                Thread.sleep(10L);
            }
            if (!current() || AlwaysOnVoiceService.microphoneBusy()) throw new IOException("Microphone busy");
            AudioManager manager = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            int min = AudioRecord.getMinBufferSize(16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            AudioRecord record = AlwaysOnVoiceService.createAudioRecord(Math.max(min * 4, 8192), manager, stop);
            if (record == null) throw new IOException("Microphone unavailable");
            activeRecord = record;
            try {
                if (!current()) return;
                JSObject result = new JSObject();
                result.put("started", true);
                result.put("sessionId", client);
                started = true;
                startCall.resolve(result);
                short[] frame = new short[512];
                int filled = 0;
                long timeout = SystemClock.elapsedRealtime() + 13000L;
                while (current() && !stop.get() && SystemClock.elapsedRealtime() < timeout) {
                    int count = record.read(frame, filled, frame.length - filled);
                    if (count < 0) {
                        if (stop.get()) break;
                        throw new IOException("Audio read failed");
                    }
                    if (count == 0) continue;
                    filled += count;
                    if (filled == frame.length) {
                        filled = 0;
                        if (pcm.append(frame, frame.length)) break;
                    }
                }
                if (filled > 0 && current()) pcm.append(frame, filled);
            } finally {
                activeRecord = null;
                AlwaysOnVoiceService.closeRecorder(record);
            }
        }

        private String transcribe(short[] samples, int length, double noiseFloorSq) throws IOException {
            SherpaAsrEngine engine = SherpaSessions.acquire(directory);
            if (engine != null) {
                try {
                    String text = engine.transcribePcm16(samples, 0, length, noiseFloorSq);
                    if (engine.isAvailable()) return text;
                } finally {
                    SherpaSessions.release(engine);
                }
            }
            File fallback = getActiveSpeechModelDirectory();
            if (!current() || fallback == null) throw new IOException("Local speech engine unavailable");
            ensureVoskModelAndRecognizerLoaded(fallback, true, grammar);
            Recognizer full = voskRecognizer;
            try {
                boolean endpoint = full.acceptWaveForm(samples, length);
                return parseVoskTranscript(endpoint ? full.getResult() : full.getFinalResult(), "text");
            } finally {
                full.reset();
            }
        }

        @Override public void run() {
            VoiceAudioDsp.ManualPcm pcm = new VoiceAudioDsp.ManualPcm();
            try {
                capture(pcm);
                if (!current()) {
                    if (!started) startCall.reject("Speech recognition start was cancelled.");
                    return;
                }
                String text = pcm.getLength() == 0 ? "" : transcribe(pcm.getSamples(), pcm.getLength(), pcm.getNoiseFloorSq());
                mainHandler.post(() -> complete(text));
            } catch (Exception | LinkageError error) {
                mainHandler.post(() -> complete(null));
            } finally {
                java.util.Arrays.fill(pcm.getSamples(), (short) 0);
            }
        }

        private void complete(String text) {
            if (!started) startCall.reject("راه‌اندازی میکروفون برای تشخیص گفتار ناموفق بود.");
            if (!current()) return;
            manualSherpa = null;
            speechSessionGeneration++;
            speechClientSessionId = 0;
            JSObject event = new JSObject();
            event.put("sessionId", client);
            if (text == null) {
                String message = "تشخیص گفتار ناموفق بود؛ مدل و دسترسی میکروفون را بررسی کنید.";
                event.put("code", -1);
                event.put("error", message);
                if (started) notifyListeners("speechRecognitionError", event);
                rejectPendingSpeechStopCall(message);
                return;
            }
            lastFinalSpeechTranscript = text;
            if (!text.isEmpty()) {
                lastFinalSpeechAlternatives = java.util.Collections.singletonList(text);
                JSArray alternatives = new JSArray();
                alternatives.put(text);
                event.put("transcript", text);
                event.put("alternatives", alternatives);
                notifyListeners("speechRecognitionResult", event);
            }
            resolvePendingSpeechStopCall(text);
            AlwaysOnVoiceService.setPausedForPushToTalk(false);
        }
    }

    private void startVoskSpeechRecognition(PluginCall call, int clientSessionId, int sessionId, File modelDirectory) {
        mainHandler.removeCallbacks(backgroundReleaseRunnable);
        mainHandler.removeCallbacks(delayedWarmupRunnable);
        boolean useGrammarBias = Boolean.TRUE.equals(call.getBoolean("useGrammarBias", true));
        String grammarJson = useGrammarBias ? buildVoskGrammarJson(call.getArray("grammarPhrases")) : "";
        submitVoskTask(() -> {
            SpeechService service = null;
            try {
                ensureVoskModelAndRecognizerLoaded(modelDirectory, true, grammarJson);
                if (sessionId != speechSessionGeneration || clientSessionId != speechClientSessionId) {
                    AlwaysOnVoiceService.setPausedForPushToTalk(false);
                    call.reject("Speech recognition start was cancelled.");
                    return;
                }
                Recognizer recognizer = voskRecognizer;
                if (recognizer == null) throw new IOException("Vosk recognizer is unavailable.");
                service = new SpeechService(recognizer, 16000.0f);
                voskSpeechService = service;
                boolean started = service.startListening(new org.vosk.android.RecognitionListener() {
                    @Override public void onPartialResult(String hypothesis) {
                        if (sessionId != speechSessionGeneration || clientSessionId != speechClientSessionId) return;
                        String partial = parseVoskTranscript(hypothesis, "partial");
                        String combined = (lastFinalSpeechTranscript + " " + partial).trim();
                        if (!combined.isEmpty() && !combined.equals(lastEmittedPartialTranscript)) {
                            lastEmittedPartialTranscript = combined;
                            JSObject event = new JSObject(); event.put("transcript", combined); event.put("sessionId", clientSessionId);
                            notifyListeners("speechRecognitionPartialResult", event);
                        }
                    }
                    @Override public void onResult(String hypothesis) {
                        if (sessionId != speechSessionGeneration || clientSessionId != speechClientSessionId) return;
                        List<String> alts = parseVoskAlternatives(hypothesis);
                        String transcript = alts.isEmpty() ? "" : alts.get(0);
                        if (!transcript.isEmpty()) {
                            String prefix = lastFinalSpeechTranscript;
                            lastFinalSpeechTranscript = (prefix + " " + transcript).trim();
                            List<String> mergedAlts = new ArrayList<>();
                            for (String alt : alts) {
                                String merged = (prefix + " " + alt).trim();
                                if (!merged.isEmpty() && !mergedAlts.contains(merged)) {
                                    mergedAlts.add(merged);
                                }
                            }
                            lastFinalSpeechAlternatives = mergedAlts;
                            if (!lastFinalSpeechTranscript.equals(lastEmittedPartialTranscript)) {
                                lastEmittedPartialTranscript = lastFinalSpeechTranscript;
                                JSObject event = new JSObject(); event.put("transcript", lastFinalSpeechTranscript); event.put("sessionId", clientSessionId);
                                notifyListeners("speechRecognitionPartialResult", event);
                            }
                        }
                    }
                    @Override public void onFinalResult(String hypothesis) {
                        if (sessionId != speechSessionGeneration || clientSessionId != speechClientSessionId) return;
                        long stopRequestedAt = voskStopRequestedAtMs;
                        if (stopRequestedAt > 0L) {
                            voskStopRequestedAtMs = 0L;
                            VoiceAudioDsp.recordRecognizeLatencyMs(Math.max(1L, SystemClock.elapsedRealtime() - stopRequestedAt));
                        }
                        List<String> alts = parseVoskAlternatives(hypothesis);
                        String prefix = lastFinalSpeechTranscript;
                        if (!alts.isEmpty()) {
                            lastFinalSpeechTranscript = (prefix + " " + alts.get(0)).trim();
                            List<String> mergedAlts = new ArrayList<>();
                            for (String alt : alts) {
                                String merged = (prefix + " " + alt).trim();
                                if (!merged.isEmpty() && !mergedAlts.contains(merged)) {
                                    mergedAlts.add(merged);
                                }
                            }
                            lastFinalSpeechAlternatives = mergedAlts;
                        }
                        if (!lastFinalSpeechTranscript.isEmpty()) {
                            JSObject event = new JSObject();
                            event.put("transcript", lastFinalSpeechTranscript);
                            JSArray altArray = new JSArray();
                            for (String alt : lastFinalSpeechAlternatives) {
                                altArray.put(alt);
                            }
                            event.put("alternatives", altArray);
                            event.put("sessionId", clientSessionId);
                            notifyListeners("speechRecognitionResult", event);
                        }
                        resolvePendingSpeechStopCall(lastFinalSpeechTranscript);
                        speechSessionGeneration++; speechClientSessionId = 0; scheduleVoskSessionRelease();
                    }
                    @Override public void onError(Exception error) {
                        if (sessionId != speechSessionGeneration || clientSessionId != speechClientSessionId) return;
                        JSObject event = new JSObject(); event.put("code", -1);
                        event.put("error", "تشخیص گفتار با مدل محلی ناموفق بود. مدل را بررسی و دوباره تلاش کنید.");
                        event.put("sessionId", clientSessionId); notifyListeners("speechRecognitionError", event);
                        rejectPendingSpeechStopCall("تشخیص گفتار با مدل محلی ناموفق بود.");
                        speechSessionGeneration++; speechClientSessionId = 0; scheduleVoskSessionRelease();
                    }
                    @Override public void onTimeout() {
                        if (sessionId != speechSessionGeneration || clientSessionId != speechClientSessionId) return;
                        resolvePendingSpeechStopCall(lastFinalSpeechTranscript);
                        speechSessionGeneration++; speechClientSessionId = 0; scheduleVoskSessionRelease();
                    }
                });
                if (!started) throw new IOException("Vosk speech service could not start.");
                if (sessionId != speechSessionGeneration || clientSessionId != speechClientSessionId) {
                    voskSpeechService = null;
                    try { service.cancel(); } catch (RuntimeException ignored) {}
                    try { service.shutdown(); } catch (RuntimeException ignored) {}
                    try { recognizer.reset(); } catch (RuntimeException ignored) {}
                    AlwaysOnVoiceService.setPausedForPushToTalk(false);
                    call.reject("Speech recognition start was cancelled.");
                    return;
                }
                JSObject result = new JSObject(); result.put("started", true); result.put("sessionId", clientSessionId); call.resolve(result);
            } catch (Exception error) {
                if (service != null) {
                    if (voskSpeechService == service) voskSpeechService = null;
                    try { service.cancel(); } catch (RuntimeException ignored) {}
                    try { service.shutdown(); } catch (RuntimeException ignored) {}
                }
                if (sessionId == speechSessionGeneration && clientSessionId == speechClientSessionId) {
                    speechSessionGeneration++; speechClientSessionId = 0;
                }
                AlwaysOnVoiceService.setPausedForPushToTalk(false);
                call.reject("Could not start the local Vosk speech engine. Check the installed model and microphone permission.", null, error);
            }
        });
    }
    private void scheduleVoskSessionRelease() {
        SpeechService service = voskSpeechService;
        voskSpeechService = null;
        AlwaysOnVoiceService.setPausedForPushToTalk(false);
        submitVoskTask(() -> {
            if (service != null) try { service.shutdown(); } catch (RuntimeException ignored) {}
            Recognizer warmRecognizer = voskRecognizer;
            if (warmRecognizer != null && voskSpeechService == null) {
                try { warmRecognizer.reset(); } catch (RuntimeException ignored) {}
            }
        });
    }
    private void releaseLoadedVoskModel() {
        releaseLoadedVoskModelInternal(true);
    }
    private void releaseLoadedVoskModelInternal(boolean emitEvent) {
        SpeechService service = voskSpeechService;
        voskSpeechService = null;
        if (service != null) {
            try { service.cancel(); } catch (RuntimeException ignored) {}
            try { service.shutdown(); } catch (RuntimeException ignored) {}
        }
        Recognizer recognizer = voskRecognizer;
        voskRecognizer = null;
        if (recognizer != null) try { recognizer.close(); } catch (RuntimeException ignored) {}
        Model model = voskModel;
        voskModel = null;
        loadedVoskModelPath = "";
        loadedVoskGrammarKey = "";
        lastVoskLoadDurationMs = 0L;
        voskStopRequestedAtMs = 0L;
        VoiceAudioDsp.recordWarmGrammarState(false, 0L);
        if (model != null) AlwaysOnVoiceService.releaseSharedModel(model);
        boolean stateChanged = !"unloaded".equals(voskEngineState);
        voskEngineState = "unloaded";
        if (emitEvent && stateChanged) {
            emitSpeechModelState("unloaded", getActiveSpeechModelId(), 0L);
        }
    }

    private boolean isBatteryOptimizationExemptInternal() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        Context context = getContext();
        if (context == null) return false;
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(context.getPackageName());
    }

    @PluginMethod
    public void isIgnoringBatteryOptimizations(PluginCall call) {
        JSObject result = new JSObject();
        result.put("ignored", isBatteryOptimizationExemptInternal());
        call.resolve(result);
    }

    @PluginMethod
    public void requestBatteryOptimizationExemption(PluginCall call) {
        runOnMainThread(call, () -> {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
                JSObject result = new JSObject();
                result.put("opened", false);
                result.put("ignored", true);
                call.resolve(result);
                return;
            }
            Context context = getContext();
            if (isBatteryOptimizationExemptInternal()) {
                JSObject result = new JSObject();
                result.put("opened", false);
                result.put("ignored", true);
                call.resolve(result);
                return;
            }
            try {
                Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + context.getPackageName()));
                getActivity().startActivity(intent);
                JSObject result = new JSObject();
                result.put("opened", true);
                result.put("ignored", false);
                call.resolve(result);
            } catch (RuntimeException primaryError) {
                try {
                    Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                    getActivity().startActivity(fallback);
                    JSObject result = new JSObject();
                    result.put("opened", true);
                    result.put("ignored", false);
                    call.resolve(result);
                } catch (RuntimeException secondaryError) {
                    call.reject("باز کردن تنظیمات بهینه‌سازی باتری اندروید ناموفق بود.");
                }
            }
        });
    }

    private boolean isAggressiveOemManufacturer() {
        String brand = ((Build.MANUFACTURER == null ? "" : Build.MANUFACTURER) + " "
            + (Build.BRAND == null ? "" : Build.BRAND)).toLowerCase(Locale.US);
        return brand.contains("xiaomi")
            || brand.contains("redmi")
            || brand.contains("poco")
            || brand.contains("samsung")
            || brand.contains("huawei")
            || brand.contains("honor")
            || brand.contains("oppo")
            || brand.contains("realme")
            || brand.contains("oneplus")
            || brand.contains("vivo");
    }

    @PluginMethod
    public void openOemBackgroundSettings(PluginCall call) {
        runOnMainThread(call, () -> {
            Context context = getContext();
            if (context == null || getActivity() == null) {
                call.reject("دسترسی به تنظیمات دستگاه در این لحظه ممکن نیست.");
                return;
            }
            String brand = ((Build.MANUFACTURER == null ? "" : Build.MANUFACTURER) + " "
                + (Build.BRAND == null ? "" : Build.BRAND)).toLowerCase(Locale.US);

            List<Intent> candidates = new ArrayList<>();
            if (brand.contains("xiaomi") || brand.contains("redmi") || brand.contains("poco")) {
                candidates.add(new Intent().setComponent(new ComponentName(
                    "com.miui.securitycenter",
                    "com.miui.permcenter.autostart.AutoStartManagementActivity"
                )));
                candidates.add(new Intent().setComponent(new ComponentName(
                    "com.miui.powerkeeper",
                    "com.miui.powerkeeper.ui.HiddenAppsConfigActivity"
                )).putExtra("package_name", context.getPackageName()));
            } else if (brand.contains("samsung")) {
                candidates.add(new Intent().setComponent(new ComponentName(
                    "com.samsung.android.lool",
                    "com.samsung.android.sm.battery.ui.BatteryActivity"
                )));
                candidates.add(new Intent().setComponent(new ComponentName(
                    "com.samsung.android.sm",
                    "com.samsung.android.sm.battery.ui.BatteryActivity"
                )));
            } else if (brand.contains("huawei") || brand.contains("honor")) {
                candidates.add(new Intent().setComponent(new ComponentName(
                    "com.huawei.systemmanager",
                    "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"
                )));
                candidates.add(new Intent().setComponent(new ComponentName(
                    "com.huawei.systemmanager",
                    "com.huawei.systemmanager.optimize.process.ProtectActivity"
                )));
            } else if (brand.contains("oppo") || brand.contains("realme") || brand.contains("oneplus")) {
                candidates.add(new Intent().setComponent(new ComponentName(
                    "com.coloros.safecenter",
                    "com.coloros.safecenter.permission.startup.StartupAppListActivity"
                )));
                candidates.add(new Intent().setComponent(new ComponentName(
                    "com.oplus.battery",
                    "com.oplus.powermanager.fuelgaue.PowerUsageModelActivity"
                )));
            } else if (brand.contains("vivo")) {
                candidates.add(new Intent().setComponent(new ComponentName(
                    "com.iqoo.secure",
                    "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"
                )));
            }

            Intent appDetailsFallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            appDetailsFallback.setData(Uri.parse("package:" + context.getPackageName()));
            candidates.add(appDetailsFallback);

            for (Intent candidate : candidates) {
                try {
                    candidate.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getActivity().startActivity(candidate);
                    JSObject result = new JSObject();
                    result.put("opened", true);
                    call.resolve(result);
                    return;
                } catch (RuntimeException ignored) {}
            }

            call.reject("باز کردن تنظیمات پس‌زمینه دستگاه ناموفق بود.");
        });
    }

    private void persistAlwaysOnConfig(PluginCall call) {
        SharedPreferences.Editor editor = speechModelPreferences().edit();
        if (call.hasOption("grammarBiasEnabled")) {
            editor.putBoolean(AlwaysOnVoiceService.PREF_GRAMMAR_ENABLED, Boolean.TRUE.equals(call.getBoolean("grammarBiasEnabled", true)));
        }
        if (call.hasOption("continueWhenAppClosed")) {
            boolean enabled = Boolean.TRUE.equals(call.getBoolean("continueWhenAppClosed", false));
            editor.putBoolean(AlwaysOnVoiceService.PREF_CONTINUE, enabled);
            ClosedVoiceDispatch.configure(getContext(), enabled ? call.getObject("nativePlan") : null);
        }
        if (call.hasOption("sensitivity")) {
            String sensitivity = call.getString("sensitivity", "quiet");
            editor.putString(AlwaysOnVoiceService.PREF_SENSITIVITY, sensitivity == null ? "quiet" : sensitivity);
        }
        if (call.hasOption("wakeWordLabel")) {
            String wakeWordLabel = call.getString("wakeWordLabel", "");
            editor.putString(AlwaysOnVoiceService.PREF_WAKE_LABEL, wakeWordLabel == null ? "" : wakeWordLabel.trim());
        }
        if (call.hasOption("lowBatteryGuardEnabled")) {
            editor.putBoolean(AlwaysOnVoiceService.PREF_LOW_BATTERY_GUARD, Boolean.TRUE.equals(call.getBoolean("lowBatteryGuardEnabled", true)));
        }
        if (call.hasOption("conversationGuardEnabled")) {
            editor.putBoolean(AlwaysOnVoiceService.PREF_CONVERSATION_GUARD, Boolean.TRUE.equals(call.getBoolean("conversationGuardEnabled", true)));
        }
        if (call.hasOption("grammarPhrases")) {
            String grammarJson = buildVoskGrammarJson(call.getArray("grammarPhrases"));
            editor.putString(AlwaysOnVoiceService.PREF_GRAMMAR_JSON, grammarJson);
        }
        editor.apply();
    }

    private void reloadVoiceConfigIfRunning() {
        if (!AlwaysOnVoiceService.isRunning()) return;
        Intent update = new Intent(getContext(), AlwaysOnVoiceService.class);
        update.setAction(AlwaysOnVoiceService.ACTION_RELOAD_CONFIG);
        try {
            getContext().startService(update);
        } catch (RuntimeException restricted) {
            AlwaysOnVoiceService.requestConfigReload();
        }
    }

    @PluginMethod
    public void updateAlwaysOnVoiceConfig(PluginCall call) {
        persistAlwaysOnConfig(call);
        reloadVoiceConfigIfRunning();
        JSObject result = new JSObject();
        result.put("updated", true);
        call.resolve(result);
    }

    @PluginMethod
    public void getAlwaysOnVoiceState(PluginCall call) {
        JSObject result = new JSObject();
        result.put("supportsClosedCommands", true);
        result.put("userStopped", speechModelPreferences().getBoolean(AlwaysOnVoiceService.PREF_USER_STOP, false));
        result.put("running", AlwaysOnVoiceService.isRunning());
        result.put("status", AlwaysOnVoiceService.getStatus());
        result.put("hasActiveModel", hasActiveModel());
        result.put("batteryOptimizationIgnored", isBatteryOptimizationExemptInternal());
        result.put("manufacturer", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER.trim());
        result.put("oemOptimizationRecommended", isAggressiveOemManufacturer());
        call.resolve(result);
    }

    @PluginMethod
    public void startAlwaysOnVoice(PluginCall call) {
        runOnMainThread(call, () -> {
            if (!hasActiveModel()) {
                if (selectedSherpaDirectory() != null) {
                    call.reject("گوش دادن همیشگی فقط از مدل محلی Vosk پشتیبانی می‌کند؛ یک مدل Vosk نصب و فعال کنید.");
                } else {
                    call.reject("برای فعال‌سازی گوش دادن همیشگی، ابتدا یک مدل محلی Vosk نصب و فعال کنید.");
                }
                return;
            }
            boolean automatic = Boolean.TRUE.equals(call.getBoolean("automatic", false));
            if (automatic && (speechModelPreferences().getBoolean(AlwaysOnVoiceService.PREF_USER_STOP,false)
                    || getPermissionState("microphone") != PermissionState.GRANTED)) {
                call.reject("برای شروع، دسترسی میکروفون و فعال‌سازی دستی لازم است.");
                return;
            }
            persistAlwaysOnConfig(call);
            if (getPermissionState("microphone") != PermissionState.GRANTED) {
                requestPermissionForAlias("microphone", call, "alwaysOnMicrophonePermissionCallback");
                return;
            }
            startAlwaysOnVoiceServiceInternal(call);
        });
    }

    @PermissionCallback
    private void alwaysOnMicrophonePermissionCallback(PluginCall call) {
        runOnMainThread(call, () -> {
            if (getPermissionState("microphone") != PermissionState.GRANTED) {
                call.reject("برای گوش دادن همیشگی، دسترسی میکروفون ضروری است.");
                return;
            }
            startAlwaysOnVoiceServiceInternal(call);
        });
    }

    private void startAlwaysOnVoiceServiceInternal(PluginCall call) {
        Context context = getContext();
        File modelDir = getActiveSpeechModelDirectory();
        if (context == null || modelDir == null) {
            if (selectedSherpaDirectory() != null) {
                call.reject("گوش دادن همیشگی فقط از مدل محلی Vosk پشتیبانی می‌کند؛ یک مدل Vosk نصب و فعال کنید.");
            } else {
                call.reject("مدل فعال Vosk برای گوش دادن همیشگی پیدا نشد.");
            }
            return;
        }
        try {
            if (getActivity() == null || getActivity().isFinishing() || getActivity().isDestroyed()
                    || !getActivity().getLifecycle().getCurrentState().isAtLeast(androidx.lifecycle.Lifecycle.State.STARTED)) {
                call.reject("برای شروع، برنامه را باز کنید.");
                return;
            }
            speechModelPreferences().edit().putBoolean(AlwaysOnVoiceService.PREF_USER_STOP,false).apply();
            Intent serviceIntent = new Intent(context, AlwaysOnVoiceService.class);
            serviceIntent.setAction(AlwaysOnVoiceService.ACTION_START);
            serviceIntent.putExtra(AlwaysOnVoiceService.EXTRA_MODEL_PATH, modelDir.getCanonicalPath());
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent);
            } else {
                context.startService(serviceIntent);
            }
            JSObject result = new JSObject();
            result.put("started", true);
            result.put("running", true);
            result.put("status", "starting");
            call.resolve(result);
        } catch (RuntimeException | IOException error) {
            call.reject("راه‌اندازی سرویس گوش دادن همیشگی اندروید ناموفق بود.", null, error);
        }
    }

    @PluginMethod
    public void stopAlwaysOnVoice(PluginCall call) {
        Context context = getContext();
        if (context != null) {
            try {
                Intent stopIntent = new Intent(context, AlwaysOnVoiceService.class);
                stopIntent.setAction(AlwaysOnVoiceService.ACTION_STOP);
                context.startService(stopIntent);
            } catch (RuntimeException ignored) {
                try {
                    context.stopService(new Intent(context, AlwaysOnVoiceService.class));
                } catch (RuntimeException ignoredAgain) {}
            }
        }
        JSObject result = new JSObject();
        result.put("stopped", true);
        result.put("running", false);
        call.resolve(result);
    }

    @PluginMethod
    public void drainPendingAlwaysOnTranscripts(PluginCall call) {
        JSArray events = AlwaysOnVoiceService.drainPendingTranscripts(getContext());
        JSObject result = new JSObject();
        result.put("events", events);
        call.resolve(result);
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String rawUrl = call.getString("url");
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            call.reject("A download URL is required.");
            return;
        }

        Uri uri = Uri.parse(rawUrl);
        String path = uri.getPath();
        String assetName = path == null ? "" : path.substring(path.lastIndexOf('/') + 1);
        boolean supportedApkName =
            "Home-Control-Dashboard.apk".equals(assetName) ||
            "Home-Control-Dashboard-arm64-v8a.apk".equals(assetName) ||
            "Home-Control-Dashboard-armeabi-v7a.apk".equals(assetName) ||
            "Home-Control-Dashboard-x86.apk".equals(assetName) ||
            "Home-Control-Dashboard-x86_64.apk".equals(assetName);
        boolean validReleasePath =
            path != null &&
            path.matches("^/KavehAhangar051/Home-Control-Dashboard/releases/download/native-v[^/]+/[^/]+$");
        boolean trustedNativeAsset =
            "https".equalsIgnoreCase(uri.getScheme()) &&
            "github.com".equalsIgnoreCase(uri.getHost()) &&
            validReleasePath &&
            supportedApkName;

        if (!trustedNativeAsset) {
            call.reject("Only the official Home Control Native APK release can be opened.");
            return;
        }

        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not open the Android system browser.");
        }
    }

    @PluginMethod
    public void showNotification(PluginCall call) {
        if (!"granted".equals(notificationStatus())) {
            call.reject("Android notification permission has not been granted.");
            return;
        }

        String title = call.getString("title");
        String body = call.getString("body");

        if (title == null || title.trim().isEmpty() || body == null || body.trim().isEmpty()) {
            call.reject("Notification title and body are required.");
            return;
        }

        Context context = getContext();
        NotificationManager manager =
            (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);

        if (manager == null) {
            call.reject("Android notification service is unavailable.");
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                NOTIFICATION_CHANNEL_ID,
                "اعلان‌های خانه هوشمند",
                NotificationManager.IMPORTANCE_DEFAULT
            );
            channel.setDescription("اعلان‌های وضعیت و رویدادهای داشبورد");
            manager.createNotificationChannel(channel);
        }

        int notificationId = (int) (System.currentTimeMillis() & 0x7fffffff);
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(context, NOTIFICATION_CHANNEL_ID)
            : new Notification.Builder(context);

        builder
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_STATUS)
            .setPriority(Notification.PRIORITY_DEFAULT);

        Intent launchIntent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (launchIntent != null) {
            PendingIntent pendingIntent = PendingIntent.getActivity(
                context,
                notificationId,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            builder.setContentIntent(pendingIntent);
        }

        manager.notify(notificationId, builder.build());
        call.resolve();
    }
}
`;

  let existing = null;
  try {
    existing = await readFile(pluginPath, "utf8");
  } catch {
    // The generated Android platform does not contain this project-owned plugin yet.
  }

  if (existing !== pluginSource) {
    await writeFile(pluginPath, pluginSource);
    console.info(
      "[Android] Generated native notification, runtime permission and speech recognition bridge.",
    );
  } else {
    console.info("[Android] Native runtime permissions plugin is already current.");
  }
}
