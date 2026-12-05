import type { Bench } from "tinybench";
import type { Macro } from "@/features/iot/services/config/types";
import {
  evaluateMacroExecution,
  type MacroEvaluationContext,
  normalizeMacroRecord,
} from "@/features/iot/utils/macroEngine";

const segments = [
  { id: "seg-light", pin: "2", title: "چراغ حیاط", type: "digital_output" },
  { id: "seg-fan", pin: "5", title: "فن", type: "digital_output" },
  { id: "seg-pump", pin: "19", title: "پمپ", type: "digital_output" },
  { id: "seg-dimmer", pin: "18", title: "دیمر نور", type: "analog_output", pwmResolution: 8 },
  { id: "seg-led", pin: "25", title: "نوار LED", type: "analog_output", pwmResolution: 12 },
  { id: "seg-door", pin: "4", title: "سنسور در", type: "digital_input" },
  { id: "seg-ldr", pin: "34", title: "سنسور نور", type: "analog_input", adcResolution: 12 },
  { id: "seg-temp", pin: "35", title: "دما", type: "analog_input", adcResolution: 12 },
];

const rawMacro: Macro = {
  id: "m-evening",
  title: "سناریوی عصر",
  actions: [
    {
      targetPin: "2",
      actionOn: true,
      conditions: [
        {
          enabled: true,
          parameter: "time_range",
          startTime: "18:00",
          endTime: "06:00",
          timeMode: "inside",
          days: [0, 1, 2, 3, 4, 6],
          failureMessage: "خارج از ساعت مجاز",
        },
        {
          enabled: true,
          parameter: "analog_input",
          sourcePin: "34",
          operator: "lt",
          unit: "raw",
          value: 1500,
          failureMessage: "هوا به اندازه کافی تاریک نیست",
        },
      ],
      conditionLogic: "and",
    },
    {
      targetPin: "18",
      actionOn: true,
      targetValue: 200,
      condition: {
        enabled: true,
        parameter: "analog_input",
        sourcePin: "35",
        operator: "between",
        unit: "percent",
        value: 20,
        maxValue: 80,
        failureMessage: "دما خارج از محدوده است",
      },
    },
    { targetPin: "25", actionOn: true, analogMode: "step", stepDelta: 10, stepUnit: "percent" },
    { targetPin: "18", actionOn: false, analogMode: "power", powerToggle: true },
    {
      targetPin: "5",
      actionOn: true,
      condition: {
        enabled: true,
        parameter: "digital_input",
        sourcePin: "4",
        expectedState: true,
        failureMessage: "در بسته است",
      },
    },
    {
      targetPin: "19",
      actionOn: false,
      conditions: [
        {
          enabled: true,
          parameter: "digital_output",
          sourcePin: "5",
          expectedState: true,
          failureMessage: "فن خاموش است",
        },
        {
          enabled: true,
          parameter: "analog_output",
          sourcePin: "25",
          operator: "gte",
          unit: "raw",
          value: 1000,
          failureMessage: "نور LED کم است",
        },
      ],
      conditionLogic: "or",
    },
    {
      actionKind: "http",
      targetPin: "",
      actionOn: true,
      httpRequest: {
        label: "WLED",
        method: "POST",
        url: "http://192.168.1.50/json/state",
        contentType: "application/json",
        body: '{"on":true}',
      },
    },
  ],
};

const normalizedMacro = normalizeMacroRecord(rawMacro);

const context: MacroEvaluationContext = {
  segments,
  pinsState: { 2: false, 4: true, 5: true, 18: true, 19: true, 25: true },
  pinsAnalogValue: { 18: 128, 25: 2048, 34: 800, 35: 2100 },
  pinsPwmResolution: { 18: 8, 25: 12, 34: 12, 35: 12 },
  now: new Date(2026, 0, 5, 21, 30),
};

export function registerMacroEngineBenchmarks(bench: Bench): void {
  bench
    .add("normalizeMacroRecord: 7 actions", () => {
      normalizeMacroRecord(rawMacro);
    })
    .add("evaluateMacroExecution: 7 actions, mixed conditions", () => {
      evaluateMacroExecution(normalizedMacro, context);
    });
}
