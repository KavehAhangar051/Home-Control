/** Passive client observations only. They are not authorization or interlock evidence. */
export type ObservationTransport = "mqtt" | "esp32_ws" | "ble";

export interface PinObservation {
  readonly deviceId: string;
  readonly sourceTransport: ObservationTransport;
  readonly lastObservedMs: number;
  readonly reportedState: boolean;
  readonly evidenceKind: "live_telemetry";
}

const MAX_PINS_PER_TRANSPORT = 128;

export class DeviceTelemetryTracker {
  private readonly observations = new Map<string, PinObservation>();
  private readonly epochs: Record<ObservationTransport, number> = { mqtt: 0, esp32_ws: 0, ble: 0 };

  getEpoch(source: ObservationTransport): number {
    return this.epochs[source];
  }

  recordPin(
    source: ObservationTransport,
    pin: string,
    state: boolean,
    receivedMs = Date.now(),
  ): void {
    // Pin protocol identity is currently scoped only to an active transport session.
    if (
      !/^(0|[1-9]\d{0,2})$/.test(pin) ||
      Number(pin) >= MAX_PINS_PER_TRANSPORT ||
      !Number.isSafeInteger(receivedMs) ||
      receivedMs < 0 ||
      receivedMs > Date.now()
    )
      return;
    const key = `${source}:${pin}`;
    const previous = this.observations.get(key);

    if (previous && receivedMs <= previous.lastObservedMs) return;

    this.observations.set(
      key,
      Object.freeze({
        deviceId: `gpio:${pin}`,
        sourceTransport: source,
        lastObservedMs: receivedMs,
        reportedState: state,
        evidenceKind: "live_telemetry",
      }),
    );
  }

  getObservation(
    source: ObservationTransport,
    pin: string,
    maxStaleMs = 60_000,
  ): PinObservation | null {
    if (!Number.isSafeInteger(maxStaleMs) || maxStaleMs < 0 || maxStaleMs > 60_000) return null;
    const observation = this.observations.get(`${source}:${pin}`);
    const now = Date.now();

    if (
      !observation ||
      now < observation.lastObservedMs ||
      now - observation.lastObservedMs > maxStaleMs
    )
      return null;

    return observation;
  }

  clearSource(source: ObservationTransport): void {
    this.epochs[source] += 1;

    for (const [key, item] of this.observations)
      if (item.sourceTransport === source) this.observations.delete(key);
  }
}

export const deviceTelemetryTracker = new DeviceTelemetryTracker();
