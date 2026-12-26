import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeFrameBoundsForNodes,
  getNodeIdsInsideFrame,
  getNodesInMarqueeRect,
  normalizeRect,
  parseEasySetupCustomGroups,
  parseEasySetupFrames,
  rectsIntersect,
  summarizeCustomGroup,
} from "../features/easy-setup/model/easySetupWorkspaceMeta.ts";
import {
  buildEasySetupGraph,
  canConnectEasySetupPorts,
  LIGHTING_STUDIO_NODE_ID,
} from "../features/easy-setup/model/systemGraphBuilder.ts";

const outputSegments = [
  {
    id: "lamp-chandelier",
    type: "gpio_toggle",
    pin: "2",
    title: "لوستر",
    group: "پذیرایی",
    outputCategory: "lighting",
  },
  {
    id: "lamp-kitchen",
    type: "gpio_toggle",
    pin: "4",
    title: "لامپ آشپزخانه",
    group: "آشپزخانه",
    outputCategory: "lighting",
  },
  {
    id: "lamp-dimmer",
    type: "analog_output",
    pin: "18",
    title: "نور مخفی",
    group: "پذیرایی",
    outputCategory: "lighting",
    pwmResolution: 8,
  },
  {
    id: "input-btn",
    type: "input",
    pin: "34",
    title: "کلید دیواری",
    group: "ورودی",
  },
];

const sampleNodes = [
  { id: "a", kind: "segment_output", entityId: "lamp-chandelier", title: "لوستر", subtitle: "", code: "نور", tone: "neutral", active: false, x: 100, y: 100, width: 200, height: 80, hasInPort: true, hasOutPort: false },
  { id: "b", kind: "segment_output", entityId: "lamp-kitchen", title: "لامپ آشپزخانه", subtitle: "", code: "نور", tone: "neutral", active: false, x: 350, y: 120, width: 200, height: 80, hasInPort: true, hasOutPort: false },
  { id: "c", kind: "macro", entityId: "m1", title: "ماکرو", subtitle: "", code: "دکمه", tone: "accent", active: false, x: 900, y: 700, width: 200, height: 80, hasInPort: true, hasOutPort: true },
];

describe("Easy Setup marquee selection and frame geometry", () => {
  it("normalizes marquee rectangles dragged in any direction and finds intersecting nodes", () => {
    const rect = normalizeRect(400, 220, 150, 90);
    assert.deepEqual(rect, { x: 150, y: 90, width: 250, height: 130 });
    assert.equal(rectsIntersect(rect, { x: 100, y: 100, width: 200, height: 80 }), true);
    assert.equal(rectsIntersect(rect, { x: 900, y: 700, width: 200, height: 80 }), false);
    assert.deepEqual(getNodesInMarqueeRect(sampleNodes, rect), ["a", "b"]);
  });

  it("computes padded frame bounds around selected nodes and detects enclosed nodes by center", () => {
    const bounds = computeFrameBoundsForNodes([sampleNodes[0], sampleNodes[1]]);
    assert.ok(bounds.x < 100);
    assert.ok(bounds.y < 100);
    assert.ok(bounds.x + bounds.width > 550);
    assert.ok(bounds.y + bounds.height > 200);

    const frame = { id: "f1", title: "بلوک روشنایی", color: "yellow", lineStyle: "dashed", ...bounds };
    assert.deepEqual(getNodeIdsInsideFrame(sampleNodes, frame), ["a", "b"]);
  });
});

describe("Easy Setup frame and custom group parsing", () => {
  it("parses valid frames and falls back to safe defaults for invalid color, style, or tiny size", () => {
    const raw = JSON.stringify([
      { id: "f1", title: "  بلوک زرد  ", color: "invalid", lineStyle: "zigzag", x: 10.6, y: 20.2, width: 50, height: 40, note: "  مهم  " },
      { id: "", title: "bad", x: 0, y: 0, width: 300, height: 200 },
      null,
    ]);
    const frames = parseEasySetupFrames(raw);
    assert.equal(frames.length, 1);
    assert.equal(frames[0].title, "بلوک زرد");
    assert.equal(frames[0].color, "yellow");
    assert.equal(frames[0].lineStyle, "dashed");
    assert.ok(frames[0].width >= 220);
    assert.ok(frames[0].height >= 140);
    assert.equal(frames[0].note, "مهم");
    assert.deepEqual(parseEasySetupFrames("{broken"), []);
  });

  it("parses custom groups and deduplicates member ids", () => {
    const raw = JSON.stringify([
      { id: "g1", title: "چراغ‌های اصلی", color: "green", memberSegmentIds: ["lamp-chandelier", "lamp-chandelier", "lamp-kitchen", ""] },
      { id: "bad", memberSegmentIds: [] },
    ]);
    const groups = parseEasySetupCustomGroups(raw);
    assert.equal(groups.length, 1);
    assert.deepEqual(groups[0].memberSegmentIds, ["lamp-chandelier", "lamp-kitchen"]);
    assert.equal(groups[0].color, "green");
    assert.deepEqual(parseEasySetupCustomGroups("not-json"), []);
  });
});

describe("Easy Setup custom group summarization and graph integration", () => {
  it("detects all-digital vs mixed groups and excludes read-only inputs", () => {
    const pins = new Map([["2", true], ["4", false], ["18", true]]);
    const digitalGroup = summarizeCustomGroup(
      { id: "g-dig", title: "چراغ‌های دیجیتال", color: "yellow", memberSegmentIds: ["lamp-chandelier", "lamp-kitchen", "input-btn"] },
      outputSegments,
      pins,
    );
    assert.equal(digitalGroup.memberCount, 2);
    assert.equal(digitalGroup.activeCount, 1);
    assert.equal(digitalGroup.allDigital, true);
    assert.equal(digitalGroup.hasAnyLighting, true);

    const mixedGroup = summarizeCustomGroup(
      { id: "g-mix", title: "ترکیبی", color: "accent", memberSegmentIds: ["lamp-chandelier", "lamp-dimmer"] },
      outputSegments,
      pins,
    );
    assert.equal(mixedGroup.memberCount, 2);
    assert.equal(mixedGroup.activeCount, 2);
    assert.equal(mixedGroup.allDigital, false);
    assert.equal(mixedGroup.hasAnyLighting, true);
  });

  it("adds custom_group nodes, fan-out edges, and enforces valid trigger -> custom_group connections", () => {
    const graph = buildEasySetupGraph({
      lens: "all",
      segments: outputSegments,
      auxNodes: [],
      hwModules: [],
      compositeDevices: [],
      macros: [{ id: "m1", title: "شب", actions: [] }],
      voiceCommands: [{ id: "v1", phrase: "چراغ‌ها", matchingMode: "semantic", actions: [] }],
      automations: [{ id: "a1", title: "غروب", time: "19:00", days: [0], enabled: true, actions: [] }],
      customGroups: [
        { id: "g1", title: "کل روشنایی", color: "yellow", memberSegmentIds: ["lamp-chandelier", "lamp-kitchen"] },
      ],
      flasher: {
        isRunning: false,
        config: {
          selectedSegmentIds: [],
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
      pinsState: new Map([["2", true]]),
      pinsAnalog: new Map(),
      savedPositions: new Map(),
    });

    const groupNode = graph.nodes.find((n) => n.id === "cgroup:g1");
    assert.ok(groupNode);
    assert.equal(groupNode.kind, "custom_group");
    assert.equal(groupNode.allDigital, true);
    assert.equal(groupNode.memberCount, 2);
    assert.equal(groupNode.memberActiveCount, 1);

    const groupEdges = graph.edges.filter((e) => e.bindingKind === "custom_group_segment");
    assert.equal(groupEdges.length, 2);

    const macroNode = graph.nodes.find((n) => n.id === "macro:m1");
    const voiceNode = graph.nodes.find((n) => n.id === "voice:v1");
    const autoNode = graph.nodes.find((n) => n.id === "automation:a1");
    const studioNode = graph.nodes.find((n) => n.id === LIGHTING_STUDIO_NODE_ID);
    assert.equal(canConnectEasySetupPorts(macroNode, groupNode).ok, true);
    assert.equal(canConnectEasySetupPorts(voiceNode, groupNode).ok, true);
    assert.equal(canConnectEasySetupPorts(autoNode, groupNode).ok, true);
    assert.equal(canConnectEasySetupPorts(studioNode, groupNode).ok, true);
  });
});
