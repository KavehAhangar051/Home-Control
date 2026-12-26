# Android WebView battery and memory profiling

This guide defines the repeatable device-side baseline used before accepting Android battery or memory optimizations. It does not claim a performance improvement by itself.

## Test controls

Keep the physical device, Android/System WebView versions, display brightness, refresh rate, network, battery level, thermal state and test duration consistent. Run the same scenarios in this order:

1. Cold launch and startup.
2. Five minutes idle in the foreground.
3. Five minutes of representative dashboard interactions, including live device updates.
4. Five minutes idle in the background with the screen off.
5. Return to the dashboard and verify state synchronization and animation continuity.

## Capture host and renderer memory

```bash
adb shell dumpsys meminfo <package-id>
adb shell dumpsys activity processes <package-id>
adb shell dumpsys meminfo <renderer-pid>
```

Find the renderer PID in the activity-process output by locating the associated `SandboxedProcessService` / `webview:sandboxed_process` entry. The host package report alone does not include the renderer's complete memory footprint.

## Capture frame and battery data

```bash
adb shell dumpsys gfxinfo <package-id> framestats
adb shell dumpsys batterystats <package-id>
```

For a fresh controlled battery-statistics window, reset counters before the test only when intentionally discarding the device's previous diagnostic history:

```bash
adb shell dumpsys batterystats --reset
```

Compare CPU time, wake locks, frame-time distribution, host/renderer memory and battery counters across identical scenarios. Avoid treating a single short battery counter delta as a precise battery-life estimate.

## Deep trace

Use [Perfetto WebView tracing](https://developer.android.com/develop/ui/views/layout/webapps/trace-webview) for system-wide scheduling, WebView, rendering and power attribution. Include Android `am`, `view`, `webview`, `wm` and CPU scheduling/power probes, plus Chromium `android_webview`, `blink` and `v8` categories. Use `chrome://inspect/#devices` and Chrome DevTools Memory to inspect the renderer JavaScript heap and allocation timeline.

## Device and WebView identity

The Android hardware diagnostics card reports the device's supported ABIs, whether the running app process is 32-bit or 64-bit, and the selected WebView provider package/version. Record these values with every performance trace; Android API level alone does not identify the Chromium/WebView runtime.

The native bridge uses `WebViewCompat.getCurrentWebViewPackage()` to read the provider package metadata without creating a WebView. The new fields are optional in the TypeScript contract, so an OTA update remains compatible with older installed native bridges; unavailable provider metadata is hidden rather than treated as a startup failure. This helps distinguish Android 8/9 Chrome-provided WebView configurations from Android 10+ system WebView deployments and vendor-specific providers.

## Safety constraints

- Do not force `WebView` renderer priority to waived unless renderer termination and recovery are implemented.
- Do not globally promote DOM elements to GPU layers; layer memory and fill rate can increase power usage.
- Do not switch Android's existing Canvas2D Dissolve path to WebGL without testing affected physical GPUs.
- Keep all foreground animation frames, quality and user preferences unchanged.
- Record before/after results from the same device and workload; revert source-level optimizations that do not show a repeatable gain.

## Repeatable cold-start and WebView trace protocol

Use a physical Android device. A browser-based Lighthouse run or an emulator-only result is not a substitute for a device trace. Keep the APK, device, workload and network conditions identical when comparing revisions.

### 1. Record the test identity

Capture these values with every trace:

- Device manufacturer/model and Android release/API level.
- Android build fingerprint, WebView provider package/version and Chrome version if present.
- Dashboard version, Native version, Android versionCode, APK SHA-256 and package ID (`com.homecontrol.dashboard`).
- Display refresh rate, brightness, battery level and thermal state.
- Network type and quality (Wi-Fi/mobile, signal strength, latency or whether the broker/server is local or remote).
- Test mode (cold/warm), run number and exact scenario.

Useful device commands:

```bash
adb shell getprop ro.product.manufacturer
adb shell getprop ro.product.model
adb shell getprop ro.build.version.release
adb shell getprop ro.build.version.sdk
adb shell getprop ro.build.fingerprint
adb shell dumpsys webviewupdate
adb shell dumpsys display
adb shell dumpsys battery
```

Record the APK digest on the workstation:

```bash
sha256sum Home-Control-Dashboard.apk
```

### 2. Separate the startup milestones

Do not report one ambiguous "startup time". Capture these milestones independently:

1. **TTID (Time to Initial Display):** Android's first displayed Activity frame. Find the `ActivityManager: Displayed com.homecontrol.dashboard/...` line in unfiltered Logcat. This is not proof that the web dashboard is ready.
2. **Dashboard interactive:** first moment the Home workspace can accept normal user interaction without a loading/initialization overlay.
3. **MQTT ready:** first moment the dashboard reports its normal connected/ready state and live device state has synchronized.

Record milestones 2 and 3 separately (for example, with a screen recording and a timestamped test log). The current dashboard does not automatically expose these as Android TTFD markers; do not label TTID as TTFD or infer MQTT readiness from the first frame. Android's TTFD concept means the app is fully usable, not merely visible.

### 3. Capture three cold-start runs

For each run:

1. Close the dashboard and force-stop its process. Do not clear app data or cache unless the test explicitly targets first-install behavior.
2. In a Chromium-based desktop browser, open [Perfetto UI](https://ui.perfetto.dev) and select **Record new trace**.
3. Configure the categories in the next section and start recording before launching the app.
4. Launch the app from the same entry point and wait until both Dashboard interactive and MQTT ready milestones have been observed.
5. Stop the trace manually and save the original trace file.
6. Record TTID, Dashboard interactive, MQTT ready, CPU/memory/frame data and any errors.
7. Repeat until there are three independent cold-start runs.

Force-stop command:

```bash
adb shell am force-stop com.homecontrol.dashboard
```

Use the median of the three runs for each milestone, and retain all three raw measurements. If run-to-run spread is large, investigate environmental variance before comparing code changes. Do not mix cold and warm launches in one result set.

### 4. Perfetto WebView categories

The official [Android WebView tracing guide](https://developer.android.com/develop/ui/views/layout/webapps/trace-webview) recommends the following configuration in Perfetto UI:

- **Android apps & svcs → Atrace userspace annotations:** enable `am`, `aidl`, `ss`, `view`, `webview`, and `wm`.
- In the same probe, enable **Record events from all Android apps and services**.
- **Chrome browser:** enable Chrome browser tracing.
- **Additional Categories:**

```text
android_webview.timeline, android_webview, base, blink, benchmark,
blink.worker, blink.user_timing, blink.resource, blink.net,
blink.console, blink.bindings, browser, Java, startup, navigation,
interactions, loading, net, netlog, v8
```

- **High Overhead Categories:** enable `disabled-by-default-histogram_samples` only when the extra detail is needed; it has higher overhead.

Start tracing before launching the force-stopped app. Do not use a fixed-duration capture that can truncate startup; stop after the scenario is complete.

### 5. Read the trace by subsystem

- `android_webview` / `android_webview.timeline`: WebView initialization and rendering lifecycle.
- `blink` / `v8`: document parsing, style/layout and JavaScript execution.
- `startup` / `navigation`: browser engine and page startup phases.
- `net` / `netlog`: resource/network request timing; correlate with MQTT readiness separately.
- Android `am`, `view`, `wm`, and `aidl`: Activity startup, view drawing, window changes and cross-process calls.
- CPU scheduling and thread tracks: identify main-thread stalls, renderer contention and work that delays first interaction.

Trace event names can vary by Android/WebView version. Prefer the higher-level categories and correlate the same phase across repeated runs instead of relying on a single internal marker.

### 6. Capture memory, CPU and frame data

Capture host and WebView renderer separately after the same scenario milestone:

```bash
adb shell dumpsys meminfo com.homecontrol.dashboard
adb shell dumpsys activity processes com.homecontrol.dashboard
adb shell dumpsys gfxinfo com.homecontrol.dashboard framestats
adb shell dumpsys batterystats com.homecontrol.dashboard
```

Use the activity-process output to identify the WebView renderer PID (the associated sandboxed renderer process); then capture its memory and a CPU snapshot:

```bash
adb shell dumpsys meminfo <renderer-pid>
adb shell top -b -n 1 -p <renderer-pid>
```

Capture the app process CPU separately by using its PID. Do not add host and renderer PSS blindly if the device reports shared pages; retain the raw reports and state which process each measurement represents.

For method-level CPU analysis, use **Android Studio → Profilers → CPU → Record** and select a trace mode appropriate to the question. The Android system trace explains scheduling and cross-process behavior; the CPU Profiler is needed to inspect app method/function activity. Use the Memory Profiler when allocation or garbage-collection behavior is suspected.

For frame analysis, inspect `gfxinfo framestats` and the Perfetto frame/render tracks. Do not rely on average FPS alone. The frame budget is 16.67 ms at 60 Hz, 11.11 ms at 90 Hz and 8.33 ms at 120 Hz; compare missed/slow frames against the device's actual refresh rate.

Battery counters are coarse diagnostics, not a precise battery-life estimate. Reset batterystats only when intentionally discarding prior diagnostic history, and apply the same reset/test procedure to every comparison.

### 7. Android 9 and newer capture options

The Android System Tracing app is available on Android 9 (API 28) and newer. It can record directly on-device and share the trace:

- Android 10 (API 29) and newer save Perfetto-format traces.
- Android 9 saves Systrace-format traces.
- Both formats can be opened in the [Perfetto trace viewer](https://ui.perfetto.dev).

**Perfetto service availability on Android 9/10:** Perfetto platform services are available from Android 9, but are enabled by default only from Android 11. On non-Pixel Android 9 or 10 devices, the Perfetto documentation notes that tracing may require enabling the service before command-line Perfetto capture:

```bash
adb shell setprop persist.traced.enable 1
```

Use this only on a test device when the Perfetto service is unavailable, and follow device/vendor policy. This is not needed on Android 11+ and is not a universal setup step. If the service cannot be enabled, use the built-in System Tracing app or a compatible Systrace/Android Studio capture path.

For a detailed WebView investigation, prefer the Perfetto UI category configuration above when the device/provider supports it. On Android 9, use the on-device System Tracing utility or a compatible Systrace/Android Studio system trace; do not assume every newer WebView category is exposed by every older provider. Use Android Studio CPU Profiler separately for method-level CPU traces.

References: [Capture a system trace on a device](https://developer.android.com/topic/performance/tracing/on-device), [Overview of system tracing](https://developer.android.com/topic/performance/tracing/), and [App startup time (TTID/TTFD)](https://developer.android.com/topic/performance/issues/launch-time).

### 8. What to send for review

Provide the original trace files (not only screenshots), the three-run measurements, and the device/test identity from section 1. Include:

- The exact dashboard commit/tag and APK SHA-256.
- Android/API and WebView provider/version.
- Cold or warm launch, run number and network condition.
- TTID, Dashboard interactive and MQTT ready timestamps.
- Host and renderer memory/CPU reports and frame statistics.
- Any observed disconnect, reconnect, state-sync delay or rendering stall.

Do not change animation quality, user preferences, display refresh rate or MQTT workload between before/after captures. A source optimization is accepted only when correctness is preserved and repeatable measurements show a gain beyond normal run-to-run noise.

## In-browser performance diagnostics

The root `MotionProvider` mounts the headless observer once for the lifetime of the dashboard. It does not create UI or send telemetry. In development, collection starts after the provider's client effect mounts. In production, collection remains off by default and can be enabled in any of three ways:

- Open the dashboard with `?diagnostics=1` in the URL.
- Set `localStorage.setItem("dashboard_perf_diagnostics", "1")` and reload the dashboard.
- Call `window.__dashboardPerf?.getReport()` in DevTools to start collection on demand after the dashboard has mounted.

Read the current snapshot in the DevTools Console with:

```js
window.__dashboardPerf?.getReport()
```

Reset the in-memory counters without disconnecting the observers with:

```js
window.__dashboardPerf?.reset()
```

The handle is registered after client mount, so it is expected to be unavailable during SSR or before hydration. The snapshot is useful for local triage, but its values have explicit boundaries:

- `cls` is the maximum observed CLS session window (1-second gap, 5-second maximum window), not a lifetime sum.
- `inpWorstMs` is the longest observed Event Timing interaction group in the current document. It is not the official field INP percentile; use a field RUM implementation such as `web-vitals/attribution` when official INP reporting is required.
- `inpWorstAttribution` breaks that observed interaction into input delay, event processing and presentation delay. Long Animation Frames remain an additional script/style/layout diagnostic where supported.
- `loafWorstAttribution` describes the longest frame: blocking time, work before rendering, render/style-layout timing, whether a UI event occurred, and up to three longest attributed main-thread scripts. Each script includes its invocation source/type, function name, forced style/layout time and a query/hash-free asset path.
- Missing script entries do not prove JavaScript was uninvolved: rendering work and cross-origin/privacy boundaries may not expose script attribution. The reported function is the entry point, not necessarily the deepest slow function.
- Metrics are opt-in in production and stay local. No performance data is transmitted to a service.

Use Chrome DevTools Performance traces or Android Perfetto for repeatable device-level validation. The local snapshot is a diagnostic aid, not a substitute for a controlled before/after trace or field data.
