import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { prepareAnimatedIconWidget } from "./native/animated-icon-widget.mjs";

const ANDROID_ROOT = path.resolve("android");
const APP_GRADLE = path.join(ANDROID_ROOT, "app", "build.gradle");
const ACTIVITY_MARKER = "HomeControlWebViewStartup";
const WEBKIT_DEPENDENCY = "androidx.webkit:webkit:1.16.0";
const MANIFEST_PATH = path.join(ANDROID_ROOT, "app", "src", "main", "AndroidManifest.xml");
const NATIVE_PLUGIN_CLASS = "AndroidRuntimePermissionsPlugin";
const DAILY_ICON_SHORTCUTS_PLUGIN_CLASS = "PersonalizedIconShortcutsPlugin";
const ALWAYS_ON_SERVICE_CLASS = "AlwaysOnVoiceService";

async function findMainActivities(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const matches = [];

  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      matches.push(...(await findMainActivities(entryPath)));
    } else if (entry.isFile() && entry.name === "MainActivity.java") {
      matches.push(entryPath);
    }
  }

  return matches;
}

async function prepareMainActivity() {
  const sourceRoot = path.join(ANDROID_ROOT, "app", "src", "main", "java");
  const activities = await findMainActivities(sourceRoot);

  if (activities.length !== 1) {
    throw new Error(
      "Expected exactly one generated MainActivity.java, found " + activities.length + ".",
    );
  }

  const activityPath = activities[0];
  let source = await readFile(activityPath, "utf8");
  const packageMatch = source.match(/^package\s+([\w.]+);/m);

  if (!packageMatch) {
    throw new Error("Generated MainActivity is missing its Java package declaration.");
  }

  const packageName = packageMatch[1];
  await prepareAlwaysOnVoiceService(path.dirname(activityPath), packageName);
  await prepareNativePermissionsPlugin(path.dirname(activityPath), packageName);
  await prepareDailyIconShortcutsPlugin(path.dirname(activityPath), packageName);
  await prepareDailyIconAlarmReceiver(path.dirname(activityPath), packageName);
  await prepareAnimatedIconWidget({ sourceDirectory: path.dirname(activityPath), packageName, androidRoot: ANDROID_ROOT });

  if (!source.includes(ACTIVITY_MARKER)) {
    if (!/public\s+class\s+MainActivity\s+extends\s+BridgeActivity\b/.test(source)) {
      throw new Error(
        "Generated MainActivity does not match the expected Capacitor Java template.",
      );
    }

    if (/\bonCreate\s*\(/.test(source)) {
      throw new Error(
        "MainActivity already overrides onCreate; refusing to overwrite custom native lifecycle code.",
      );
    }

    const imports = [
      "import android.content.Context;",
      "import android.content.pm.ApplicationInfo;",
      "import android.os.Build;",
      "import android.os.Bundle;",
      "import android.util.Log;",
      "import android.webkit.WebView;",
      "import androidx.webkit.WebViewCompat;",
      "import androidx.webkit.WebViewOutcomeReceiver;",
      "import androidx.webkit.WebViewStartUpConfig;",
      "import androidx.webkit.WebViewStartUpResult;",
      "import androidx.webkit.WebViewStartupException;",
      "import java.util.concurrent.ExecutorService;",
      "import java.util.concurrent.Executors;",
    ].join("\n");

    const bridgeImport = "import com.getcapacitor.BridgeActivity;";
    if (!source.includes(bridgeImport)) {
      throw new Error("MainActivity is missing the expected Capacitor BridgeActivity import.");
    }

    source = source.replace(bridgeImport, imports + "\n" + bridgeImport);

    const classClose = source.lastIndexOf("}");
    if (classClose < 0) {
      throw new Error("MainActivity has no class closing brace.");
    }

    const nativeStartup = [
      '    private static final String HOME_CONTROL_WEBVIEW_STARTUP_TAG = "HomeControlWebViewStartup";',
      "",
      "    private static void startHomeControlWebViewStartup(Context context) {",
      "        ExecutorService backgroundExecutor = Executors.newSingleThreadExecutor(task -> {",
      '            Thread thread = new Thread(task, "HomeControl-WebView-Startup");',
      "            thread.setDaemon(true);",
      "            return thread;",
      "        });",
      "",
      "        WebViewStartUpConfig startupConfig =",
      "            new WebViewStartUpConfig.Builder(backgroundExecutor).build();",
      "",
      "        try {",
      "            WebViewCompat.startUpWebView(",
      "                context,",
      "                startupConfig,",
      "                new WebViewOutcomeReceiver<WebViewStartUpResult, WebViewStartupException>() {",
      "                    @Override",
      "                    public void onResult(WebViewStartUpResult result) {",
      '                        Log.i(HOME_CONTROL_WEBVIEW_STARTUP_TAG, "Android System WebView background startup completed.");',
      "                        backgroundExecutor.shutdown();",
      "                    }",
      "",
      "                    @Override",
      "                    public void onError(WebViewStartupException error) {",
      '                        Log.w(HOME_CONTROL_WEBVIEW_STARTUP_TAG, "Asynchronous WebView startup failed; continuing with Capacitor startup.", error);',
      "                        backgroundExecutor.shutdown();",
      "                    }",
      "                }",
      "            );",
      "        } catch (RuntimeException error) {",
      "            backgroundExecutor.shutdownNow();",
      '            Log.w(HOME_CONTROL_WEBVIEW_STARTUP_TAG, "Could not schedule asynchronous WebView startup; continuing with Capacitor startup.", error);',
      "        }",
      "    }",
      "",
      "    private void applyHomeControlWebViewPerformance() {",
      "        boolean isDebuggable =",
      "            (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;",
      "        if (!isDebuggable) {",
      "            WebView.setWebContentsDebuggingEnabled(false);",
      "        }",
      "        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && getBridge() != null) {",
      "            WebView webView = getBridge().getWebView();",
      "            if (webView != null) {",
      "                webView.setRendererPriorityPolicy(",
      "                    WebView.RENDERER_PRIORITY_IMPORTANT,",
      "                    false",
      "                );",
      "            }",
      "        }",
      "    }",
      "",
      "    @Override",
      "    protected void onCreate(Bundle savedInstanceState) {",
      "        // Start background-capable WebView initialization before BridgeActivity inflates",
      "        // Capacitor's WebView layout. Do not access WebView APIs before this call.",
      "        startHomeControlWebViewStartup(getApplicationContext());",
      "        super.onCreate(savedInstanceState);",
      "        applyHomeControlWebViewPerformance();",
      "    }",
      "",
      "    @Override",
      "    public void onStart() {",
      "        super.onStart();",
      "        applyHomeControlWebViewPerformance();",
      "    }",
    ].join("\n");

    source = source.slice(0, classClose) + nativeStartup + "\n}\n";
    console.info("[Android] Added asynchronous AndroidX WebView startup to MainActivity.");
  }

  const onCreateSignature = "protected void onCreate(Bundle savedInstanceState) {";
  if (!source.includes("registerPlugin(" + NATIVE_PLUGIN_CLASS + ".class)")) {
    const onCreateIndex = source.indexOf(onCreateSignature);

    if (onCreateIndex < 0) {
      throw new Error("MainActivity is missing the expected onCreate method.");
    }

    const bodyStart = source.indexOf("\n", onCreateIndex) + 1;
    source =
      source.slice(0, bodyStart) +
      "        registerPlugin(" +
      NATIVE_PLUGIN_CLASS +
      ".class);\n" +
      source.slice(bodyStart);
  }

  const dailyPluginRegistration =
    "        registerPlugin(" + DAILY_ICON_SHORTCUTS_PLUGIN_CLASS + ".class);";
  if (!source.includes(dailyPluginRegistration)) {
    const runtimePluginRegistration =
      "        registerPlugin(" + NATIVE_PLUGIN_CLASS + ".class);";
    if (!source.includes(runtimePluginRegistration)) {
      throw new Error("MainActivity is missing the runtime permissions plugin registration.");
    }
    source = source.replace(runtimePluginRegistration, runtimePluginRegistration + "\n" + dailyPluginRegistration);
  }

  const animatedWidgetPluginRegistration = "        registerPlugin(AnimatedIconWidgetPlugin.class);";
  if (!source.includes(animatedWidgetPluginRegistration)) {
    if (!source.includes(dailyPluginRegistration)) {
      throw new Error("MainActivity is missing the personalized shortcut plugin registration.");
    }
    source = source.replace(dailyPluginRegistration, dailyPluginRegistration + "\n" + animatedWidgetPluginRegistration);
  }

  await writeFile(activityPath, source);
  console.info("[Android] Native runtime permissions and personalized daily shortcut plugins are registered in MainActivity.");
}

async function prepareNativePermissionsPlugin(sourceDirectory, packageName) {
  const pluginPath = path.join(sourceDirectory, NATIVE_PLUGIN_CLASS + ".java");
  const pluginSource = String.raw`package ${packageName};

import android.Manifest;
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
        if (activeModelDirectory == null || isDeviceUnderMemoryPressure()) {
            return;
        }
        submitVoskTask(() -> {
            if (voskSpeechService != null || speechClientSessionId != 0) {
                return;
            }
            try {
                ensureVoskModelAndRecognizerLoaded(activeModelDirectory, false);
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

    private boolean hasSpeechRecognitionService() {
        return getActiveSpeechModelDirectory() != null || SpeechRecognizer.isRecognitionAvailable(getContext()) ||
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
        if (voskSpeechService != null) {
            if (pendingSpeechStopCall != null) { call.reject("A speech recognition stop request is already pending."); return; }
            pendingSpeechStopCall = call;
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
        if (activeModelDirectory == null || activeId.isEmpty()) {
            JSObject result = new JSObject();
            result.put("status", "unloaded");
            result.put("activeModelId", "");
            result.put("loadDurationMs", 0L);
            call.resolve(result);
            return;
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
        submitVoskTask(() -> {
            try {
                ensureVoskModelAndRecognizerLoaded(activeModelDirectory, false);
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
            return finalizeImportedSpeechModel(modelsRoot, staging, getDocumentDisplayName(uri), activate);
        } catch (Exception error) { deleteRecursively(staging); throw error; }
    }
    private void copyDocumentTree(Uri treeUri, String documentId, File targetDirectory, String stagingPath, int[] counters, long[] copiedBytes) throws IOException {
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
                    copyDocumentTree(treeUri, childId, target, stagingPath, counters, copiedBytes);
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
        String rootDocumentId = DocumentsContract.getTreeDocumentId(treeUri);
        if (rootDocumentId == null || rootDocumentId.isEmpty()) throw new IOException("پوشه انتخاب‌شده قابل خواندن نیست.");
        File modelsRoot = getSpeechModelsRoot();
        File staging = new File(modelsRoot, ".import-" + UUID.randomUUID().toString());
        if (!staging.mkdirs()) throw new IOException("آماده‌سازی فضای موقت مدل ناموفق بود.");
        try {
            String stagingPath = staging.getCanonicalPath() + File.separator;
            int[] counters = new int[] { 0 };
            long[] copiedBytes = new long[] { 0L };
            copyDocumentTree(treeUri, rootDocumentId, staging, stagingPath, counters, copiedBytes);
            if (counters[0] == 0) throw new IOException("پوشه انتخاب‌شده خالی است.");
            String fallbackName = getDocumentTreeDisplayName(treeUri, rootDocumentId);
            return finalizeImportedSpeechModel(modelsRoot, staging, fallbackName, activate);
        } catch (Exception error) { deleteRecursively(staging); throw error; }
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
        stopAlwaysOnServiceQuietly();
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
            stopAlwaysOnServiceQuietly();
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
    private String cleanVoskText(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        return raw.replace("[unk]", " ").replaceAll("\\s+", " ").trim();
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
        if (phrases == null || phrases.length() == 0) return "";
        JSONArray array = new JSONArray();
        Set<String> seen = new HashSet<>();
        boolean hasUnk = false;
        int limit = Math.min(phrases.length(), 260);
        for (int i = 0; i < limit; i++) {
            String item = phrases.optString(i, "").trim();
            if (item.isEmpty()) continue;
            if ("[unk]".equals(item)) {
                hasUnk = true;
                continue;
            }
            if (seen.add(item)) {
                array.put(item);
            }
        }
        if (array.length() == 0) return "";
        if (hasUnk || seen.size() > 0) {
            array.put("[unk]");
        }
        return array.toString();
    }
    private Recognizer createConfiguredVoskRecognizer(Model model, String grammarJson) throws IOException {
        Recognizer recognizer = null;
        if (grammarJson != null && !grammarJson.isEmpty()) {
            try {
                recognizer = new Recognizer(model, 16000.0f, grammarJson);
            } catch (RuntimeException ignored) {
                recognizer = null;
            }
        }
        if (recognizer == null) {
            recognizer = new Recognizer(model, 16000.0f);
        }
        recognizer.setWords(false);
        recognizer.setPartialWords(false);
        recognizer.setMaxAlternatives(3);
        return recognizer;
    }
    private void ensureVoskModelAndRecognizerLoaded(File modelDirectory, boolean forActiveRecognition) throws IOException {
        ensureVoskModelAndRecognizerLoaded(modelDirectory, forActiveRecognition, "");
    }
    private void ensureVoskModelAndRecognizerLoaded(File modelDirectory, boolean forActiveRecognition, String grammarJson) throws IOException {
        try {
            Process.setThreadPriority(forActiveRecognition ? Process.THREAD_PRIORITY_AUDIO : Process.THREAD_PRIORITY_BACKGROUND);
        } catch (RuntimeException ignored) {}
        configureVoskLoggingOnce();
        String modelPath = modelDirectory.getCanonicalPath();
        String activeId = getActiveSpeechModelId();
        String desiredGrammar = grammarJson == null ? "" : grammarJson;
        if (voskModel != null && modelPath.equals(loadedVoskModelPath)) {
            if (voskRecognizer != null && desiredGrammar.equals(loadedVoskGrammarKey)) {
                if (forActiveRecognition) {
                    voskRecognizer.reset();
                }
            } else {
                Recognizer prevRecognizer = voskRecognizer;
                voskRecognizer = null;
                if (prevRecognizer != null) {
                    try { prevRecognizer.close(); } catch (RuntimeException ignored) {}
                }
                voskRecognizer = createConfiguredVoskRecognizer(voskModel, desiredGrammar);
                loadedVoskGrammarKey = desiredGrammar;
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
            loadedRecognizer = createConfiguredVoskRecognizer(loadedModel, desiredGrammar);
            voskModel = loadedModel;
            voskRecognizer = loadedRecognizer;
            loadedVoskModelPath = modelPath;
            loadedVoskGrammarKey = desiredGrammar;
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
            voskEngineState = "unloaded";
            emitSpeechModelState("unloaded", activeId, 0L);
            if (error instanceof IOException) throw (IOException) error;
            throw new IOException("Could not initialize Vosk speech model.", error);
        }
    }
    private void startVoskSpeechRecognition(PluginCall call, int clientSessionId, int sessionId, File modelDirectory) {
        mainHandler.removeCallbacks(backgroundReleaseRunnable);
        mainHandler.removeCallbacks(delayedWarmupRunnable);
        boolean useGrammarBias = Boolean.TRUE.equals(call.getBoolean("useGrammarBias", false));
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
        if (call.hasOption("sensitivity")) {
            String sensitivity = call.getString("sensitivity", "balanced");
            editor.putString(AlwaysOnVoiceService.PREF_SENSITIVITY, sensitivity == null ? "balanced" : sensitivity);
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

    @PluginMethod
    public void updateAlwaysOnVoiceConfig(PluginCall call) {
        persistAlwaysOnConfig(call);
        if (AlwaysOnVoiceService.isRunning()) {
            Intent updateIntent = new Intent(getContext(), AlwaysOnVoiceService.class);
            updateIntent.setAction(AlwaysOnVoiceService.ACTION_RELOAD_CONFIG);
            try {
                getContext().startService(updateIntent);
            } catch (RuntimeException ignored) {}
        }
        JSObject result = new JSObject();
        result.put("updated", true);
        call.resolve(result);
    }

    @PluginMethod
    public void getAlwaysOnVoiceState(PluginCall call) {
        JSObject result = new JSObject();
        result.put("running", AlwaysOnVoiceService.isRunning());
        result.put("status", AlwaysOnVoiceService.getStatus());
        result.put("hasActiveModel", getActiveSpeechModelDirectory() != null);
        result.put("batteryOptimizationIgnored", isBatteryOptimizationExemptInternal());
        result.put("manufacturer", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER.trim());
        result.put("oemOptimizationRecommended", isAggressiveOemManufacturer());
        call.resolve(result);
    }

    @PluginMethod
    public void startAlwaysOnVoice(PluginCall call) {
        runOnMainThread(call, () -> {
            if (getActiveSpeechModelDirectory() == null) {
                call.reject("برای فعال‌سازی گوش دادن همیشگی، ابتدا یک مدل محلی Vosk نصب و فعال کنید.");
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
            call.reject("مدل فعال Vosk پیدا نشد.");
            return;
        }
        try {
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

async function prepareDailyIconShortcutsPlugin(sourceDirectory, packageName) {
  const pluginPath = path.join(sourceDirectory, DAILY_ICON_SHORTCUTS_PLUGIN_CLASS + ".java");
  const pluginSource = String.raw`package ${packageName};

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.util.HashSet;
import java.util.Set;

@CapacitorPlugin(name = "PersonalizedIconShortcuts")
public class PersonalizedIconShortcutsPlugin extends Plugin {
    private static final long MAX_ICON_BYTES = 2L * 1024L * 1024L;
    private static final String[] DAYS = {
        "saturday", "sunday", "monday", "tuesday", "wednesday", "thursday", "friday"
    };

    @Override
    public void load() {
        super.load();
        DailyIconAlarmReceiver.scheduleNext(getContext());
    }

    @PluginMethod
    public void syncDailyIcons(PluginCall call) {
        new Thread(() -> {
        String profileId = call.getString("profileId");
        Boolean enabledValue = call.getBoolean("enabled", Boolean.TRUE);
        JSArray icons = call.getArray("icons");

        if (profileId == null || profileId.trim().isEmpty()) {
            call.reject("A local profile identifier is required.");
            return;
        }

        String safeProfileId = profileId.replaceAll("[^A-Za-z0-9_-]", "");
        if (safeProfileId.length() > 64) {
            safeProfileId = safeProfileId.substring(0, 64);
        }
        if (safeProfileId.isEmpty()) {
            call.reject("The local profile identifier is invalid.");
            return;
        }

        Set<String> savedDays = new HashSet<>();
        File profileDirectory = new File(
            new File(getContext().getFilesDir(), "daily-icon-shortcuts"),
            safeProfileId
        );
        if (!profileDirectory.exists() && !profileDirectory.mkdirs()) {
            call.reject("Could not create the private icon directory.");
            return;
        }

        try {
            if (icons != null) {
                for (int index = 0; index < icons.length(); index++) {
                    JSONObject item = icons.getJSONObject(index);
                    String day = item.optString("day", "");
                    String encoded = item.optString("pngBase64", "");
                    if (!isSupportedDay(day)) {
                        throw new IllegalArgumentException("Unsupported weekday in the icon schedule.");
                    }
                    if (encoded.isEmpty()) continue;

                    byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
                    if (bytes.length == 0 || bytes.length > MAX_ICON_BYTES) {
                        throw new IllegalArgumentException("A native shortcut icon exceeds the size limit.");
                    }
                    Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                    if (bitmap == null || bitmap.getWidth() > 1024 || bitmap.getHeight() > 1024) {
                        if (bitmap != null) bitmap.recycle();
                        throw new IllegalArgumentException("A shortcut image could not be decoded safely.");
                    }

                    File iconFile = new File(profileDirectory, "daily-icon-" + day + ".png");
                    try (FileOutputStream output = new FileOutputStream(iconFile, false)) {
                        if (!bitmap.compress(Bitmap.CompressFormat.PNG, 100, output)) {
                            throw new IllegalStateException("Could not write a shortcut image.");
                        }
                        output.flush();
                    } finally {
                        bitmap.recycle();
                    }
                    savedDays.add(day);
                }
            }

            for (String day : DAYS) {
                if (!savedDays.contains(day)) {
                    File unused = new File(profileDirectory, "daily-icon-" + day + ".png");
                    if (unused.exists() && !unused.delete()) {
                        throw new IllegalStateException("Could not remove an unused daily icon.");
                    }
                }
            }

            SharedPreferences preferences = getContext().getSharedPreferences(
                DailyIconAlarmReceiver.PREFERENCES_NAME,
                Context.MODE_PRIVATE
            );
            preferences.edit()
                .putBoolean(DailyIconAlarmReceiver.enabledPreferenceKey(safeProfileId),
                    enabledValue == null || enabledValue.booleanValue())
                .apply();

            DailyIconAlarmReceiver.updatePinnedShortcuts(getContext());
            DailyIconAlarmReceiver.scheduleNext(getContext());

            JSObject result = new JSObject();
            result.put("success", true);
            result.put("savedDays", savedDays.size());
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not save the daily icon schedule.", error);
        }
        }, "HomeControl-DailyIconSync").start();
    }

    @PluginMethod
    public void pinDailyIconShortcut(PluginCall call) {
        new Thread(() -> {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                call.reject("Pinned shortcuts require Android 8.0 or newer.");
                return;
            }

            String profileId = call.getString("profileId");
            if (profileId == null || profileId.trim().isEmpty()) {
                call.reject("A local profile identifier is required.");
                return;
            }

            String safeProfileId = profileId.replaceAll("[^A-Za-z0-9_-]", "");
            if (safeProfileId.length() > 64) {
                safeProfileId = safeProfileId.substring(0, 64);
            }
            if (safeProfileId.isEmpty()) {
                call.reject("The local profile identifier is invalid.");
                return;
            }

            try {
                boolean pinned = DailyIconAlarmReceiver.pinDailyShortcut(getContext(), safeProfileId);
                if (!pinned) {
                    call.reject("The launcher does not support pinning shortcuts or no icon is set for today.");
                    return;
                }
                DailyIconAlarmReceiver.scheduleNext(getContext());
                JSObject result = new JSObject();
                result.put("success", true);
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Could not create the personalized home-screen shortcut.", error);
            }
        }, "HomeControl-PinDailyIcon").start();
    }

    private static boolean isSupportedDay(String day) {
        for (String supported : DAYS) {
            if (supported.equals(day)) return true;
        }
        return false;
    }
}
`;

  let existing = null;
  try {
    existing = await readFile(pluginPath, "utf8");
  } catch {
    // Generated Android project does not contain this project-owned plugin yet.
  }

  if (existing !== pluginSource) {
    await writeFile(pluginPath, pluginSource);
    console.info("[Android] Generated the personalized daily-icon shortcut plugin.");
  }
}

async function prepareDailyIconAlarmReceiver(sourceDirectory, packageName) {
  const receiverPath = path.join(sourceDirectory, "DailyIconAlarmReceiver.java");
  const receiverSource = String.raw`package ${packageName};

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.util.Log;
import java.io.File;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;

public class DailyIconAlarmReceiver extends BroadcastReceiver {
    public static final String PREFERENCES_NAME = "home-control-daily-icon-shortcuts";
    private static final String ACTION_UPDATE = "com.homecontrol.dashboard.DAILY_ICON_UPDATE";
    private static final String SHORTCUT_PREFIX = "home-control-daily-";
    private static final int ALARM_REQUEST_CODE = 7318;

    @Override
    public void onReceive(Context context, Intent intent) {
        final Context applicationContext = context.getApplicationContext();
        final BroadcastReceiver.PendingResult pendingResult = goAsync();
        new Thread(() -> {
            try {
                updatePinnedShortcuts(applicationContext);
                scheduleNext(applicationContext);
            } catch (RuntimeException error) {
                Log.e("HomeControlDailyIcons", "Could not refresh daily shortcuts.", error);
            } finally {
                pendingResult.finish();
            }
        }, "HomeControl-Daily-Icons").start();
    }

    public static String enabledPreferenceKey(String profileId) {
        return "enabled_" + profileId;
    }

    public static String shortcutId(String profileId) {
        return SHORTCUT_PREFIX + profileId;
    }

    public static void scheduleNext(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;

        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;

        Calendar next = Calendar.getInstance();
        next.add(Calendar.DAY_OF_YEAR, 1);
        next.set(Calendar.HOUR_OF_DAY, 0);
        next.set(Calendar.MINUTE, 0);
        next.set(Calendar.SECOND, 4);
        next.set(Calendar.MILLISECOND, 0);

        Intent intent = new Intent(context, DailyIconAlarmReceiver.class);
        intent.setAction(ACTION_UPDATE);
        PendingIntent pending = PendingIntent.getBroadcast(
            context,
            ALARM_REQUEST_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), pending);
    }

    public static boolean pinDailyShortcut(Context context, String profileId) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false;

        ShortcutManager manager = (ShortcutManager) context.getSystemService(Context.SHORTCUT_SERVICE);
        if (manager == null || !manager.isRequestPinShortcutSupported()) return false;

        String day = getCurrentDayKey();
        Bitmap bitmap = loadDailyIcon(context, profileId, day);
        if (bitmap == null) return false;

        ShortcutInfo shortcut = buildShortcut(context, profileId, day, bitmap);
        boolean accepted = manager.requestPinShortcut(shortcut, null);
        bitmap.recycle();
        return accepted;
    }

    public static void updatePinnedShortcuts(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) return;

        ShortcutManager manager = (ShortcutManager) context.getSystemService(Context.SHORTCUT_SERVICE);
        if (manager == null) return;

        List<ShortcutInfo> pinned = manager.getPinnedShortcuts();
        if (pinned == null || pinned.isEmpty()) return;

        String day = getCurrentDayKey();
        ArrayList<ShortcutInfo> updates = new ArrayList<>();
        ArrayList<Bitmap> renderedIcons = new ArrayList<>();
        for (ShortcutInfo shortcut : pinned) {
            String id = shortcut.getId();
            if (id == null || !id.startsWith(SHORTCUT_PREFIX)) continue;

            String profileId = id.substring(SHORTCUT_PREFIX.length());
            Bitmap bitmap = loadDailyIcon(context, profileId, day);
            if (bitmap == null) bitmap = loadApplicationIcon(context);
            if (bitmap == null) continue;

            updates.add(buildShortcut(context, profileId, day, bitmap));
            renderedIcons.add(bitmap);
        }

        try {
            if (!updates.isEmpty()) manager.updateShortcuts(updates);
        } finally {
            for (Bitmap bitmap : renderedIcons) {
                if (!bitmap.isRecycled()) bitmap.recycle();
            }
        }
    }

    private static ShortcutInfo buildShortcut(Context context, String profileId, String day, Bitmap bitmap) {
        String label = "خانه هوشمند";
        String longLabel = "خانه هوشمند · " + getDayLabel(day);
        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setAction(Intent.ACTION_VIEW);
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);

        return new ShortcutInfo.Builder(context, shortcutId(profileId))
            .setShortLabel(label)
            .setLongLabel(longLabel)
            .setIcon(Icon.createWithBitmap(bitmap))
            .setIntent(launchIntent)
            .build();
    }

    private static Bitmap loadDailyIcon(Context context, String profileId, String day) {
        SharedPreferences preferences = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE);
        if (!preferences.getBoolean(enabledPreferenceKey(profileId), true)) return null;

        File directory = new File(
            new File(context.getFilesDir(), "daily-icon-shortcuts"),
            profileId
        );
        File image = new File(directory, "daily-icon-" + day + ".png");
        if (!image.isFile()) return null;

        Bitmap bitmap = BitmapFactory.decodeFile(image.getAbsolutePath());
        if (bitmap == null) return null;

        if (bitmap.getWidth() > 1024 || bitmap.getHeight() > 1024) {
            bitmap.recycle();
            return null;
        }
        return bitmap;
    }

    private static Bitmap loadApplicationIcon(Context context) {
        try {
            Drawable icon = context.getPackageManager().getActivityIcon(
                new ComponentName(context, MainActivity.class)
            );
            int width = Math.max(1, icon.getIntrinsicWidth());
            int height = Math.max(1, icon.getIntrinsicHeight());
            Bitmap bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(bitmap);
            icon.setBounds(0, 0, width, height);
            icon.draw(canvas);
            return bitmap;
        } catch (Exception ignored) {
            return null;
        }
    }

    private static String getCurrentDayKey() {
        switch (Calendar.getInstance().get(Calendar.DAY_OF_WEEK)) {
            case Calendar.SATURDAY: return "saturday";
            case Calendar.SUNDAY: return "sunday";
            case Calendar.MONDAY: return "monday";
            case Calendar.TUESDAY: return "tuesday";
            case Calendar.WEDNESDAY: return "wednesday";
            case Calendar.THURSDAY: return "thursday";
            default: return "friday";
        }
    }

    private static String getDayLabel(String day) {
        switch (day) {
            case "saturday": return "شنبه";
            case "sunday": return "یکشنبه";
            case "monday": return "دوشنبه";
            case "tuesday": return "سه‌شنبه";
            case "wednesday": return "چهارشنبه";
            case "thursday": return "پنجشنبه";
            default: return "جمعه";
        }
    }
}
`;

  let existing = null;
  try {
    existing = await readFile(receiverPath, "utf8");
  } catch {
    // Generated Android project does not contain the daily shortcut receiver yet.
  }

  if (existing !== receiverSource) {
    await writeFile(receiverPath, receiverSource);
    console.info("[Android] Generated the daily icon alarm and pinned-shortcut updater.");
  }
}

async function prepareAlwaysOnVoiceService(sourceDirectory, packageName) {
  const servicePath = path.join(sourceDirectory, ALWAYS_ON_SERVICE_CLASS + ".java");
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

async function prepareAndroidManifestPermissions() {
  let manifest = await readFile(MANIFEST_PATH, "utf8");
  const permissions = [
    "android.permission.INTERNET",
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.ACCESS_WIFI_STATE",
    "android.permission.CHANGE_WIFI_MULTICAST_STATE",
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.RECORD_AUDIO",
    "android.permission.VIBRATE",
    "android.permission.FOREGROUND_SERVICE",
    "android.permission.FOREGROUND_SERVICE_MICROPHONE",
    "android.permission.WAKE_LOCK",
    "android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS",
    "android.permission.RECEIVE_BOOT_COMPLETED",
    "android.permission.BLUETOOTH_SCAN",
    "android.permission.BLUETOOTH_CONNECT",
    "android.permission.BLUETOOTH",
    "android.permission.BLUETOOTH_ADMIN",
    "android.permission.ACCESS_COARSE_LOCATION",
    "android.permission.ACCESS_FINE_LOCATION",
  ];

  const applicationMatch = manifest.match(/<application\b[^>]*>/s);
  if (!applicationMatch) {
    throw new Error("Generated AndroidManifest.xml has no application element.");
  }

  if (/android:hardwareAccelerated\s*=\s*["']false["']/.test(manifest)) {
    throw new Error(
      "Android hardware acceleration is explicitly disabled; refusing a software-rendered WebView build.",
    );
  }

  let manifestChanged = false;

  const recognitionIntent = [
    "        <intent>",
    '            <action android:name="android.speech.RecognitionService" />',
    "        </intent>",
  ].join("\n");
  let manifestRootStart = manifest.indexOf("<manifest");
  if (manifestRootStart < 0) {
    throw new Error("AndroidManifest.xml does not contain a manifest root element.");
  }

  const misplacedQueryPattern =
    /<queries>\s*<intent>\s*<action android:name="android.speech.RecognitionService"\s*\/>\s*<\/intent>\s*<\/queries>/g;
  const manifestPrefix = manifest.slice(0, manifestRootStart);
  const normalizedPrefix = manifestPrefix.replace(misplacedQueryPattern, "");
  if (normalizedPrefix !== manifestPrefix) {
    manifest = normalizedPrefix + manifest.slice(manifestRootStart);
    manifestChanged = true;
    manifestRootStart = manifest.indexOf("<manifest");
  }

  const manifestRootOpenEnd = manifest.indexOf(">", manifestRootStart);
  if (manifestRootOpenEnd < 0) {
    throw new Error("AndroidManifest.xml contains an unclosed manifest root element.");
  }

  const queriesStart = manifest.indexOf("<queries", manifestRootStart);
  if (queriesStart >= 0) {
    const queriesEnd = manifest.indexOf("</queries>", queriesStart);
    if (queriesEnd < 0) {
      throw new Error("AndroidManifest.xml contains an unclosed queries element.");
    }

    const queriesContent = manifest.slice(queriesStart, queriesEnd);
    if (!queriesContent.includes("android.speech.RecognitionService")) {
      manifest =
        manifest.slice(0, queriesEnd) + recognitionIntent + "\n    " + manifest.slice(queriesEnd);
      manifestChanged = true;
    }
  } else {
    manifest =
      manifest.slice(0, manifestRootOpenEnd + 1) +
      "\n    <queries>\n" +
      recognitionIntent +
      "\n    </queries>\n" +
      manifest.slice(manifestRootOpenEnd + 1);
    manifestChanged = true;
  }
  if (!/android:hardwareAccelerated\s*=/.test(applicationMatch[0])) {
    const acceleratedApplicationTag = applicationMatch[0].replace(
      />$/,
      ' android:hardwareAccelerated="true">',
    );
    manifest = manifest.replace(applicationMatch[0], acceleratedApplicationTag);
    manifestChanged = true;
    console.info("[Android] Explicitly enabled hardware-accelerated rendering for the WebView.");
  }

  const additions = permissions
    .filter((permission) => !manifest.includes(`android:name="${permission}"`))
    .map((permission) => {
      const maxSdk =
        permission === "android.permission.BLUETOOTH" ||
        permission === "android.permission.BLUETOOTH_ADMIN" ||
        permission === "android.permission.ACCESS_COARSE_LOCATION" ||
        permission === "android.permission.ACCESS_FINE_LOCATION"
          ? ` android:maxSdkVersion="30"`
          : "";
      const scanFlags =
        permission === "android.permission.BLUETOOTH_SCAN"
          ? ` android:usesPermissionFlags="neverForLocation"`
          : "";
      return `    <uses-permission android:name="${permission}"${maxSdk}${scanFlags} />`;
    });

  // Capacitor BLE also contributes BLUETOOTH_SCAN; retain its no-location assertion.
  const scanPermissionPattern =
    /<uses-permission\b(?=[^>]*android:name="android\.permission\.BLUETOOTH_SCAN")[^>]*\/>/;
  const scanPermission = manifest.match(scanPermissionPattern)?.[0];
  if (scanPermission && !scanPermission.includes("android:usesPermissionFlags=")) {
    manifest = manifest.replace(
      scanPermission,
      scanPermission.replace(/\s*\/>$/, ` android:usesPermissionFlags="neverForLocation" />`),
    );
    manifestChanged = true;
  }

  if (!manifest.includes('android:name="android.hardware.microphone"')) {
    additions.push(
      '    <uses-feature android:name="android.hardware.microphone" android:required="false" />',
    );
  }

  if (additions.length > 0) {
    const applicationIndex = manifest.indexOf("<application");
    manifest =
      manifest.slice(0, applicationIndex) +
      additions.join("\n") +
      "\n    " +
      manifest.slice(applicationIndex);
    manifestChanged = true;
    console.info(
      "[Android] Declared notification, microphone, foreground-service, wake-lock and vibration permissions.",
    );
  }

  if (!manifest.includes('android:name=".AlwaysOnVoiceService"')) {
    const closeApplicationIndex = manifest.lastIndexOf("</application>");
    if (closeApplicationIndex < 0) {
      throw new Error("Generated AndroidManifest.xml has no closing application element.");
    }
    const serviceElement = [
      "        <service",
      '            android:name=".AlwaysOnVoiceService"',
      '            android:exported="false"',
      '            android:foregroundServiceType="microphone" />',
    ].join("\n");
    manifest =
      manifest.slice(0, closeApplicationIndex) +
      serviceElement +
      "\n    " +
      manifest.slice(closeApplicationIndex);
    manifestChanged = true;
    console.info(
      "[Android] Declared AlwaysOnVoiceService microphone foreground service in AndroidManifest.xml.",
    );
  }


  if (!manifest.includes('android:name=".DailyIconAlarmReceiver"')) {
    const closeApplicationIndex = manifest.lastIndexOf("</application>");
    if (closeApplicationIndex < 0) {
      throw new Error("Generated AndroidManifest.xml has no closing application element.");
    }
    const receiverElement = [
      "        <receiver",
      '            android:name=".DailyIconAlarmReceiver"',
      '            android:enabled="true"',
      '            android:exported="false">',
      "            <intent-filter>",
      '                <action android:name="android.intent.action.BOOT_COMPLETED" />',
      '                <action android:name="android.intent.action.TIME_SET" />',
      '                <action android:name="android.intent.action.TIMEZONE_CHANGED" />',
      '                <action android:name="android.intent.action.DATE_CHANGED" />',
      '                <action android:name="com.homecontrol.dashboard.DAILY_ICON_UPDATE" />',
      "            </intent-filter>",
      "        </receiver>",
    ].join("\n");
    manifest =
      manifest.slice(0, closeApplicationIndex) +
      receiverElement +
      "\n    " +
      manifest.slice(closeApplicationIndex);
    manifestChanged = true;
    console.info("[Android] Registered daily icon shortcut refresh for local day changes and device restart.");
  }

  if (manifestChanged) {
    await writeFile(MANIFEST_PATH, manifest);
  } else {
    console.info(
      "[Android] Hardware acceleration, required Android permissions, and AlwaysOnVoiceService are already configured.",
    );
  }
}

async function configureVoskDependency() {
  let gradle = await readFile(APP_GRADLE, "utf8");
  const marker = "// Home Control: offline Vosk speech recognition.";
  if (gradle.includes(marker)) return;
  gradle += [
    "",
    marker,
    "dependencies {",
    "    implementation 'net.java.dev.jna:jna:5.18.1@aar'",
    "    implementation 'com.alphacephei:vosk-android:0.3.75@aar'",
    "}",
    "",
  ].join("\n");
  await writeFile(APP_GRADLE, gradle);
  console.info("[Android] Added Vosk Android and JNA native speech dependencies.");
}

async function prepareWebKitDependency() {
  let gradle = await readFile(APP_GRADLE, "utf8");

  if (gradle.includes("androidx.webkit:webkit:")) {
    console.info("[Android] AndroidX WebKit dependency already exists.");
    return;
  }

  gradle +=
    '\n\n// Home Control: stable asynchronous WebView startup API.\ndependencies {\n    implementation "' +
    WEBKIT_DEPENDENCY +
    '"\n}\n';
  await writeFile(APP_GRADLE, gradle);
  console.info("[Android] Added " + WEBKIT_DEPENDENCY + ".");
}

async function configureAbiSplits() {
  let gradle = await readFile(APP_GRADLE, "utf8");
  const marker = "// Home Control: Vosk-compatible ABI APK variants.";
  const previousAbis = "include 'armeabi-v7a', 'arm64-v8a', 'x86'";
  const supportedAbis = "include 'armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64'";
  const unconditionalEnable = "            enable true";
  // AGP can emit duplicate shrunk-resources outputs when ABI APK splits and
  // resource shrinking are active in the same variant (issuetracker 402800800).
  // Keep ABI splits for assembleRelease but disable resource shrinking there;
  // bundleRelease disables APK splits and retains resource shrinking for the AAB.
  const bundleSafeEnable =
    "            enable !gradle.startParameter.taskNames.any { it.toLowerCase().contains('bundle') }";

  if (gradle.includes(marker)) {
    const upgradedGradle = gradle
      .replace(previousAbis, supportedAbis)
      .replace(unconditionalEnable, bundleSafeEnable);
    const configured =
      upgradedGradle.includes(supportedAbis) &&
      upgradedGradle.includes(bundleSafeEnable) &&
      upgradedGradle.includes("universalApk true");
    if (!configured)
      throw new Error(
        "The project-owned Android ABI split configuration is incomplete or unsupported.",
      );
    if (upgradedGradle !== gradle) await writeFile(APP_GRADLE, upgradedGradle);
    console.info(
      "[Android] Vosk ABI-specific APKs (including x86_64), bundle-safe split gating, and the universal manual-install fallback are configured.",
    );
    return;
  }

  gradle += [
    "",
    marker,
    "android {",
    "    splits {",
    "        abi {",
    bundleSafeEnable,
    "            reset()",
    "            include 'armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64'",
    "            universalApk true",
    "        }",
    "    }",
    "}",
    "",
  ].join("\n");
  await writeFile(APP_GRADLE, gradle);
  console.info(
    "[Android] Configured ARMv7, ARM64, x86 and x86_64 APKs plus bundle-safe split gating and the universal manual-install fallback.",
  );
}

async function configureReleaseOptimization() {
  let gradle = await readFile(APP_GRADLE, "utf8");
  const releaseBlock = gradle.match(/(\bbuildTypes\s*\{\s*\brelease\s*\{)([\s\S]*?)(\n\s*\}\s*\})/);

  if (!releaseBlock) {
    throw new Error("Generated app/build.gradle is missing the expected release build type.");
  }

  const minifySetting = releaseBlock[2].match(/^(\s*)minifyEnabled\s+(true|false)\s*$/m);
  if (!minifySetting) {
    throw new Error("Generated Android release build has no recognizable minifyEnabled setting.");
  }

  const proguardSetting = releaseBlock[2].match(
    /^(\s*)proguardFiles\s+getDefaultProguardFile\(['"]proguard-android(?:-optimize)?\.txt['"]\),\s*['"]proguard-rules\.pro['"]\s*$/m,
  );
  if (!proguardSetting) {
    throw new Error("Generated Android release build has an unsupported ProGuard configuration.");
  }

  let optimizedRelease = releaseBlock[2].replace(
    minifySetting[0],
    minifySetting[1] + "minifyEnabled true",
  );
  const shrinkSetting = optimizedRelease.match(/^(\s*)shrinkResources\s+(true|false)\s*$/m);
  const shrinkResourcesForBundle =
    "!gradle.startParameter.taskNames.any { it.toLowerCase().contains('assemble') }";
  if (shrinkSetting) {
    optimizedRelease = optimizedRelease.replace(
      shrinkSetting[0],
      shrinkSetting[1] + "shrinkResources " + shrinkResourcesForBundle,
    );
  } else {
    optimizedRelease = optimizedRelease.replace(
      /^(\s*)minifyEnabled\s+true\s*$/m,
      "$1minifyEnabled true\n$1shrinkResources " + shrinkResourcesForBundle,
    );
  }
  optimizedRelease = optimizedRelease.replace(
    proguardSetting[0],
    proguardSetting[1] +
      "proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'",
  );

  if (optimizedRelease !== releaseBlock[2]) {
    gradle = gradle.replace(releaseBlock[0], releaseBlock[1] + optimizedRelease + releaseBlock[3]);
    await writeFile(APP_GRADLE, gradle);
    console.info(
      "[Android] Enabled R8 minification; resource shrinking is task-aware for ABI APK and AAB builds.",
    );
  } else {
    console.info(
      "[Android] R8 minification and task-aware resource shrinking configuration are already current.",
    );
  }

  // Explicit resource-shrinking keep policy so Capacitor launcher icons, splash
  // drawables, adaptive-icon XML, file-provider paths and app config are never
  // stripped when accessed via reflective getIdentifier() lookups.
  const rawDir = path.join(ANDROID_ROOT, "app", "src", "main", "res", "raw");
  await mkdir(rawDir, { recursive: true });
  const keepXmlPath = path.join(rawDir, "keep.xml");
  const keepXmlContent = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<resources xmlns:tools="http://schemas.android.com/tools"',
    '    tools:shrinkMode="safe"',
    '    tools:keep="@mipmap/ic_launcher*,@drawable/splash*,@drawable/ic_launcher*,@xml/*,@string/app_name,@string/title_activity_main,@string/package_name,@string/custom_url_scheme" />',
    "",
  ].join("\n");
  let existingKeepXml = null;
  try {
    existingKeepXml = await readFile(keepXmlPath, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (existingKeepXml !== keepXmlContent) {
    await writeFile(keepXmlPath, keepXmlContent);
    console.info("[Android] Wrote safe R8 resource-shrinking keep rules to res/raw/keep.xml.");
  }

  const rulesPath = path.join(ANDROID_ROOT, "app", "proguard-rules.pro");
  const rulesMarker = "# Home Control: Capgo Updater R8 compatibility rules.";
  const voskRulesMarker = "# Home Control: Vosk and JNA reflection compatibility rules.";
  const logStripRulesMarker =
    "# Home Control: strip verbose/debug/info Android logs in release builds.";
  const voskRules = [
    voskRulesMarker,
    "-keep class org.vosk.** { *; }",
    "-keep class com.sun.jna.** { *; }",
    "-dontwarn com.sun.jna.**",
  ].join("\n");
  const logStripRules = [
    logStripRulesMarker,
    "-assumenosideeffects class android.util.Log {",
    "    public static int v(...);",
    "    public static int d(...);",
    "    public static int i(...);",
    "}",
  ].join("\n");
  const updaterRules = [
    rulesMarker,
    "-keepattributes *Annotation*, Signature",
    "-keep class ee.forgr.capacitor_updater.** { *; }",
    "-keep class com.getcapacitor.Bridge {",
    "    com.getcapacitor.MessageHandler msgHandler;",
    "}",
    "-keep class com.getcapacitor.MessageHandler { *; }",
    "-keep class com.getcapacitor.PluginCall {",
    "    <init>(com.getcapacitor.MessageHandler, java.lang.String, java.lang.String, java.lang.String, com.getcapacitor.JSObject);",
    "}",
    "-keep class * implements com.getcapacitor.PluginHandle {",
    "    public void invoke(java.lang.String, com.getcapacitor.PluginCall);",
    "}",
  ].join("\n");

  let rules = await readFile(rulesPath, "utf8");
  let rulesChanged = false;
  if (!rules.includes(rulesMarker)) {
    rules = rules.trimEnd() + "\n\n" + updaterRules + "\n";
    rulesChanged = true;
  }
  if (!rules.includes(voskRulesMarker)) {
    rules = rules.trimEnd() + "\n\n" + voskRules + "\n";
    rulesChanged = true;
  }
  if (!rules.includes(logStripRulesMarker)) {
    rules = rules.trimEnd() + "\n\n" + logStripRules + "\n";
    rulesChanged = true;
  }
  if (rulesChanged) {
    await writeFile(rulesPath, rules);
    console.info("[Android] Added Capgo, Vosk/JNA, and release log-stripping R8 rules.");
  }
}

async function configurePackagingAndLocaleTrimming() {
  let gradle = await readFile(APP_GRADLE, "utf8");
  const marker = "// Home Control: locale trimming and APK/AAB packaging hygiene.";

  if (gradle.includes(marker)) {
    console.info("[Android] Locale trimming and packaging excludes are already configured.");
    return;
  }

  gradle += [
    "",
    marker,
    "android {",
    "    defaultConfig {",
    "        resourceConfigurations += ['fa', 'en']",
    "    }",
    "    packaging {",
    "        resources {",
    "            excludes += [",
    "                'META-INF/LICENSE*',",
    "                'META-INF/NOTICE*',",
    "                'META-INF/AL2.0',",
    "                'META-INF/LGPL2.1',",
    "                'META-INF/*.kotlin_module',",
    "                'DebugProbesKt.bin',",
    "            ]",
    "        }",
    "    }",
    "}",
    "",
  ].join("\n");
  await writeFile(APP_GRADLE, gradle);
  console.info("[Android] Configured fa/en locale trimming and packaging metadata excludes.");
}

async function configureTemporaryReleaseSigning() {
  let gradle = await readFile(APP_GRADLE, "utf8");
  const marker = "// Home Control: temporary CI release signing configuration.";

  if (gradle.includes(marker)) {
    console.info("[Android] Temporary release signing configuration is already present.");
    return;
  }

  gradle += [
    "",
    marker,
    "android {",
    "    signingConfigs {",
    "        release {",
    '            def keystorePath = System.getenv("ANDROID_KEYSTORE_PATH")',
    "            if (keystorePath) {",
    "                storeFile file(keystorePath)",
    '                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")',
    '                keyAlias System.getenv("ANDROID_KEY_ALIAS")',
    '                keyPassword System.getenv("ANDROID_KEY_PASSWORD")',
    "            }",
    "        }",
    "    }",
    "",
    "    buildTypes {",
    "        release {",
    '            if (System.getenv("ANDROID_KEYSTORE_PATH")) {',
    "                signingConfig signingConfigs.release",
    "            }",
    "        }",
    "    }",
    "}",
    "",
  ].join("\n");
  await writeFile(APP_GRADLE, gradle);
  console.info("[Android] Configured environment-backed temporary release signing.");
}

async function main() {
  await prepareMainActivity();
  await prepareAndroidManifestPermissions();
  await prepareWebKitDependency();
  await configureVoskDependency();
  await configureAbiSplits();
  await configurePackagingAndLocaleTrimming();
  await configureReleaseOptimization();
  await configureTemporaryReleaseSigning();
  console.info("[Android] Native Capacitor optimizations are ready.");
}

main().catch((error) => {
  console.error("[Android] Native preparation failed:", error);
  process.exitCode = 1;
});
