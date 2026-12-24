---
paths:
  - "Dashboard/lib/capacitor/**"
  - "Dashboard/scripts/prepare-android*.mjs"
  - "Dashboard/features/settings/components/android-section/**"
---

# Capacitor and Android bridge conventions

- Keep Web, iOS, and native Android behavior isolated in `Dashboard/lib/capacitor/` adapters; guard native-only calls with platform checks and provide graceful fallbacks.
- Capacitor plugin interfaces are typed contracts: keep method names, event payloads, and status fields aligned with the generated Java templates in `Dashboard/scripts/native/` and `Dashboard/scripts/prepare-android.mjs`.
- Android runtime permissions (`RECORD_AUDIO`, `VIBRATE`, `POST_NOTIFICATIONS`, foreground service) are declared in `Dashboard/scripts/prepare-android.mjs`; never add permissions without updating that preparation script.
- Bridge listeners must be removed on cleanup; native status/wake callbacks must only queue lightweight work onto executors, never block the audio pipeline.
