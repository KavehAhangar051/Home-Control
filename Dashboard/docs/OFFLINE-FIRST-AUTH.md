# Offline-first account and workspace startup

## Runtime behavior

- When the configured Worker cannot be reached, the app first tries the same-device credential cache for an existing Cloudflare user. If none exists, it opens the device-local owner setup/login flow instead of blocking the dashboard.
- The initial Worker probe uses a short abortable timeout (`2.5s`), `redirect: "manual"`, and JSON `Content-Type` validation so dead Wi-Fi LANs and captive portals fall back quickly without getting stuck on HTML login pages. An explicit **continue local now** button is also shown while probing to bypass waiting immediately.
- In local-only bootstrap mode, users can either fill out the standard owner setup form or tap **quick local start** to create a device-local `owner` account immediately (using a random CSPRNG internal password hash, never empty or hardcoded, and marked `quickLocalStart: true`).
- A device-local owner is stored in the device auth vault and marked `localOnly`. The marker survives relaunches, so an optional or unreachable Worker cannot silently replace the selected local identity. Local-only session tickets and cached config are not scoped to the Worker URL; changing that URL does not log out or discard the local workspace. Worker-scoped offline credentials remain in their separate vault. Local setup does not create or impersonate a Cloudflare account and does not send the local password to the Worker.
- The local owner can enter the dashboard and use LAN WebSocket or BLE. Internet is not required for those transports; the phone still needs the home LAN for LocalWS, or Bluetooth proximity for BLE.
- Local hardware configuration changes are written to the local config cache (IndexedDB, with the existing OPFS fallback) in local-auth mode. Remote config reads/writes are used only with a Cloudflare-authenticated session. After opting into Worker auth, Settings also offers a one-button upload of the current configuration. User preferences and the local auth vault continue to use device-local storage.
- The user can explicitly switch to Cloudflare authentication from the Worker settings. Before clearing the active hardware-config cache and in-memory workspace for strict account isolation, any non-empty local configuration is staged into a separate migration key (`PENDING_LOCAL_MIGRATION_CONFIG`). If the Worker cannot be reached, the local-only mode flag and local vault remain preserved. After signing into Cloudflare as a user with `canEditHardwareConfig`, Cloud Sync offers one-button upload (clearing the staged snapshot only after confirmed Worker success), JSON backup download, or dismiss/keep server config.

## First-launch constraint

A native Android package includes its web assets and can start offline after that package has been installed. A browser PWA cannot be installed from an origin it has never loaded: its first online visit must download the application shell and register/install the service worker. Service workers can then serve cached app assets offline, while IndexedDB stores application data for offline use. Updates likewise need to be downloaded before the device goes offline.

## Security boundary

A local-only owner grants permissions only inside this device's app storage. It is not a Worker identity, does not bypass Worker authorization, and is not synchronized automatically. Staged migration configs are never auto-uploaded or applied silently; they require an authenticated Cloudflare session with hardware-edit permission and explicit user confirmation. Do not treat the local vault or cached device configuration as a protected server-side secret store; device backups may include network configuration and should be handled as sensitive files.

## References

- [MDN: Using Service Workers](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers)
- [MDN: Using IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB)
