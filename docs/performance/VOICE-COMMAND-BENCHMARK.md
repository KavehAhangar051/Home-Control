# Voice command benchmark (TinyASR Android)

This checklist records real-device numbers for voice speed, standby battery and one-breath
command accuracy. Do not claim an improvement in these areas without repeating the same run.

## Fields to collect

Open Settings → Voice commands → Technical details. Record:

- `lastWakeLatencyMs`: capture start to wake phrase detected.
- `lastCommandLatencyMs`: command capture start to turn finalization.
- `framesDropped`, `vadChunksSkipped`, `framesProcessed`.
- `computeProfile.alwaysOnBeam`, `alwaysOnThreads`, `socTier`.
- `lastRejectReason` and the latest entry in `recentRejections` (memory-only, bounded to 16).

`recentRejections` keeps the final transcript and guard reason of rejected commands in memory
only (bounded to 16) and is cleared when listening starts.

## In-app baseline tool

Settings → Voice commands → «اندازه‌گیری و بهبود دقت» can collect a baseline without a
stopwatch:

1. Tap «شروع اندازه‌گیری».
2. Keep the phone in always-on standby for 30–60 minutes and say at least 30 commands.
3. Tap «پایان اندازه‌گیری» and record the shown duration, wake/command p50 and p95, dropped
   frames, skipped VAD chunks and executed/rejected counts.

Partial transcript status events send only changing fields. The TypeScript layer merges them
into the last full status, which cuts repeated model/file checks and payload size.

The optional «ثبت نمونه‌های اصلاح دقت» switch stores up to 30 short rejected transcripts on
this phone only (no upload) so real device names and aliases can be reviewed later.

## Standby battery run

1. Charge to at least 80%, disconnect the charger, turn the screen off and keep the phone still.
2. Reset counters: `adb shell dumpsys batterystats --reset`.
3. Start always-on listening and leave it running for 30–60 minutes.
4. Read the counters: `adb shell dumpsys batterystats com.homecontrol.dashboard`.
5. Record battery percent change, wakeups, audio CPU time and `vadChunksSkipped` for the run.

Use the same phone, brightness, network state, room noise and duration for before/after runs.
Battery percent alone is coarse; keep CPU time and AudioRecord wake counts too.

## One-breath accuracy run

Record at least 30 commands in one sitting, in a quiet room and at normal distance:

- 10 direct device commands (for example «لامپ پذیرایی روشن»).
- 10 group commands (for example «پذیرایی خاموش»).
- 10 commands with a natural pause (for example «چراغ اتاق ... روشن کن»).

For each command record: transcript (`finalTranscript`), accepted/rejected, reject reason,
`lastWakeLatencyMs`, `lastCommandLatencyMs`, and whether the command was clipped.

## Result table

| Date | Device / SoC | Preset | Standby minutes | Battery % | Audio CPU | Wake p50/p95 (ms) | Command p50/p95 (ms) | Accepted / total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
|  |  |  |  |  |  |  |  |  |
