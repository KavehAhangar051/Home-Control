import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getWorkflowEdgeGradientId,
  resolveWorkflowNodeSignalColor,
  resolveWorkflowNodeSignalFamily,
  WORKFLOW_SIGNAL_COLORS,
} from "../features/iot/components/workflows/workflowEdgeColors.ts";

const node = (kind, segmentId) => ({
  id: `node-${kind}`,
  kind,
  x: 0,
  y: 0,
  width: 180,
  height: 120,
  zIndex: 0,
  label: kind,
  segmentId,
});

const segment = (id, type) => ({
  id,
  type,
  pin: "GPIO1",
  title: id,
  group: "test",
});

describe("Workflow edge signal colors", () => {
  it("assigns semantic colors to trigger, logic, group, and timer nodes", () => {
    assert.equal(resolveWorkflowNodeSignalFamily(node("trigger_manual"), []), "trigger");
    assert.equal(resolveWorkflowNodeSignalFamily(node("logic_and"), []), "logic");
    assert.equal(resolveWorkflowNodeSignalFamily(node("group"), []), "group");
    assert.equal(resolveWorkflowNodeSignalFamily(node("timer"), []), "timer");
  });

  it("distinguishes input and output segments using their actual segment type", () => {
    const segments = [
      segment("temperature", "analog_input"),
      segment("relay", "digital_output"),
      segment("legacy", "gpio_toggle"),
    ];

    assert.equal(
      resolveWorkflowNodeSignalFamily(node("segment", "temperature"), segments),
      "input",
    );
    assert.equal(
      resolveWorkflowNodeSignalFamily(node("segment", "relay"), segments),
      "output",
    );
    assert.equal(
      resolveWorkflowNodeSignalFamily(node("segment", "legacy"), segments),
      "output",
    );
  });

  it("uses a neutral color for missing or unrecognized segment metadata", () => {
    assert.equal(resolveWorkflowNodeSignalFamily(node("segment", "missing"), []), "unknown");
    assert.equal(
      resolveWorkflowNodeSignalColor(node("segment", "missing"), []),
      WORKFLOW_SIGNAL_COLORS.unknown,
    );
  });

  it("creates deterministic SVG gradient ids by edge position", () => {
    assert.equal(getWorkflowEdgeGradientId(0), "workflow-edge-gradient-0");
    assert.equal(getWorkflowEdgeGradientId(12), "workflow-edge-gradient-12");
    assert.equal(getWorkflowEdgeGradientId(-4), "workflow-edge-gradient-0");
  });
});
