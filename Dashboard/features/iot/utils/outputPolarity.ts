import { clampAnalogValue, getAnalogMaxDuty, isAnalogOutputType } from "./analogOutput";

type OutputPolarity = { type?: string; invertOutput?: boolean; pwmResolution?: number };

export function outputState(segment: OutputPolarity | undefined, state: boolean): boolean {
  return segment?.invertOutput === true && segment.type === "gpio_toggle" ? !state : state;
}

export function outputDuty(
  segment: OutputPolarity | undefined,
  value: number,
  resolution = segment?.pwmResolution,
): number {
  return segment?.invertOutput === true && isAnalogOutputType(segment.type ?? "")
    ? getAnalogMaxDuty(resolution) - clampAnalogValue(value, resolution)
    : value;
}

/** Convert wire telemetry before it reaches dashboard state. */
export function logicalOutput(
  segment: OutputPolarity | undefined,
  state: boolean,
  value?: number,
  resolution?: number,
) {
  const duty = value === undefined ? undefined : outputDuty(segment, value, resolution);
  return {
    state:
      duty !== undefined && isAnalogOutputType(segment?.type ?? "")
        ? duty > 0
        : outputState(segment, state),
    value: duty,
  };
}

export function logicalOutputSnapshot(
  snapshot: {
    segments: readonly (OutputPolarity & { pin: string })[];
    pinsPwmResolution: Record<string, number>;
  },
  wireStates: Record<string, boolean>,
  wireValues?: Record<string, number>,
  resolutions?: Record<string, number>,
) {
  const states = { ...wireStates };
  const values = wireValues && { ...wireValues };

  for (const segment of snapshot.segments) {
    const isAnalog = isAnalogOutputType(segment.type ?? "");
    if (segment.invertOutput !== true && !isAnalog) continue;
    const pin = segment.pin;
    const hasState = Object.hasOwn(states, pin);
    const hasValue = values !== undefined && Object.hasOwn(values, pin);
    if (!hasState && !hasValue) continue;
    const logical = logicalOutput(
      segment,
      states[pin] ?? false,
      hasValue ? values[pin] : undefined,
      resolutions?.[pin] ?? snapshot.pinsPwmResolution[pin],
    );
    states[pin] = logical.state;
    if (values && logical.value !== undefined) values[pin] = logical.value;
  }

  return { states, values };
}
