# Offline-first account and workspace startup

## Runtime behavior

- When the configured Worker cannot be reached, the app first tries the same-device credential cache for an existing Cloudflare user. If none exists, it opens the device-local owner setup/login flow instead of blocking the dashboard.
- A device-local owner is stored in the device auth vault and marked `localOnly`. The marker survives relaunches, so an optional or unreachable Worker cannot silently replace the selected local identity. Local-only session tickets and cached config are not scoped to the Worker URL; changing that URL does not log out or discard the local workspace. Worker-scoped offline credentials remain in their separate vault. Local setup does not create or impersonate a Cloudflare account and does not send the local password to the Worker.
- The local owner can enter the dashboard and use LAN WebSocket or BLE. Internet is not required for those transports; the phone still needs the home LAN for LocalWS, or Bluetooth proximity for BLE.
- Local hardware configuration changes are written to the local config cache (IndexedDB, with the existing OPFS fallback) in local-auth mode. Remote config reads/writes are used only with a Cloudflare-authenticated session. After opting into Worker auth, Settings also offers a one-button upload of the current configuration. User preferences and the local auth vault continue to use device-local storage.
- The user can explicitly switch to Cloudflare authentication from the Worker settings. Logging out clears the active hardware-config cache and in-memory workspace to isolate accounts; the local auth vault and personal preferences remain on-device. Export a backup before switching if local hardware changes must be preserved, because a successful Cloudflare login can apply the Worker snapshot. The existing backup/restore settings remain available for portable, user-controlled transfer.

## First-launch constraint

A native Android package includes its web assets and can start offline after that package has been installed. A browser PWA cannot be installed from an origin it has never loaded: its first online visit must download the application shell and register/install the service worker. Service workers can then serve cached app assets offline, while IndexedDB stores application data for offline use. Updates likewise need to be downloaded before the device goes offline.

## Security boundary

A local-only owner grants permissions only inside this device's app storage. It is not a Worker identity, does not bypass Worker authorization, and is not synchronized automatically. Do not treat the local vault or cached device configuration as a protected server-side secret store; device backups may include network configuration and should be handled as sensitive files.

## References

- [MDN: Using Service Workers](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers)
- [MDN: Using IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB)
