// Deterministic inputs sized like a fully wired ESP32 board: one segment on each
// general-purpose GPIO, spread over 4 groups.

const SEGMENT_TYPES = ["relay", "output", "input", "analog_output", "analog_input"];
const GROUPS = ["LivingRoom", "Kitchen", "Bedroom", "Yard"];
const PINS = [
  "2",
  "4",
  "5",
  "12",
  "13",
  "14",
  "15",
  "16",
  "17",
  "18",
  "19",
  "21",
  "22",
  "23",
  "25",
  "26",
  "27",
  "32",
  "33",
  "34",
  "35",
  "36",
  "39",
];

export const SEGMENT_COUNT = PINS.length;

export function buildSegments() {
  const segments = [];

  for (let i = 0; i < SEGMENT_COUNT; i++) {
    const type = SEGMENT_TYPES[i % SEGMENT_TYPES.length];
    const segment = {
      id: `seg-${i}`,
      type,
      pin: PINS[i],
      title: `Segment ${i}`,
      group: GROUPS[i % GROUPS.length],
    };

    if (type === "analog_output") {
      segment.pwmResolution = 8;
      segment.analogValue = 128;
    }

    if (type === "analog_input") {
      segment.adcResolution = 12;
    }

    if (type === "input") {
      segment.rule = {
        active: true,
        highActions: [{ targetPin: PINS[(i + 1) % SEGMENT_COUNT], actionOn: true, reqHold: 0 }],
        lowActions: [{ targetPin: PINS[(i + 1) % SEGMENT_COUNT], actionOn: false, reqHold: 0 }],
      };
    }

    segments.push(segment);
  }

  return segments;
}

export function buildPinsState(segments) {
  const pinsState = {};

  for (let i = 0; i < segments.length; i++) {
    pinsState[segments[i].pin] = i % 3 === 0;
  }

  return pinsState;
}

export function buildPinsAnalogValue(segments) {
  const values = {};

  for (let i = 0; i < segments.length; i++) {
    values[segments[i].pin] = (i * 127) % 4096;
  }

  return values;
}
