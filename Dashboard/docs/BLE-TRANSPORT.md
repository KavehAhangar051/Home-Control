# BLE local transport

The Capacitor application can connect to the ESP32's `Achaemenid` BLE GATT service without
leaving the phone's existing Wi-Fi network.

## Connection and protocol

- Service: `6f7d0001-7a2b-4f5a-9c31-4a434841454d`
- Command characteristic: `6f7d0002-7a2b-4f5a-9c31-4a434841454d`
- Data characteristic: `6f7d0003-7a2b-4f5a-9c31-4a434841454d`
- Commands are the same UTF-8 JSON objects accepted by the WebSocket command parser.
- A single write is limited to 244 bytes. Writes use ATT Write Request to trigger the ESP32's
  encrypted-characteristic pairing requirement reliably.
- BLE is preferred only while the user has explicitly connected it. WebSocket and MQTT remain
  automatic fallbacks when BLE is not connected or a GATT write fails.
- Digital output, analog output and batch state commands use BLE. Notifications apply received
  state snapshots and surface negative ESP32 acknowledgements.

## Platform permissions

Android 12+ uses `BLUETOOTH_SCAN` with `neverForLocation` and `BLUETOOTH_CONNECT`.
Legacy Bluetooth and location permissions are capped at API 30. iOS declares
`NSBluetoothAlwaysUsageDescription`. BLE is foreground-only; no background Bluetooth mode
is requested.

## Test procedure

1. Install the Native release containing this change and update the ESP32 firmware with BLE enabled.
2. Keep the phone connected to its normal Wi-Fi network.
3. Open the dashboard and press **اتصال BLE**. Select `Achaemenid` from the system picker and
   approve pairing if the OS requests it.
4. Change a digital or analog output segment. When BLE is connected, the gateway sends that
   command over BLE before considering WebSocket or MQTT.
5. Disconnect BLE from the same dashboard control to return to the existing Wi-Fi/MQTT behavior.

The UI reports GATT connection state. Failed or oversized BLE writes are surfaced before the existing Wi-Fi fallback. Successful ATT write latency is logged as `[BLE] GATT write accepted in ... ms`; this measures transport acceptance, not physical pin actuation. Confirm the ESP32 pin/load separately.
