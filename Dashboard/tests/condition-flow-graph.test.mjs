import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  analyzeFlowGraph,
  canConnectFlowPorts,
  cloneFlowGraph,
  cloneSegmentRule,
  compileFlowGraphToRule,
  createFlowNodeFromPayload,
  evaluateFlowGraphSimulation,
  getFlowNodePorts,
  hydrateFlowGraphFromRule,
} from "../features/settings/components/conditions-section/conditionFlowGraph.ts";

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
          reqHold: -1,
          targetPin: "16",
          actionOn: true,
          actionType: 1,
          delay: 4,
          conditions: [
            {
              id: "g1",
              enabled: true,
              parameter: "time_range",
              operator: "between",
              value: "18:00-23:00",
            },
          ],
          conditionLogic: "and",
        },
      ],
      lowActions: [
        {
          reqHold: 0,
          targetPin: "17",
          actionOn: false,
          actionType: 0,
          delay: 0,
        },
      ],
      analogRanges: [],
    },
  },
  {
    id: "in-analog-1",
    title: "سنسور دما",
    type: "analog_input",
    pin: "34",
    group: "سالن",
    icon: "Thermometer",
    analogInputSource: "sensor",
    adcResolution: 12,
    analogInterpretation: { model: "raw" },
    analogValue: 2048,
    state: false,
    rule: {
      highActions: [],
      lowActions: [],
      analogRanges: [
        {
          minValue: 1000,
          maxValue: 3000,
          hysteresis: 50,
          enabled: true,
          gaugeTone: "warning",
          onEnterActions: [
            {
              targetPin: "17",
              actionState: true,
              targetValue: null,
              actionType: 2,
              delay: 10,
            },
          ],
          onExitActions: [],
          proportionalActions: [
            {
              id: "p1",
              targetPin: "18",
              outMin: 10,
              outMax: 90,
              unit: "percent",
            },
          ],
        },
      ],
    },
  },
  {
    id: "out-relay-1",
    title: "چراغ اصلی",
    type: "digital",
    pin: "16",
    group: "سالن",
    icon: "Lightbulb",
    analogValue: 0,
    state: false,
  },
  {
    id: "out-relay-2",
    title: "تهویه",
    type: "digital",
    pin: "17",
    group: "سالن",
    icon: "Fan",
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

describe("Interactive Condition Flow Graph", () => {
  it("exposes HIGH/LOW ports on digital inputs and AI port on analog inputs", () => {
    const digGraph = hydrateFlowGraphFromRule(
      sampleSegments[0],
      sampleSegments[0].rule,
      sampleSegments,
    );
    const digInput = digGraph.nodes.find((n) => n.kind === "input");
    assert.ok(digInput);
    const digPorts = getFlowNodePorts(digInput, false);
    assert.deepEqual(
      digPorts.outPorts.map((p) => p.id),
      ["out-high", "out-low"],
    );

    const anaGraph = hydrateFlowGraphFromRule(
      sampleSegments[1],
      sampleSegments[1].rule,
      sampleSegments,
    );
    const anaInput = anaGraph.nodes.find((n) => n.kind === "input");
    assert.ok(anaInput);
    const anaPorts = getFlowNodePorts(anaInput, true);
    assert.deepEqual(
      anaPorts.outPorts.map((p) => p.id),
      ["out-analog"],
    );
  });

  it("round-trips digital and analog rules faithfully via hydrate -> compile", () => {
    const digGraph = hydrateFlowGraphFromRule(
      sampleSegments[0],
      sampleSegments[0].rule,
      sampleSegments,
    );
    const compiledDig = compileFlowGraphToRule(sampleSegments[0], digGraph);
    assert.equal(compiledDig.highActions?.length, 1);
    assert.equal(compiledDig.highActions?.[0]?.reqHold, -1);
    assert.equal(compiledDig.highActions?.[0]?.actionType, 1);
    assert.equal(compiledDig.highActions?.[0]?.delay, 4);
    assert.equal(compiledDig.highActions?.[0]?.conditions?.length, 1);
    assert.equal(compiledDig.lowActions?.length, 1);
    assert.equal(compiledDig.lowActions?.[0]?.targetPin, "17");
    assert.equal(compiledDig.lowActions?.[0]?.actionOn, false);

    const anaGraph = hydrateFlowGraphFromRule(
      sampleSegments[1],
      sampleSegments[1].rule,
      sampleSegments,
    );
    const compiledAna = compileFlowGraphToRule(sampleSegments[1], anaGraph);
    assert.equal(compiledAna.analogRanges?.length, 1);
    assert.equal(compiledAna.analogRanges?.[0]?.minValue, 1000);
    assert.equal(compiledAna.analogRanges?.[0]?.maxValue, 3000);
    assert.equal(compiledAna.analogRanges?.[0]?.onEnterActions.length, 1);
    assert.equal(compiledAna.analogRanges?.[0]?.onEnterActions[0]?.actionType, 2);
    assert.equal(compiledAna.analogRanges?.[0]?.onEnterActions[0]?.delay, 10);
    assert.equal(compiledAna.analogRanges?.[0]?.proportionalActions?.length, 1);
  });

  it("builds step-by-step nodes manually, validates port connections, and evaluates simulation", () => {
    const emptyRule = { highActions: [], lowActions: [], analogRanges: [] };
    const graph = hydrateFlowGraphFromRule(sampleSegments[0], emptyRule, sampleSegments);
    assert.equal(graph.nodes.length, 1);
    assert.equal(graph.edges.length, 0);

    const stateNode = createFlowNodeFromPayload(
      { kind: "digital_state", reqHold: 3 },
      sampleSegments[0],
      sampleSegments,
      {},
      290,
      90,
    );
    const timerNode = createFlowNodeFromPayload(
      { kind: "timer", actionType: 1, delay: 5 },
      sampleSegments[0],
      sampleSegments,
      {},
      550,
      90,
    );
    const outNode = createFlowNodeFromPayload(
      { kind: "output", actionKind: "segment", targetPin: "16" },
      sampleSegments[0],
      sampleSegments,
      {},
      820,
      90,
    );

    graph.nodes.push(stateNode, timerNode, outNode);

    // Unwired draft nodes stay in diagnostics & survive compilation
    const diagBefore = analyzeFlowGraph(sampleSegments[0], graph);
    assert.ok(diagBefore.unwiredNodeIds.has(stateNode.id));
    assert.ok(diagBefore.unwiredNodeIds.has(outNode.id));

    // Reject wiring directly into input or reverse cycles or analog_range on digital input
    const badRange = createFlowNodeFromPayload(
      { kind: "analog_range" },
      sampleSegments[0],
      sampleSegments,
      {},
      300,
      250,
    );
    graph.nodes.push(badRange);
    const rejectRange = canConnectFlowPorts(
      graph,
      sampleSegments[0],
      "input-root",
      "out-high",
      badRange.id,
      "in",
      sampleSegments,
    );
    assert.equal(rejectRange.ok, false);

    // Valid step-by-step wiring: Input(HIGH) -> State(3s) -> Timer(5s) -> Output(GPIO 16)
    assert.equal(
      canConnectFlowPorts(
        graph,
        sampleSegments[0],
        "input-root",
        "out-high",
        stateNode.id,
        "in",
        sampleSegments,
      ).ok,
      true,
    );
    graph.edges.push(
      {
        id: "e1",
        sourceNodeId: "input-root",
        sourcePortId: "out-high",
        targetNodeId: stateNode.id,
        targetPortId: "in",
      },
      {
        id: "e2",
        sourceNodeId: stateNode.id,
        sourcePortId: "out",
        targetNodeId: timerNode.id,
        targetPortId: "in",
      },
      {
        id: "e3",
        sourceNodeId: timerNode.id,
        sourcePortId: "out",
        targetNodeId: outNode.id,
        targetPortId: "in",
      },
    );

    const compiled = compileFlowGraphToRule(sampleSegments[0], graph);
    assert.equal(compiled.highActions?.length, 1);
    assert.equal(compiled.highActions?.[0]?.reqHold, 3);
    assert.equal(compiled.highActions?.[0]?.actionType, 1);
    assert.equal(compiled.highActions?.[0]?.delay, 5);
    assert.equal(compiled.highActions?.[0]?.targetPin, "16");

    const simMatch = evaluateFlowGraphSimulation(
      sampleSegments[0],
      graph,
      {
        enabled: true,
        digitalEdge: "high",
        holdPattern: 3,
        analogDisplayValue: 0,
        guardsPass: true,
      },
      sampleSegments,
      {},
    );
    assert.equal(simMatch.outputs[0]?.active, true);

    const simWrongHold = evaluateFlowGraphSimulation(
      sampleSegments[0],
      graph,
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
    assert.equal(simWrongHold.outputs[0]?.active, false);
  });

  it("keeps guards before duration timers after reload and preserves T·PULSE through compilation", () => {
    const condition = structuredClone(sampleSegments[0].rule.highActions[0].conditions[0]);
    const digitalRule = {
      highActions: [
        {
          reqHold: 0,
          targetPin: "16",
          actionOn: true,
          actionType: 2,
          delay: 4,
          conditions: [condition],
          conditionLogic: "and",
        },
      ],
      lowActions: [],
      analogRanges: [],
    };
    const digitalGraph = hydrateFlowGraphFromRule(sampleSegments[0], digitalRule, sampleSegments);
    const digitalGuard = digitalGraph.nodes.find((node) => node.kind === "guard");
    const digitalTimer = digitalGraph.nodes.find((node) => node.kind === "timer");
    assert.ok(digitalGuard);
    assert.ok(digitalTimer);
    assert.equal(
      digitalGraph.edges.find((edge) => edge.targetNodeId === digitalTimer.id)?.sourceNodeId,
      digitalGuard.id,
    );
    const compiledDigital = compileFlowGraphToRule(sampleSegments[0], digitalGraph);
    assert.equal(compiledDigital.highActions?.[0]?.actionType, 2);
    assert.equal(compiledDigital.highActions?.[0]?.delay, 4);

    const analogRule = {
      highActions: [],
      lowActions: [],
      analogRanges: [
        {
          minValue: 1000,
          maxValue: 3000,
          hysteresis: 25,
          enabled: true,
          conditionLogic: "and",
          conditions: [condition],
          onEnterActions: [
            {
              targetPin: "17",
              actionState: true,
              targetValue: null,
              actionType: 2,
              delay: 4,
            },
          ],
          onExitActions: [],
          proportionalActions: [],
        },
      ],
    };
    const analogGraph = hydrateFlowGraphFromRule(sampleSegments[1], analogRule, sampleSegments);
    const analogGuard = analogGraph.nodes.find((node) => node.kind === "guard");
    const analogTimer = analogGraph.nodes.find((node) => node.kind === "timer");
    assert.ok(analogGuard);
    assert.ok(analogTimer);
    assert.equal(
      analogGraph.edges.find((edge) => edge.targetNodeId === analogTimer.id)?.sourceNodeId,
      analogGuard.id,
    );
    const compiledAnalog = compileFlowGraphToRule(sampleSegments[1], analogGraph);
    assert.equal(compiledAnalog.analogRanges?.[0]?.onEnterActions?.[0]?.actionType, 2);
    assert.equal(compiledAnalog.analogRanges?.[0]?.onEnterActions?.[0]?.delay, 4);
  });

  it("deep-clones graphs and rules independently for Undo/Redo snapshots", () => {
    const rule = cloneSegmentRule(sampleSegments[0].rule);
    const graph = hydrateFlowGraphFromRule(sampleSegments[0], rule, sampleSegments);
    const snapshotGraph = cloneFlowGraph(graph);
    const snapshotRule = cloneSegmentRule(rule);

    graph.nodes[0].x += 200;
    graph.edges.pop();
    rule.highActions = [];

    assert.notEqual(snapshotGraph.nodes[0].x, graph.nodes[0].x);
    assert.ok(snapshotGraph.edges.length > graph.edges.length);
    assert.equal(snapshotRule.highActions?.length, 1);
  });
});
