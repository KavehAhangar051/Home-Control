import { buildEspCfgV2Text } from "../features/iot/hooks/achaemenidState/core/buildEspConfig.ts";
import {
  deserializeFromCloudflare,
  serializeToCloudflare,
} from "../features/iot/services/cloudflare/mappers.ts";
import { evaluateMacroExecution, normalizeMacroRecord } from "../features/iot/utils/macroEngine.ts";
import { buildPinsAnalogValue, buildPinsState, buildSegments } from "./fixtures.mjs";

function buildMacros(segments) {
  const outputs = segments.filter((s) => s.type !== "input" && s.type !== "analog_input");
  const digitalInput = segments.find((s) => s.type === "input");
  const analogInput = segments.find((s) => s.type === "analog_input");
  const macros = [];

  for (let m = 0; m < 8; m++) {
    const actions = [];

    for (let a = 0; a < 6; a++) {
      const target = outputs[(m + a) % outputs.length];
      const action = { targetPin: target.pin, actionOn: a % 2 === 0 };

      if (target.type === "analog_output") action.targetValue = 64 * (a + 1);

      if (a % 3 === 0) {
        action.conditions = [
          {
            enabled: true,
            parameter: "digital_input",
            sourcePin: digitalInput.pin,
            expectedState: true,
            failureMessage: "",
          },
          {
            enabled: true,
            parameter: "analog_input",
            sourcePin: analogInput.pin,
            operator: "lt",
            unit: "raw",
            value: 2048,
            failureMessage: "",
          },
        ];
        action.conditionLogic = "or";
      }

      actions.push(action);
    }

    macros.push({ id: `macro-${m}`, title: `Scene ${m}`, actions });
  }

  return macros;
}

function buildConfig() {
  const segments = buildSegments();
  const macros = buildMacros(segments);
  const automations = Array.from({ length: 8 }, (_, i) => ({
    id: `auto-${i}`,
    title: `Schedule ${i}`,
    time: `0${i}:15`,
    days: [0, 1, 2, 3, 4, 5, 6],
    enabled: true,
    actions: [{ targetPin: segments[i].pin, actionOn: true }],
  }));
  const voiceCommands = macros.map((macro, i) => ({
    id: `voice-${i}`,
    phrase: macro.title,
    actions: [{ targetMacro: macro.id }],
  }));
  const auxNodes = Array.from({ length: 4 }, (_, i) => ({
    nodeId: i + 1,
    name: `Node ${i + 1}`,
    mac: `AA:BB:CC:DD:EE:0${i + 1}`,
    pinCapacity: 8,
    chipType: "esp32",
    groupName: `Node ${i + 1}`,
  }));

  return { segments, macros, automations, voiceCommands, auxNodes };
}

export function registerConfigSyncBenchmarks(bench) {
  const config = buildConfig();
  // Deserialization input mirrors what the Worker returns: plain JSON without shared references.
  const cloudflarePayload = JSON.parse(JSON.stringify(serializeToCloudflare(config)));
  const macro = normalizeMacroRecord(config.macros[0]);
  const macroContext = {
    segments: config.segments,
    pinsState: buildPinsState(config.segments),
    pinsAnalogValue: buildPinsAnalogValue(config.segments),
    now: new Date(2026, 0, 5, 7, 30),
  };

  const timeRangeMacro = normalizeMacroRecord({
    id: "macro-time",
    title: "Timed Scene",
    actions: [
      {
        targetPin: config.segments[0].pin,
        actionOn: true,
        conditions: [
          {
            enabled: true,
            parameter: "time_range",
            startTime: "07:00",
            endTime: "09:00",
            timeZone: "Asia/Tehran",
            failureMessage: "",
          },
        ],
      },
    ],
  });

  bench
    .add("config: serialize dashboard config for Cloudflare", () => serializeToCloudflare(config))
    .add("config: deserialize Cloudflare config", () =>
      deserializeFromCloudflare(cloudflarePayload),
    )
    .add("config: build ESP_CFG_V2 firmware snapshot", () => buildEspCfgV2Text(config))
    .add("macro: evaluate conditional scene execution", () =>
      evaluateMacroExecution(macro, macroContext),
    )
    .add("macro: evaluate time-range gated scene execution", () =>
      evaluateMacroExecution(timeRangeMacro, macroContext),
    );
}
