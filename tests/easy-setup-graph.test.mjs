import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildEasySetupGraph,
  canConnectEasySetupPorts,
  LIGHTING_STUDIO_NODE_ID,
} from "../features/easy-setup/model/systemGraphBuilder.ts";

const sampleSegments = [
  {
    id: "seg-in-1",
    type: "analog_input",
    pin: "34",
    title: "دماسنج",
    group: "پذیرایی",
    adcResolution: 12,
    rule: {
      active: true,
      analogRanges: [
        {
          minValue: 1000,
          maxValue: 3000,
          hysteresis: 50,
          enabled: true,
          onEnterActions: [{ targetPin: "18", actionState: true }],
          onExitActions: [],
        },
      ],
    },
  },
  {
    id: "seg-out-1",
    type: "analog_output",
    pin: "18",
    title: "چراغ دیمر سالن",
    group: "پذیرایی",
    outputCategory: "lighting",
    pwmResolution: 8,
  },
  {
    id: "seg-out-2",
    type: "output",
    pin: "2",
    title: "پریز پمپ",
    group: "حیاط",
    outputCategory: "other",
  },
];

const baseInput = {
  segments: sampleSegments,
  auxNodes: [],
  hwModules: [],
  compositeDevices: [],
  macros: [
    {
      id: "macro-1",
      title: "حالت مهمانی",
      actions: [{ targetPin: "18", actionOn: true, targetValue: 200 }],
    },
  ],
  voiceCommands: [
    {
      id: "voice-1",
      phrase: "مهمانی روشن",
      matchingMode: "semantic",
      actions: [{ targetMacro: "macro-1" }],
    },
  ],
  automations: [
    {
      id: "auto-1",
      title: "روشن شبانه",
      time: "20:00",
      days: [0, 1],
      enabled: true,
      actions: [{ targetPin: "2", actionOn: true }],
    },
  ],
  flasher: {
    isRunning: false,
    config: {
      selectedSegmentIds: ["seg-out-1"],
      effectId: "breathe",
      intervalMs: 700,
      minPercent: 10,
      maxPercent: 95,
      durationSec: 0,
      stopBehavior: "restore",
    },
    activeSegmentIds: [],
    remainingSec: null,
    stepIndex: 0,
    livePreviewById: {},
  },
  pinsState: new Map([["18", true]]),
  pinsAnalog: new Map([["34", 1500]]),
  savedPositions: new Map(),
};

describe("Easy Setup unified system graph", () => {
  it("builds nodes and typed edges across all capabilities in the master 'all' lens", () => {
    const graph = buildEasySetupGraph({ ...baseInput, lens: "all" });

    assert.ok(graph.nodes.some((n) => n.id === "macro:macro-1"));
    assert.ok(graph.nodes.some((n) => n.id === "voice:voice-1"));
    assert.ok(graph.nodes.some((n) => n.id === LIGHTING_STUDIO_NODE_ID));
    assert.ok(graph.nodes.some((n) => n.id === "segment:seg-in-1"));
    assert.ok(graph.nodes.some((n) => n.id === "segment:seg-out-1"));
    assert.ok(graph.nodes.some((n) => n.id === "automation:auto-1"));

    assert.ok(graph.edges.some((e) => e.bindingKind === "macro_segment"));
    assert.ok(graph.edges.some((e) => e.bindingKind === "voice_macro"));
    assert.ok(graph.edges.some((e) => e.bindingKind === "lighting_segment"));
    assert.ok(graph.edges.some((e) => e.bindingKind === "board_rule"));
    assert.ok(graph.edges.some((e) => e.bindingKind === "automation_segment"));
  });

  it("filters specialized lenses and enforces valid port connection rules", () => {
    const voiceGraph = buildEasySetupGraph({ ...baseInput, lens: "voice" });
    assert.ok(voiceGraph.nodes.some((n) => n.kind === "voice"));
    assert.ok(!voiceGraph.nodes.some((n) => n.kind === "lighting"));

    const lightingGraph = buildEasySetupGraph({ ...baseInput, lens: "lighting" });
    const studioNode = lightingGraph.nodes.find((n) => n.id === LIGHTING_STUDIO_NODE_ID);
    const lightSegNode = lightingGraph.nodes.find((n) => n.id === "segment:seg-out-1");
    assert.ok(studioNode);
    assert.ok(lightSegNode);
    assert.equal(canConnectEasySetupPorts(studioNode, lightSegNode).ok, true);

    const allGraph = buildEasySetupGraph({ ...baseInput, lens: "all" });
    const nonLightSeg = allGraph.nodes.find((n) => n.id === "segment:seg-out-2");
    assert.equal(canConnectEasySetupPorts(studioNode, nonLightSeg).ok, false);
  });
});

