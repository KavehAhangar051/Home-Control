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

## Safety constraints

- Do not force `WebView` renderer priority to waived unless renderer termination and recovery are implemented.
- Do not globally promote DOM elements to GPU layers; layer memory and fill rate can increase power usage.
- Do not switch Android's existing Canvas2D Dissolve path to WebGL without testing affected physical GPUs.
- Keep all foreground animation frames, quality and user preferences unchanged.
- Record before/after results from the same device and workload; revert source-level optimizations that do not show a repeatable gain.
