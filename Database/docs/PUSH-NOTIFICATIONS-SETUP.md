# Push notifications setup

Home Control uses two independent transports:

- Web/PWA: Web Push (VAPID), delivered to the registered browser subscription and displayed by the Dashboard Service Worker.
- Android native: Firebase Cloud Messaging (FCM HTTP v1), delivered to the registered Android installation.

Push subscriptions are scoped to the authenticated account. The Dashboard requests permission only after the user presses **فعال‌سازی اعلان در پس‌زمینه**. The Worker stores only registered endpoints/tokens; private signing credentials remain in Cloudflare secrets.

## Cloudflare Web Push secrets

Generate a VAPID key pair with the `web-push` CLI:

```bash
npx --yes web-push generate-vapid-keys
```

Set the values on the `home-control-db` Worker:

```bash
wrangler secret put VAPID_PUBLIC_KEY
wrangler secret put VAPID_PRIVATE_KEY
wrangler secret put VAPID_SUBJECT
```

Use a contact URI such as `mailto:admin@example.com` for `VAPID_SUBJECT`. The public key is returned only to an authenticated Dashboard client; the private key is never returned.

## Android / Firebase Cloud Messaging

1. Create/select a Firebase project and add an Android app whose package name is exactly `com.homecontrol.dashboard`.
2. Enable Firebase Cloud Messaging and create a service account allowed to send FCM messages.
3. Download that app's `google-services.json` and place it at `Dashboard/android/app/google-services.json` in the Android build workspace. **Do not commit this file** or copy it into public Dashboard assets.
4. Set these Worker secrets:

```bash
wrangler secret put FCM_PROJECT_ID
wrangler secret put FCM_CLIENT_EMAIL
wrangler secret put FCM_PRIVATE_KEY
```

The service-account private key can be pasted with literal `\\n` line breaks; the Worker normalizes them before signing the OAuth assertion.

The Android APK pipeline must receive `google-services.json` during its build. For clean CI checkouts, inject it from a protected GitHub Actions secret/file step rather than checking it into Git.

## Verification

- Web: install the Dashboard PWA over HTTPS, sign in with the Cloudflare-backed account, enable background notifications, then send a test while the PWA is closed.
- Android: install an APK built with the matching Firebase configuration, sign in, enable notifications, then test both while backgrounded and after dismissing the app.
- Expired Web Push and unregistered FCM endpoints are removed after definitive provider responses.

Direct MQTT-only operation without the Cloudflare Worker cannot deliver remote push notifications. Hardware rule notifications are marked Worker-only so they are not interpreted as GPIO output actions; the firmware reports only the triggering transition and guard result.
