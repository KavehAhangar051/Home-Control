# APK size: where the bytes are, and the guard rails around them

The Android app ships two payloads that dominate its size. They are unrelated and
must not be argued about together:

| Payload | What it is | Who controls it |
| --- | --- | --- |
| `assets/public/**` | the Capacitor web export (`out/`) of this dashboard | `next.config.ts`, `scripts/compress-export.mjs` |
| `lib/<abi>/libvosk.so` | the bundled offline speech engine, one copy per ABI | `scripts/prepare-android.mjs`, `docs/ANDROID-VOSK-SPEECH-MODELS.md` |

Everything else (`classes*.dex`, `res/`, fonts, icons) is a rounding error on the
arm64 APK.

## Measure, don't guess

```bash
# 1. Build the same export the native job builds. The flag is not optional:
#    CAPACITOR_BUILD also makes the export skip .br/.gz sidecars.
CAPACITOR_BUILD=true npx next build

# 2. Prove the export is safe to copy into assets/ (fails on sidecars/source maps).
node scripts/verify-native-web-assets.mjs out

# 3. Attribute a real APK's bytes to payloads, ABIs and named libraries.
node scripts/analyze-apk-size.mjs path/to/app-arm64-v8a-release.apk
node scripts/analyze-apk-size.mjs path/to/app-arm64-v8a-release.apk --max-assets-pct 25
```

`analyze-apk-size.mjs` reads only the zip central directory, so it is fast and
works on the universal APK too — that is where the ABI table is interesting.

## What the numbers say (native 1.10.1, arm64 APK)

- Web payload: **7.65 MB raw → ~2.3 MB compressed** inside the APK. 216 JS chunks
  (6.8 MB raw / 2.2 MB gzip) and 29 eager chunks in `index.html` (1.6 MB raw).
- `libvosk.so`: **~46% of the arm64 APK**, stored uncompressed because Android mmaps
  native libraries.
- Universal APK = 42.8 MB vs arm64 13.6 MB: **29 MB of other-ABI copies** of the same
  engine. Universal is never offered automatically — ABI splits are the default
  (`storeFile`/`storeDirectory` in `prepare-android.mjs` `configureAbiSplits`).

## The regression that actually happened

`bun run build` always runs `scripts/compress-export.mjs`, which writes `.br`/`.gz`
sidecars next to every static file. Those sidecars are correct for GitHub Pages and
pure weight in an APK: Capacitor copies every file under `out/` into
`assets/public`, and Android stores assets uncompressed, so each chunk is on disk
twice.

Measured on the real export: **252 files / 7.65 MB clean** vs **694 files /
12.02 MB with sidecars** — 4.37 MB of duplication, i.e. the web payload's share of
the APK roughly doubles (≈22% → ≈35%). If `assets/public` is ever staged from a
build that did not set `CAPACITOR_BUILD=true` (a local `bun run build` followed by
`bun run android:sync`, or a workflow that loses the env var), the release APK grows
by that amount with no code change at all.

Two things now prevent it:

1. `scripts/verify-native-web-assets.mjs` fails with a file-annotated error instead
   of letting the copy happen silently.
2. `compress-export.mjs` keeps deleting sidecars when `CAPACITOR_BUILD=true`.

## What is left, ranked by bytes per unit of risk

1. **Stop shipping a second HTML entry.** `out/download.html` is a standalone page
   whose only job is to hand a phone the APK; inside the shell it is dead weight
   (an 80 KB document plus the chunks only it references). Removing it from the
   Capacitor export is a `next.config.ts` change and needs a route-level decision —
   `exportPathMap` cannot be used with the app router, so this has to be done in
   the route/prerender config, not in the export hook.
2. **Trim the charting engine.** `echarts` is 527 KB raw / 180 KB gzip in one chunk
   and is only used for sensor line charts (`components/charts/use-sensor-line-chart.ts`).
   It is already route-lazy; a `<canvas>` line renderer for that single chart type
   removes it from the APK entirely (≈0.18 MB compressed).
3. **Vosk, the big one.** 46% of the arm64 APK. Options, in order of payoff:
   per-ABI delivery only (already the default), an on-demand model download, or
   moving the engine behind a first-run download. Any change here contradicts the
   current promise in `docs/ANDROID-VOSK-SPEECH-MODELS.md` that recognition works
   with no network, so it is a product decision, not a build tweak.
4. **Compress three.js (721 KB raw / 181 KB gzip).** It backs the spatial workspace
   only, is already lazy, and cannot be removed without dropping that mode.
