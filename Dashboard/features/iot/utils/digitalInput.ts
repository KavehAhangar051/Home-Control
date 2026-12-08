export type DigitalInputSource = "switch" | "sensor";
export type DigitalSensorModel = "pir" | "generic";

export interface DigitalInputSegmentOptions {
  source: DigitalInputSource;
  sensorModel?: DigitalSensorModel;
}

export function normalizeDigitalInputConfig(
  source?: unknown,
  sensorModel?: unknown,
): DigitalInputSegmentOptions {
  const normalizedSource: DigitalInputSource = source === "sensor" ? "sensor" : "switch";

  return {
    source: normalizedSource,
    sensorModel:
      normalizedSource === "sensor" ? (sensorModel === "pir" ? "pir" : "generic") : undefined,
  };
}

export function isDigitalSensorInput(type: string, source?: DigitalInputSource): boolean {
  return type === "input" && source === "sensor";
}
