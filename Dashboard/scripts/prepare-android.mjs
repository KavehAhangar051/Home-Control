import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const ANDROID_ROOT = path.resolve("android");
const APP_GRADLE = path.join(ANDROID_ROOT, "app", "build.gradle");
const ACTIVITY_MARKER = "HomeControlWebViewStartup";
const WEBKIT_DEPENDENCY = "androidx.webkit:webkit:1.16.0";
const MANIFEST_PATH = path.join(ANDROID_ROOT, "app", "src", "main", "AndroidManifest.xml");
const NATIVE_PLUGIN_CLASS = "AndroidRuntimePermissionsPlugin";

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
  await prepareNativePermissionsPlugin(path.dirname(activityPath), packageName);

  if (!source.includes(ACTIVITY_MARKER)) {
    if (!/public\s+class\s+MainActivity\s+extends\s+BridgeActivity\b/.test(source)) {
      throw new Error("Generated MainActivity does not match the expected Capacitor Java template.");
    }

    if (/\bonCreate\s*\(/.test(source)) {
      throw new Error(
        "MainActivity already overrides onCreate; refusing to overwrite custom native lifecycle code.",
      );
    }

    const imports = [
    "import android.content.Context;",
    "import android.os.Bundle;",
    "import android.util.Log;",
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
    "    @Override",
    "    protected void onCreate(Bundle savedInstanceState) {",
    "        // Start background-capable WebView initialization before BridgeActivity inflates",
    "        // Capacitor's WebView layout. Do not access WebView APIs before this call.",
    "        startHomeControlWebViewStartup(getApplicationContext());",
    "        super.onCreate(savedInstanceState);",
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
      "        registerPlugin(" + NATIVE_PLUGIN_CLASS + ".class);\n" +
      source.slice(bodyStart);
  }

  await writeFile(activityPath, source);
  console.info("[Android] Native runtime permissions plugin is registered in MainActivity.");
}

async function prepareNativePermissionsPlugin(sourceDirectory, packageName) {
  const pluginPath = path.join(sourceDirectory, NATIVE_PLUGIN_CLASS + ".java");
  const pluginSource = `package ${packageName};

import android.Manifest;
import android.app.ActivityManager;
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
    private int speechSessionGeneration = 0;
    private int speechClientSessionId = 0;
    private boolean speechPermissionRequestPending = false;
    private boolean cancelPendingSpeechPermissionRequest = false;
    private boolean speechRecognizerReady = false;
    private boolean stopRequestedBeforeReady = false;

    @Override
    public void load() {
        super.load();
        registerWifiNetworkCallback();
    }

    @Override
    protected void handleOnDestroy() {
        unregisterWifiNetworkCallback();
        if (speechPermissionRequestPending) {
            cancelPendingSpeechPermissionRequest = true;
        }
        cancelActiveSpeechRecognition();
        super.handleOnDestroy();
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
        return SpeechRecognizer.isRecognitionAvailable(getContext()) ||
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
            call.reject("Android speech recognition service is unavailable.");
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
        if (!hasSpeechRecognitionService()) {
            call.reject("Android speech recognition service is unavailable.");
            return;
        }

        Integer requestedSessionId = call.getInt("sessionId");
        if (requestedSessionId == null || requestedSessionId != speechClientSessionId) {
            call.reject("Speech recognition start was cancelled.");
            return;
        }
        final int clientSessionId = requestedSessionId;

        cancelActiveSpeechRecognition();
        speechClientSessionId = clientSessionId;
        lastPartialSpeechTranscript = "";
        lastFinalSpeechTranscript = "";
        final int sessionId = ++speechSessionGeneration;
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
        pendingSpeechStopCall.resolve(result);
        pendingSpeechStopCall = null;
    }

    private void rejectPendingSpeechStopCall(String message) {
        if (pendingSpeechStopCall == null) {
            return;
        }

        pendingSpeechStopCall.reject(message);
        pendingSpeechStopCall = null;
    }

    private void cancelActiveSpeechRecognition() {
        speechSessionGeneration++;
        speechClientSessionId = 0;
        rejectPendingSpeechStopCall("Speech recognition was cancelled.");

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

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String rawUrl = call.getString("url");
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            call.reject("A download URL is required.");
            return;
        }

        Uri uri = Uri.parse(rawUrl);
        String path = uri.getPath();
        boolean trustedNativeAsset =
            "https".equalsIgnoreCase(uri.getScheme()) &&
            "github.com".equalsIgnoreCase(uri.getHost()) &&
            path != null &&
            path.startsWith("/KavehAhangar051/Home-Control-Dashboard/releases/download/native-v") &&
            path.endsWith("/Home-Control-Dashboard.apk");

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
    console.info("[Android] Generated native notification, runtime permission and speech recognition bridge.");
  } else {
    console.info("[Android] Native runtime permissions plugin is already current.");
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
  ];

  const applicationMatch = manifest.match(/<application\b[^>]*>/s);
  if (!applicationMatch) {
    throw new Error("Generated AndroidManifest.xml has no application element.");
  }

  if (/android:hardwareAccelerated\s*=\s*["']false["']/.test(manifest)) {
    throw new Error("Android hardware acceleration is explicitly disabled; refusing a software-rendered WebView build.");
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

  const misplacedQueryPattern = /<queries>\s*<intent>\s*<action android:name="android.speech.RecognitionService"\s*\/>\s*<\/intent>\s*<\/queries>/g;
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
        manifest.slice(0, queriesEnd) +
        recognitionIntent +
        "\n    " +
        manifest.slice(queriesEnd);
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
    .map((permission) => `    <uses-permission android:name="${permission}" />`);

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
    console.info("[Android] Declared only the notification, microphone and vibration permissions.");
  }

  if (manifestChanged) {
    await writeFile(MANIFEST_PATH, manifest);
  } else {
    console.info("[Android] Hardware acceleration and required Android permissions are already configured.");
  }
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




async function removeRedundantAbiSplits() {
  let gradle = await readFile(APP_GRADLE, "utf8");
  const marker = "// Home Control: device-optimized Android ABI packages.";
  const markerIndex = gradle.indexOf(marker);

  if (markerIndex < 0) {
    console.info("[Android] No project-owned ABI split configuration; keeping one universal APK.");
    return;
  }

  const blockStart = gradle.indexOf("splits {", markerIndex);
  const braceStart = gradle.indexOf("{", blockStart);
  if (blockStart < 0 || braceStart < 0) {
    throw new Error("The project-owned Android ABI split block is malformed.");
  }

  let depth = 0;
  let blockEnd = -1;
  for (let index = braceStart; index < gradle.length; index += 1) {
    if (gradle[index] === "{") depth += 1;
    if (gradle[index] === "}") depth -= 1;
    if (depth === 0) {
      blockEnd = index + 1;
      break;
    }
  }

  if (blockEnd < 0) {
    throw new Error("The project-owned Android ABI split block is not closed.");
  }

  const lineStart = gradle.lastIndexOf("\n", markerIndex) + 1;
  gradle = gradle.slice(0, lineStart) + gradle.slice(blockEnd).replace(/^\r?\n/, "");
  await writeFile(APP_GRADLE, gradle);
  console.info("[Android] Removed redundant ABI splits; the universal APK is the only sideload package.");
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

  const proguardSetting = releaseBlock[2].match(/^(\s*)proguardFiles\s+getDefaultProguardFile\(['"]proguard-android(?:-optimize)?\.txt['"]\),\s*['"]proguard-rules\.pro['"]\s*$/m);
  if (!proguardSetting) {
    throw new Error("Generated Android release build has an unsupported ProGuard configuration.");
  }

  let optimizedRelease = releaseBlock[2].replace(
    minifySetting[0],
    minifySetting[1] + "minifyEnabled true",
  );
  optimizedRelease = optimizedRelease.replace(
    proguardSetting[0],
    proguardSetting[1] + "proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'",
  );

  if (optimizedRelease !== releaseBlock[2]) {
    gradle = gradle.replace(releaseBlock[0], releaseBlock[1] + optimizedRelease + releaseBlock[3]);
    await writeFile(APP_GRADLE, gradle);
    console.info("[Android] Enabled optimized R8 shrinking and obfuscation for Release builds.");
  } else {
    console.info("[Android] Optimized R8 Release configuration is already current.");
  }

  const rulesPath = path.join(ANDROID_ROOT, "app", "proguard-rules.pro");
  const rulesMarker = "# Home Control: Capgo Updater R8 compatibility rules.";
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
  if (!rules.includes(rulesMarker)) {
    rules = rules.trimEnd() + "\n\n" + updaterRules + "\n";
    await writeFile(rulesPath, rules);
    console.info("[Android] Added upstream Capgo Updater reflection rules for R8.");
  }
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
  await removeRedundantAbiSplits();
  await configureReleaseOptimization();
  await configureTemporaryReleaseSigning();
  console.info("[Android] Native Capacitor optimizations are ready.");
}

main().catch((error) => {
  console.error("[Android] Native preparation failed:", error);
  process.exitCode = 1;
});
