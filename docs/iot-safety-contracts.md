# IoT safety primitives (not yet a transport authorization boundary)

`fire/iot_safety.fire` specifies scalar bounds for ring slots, PWM, temperature and
cooldown. `lib/iot/safety-boundary/` mirrors those checks and provides a bounded audit
ring. Fire and Z3 are optional; without them the TypeScript mirror is active and no
formal verification of these sources has been performed. The experimental Fire
compiler is not itself verified. See the [hardware action boundary](AI-HARDWARE-ACTION-BOUNDARY.md).

**These primitives do not yet guard MQTT, WebSocket, BLE, lighting, automation, or
voice dispatch.** A boolean confirmation supplied by a caller does not establish
user intent, identity, current physical state, interlocks, or a device acknowledgement.
Do not treat the library as a safety interlock or claim complete transport coverage.
The application uses several bypass paths and different PWM resolutions; integration
requires a command-bound confirmation flow, atomic batch handling, fresh device and
interlock evidence, and explicit origin propagation across every dispatch path.
