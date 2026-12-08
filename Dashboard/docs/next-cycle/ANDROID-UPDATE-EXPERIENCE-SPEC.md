# Android install and update experience specification

**Workstream:** 4 of 5  
**Status:** Specified, not implemented  
**Policy source:** `VERSIONING.md`  
**User guidance source:** `docs/ANDROID-INSTALLATION.md`  
**Capability source:** `docs/CAPACITOR-ANDROID-CAPABILITY-AUDIT.md`  
**Depends on:** Workstream 2, for version and runtime readings

## Purpose

A user installing a home-automation app needs to answer three questions with confidence: which file do I install, is this file genuine, and what happens if an update makes things worse. The packaging decisions are already audited and the version policy is already defined. This workstream makes both legible inside the product and on the download page.

## Established facts this specification must respect

From the capability audit and the versioning policy. Do not contradict these; if implementation disagrees, trust the source and update the audit.

- One universal APK is the sideload fallback; one AAB is the store artifact.
- The minimum supported platform is Android 7, API 24.
- Android 9 and Android 10 are compatibility test targets, not separate product lines.
- There are two independent SemVer tracks: dashboard and native. `version.json` is the only source of truth.
- `androidVersionCode` is a monotonic integer and is never presented as a product version.
- A package signed with the project's persistent certificate can update an existing official install in place.

## Scope

In scope:

1. An artifact selection guide on the download surface that answers "which file do I install".
2. Checksum verification guidance that a non-expert can actually complete.
3. An in-app update history view sourced from release metadata already fetched by the OTA service.
4. Explicit OTA state and rollback visibility.
5. A clear separation of the dashboard track from the native track everywhere a version is shown.

Out of scope:

- Publishing ABI-specific APKs. The audit lists this as a conditional future option; it requires its own release-workflow decision and is not part of this cycle.
- Changing the signing configuration or the release workflow.
- Automatic or silent native installation. The user always confirms.
- Any new update server or distribution channel.

## Task 1 — Artifact selection guide

**Required behavior.**

A short decision block answering the question directly, rather than a table the user must interpret.

| Situation | Recommended artifact |
|---|---|
| Installing directly on a phone | `Home-Control-Dashboard.apk` |
| Publishing through Google Play Console | `Home-Control-Dashboard.aab` |
| Verifying a download | `SHA256SUMS` |

Rules the copy must state plainly:

- The universal APK covers every supported CPU architecture. No separate ARM64, ARMv7 or x86_64 download exists.
- The AAB cannot be installed on a device by hand.
- There are no Android 9 or Android 10 specific builds. The single package supports API 24 and above.
- Only packages from the official releases page are supported.

**Acceptance criteria.** A first-time user reaches a single named file within one screen, without scrolling through packaging theory.

## Task 2 — Checksum verification guidance

**Required behavior.**

- Show the expected SHA-256 for the current APK, in a selectable, copyable form.
- Provide one command per platform, ready to paste, with the expected output described.
- State what a mismatch means: do not install, re-download from the official release, and if it still mismatches, report it.
- Never claim the app verified the file itself. The app cannot verify a package it did not download.

**Acceptance criteria.**

| Check | Expected result |
|---|---|
| Copy hash | Full hash copied, no truncation or formatting characters |
| Commands | Work as written on Windows, macOS and Linux |
| Mismatch guidance | Present and unambiguous |

## Task 3 — In-app update history

**Required behavior.**

- List the most recent releases with version, track, publication date and a summarized note.
- The current installed version is explicitly marked in the list.
- Dashboard and native entries are visually distinguished; mixing the tracks in one undifferentiated list is the failure mode to avoid.
- Data comes from the existing OTA release service. No second fetch path and no new endpoint.
- Network failure shows the last known list if cached, otherwise an explicit offline state. It never shows an empty list that implies no releases exist.
- The request carries an explicit timeout and a bounded failure path, per the existing broken-windows policy.

**Acceptance criteria.**

| Check | Expected result |
|---|---|
| Offline | Explicit offline state, no silent blank |
| Current version | Marked in the list |
| Legacy version labels | Normalized through the existing legacy version normalizer |
| Mixed tracks | Each entry clearly labelled dashboard or native |

## Task 4 — OTA state and rollback visibility

**Required behavior.**

Surface the complete OTA lifecycle as a named state rather than a spinner:

| State | Shown as |
|---|---|
| Idle | Up to date, with the last check time |
| Checking | In progress |
| Available | Target version and download size |
| Downloading | Determinate progress |
| Ready | Pending activation, with the action required to apply it |
| Failed | Reason plus the recovery action |

Rollback rules:

- Show which bundle is active and whether a previous bundle is retained.
- State plainly whether reverting to the built-in bundle is possible from the current state.
- Rollback is always user-initiated and always confirmed. Use the existing hold-to-confirm interaction rather than a plain button.
- Never present rollback as risk-free if the retained bundle is absent. In that case the control is unavailable with a reason, not hidden.

**Acceptance criteria.**

| Check | Expected result |
|---|---|
| Interrupted download | Failure state with a retry path, no stuck progress bar |
| Ready bundle | Activation requirement stated explicitly |
| No retained bundle | Rollback unavailable with a stated reason |
| Non-native runtime | Native-only controls are absent, not disabled-looking |

## Task 5 — Track separation everywhere

**Required behavior.**

- Every displayed version is labelled with its track.
- `androidVersionCode` is labelled as a build counter and never as a version.
- The settings header, the OTA section, the diagnostics panel and the download page all read the same metadata source and never disagree.
- The legacy baseline mapping is applied through the existing normalizer so older identifiers display consistently.

**Acceptance criteria.** Two surfaces showing a version for the same build always show the same string.

## Expected file targets

| Change | File |
|---|---|
| Artifact guidance and checksum block | `features/settings/components/ota-section/AndroidDownloadCard.tsx` |
| Update history list | New `features/settings/components/ota-section/UpdateHistoryCard.tsx` |
| OTA state and rollback presentation | `features/settings/components/ota-section/NativeUpdateCard.tsx`, `OtaSection.tsx` |
| Release metadata shaping | `features/settings/components/ota-section/otaReleaseService.ts` |
| Rollback bridge reads | `features/settings/components/ota-section/capacitorUpdaterBridge.ts` |
| User-facing guidance | `docs/ANDROID-INSTALLATION.md` |

## Test expectations

Extend `tests/ota-release-service.test.mjs` and `tests/capacitor-updater-bridge.test.mjs`:

1. History entries are grouped and labelled by track.
2. Legacy version identifiers normalize to the documented baseline.
3. Release notes summarization handles empty, very long and non-Latin notes.
4. Rollback availability is false when no previous bundle is retained.
5. A failed metadata fetch resolves to an explicit offline result rather than an empty success.
6. Timeout behavior is enforced on the metadata request.

## Definition of done

- A new user can identify the correct file and verify it without reading the audit document.
- OTA state is always a named state; no indefinite spinner exists in any path.
- Rollback availability is accurate and never overstated.
- `docs/ANDROID-INSTALLATION.md` matches the shipped UI wording.
- `bun run check` passes, including the version policy check.
