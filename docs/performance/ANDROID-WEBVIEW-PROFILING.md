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

## Cold-start and frame-jank traces

For a repeatable startup capture, force-stop the application before recording, start the trace first, then launch the dashboard and interact until the Home workspace is responsive. Use the same package ID and scenario for each run.

For detailed WebView tracing, follow the official [Android WebView Perfetto guide](https://developer.android.com/develop/ui/views/layout/webapps/trace-webview). Enable Android `am`, `aidl`, `ss`, `view`, `webview`, and `wm` categories together with Chromium `android_webview.timeline`, `android_webview`, `blink`, `v8`, `startup`, `navigation`, `interactions`, `loading`, and `net`. Android 9 can be profiled with Android Studio CPU/System Trace; Android 10+ system traces use Perfetto format.

A 60 Hz display allows 16.67 ms per frame, 90 Hz allows 11.11 ms, and 120 Hz allows 8.33 ms. Inspect missed/partially presented frames, CPU scheduling, WebView renderer activity and long main-thread tasks rather than relying on average FPS alone. Keep host and renderer memory separate: modern WebView renders content in a separate process, with possible single-process fallback on low-RAM devices.

The dashboard hardware diagnostics expose logical CPU-core count and the effective user-selected visual tier. This is not an automatic hardware downgrade: the persisted animation preference remains authoritative.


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
- Metrics are opt-in in production and stay local. No performance data is transmitted to a service.

Use Chrome DevTools Performance traces or Android Perfetto for repeatable device-level validation. The local snapshot is a diagnostic aid, not a substitute for a controlled before/after trace or field data.
