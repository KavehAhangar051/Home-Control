import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  areSegmentRulesEqual,
  buildConditionCircuitGraph,
  buildGlobalConnectionsMatrix,
  evaluateCircuitSimulation,
  summarizeSegmentRule,
} from "../features/settings/components/conditions-section/conditionCircuitModel.ts";

const sampleSegments = [
  {
    id: "in-switch-1",
    title: "کلید سالن",
    type: "input",
    pin: "4",
    group: "سالن",
    icon: "ToggleRight",
    analogValue: 0,
    state: false,
    rule: {
      highActions: [
        {
          reqHold: 0,
          targetPin: "16",
          actionOn: true,
          actionType: 1,
          delay: 3,
          conditions: [
            {
              id: "g1",
              enabled: true,
              parameter: "time_range",
              operator: "between",
              value: "18:00-23:00",
            },
          ],
        },
      ],
      lowActions: [],
      analogRanges: [],
    },
  },
  {
    id: "in-analog-1",
    title: "سنسور نور سالن",
    type: "analog_input",
    pin: "34",
    group: "سالن",
    icon: "Sun",
    analogInputSource: "sensor",
    adcResolution: 12,
    analogInterpretation: { model: "raw" },
    analogValue: 1000,
    state: false,
    rule: {
      highActions: [],
      lowActions: [],
      analogRanges: [
        {
          minValue: 0,
          maxValue: 4095,
          hysteresis: 50,
          enabled: true,
          onEnterActions: [
            {
              targetPin: "17",
              actionState: true,
              targetValue: null,
              actionType: 0,
              delay: 0,
            },
          ],
          onExitActions: [],
          proportionalActions: [
            {
              id: "p1",
              targetPin: "18",
              outMin: 0,
              outMax: 100,
              unit: "percent",
            },
          ],
        },
      ],
    },
  },
  {
    id: "out-relay-1",
    title: "چراغ اصلی سالن",
    type: "digital",
    pin: "16",
    group: "سالن",
    icon: "Lightbulb",
    analogValue: 0,
    state: false,
  },
  {
    id: "out-relay-2",
    title: "رله کمکی",
    type: "digital",
    pin: "17",
    group: "سالن",
    icon: "Power",
    analogValue: 0,
    state: false,
  },
  {
    id: "out-dimmer-1",
    title: "دیمر سقف",
    type: "analog",
    pin: "18",
    group: "سالن",
    icon: "SlidersHorizontal",
    pwmResolution: 8,
    analogValue: 0,
    state: false,
  },
];

describe("Condition Circuit Model", () => {
  it("summarizes digital and analog rules accurately including worker requirements", () => {
    const digitalSummary = summarizeSegmentRule(sampleSegments[0], sampleSegments[0].rule);
    assert.equal(digitalSummary.isAnalog, false);
    assert.equal(digitalSummary.hasRules, true);
    assert.equal(digitalSummary.highCount, 1);
    assert.equal(digitalSummary.guardCount, 1);
    assert.equal(digitalSummary.requiresWorker, true);
    assert.deepEqual(digitalSummary.targetPins, ["16"]);

    const analogSummary = summarizeSegmentRule(sampleSegments[1], sampleSegments[1].rule);
    assert.equal(analogSummary.isAnalog, true);
    assert.equal(analogSummary.rangeCount, 1);
    assert.equal(analogSummary.enterActionCount, 1);
    assert.equal(analogSummary.proportionalCount, 1);
    assert.equal(analogSummary.requiresWorker, false);
    assert.deepEqual(analogSummary.targetPins, ["17", "18"]);
  });

  it("compares segment rules deterministically for dirty-draft detection", () => {
    assert.equal(areSegmentRulesEqual(sampleSegments[0].rule, { ...sampleSegments[0].rule }), true);
    assert.equal(
      areSegmentRulesEqual(undefined, { highActions: [], lowActions: [], analogRanges: [] }),
      true,
    );
    assert.equal(areSegmentRulesEqual(sampleSegments[0].rule, sampleSegments[1].rule), false);
  });

  it("builds FBD circuit graph with guard, timing, and output nodes", () => {
    const graph = buildConditionCircuitGraph(
      sampleSegments[0],
      sampleSegments[0].rule,
      sampleSegments,
      {},
    );
    const kinds = graph.nodes.map((n) => n.kind);
    assert.ok(kinds.includes("input"));
    assert.ok(kinds.includes("digital_trigger"));
    assert.ok(kinds.includes("logic_guard"));
    assert.ok(kinds.includes("output_action"));
    assert.ok(graph.edges.length >= 3);
  });

  it("evaluates dry-run simulation for digital triggers and analog proportional mapping", () => {
    const digitalGraph = buildConditionCircuitGraph(
      sampleSegments[0],
      sampleSegments[0].rule,
      sampleSegments,
      {},
    );
    const simPass = evaluateCircuitSimulation(
      sampleSegments[0],
      sampleSegments[0].rule,
      digitalGraph,
      {
        enabled: true,
        digitalEdge: "high",
        holdPattern: 0,
        analogDisplayValue: 0,
        guardsPass: true,
      },
      sampleSegments,
      {},
    );
    assert.equal(simPass.outputs[0]?.active, true);

    const simBlockedByGuard = evaluateCircuitSimulation(
      sampleSegments[0],
      sampleSegments[0].rule,
      digitalGraph,
      {
        enabled: true,
        digitalEdge: "high",
        holdPattern: 0,
        analogDisplayValue: 0,
        guardsPass: false,
      },
      sampleSegments,
      {},
    );
    assert.equal(simBlockedByGuard.outputs[0]?.active, false);

    const analogGraph = buildConditionCircuitGraph(
      sampleSegments[1],
      sampleSegments[1].rule,
      sampleSegments,
      {},
    );
    const simAnalog = evaluateCircuitSimulation(
      sampleSegments[1],
      sampleSegments[1].rule,
      analogGraph,
      {
        enabled: true,
        digitalEdge: "high",
        holdPattern: 0,
        analogDisplayValue: 2048,
        guardsPass: true,
      },
      sampleSegments,
      {},
    );
    const propOut = simAnalog.outputs.find((o) => Boolean(o.proportionalText));
    assert.equal(propOut?.active, true);
    assert.equal(propOut?.proportionalText, "50%");
  });

  it("builds 20xN global connection matrix across inputs and outputs", () => {
    const matrix = buildGlobalConnectionsMatrix(
      [sampleSegments[0], sampleSegments[1]],
      sampleSegments,
      {},
    );
    assert.equal(matrix.outputs.length, 3);
    assert.equal(matrix.edges.length, 3);
  });
});
