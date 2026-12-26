# Sensor Analytics

## Scope

The Sensor Analytics workspace is a dashboard-only presentation feature for configured, non-virtual `analog_input` segments. It consumes fresh readings observed from the MQTT/local WebSocket transports and reuses the canonical analog-input interpretation pipeline, including LM35 calibration and LDR calibration.

## Data flow

1. MQTT or the direct local WebSocket updates `pinsAnalogValue` through the existing device synchronization path.
2. The analytics workspace reads the latest raw ADC value and converts it with `analogInputRawToDisplayValue`.
3. While the dashboard is open and the document is visible, a lightweight 30-second sampler records converted values in browser-local storage, independently of the selected workspace. Sampling pauses when the existing local-WebSocket and MQTT connectivity flags are both offline.
4. History and threshold update events are serialized and parsed as JSON at the workspace boundary. Invalid or unserializable event details fall back to the browser-local snapshot instead of entering workspace state unchecked.
5. Samples are bounded to 2,880 points per sensor and expire after 24 hours. Storage is best-effort; unavailable or full browser storage does not block the dashboard.

## Boundaries

- No new ESP32 firmware command, MQTT topic, WebSocket message, Worker endpoint, Cloudflare KV record, or native plugin is introduced.
- Sensor history is local to the browser profile and is not synchronized to Cloudflare.
- The connection indicator reflects the existing local-WebSocket/MQTT status flags; saved history remains viewable when live connectivity is unavailable.
- The first release covers analog-input sensors. Digital state-event history and server-side retention are intentionally outside this phase.

## Rendering and accessibility

- Apache ECharts uses its tree-shaken SVG renderer; chart initialization waits for a measurable container and resizes when a hidden workspace becomes visible.
- Time windows are 1, 6, and 24 hours; summary cards expose current, average, minimum, and maximum readings.
- Sensor selection and range controls are keyboard-operable native buttons with pressed states and visible focus.
- Sampling pauses when the page is hidden and is cleaned up when the dashboard runtime unmounts.
