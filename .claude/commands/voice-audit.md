---
description: Audit the Android TinyASR wake, haptic, and command-listening flow for async behavior and safety boundaries.
argument-hint: "[wake | proposals | native | all]"
---

# Android voice flow audit

Read `Dashboard/docs/AI-HARDWARE-ACTION-BOUNDARY.md`, `.claude/rules/voice-hardware.md`, and `.claude/rules/capacitor-android.md` first. Focus: `$ARGUMENTS` (default: `all`).

Delegate multi-file native + TypeScript tracing to the `android-voice-engineer` agent so the main context sees only the findings.

Verify by reading source:
- Wake detection emits a lightweight signal as soon as the wake phrase is recognized, deduplicated per capture, and respects existing wake/feedback settings and false-wake filtering.
- Haptic feedback is gentle, async, fire-and-forget, and fails closed; it never cancels or restarts the active ASR session.
- The same capture/session continues listening for the user's command.
- Native callbacks only queue lightweight work off the audio thread; TypeScript listeners clean up on teardown.
- Proposed commands still pass through the fail-closed `voiceSafetyGate` with current authorized targets and explicit opt-in; no partial transcript is ever dispatched.
- Generated Java templates in `Dashboard/scripts/native/` stay consistent with the Capacitor TypeScript interface in `Dashboard/lib/capacitor/tinyasr-simulation.ts`.

Report exact file:line evidence and any runtime behavior that requires manual verification on a physical Android device. Never test against live hardware or production devices.
