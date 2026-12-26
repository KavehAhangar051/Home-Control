import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const NATIVE_PLUGIN_CLASS = "AndroidRuntimePermissionsPlugin";

export async function prepareNativePermissionsPlugin(sourceDirectory, packageName) {
  const pluginPath = path.join(sourceDirectory, `${NATIVE_PLUGIN_CLASS}.java`);
  const pluginSource = String.raw`package ${packageName};

import android.Manifest;
import android.app.Activity;
import android.app.ActivityManager;
import android.os.PowerManager;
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
import android.os.Process;
import android.provider.Settings;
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

    @Override
    public void load() {
        super.load();
        registerWifiNetworkCallback();
    }

    @Override
    protected void handleOnDestroy() {
        unregisterWifiNetworkCallback();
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
      "[Android] Generated native notification and runtime permission bridge.",
    );
  } else {
    console.info("[Android] Native runtime permissions plugin is already current.");
  }
}
