# Capacitor and Android capability audit

**Audit date:** 4 December 2026  
**Repository:** Home-Control-Dashboard, branch main  
**Runtime baseline:** Capacitor Core 8.6.3, Capacitor App 8.1.2, Capgo Updater 8.54.2  
**Scope:** Android packaging, native bridge, device adaptation and Capacitor APIs. This is a source/configuration audit, not a physical-device benchmark.

## Executive decision

Keep one universal APK as a compatibility fallback and one Android App Bundle (AAB) for store distribution. The Native 1.4.2 release added Vosk 0.3.75 and JNA native libraries: the published universal APK is 45,185,008 bytes (about 43.1 MiB), while the AAB is 19,225,354 bytes (about 18.3 MiB). This new native payload is a measured reason to publish ABI-specific sideload APKs for the ABIs supported by Vosk, while retaining the universal fallback.

The application currently supports Android API 24+ (Android 7+). Android 9 (API 28) and Android 10 (API 29) are compatibility test targets, not separate product lines. The release workflow builds assembleRelease and bundleRelease, then publishes Home-Control-Dashboard.apk and Home-Control-Dashboard.aab; it does not define API-level flavors or explicit ABI-specific APK outputs.

An AAB is the preferred store artifact: Google Play generates device-targeted APKs from it. The universal APK remains the simplest sideload artifact. Separate ABI APKs should be considered only if native-library inspection and measured download-size comparisons show a material benefit.

## Current implementation inventory

| Capability | Current implementation | Assessment |
|---|---|---|
| App lifecycle | @capacitor/app in usePageVisibility; listens to pause, resume and appStateChange | Implemented |
| System bars / edge-to-edge | Capacitor Core SystemBars config; CSS inset handling and viewport-fit=cover | Implemented |
| OTA updates | @capgo/capacitor-updater; notifyAppReady(), rollback settings and bootstrap | Implemented |
| Device diagnostics | Custom AndroidRuntimePermissions.getDeviceInfo() Java bridge | Implemented; richer than the standard Device API for this app |
| CPU / ABI | Build.SUPPORTED_ABIS, Process.is64Bit() and the first ABI matching the running process bitness | Implemented |
| RAM pressure | ActivityManager.MemoryInfo, isLowRamDevice() | Implemented and displayed |
| Android / WebView identity | Android API/release and WebViewCompat.getCurrentWebViewPackage() | Implemented |
| Runtime permissions | Custom plugin for notifications and microphone, with an app-settings deep link | Implemented; native SpeechRecognizer uses `RECORD_AUDIO` directly and does not request a second WebView `getUserMedia` grant |
| Immediate background notifications | DeferredPlatformRuntime subscribes to useIoTStore.isLocal and calls notifyWhenBackgrounded() on online/offline transitions after an initial online state; Android uses the custom showNotification() bridge | Implemented for connection-state transitions only; requires explicit dashboard consent and OS notification permission; not scheduled delivery or remote push |
| Haptics | Web Vibration API in lib/haptics.ts | Implemented without the Capacitor Haptics plugin |
| Page/network resume | Browser online event plus throttled MQTT resume controller; local WebSocket pauses discovery retries while hidden and requests a fresh ESP32 state snapshot on foreground resume | Implemented; no Capacitor Network plugin |
| Native file/share workflows | No dedicated Capacitor Filesystem, File Transfer or Share integration identified | Not currently required by the shipped flow |
| Battery telemetry | Not returned by the custom device bridge | Optional future diagnostic |

### Native plugin boundary

The custom AndroidRuntimePermissions plugin already returns Android release/API, manufacturer/model, supported ABIs, process bitness, WebView provider/version and memory pressure. Installing @capacitor/device just to repeat model, OS, manufacturer and WebView fields would duplicate the current native bridge. The standard Device plugin becomes useful if the product explicitly needs battery telemetry, language information or its other APIs.

SystemBars is bundled with @capacitor/core; it is not a missing standalone dependency. The includePlugins allowlist currently contains the App and Capgo Updater plugins, while SystemBars is provided by Core.

## APIs not currently integrated: adoption decisions

| API / capability | Current gap | Decision |
|---|---|---|
| Capacitor Network | Native connection-type/change events are not consumed | Candidate, not an automatic install. The existing browser online event and MQTT reconnect/resync path already cover recovery. A native connectivity event may be added as an extra resume signal only after device testing; it must not be treated as proof that the internet or MQTT broker is reachable. |
| Capacitor Device | No standard Device plugin | Do not duplicate existing diagnostics. Consider only battery/language metadata with a clear UI use case. Never collect a persistent device identifier for this dashboard without a specific privacy-reviewed requirement. |
| Local Notifications | No @capacitor/local-notifications plugin or scheduled-notification API. The app has a custom immediate notification bridge for background connectivity transitions. | Immediate connectivity notifications are implemented; scheduled reminders/automation notifications are not. Add scheduling only after defining event semantics, cancellation/update behavior, permission UX and exact-vs-inexact alarm policy. Android 12+ exact alarms can require Alarms & reminders special access; plugin defaults may prompt or fall back. |
| Push Notifications | No FCM/APNs integration or server event-delivery contract | Requires a separate end-to-end design: provider setup, token lifecycle, permission UX, server-side event routing and delivery/security rules. Do not add a client plugin alone and claim remote notifications work. |
| Capacitor Haptics | Existing Vibration API | Optional. Adopt only if testing shows device-specific vibration behavior or API coverage gaps; preserve the current user haptics preference. |
| Keyboard | No dedicated Capacitor Keyboard plugin | Add only to solve a reproduced Android IME/resize/focus issue. Existing web viewport behavior remains the baseline. |
| Preferences | No Capacitor Preferences plugin | Keep the current Zustand/localStorage persistence. Do not migrate stored state without a compatibility and migration plan. |
| Filesystem / File Transfer / Share | No dedicated native file workflow | Useful for a future export/import/backup flow, not a general performance improvement. Add together with a defined file format and recovery behavior. |
| Screen Orientation / Privacy Screen / Browser / App Launcher | No current product requirement identified | Defer; these APIs do not improve the core ESP32 control path by themselves. |


### Notification integration verification (4 December 2026)

- `DeferredPlatformRuntime` subscribes to `useIoTStore.isLocal` and calls `notifyWhenBackgrounded()` when an established connection transitions offline or online while the document is hidden. The Android implementation uses the custom `AndroidRuntimePermissions.showNotification()` bridge; the browser fallback uses the Web Notifications API.
- The helper now fails closed unless the persisted dashboard consent record explicitly contains `permissions.notifications === true`. A missing, malformed or opted-out record blocks dispatch. Browser delivery additionally requires `Notification.permission === "granted"`; Android checks `POST_NOTIFICATIONS` where applicable, app-wide notification enablement and the notification-channel importance before posting.
- This is immediate connectivity-state notification behavior only. It does not provide scheduled reminders, automation notifications, delivery while the web runtime is terminated, or remote push.
- Capacitor Local Notifications provides scheduled local notifications, but scheduling requires a defined product event contract and Android alarm-permission behavior. See [Capacitor Local Notifications v8](https://capacitorjs.com/docs/v8/apis/local-notifications).

## Android distribution matrix

| Distribution | Artifact | Device selection |
|---|---|---|
| Direct GitHub download / in-app updater | ABI-specific APK (ARM64, ARMv7 or x86); universal APK remains the fallback | The updater selects the exact process ABI when a verified matching asset exists; otherwise it uses the universal APK |
| Google Play / compatible store | AAB | Store generates optimized device-specific APKs, including ABI configuration splits where applicable |
| Alternative store without AAB support | ABI-specific APK plus universal fallback | Each split is signed with the same pinned certificate and carries the same monotonically increasing Native versionCode |

### OS compatibility policy

- Minimum supported Android API remains 24 (Android 7+), matching Capacitor 8.
- Android 9 (API 28) and Android 10 (API 29) must be included in the manual compatibility matrix because WebView provider behavior differs across these releases.
- Do not create an APK for every Android release. Keep one minSdk unless a concrete native dependency forces a higher floor.
- Test minimum API 24, Android 9/API 28, Android 10/API 29 and a current Android release. Record each device's WebView provider/version; Android version alone is not a sufficient WebView identity.

### CPU compatibility policy

- Keep the universal APK as a compatibility fallback and the AAB as the store artifact.
- Vosk 0.3.75 documents Android native builds for ARM64, ARMv7 and x86; package those three ABIs separately and do not advertise x86_64 as a Vosk-specific split.
- Publish each ABI APK with the same pinned signing certificate and Native versionCode; the in-app updater selects the APK matching the running process ABI.
- Keep the universal APK for unsupported/unknown process ABIs and manual sideload compatibility.
- Verify each split's contents, size, signature and SHA-256 from the next release artifact before claiming measured savings.
- Build.SUPPORTED_ABIS describes device-supported ABIs; Process.is64Bit() describes the running app process; processAbi reports the first supported ABI matching that process bitness. Do not confuse these values with a guarantee that a separate APK is required.

## Hardware profiles and rendering policy

The app already reports logical CPU cores, total/available RAM, low-RAM status and its selected visual tier. The visual tier is deliberately governed by the user's animation preference. Weak hardware must not silently disable animations, change frame-rate targets or override the user's explicit choice.

Use hardware information for diagnostics and recommendations first. Any future automatic adaptation must be opt-in or narrowly scoped to a measured nonessential workload, preserve essential device-state feedback, and be validated with the existing Android Perfetto / WebView profiling procedure. The target remains native display cadence with a 60 FPS baseline; do not add a 30 FPS mode.

## Upgrade policy

Stay on the current Capacitor 8 line for this implementation. Capacitor 9 is available, but the current Capgo Updater 9 line is still marked prerelease in its package compatibility information, while the project's stable updater dependency is 8.54.2. A migration must wait for a maintained, stable matching updater release and then validate OTA download, apply, notifyAppReady(), rollback, signing, edge-to-edge insets and the full Android API matrix.

Do not change the minimum Android API as a side effect of a Capacitor major upgrade. Capacitor 9's documented API 26 minimum would drop Android 7 / 7.1 support and requires an explicit product decision.

## Implementation sequence

1. Preserve the current universal APK + AAB pipeline and document the Android API/ABI support matrix.
2. Keep the custom hardware bridge as the single source for extended diagnostics; avoid duplicate Device plugin data.
3. Keep Network deferred unless physical-device evidence shows a recovery gap that browser/native lifecycle events cannot cover. Local WebSocket discovery now pauses while hidden and requests `get_state` on foreground resume; MQTT remains the fallback and retains its existing throttled reconnect/resync path.
4. Add scheduled local notifications or remote push only after the corresponding product and backend contracts are defined.
5. Consider native file/share APIs when a user-facing backup/export flow is designed.
6. Revisit Capacitor 9 only after stable Capgo compatibility and Android 7 support impact are resolved.

## References

- [Capacitor 8 Android support](https://capacitorjs.com/docs/v8/android) — API 24+ and WebView requirements.
- [Capacitor 8 official APIs](https://capacitorjs.com/docs/v8/apis) — maintained plugin catalog.
- [Capacitor SystemBars](https://capacitorjs.com/docs/v8/apis/system-bars) — SystemBars is bundled with Core.
- [Capacitor App](https://capacitorjs.com/docs/v8/apis/app) — native lifecycle events.
- [Capacitor Network](https://capacitorjs.com/docs/v8/apis/network) — native connectivity status/events.
- [Capacitor Device](https://capacitorjs.com/docs/v8/apis/device) — device and battery metadata.
- [Android App Bundle](https://developer.android.com/guide/app-bundle) — store-generated device-targeted APKs.
- [Android APK ABI splits](https://developer.android.com/build/configure-apk-splits) — manual ABI split trade-offs.
- [Capgo Updater compatibility](https://www.npmjs.com/package/@capgo/capacitor-updater) — matching plugin/Capacitor major versions.

## Measured package and client-bundle evidence (4 December 2026)

The pre-Vosk Native workflow artifact was downloaded and inspected directly (workflow run `47282339918`, source commit `d0da389`). Those measurements predate Vosk and do not describe the current Native package:

| Artifact | Exact size | SHA-256 |
|---|---:|---|
| Universal APK | 3,752,653 bytes | `a497e0283cc0ad57ffdfc5f2ce24e3bce2ada6dc261a6a745497230ff24b15e4` |
| ARM64 APK | 3,752,653 bytes | Same |
| ARMv7 APK | 3,752,653 bytes | Same |
| x86_64 APK | 3,752,653 bytes | Same |
| AAB | 4,743,655 bytes | `a1746f1ecfa72f18d8d5bedcdb920d76821a773dd82196f238443d1e87410661` |

- The older ABI-labelled APKs were byte-for-byte identical to the universal APK because that dependency graph contained no native shared libraries.
- Native 1.4.2 subsequently introduced `com.alphacephei:vosk-android:0.3.75@aar` and `net.java.dev.jna:jna:5.18.1@aar`. The Vosk AAR is 13,472,638 bytes before APK packaging; the published Native 1.4.2 universal APK is 45,185,008 bytes and its AAB is 19,225,354 bytes.
- The Vosk Android build documentation lists ARM64, ARMv7 and x86 native builds. ABI-specific APKs are therefore introduced only after this dependency change, not as a blanket device-optimization policy.
- Per-ABI installed/download sizes must be recorded from the first successful split release; they are not assumed from AAR size or AAB size.

The current-main Turbopack analysis artifact (commit `a0b9e14`) reports a `/` route client-graph total of 2,363,751 compressed bytes. This is a static graph aggregate, not a measured initial network transfer or runtime performance metric. The Three.js modules account for about 138 KB compressed in an asynchronous chunk group triggered by `SpatialWorkspace`; this confirms the heavy spatial workspace is already split behind a dynamic boundary. MQTT remains part of the dashboard client graph because it supports the live device-control path. Do not defer or alter MQTT startup without runtime evidence and a protocol-preserving design.

### Next measurement target

The ABI question is closed for the current dependency graph. Further performance work should use the existing [Android WebView profiling procedure](performance/ANDROID-WEBVIEW-PROFILING.md) on representative physical devices, then target a measured startup, interaction, memory or frame-time bottleneck. Bundle graph totals alone do not justify another code split or a change to the 60 FPS/user animation policy.


## Dashboard and Native update discovery (4 December 2026)

- On each Dashboard entry, the header performs one stable-release lookup for the Dashboard OTA track. It compares the release with the active Capgo bundle on Native or the Dashboard version embedded in the web build. If a newer OTA release exists, a header notice navigates to Settings > Updates. There is no timer, polling loop, or background recheck.
- The Updates tab separately checks the latest stable `native-vX.Y.Z` release when the user opens that section. It validates the universal APK and any available ABI APK asset names, HTTPS GitHub release URLs and SHA-256 digest metadata. The updater chooses an exact process-ABI match and falls back to the universal APK.
- For direct/sideloaded Android installs, the custom Android bridge opens only the allow-listed official Native APK URL in the system browser. The user downloads the APK and confirms the update in Android's installer; the app does not silently install packages.
- The bridge reports the Android installer package. When the app was installed by Google Play (`com.android.vending`), the direct GitHub APK action is withheld so the update remains on the store's signing and distribution path.
- No `REQUEST_INSTALL_PACKAGES` permission is added. Google Play restricts this permission and disallows using it for self-updating; see [Google Play's package-install permission policy](https://support.google.com/googleplay/android-developer/answer/12085295?hl=en) and [Android PackageManager install-source API](https://developer.android.com/reference/android/content/pm/PackageManager#getInstallSourceInfo(java.lang.String)).


- The first Native build that includes the external-browser bridge is `1.1.8`. Older installed builds can still open the official release page for this one-time bootstrap update; direct APK handoff is enabled only after the bridge version and installer source are available.
