# Shared local personalization presets

## Purpose

The Settings workspace exposes the panel under «پایداری و بهینه‌سازی» → «پشتیبان‌گیری و همگام‌سازی», where users can publish and reuse browser-local dashboard appearance and layout presets. Each preset has a human-readable title and an author name so presets from different users remain distinguishable.

## User flow

1. The publisher opens Settings → «پایداری و بهینه‌سازی» → «پشتیبان‌گیری و همگام‌سازی», expands «تنظیمات محلی اشتراکی», enters a title, and publishes the current appearance/layout snapshot.
2. Authenticated users in the same Cloudflare Worker workspace can browse the published titles and author names.
3. A user explicitly selects «دریافت و اعمال». The full snapshot is fetched only for that selection, validated, and applied to that user's local preferences.
4. A publisher can delete their own preset. The UI only offers deletion for owned records, and the Worker independently enforces the same ownership check.

## Data boundary

The snapshot is an allowlisted subset of `UserPreferencesSnapshot`:

- Theme preset, theme overrides, day/night mode, background/accent colors and intensity values, animation preference, and theme transition.
- Group and segment ordering, group grid configuration, group/segment visual overrides, slider style, and saved Trellis layouts.
- Dashboard title, font, sidebar and workspace presentation options.

It intentionally excludes account/profile data, avatar and uploaded icon assets, daily icon assignments, speech/Vosk settings, notification/haptics/wake-lock preferences, sensor history, automation rules, hardware settings, ESP32 state, MQTT data, and device commands. The snapshot is not an IoT configuration export and is never sent to the ESP32 or hardware configuration endpoint.

## Persistence and API

The backend stores records in the SQLite `shared_personalizations` table inside the existing `AuthDurableObject`. Each row includes a UUID, owner user ID, title, JSON snapshot and timestamps. A unique constraint prevents the same owner from publishing the same title twice. The author display name is resolved from the associated user profile.

The authenticated API is:

- `GET /me/shared-personalizations`: list up to 100 summaries, including title, author and ownership.
- `POST /me/shared-personalizations`: publish `{ title, snapshot }`; title length is 2–80 characters, and the request/snapshot is capped at 128 KiB.
- `GET /me/shared-personalizations/:id`: fetch the full snapshot after a user selects an entry.
- `DELETE /me/shared-personalizations/:id`: delete only when the authenticated user owns the record.

The Worker re-applies its own snapshot key allowlist before storage and checks record ownership before deletion. Other users cannot modify or delete a publisher's record.

## Apply behavior

Incoming data is validated on the client before any store is changed. Color values, collection sizes, layout modes, theme/font/slider IDs, group patterns, and Trellis documents are normalized or rejected. Applying a preset replaces the corresponding local appearance/layout preferences and triggers the existing presentation refresh event. Existing per-user preference synchronization may then save the resulting preferences under the receiving user's account; it does not change the shared source record or hardware configuration.

The shared collection requires an authenticated Cloudflare Worker backend. A device using local-only authentication can continue using its local preferences, but cannot publish or retrieve workspace-wide shared presets.
