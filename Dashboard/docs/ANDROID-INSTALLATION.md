# Android installation and verification

Download packages only from the official [Home Control Dashboard Releases page](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases). Avoid APKs from mirrors or messaging channels you cannot verify.

## Choose the correct file

| File | Purpose | Directly installable? |
| --- | --- | --- |
| `Home-Control-Dashboard-arm64-v8a.apk` | Standalone installer containing only 64-bit ARM native libraries (recommended for most devices) | Yes |
| `Home-Control-Dashboard-armeabi-v7a.apk` | Smaller installer for older 32-bit ARM devices | Yes |
| `Home-Control-Dashboard-x86_64.apk` | Smaller installer for 64-bit x86 Android devices and emulators | Yes |
| `Home-Control-Dashboard-x86.apk` | Smaller installer for 32-bit x86 Android devices and emulators | Yes |
| `Home-Control-Dashboard.apk` | Universal compatibility fallback containing all four CPU architectures | Yes |
| `Home-Control-Dashboard.aab` | Upload package for Google Play Console | No |
| `SHA256SUMS` | Published checksums for release packages | Not applicable |

Each ABI-specific download is built as a complete standalone APK with Gradle `ndk.abiFilters` (not as a configuration split that requires a base APK). Because offline speech recognition bundles native Vosk and JNA libraries for each CPU architecture, the ABI-specific APKs (`arm64-v8a`, `armeabi-v7a`, `x86_64`, `x86`) are roughly 65–70% smaller than the universal APK. The [Android download page](https://KavehAhangar051.github.io/Home-Control-Dashboard/download/) automatically detects your browser's CPU architecture where supported and lets you pick any published ABI variant or the universal fallback. You do not need separate Android 9 or Android 10 downloads; the current native baseline requires Android 7 / API 24 or newer.

## Install the APK

1. Open the [Android download page](https://KavehAhangar051.github.io/Home-Control-Dashboard/download/) or the latest official `native-v*` release.
2. Download the ABI-specific APK matching your device (for example `Home-Control-Dashboard-arm64-v8a.apk`), or `Home-Control-Dashboard.apk` if your device architecture is unknown.
3. If Android blocks the installer, allow **Install unknown apps** only for the browser or file manager you used.
4. Open the APK and review Android's installation prompt.
5. After installation, disable that source's unknown-app permission if you do not need it.

Every official ABI-specific and universal APK is signed by the project's persistent certificate and can update an existing official installation without deleting local application data. If Android reports a signature conflict, stop: the installed app or downloaded APK was signed by a different certificate. Back up any configuration you need before deliberately uninstalling an older or unofficial build.

## Verify SHA-256

Download `SHA256SUMS` from the same Native release as the APK (or compare against the verified SHA-256 shown on the download page).

Linux:

```bash
sha256sum -c SHA256SUMS --ignore-missing
```

macOS:

```bash
shasum -a 256 Home-Control-Dashboard-arm64-v8a.apk
cat SHA256SUMS
```

PowerShell:

```powershell
Get-FileHash .\Home-Control-Dashboard-arm64-v8a.apk -Algorithm SHA256
Get-Content .\SHA256SUMS
```

The APK hash must exactly match the corresponding entry in `SHA256SUMS`.

## Verify build provenance

With an authenticated GitHub CLI installation:

```bash
gh attestation verify ./Home-Control-Dashboard-arm64-v8a.apk \
  --repo KavehAhangar051/Home-Control-Dashboard \
  --signer-workflow KavehAhangar051/Home-Control-Dashboard/.github/workflows/ota-release.yml
```

Provenance confirms which repository workflow produced the package. It does not prove the application contains no vulnerabilities.

## APK updates and OTA updates

- Install a newer official APK when native Android code, permissions, plugins, Gradle configuration, or native dependencies change.
- Native versions older than 1.4.7 use the universal APK in the in-app updater because their installed bridge accepts only the universal asset URL. From 1.4.7 onward, the updater selects the first published ABI-specific APK matching the device's supported ABI list.
- Use the in-app OTA flow for HTML, CSS, JavaScript, and static web assets published as a Dashboard release.
- OTA updates cannot replace native Android components.

## Troubleshooting

### Android says “App not installed”

- Confirm the device runs Android 7 / API 24 or newer.
- Confirm you downloaded an APK matching your device CPU architecture (or try `Home-Control-Dashboard.apk`), not the AAB.
- Download the file again from the official release.
- Compare its SHA-256 checksum.
- Check free storage and the installer source permission.

### Android reports a package/signature conflict

Do not bypass the warning. Verify the APK source and checksum. The official release pipeline pins one signing certificate. A conflicting existing installation may be an older temporary-key build or an unofficial package. Uninstalling can erase local app data.

### The application installs but devices remain offline

Installation does not configure MQTT, WebSocket, Cloudflare Worker, ESP32 firmware, broker authentication, or local network access. Configure those in the dashboard and inspect browser/Android network restrictions separately.
