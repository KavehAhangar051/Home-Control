# AchaemenidBLE (experimental)

The experimental BLE transport runs beside the existing local WebSocket server.

## GATT contract

| Item | UUID | Properties |
|---|---|---|
| Service | `6f7d0001-7a2b-4f5a-9c31-4a434841454d` | — |
| Command | `6f7d0002-7a2b-4f5a-9c31-4a434841454d` | Write / Write Without Response (encrypted) |
| Data | `6f7d0003-7a2b-4f5a-9c31-4a434841454d` | Read / Notify (encrypted) |

Write the same UTF-8 JSON command objects accepted by the local WebSocket command parser.
A single write is limited to 244 bytes (ATT MTU 247). The Data characteristic returns
`{"type":"ble_ack","accepted":true}` or `{"type":"ble_ack","accepted":false}` after command parsing.
A `get_state` command returns the current state JSON in Data; state changes are also
sent as notifications when the payload fits in one notification.

## Performance and coexistence policy

- BLE is enabled by default for this experimental validation phase; set
  `ACHAEMENID_ENABLE_BLE=0` to compile it out.
- Advertising interval is deliberately slow (500–1000 ms). Advertising stops while
  connected and restarts after disconnect.
- The requested connection interval is 15–30 ms with zero peripheral latency.
- BLE TX power is limited to 0 dBm; Wi-Fi RF coexistence preference is set to Wi-Fi.
- BLE callbacks only enqueue command frames into the custom lock-free
  `FramedSpscRing`. JSON parsing and event dispatch run from the existing main loop
  through `WsServerParser`.
- Pairing/bonding with LE Secure Connections is enabled. Just Works is used because
  the ESP32 has no display/input for passkey confirmation; encryption is required
  for GATT command writes and data reads.

Build with `pio run -e esp32dev` (Core v2) or `pio run -e esp32dev_core3` (Core v3).
The BLE path is experimental and must be measured on physical hardware under
identical Wi-Fi traffic before judging its latency impact.
