export type DigitalInputSource = "switch" | "sensor";

export type DigitalSensorModel = "pir" | "generic";

export interface DigitalInputSegmentOptions {
  source: DigitalInputSource;
  sensorModel?: DigitalSensorModel;
}

export function normalizeDigitalInputConfig(
  source?: DigitalInputSource,
  sensorModel?: DigitalSensorModel,
): DigitalInputSegmentOptions {
  const normalizedSource = source ?? "switch";

  return {
    source: normalizedSource,
    ...(normalizedSource === "sensor"
      ? { sensorModel: sensorModel === "pir" ? "pir" : "generic" }
      : {}),
  };
}

export function isDigitalSensorInput(type: string, source?: DigitalInputSource): boolean {
  return type === "input" && source === "sensor";
}
