import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createCanvasGroupNodeSelector,
  createCanvasActiveWireGeometrySelector,
} from "../features/iot/components/canvas/canvasStoreSelectors.ts";

describe("Canvas store selectors", () => {
  it("selects active particle geometries and reuses the result for unchanged pin state", () => {
    const geometry18 = { path: "M0 0 C1 1 2 2 3 3" };
    const geometry34 = { path: "M4 4 C5 5 6 6 7 7" };
    const selector = createCanvasActiveWireGeometrySelector([
      { pin: "18", geometry: geometry18 },
      { pin: "34", geometry: geometry34 },
    ]);
    const pinsState = { "18": true, "34": false };

    const first = selector({ pinsState });

    assert.deepEqual(first, [geometry18]);
    assert.strictEqual(selector({ pinsState }), first);
    assert.strictEqual(selector({ pinsState }), first);

    const next = selector({ pinsState: { ...pinsState, "18": false, "34": true } });

    assert.deepEqual(next, [geometry34]);
    assert.notStrictEqual(next, first);
  });

  it("skips all derived group work for unrelated store updates", () => {
    const openAuxNodeModal = () => undefined;
    const groupSegments = [
      { id: "relay-18", type: "relay", pin: "18", title: "Light", group: "living" },
      { id: "input-34", type: "input", pin: "34", title: "Sensor", group: "living" },
      { id: "placeholder", type: "placeholder", pin: "", title: "Empty", group: "living" },
    ];
    const state = {
      auxNodes: [],
      groupConfigs: { living: { maxCols: 3, icon: "home" } },
      segments: groupSegments,
      pinsState: { "18": true, "34": true },
      openAuxNodeModal,
    };
    const selector = createCanvasGroupNodeSelector("living", groupSegments);
    const first = selector(state);

    assert.deepEqual(
      {
        groupIcon: first.groupIcon,
        auxNode: first.auxNode,
        auxUsedCount: first.auxUsedCount,
        activeCount: first.activeCount,
        controllableCount: first.controllableCount,
      },
      {
        groupIcon: "home",
        auxNode: undefined,
        auxUsedCount: 0,
        activeCount: 2,
        controllableCount: 1,
      },
    );
    assert.strictEqual(selector({ ...state, isDark: true }), first);
  });

  it("updates only the derived values affected by immutable store slices", () => {
    const openAuxNodeModal = () => undefined;
    const groupSegments = [
      { id: "relay-18", type: "relay", pin: "18", title: "Light", group: "living" },
      { id: "input-34", type: "input", pin: "34", title: "Sensor", group: "living" },
    ];
    const state = {
      auxNodes: [],
      groupConfigs: { living: { maxCols: 3, icon: "home" } },
      segments: groupSegments,
      pinsState: { "18": true, "34": false },
      openAuxNodeModal,
    };
    const selector = createCanvasGroupNodeSelector("living", groupSegments);
    const first = selector(state);
    const nextPins = selector({ ...state, pinsState: { "18": false, "34": false } });

    assert.equal(first.activeCount, 1);
    assert.equal(nextPins.activeCount, 0);
    assert.equal(nextPins.controllableCount, first.controllableCount);
    assert.notStrictEqual(nextPins, first);

    const nextConfig = selector({
      ...state,
      groupConfigs: { living: { maxCols: 3, icon: "lightbulb" } },
    });

    assert.equal(nextConfig.groupIcon, "lightbulb");
    assert.equal(nextConfig.activeCount, first.activeCount);
  });

  it("recalculates auxiliary capacity only when node or segment metadata changes", () => {
    const openAuxNodeModal = () => undefined;
    const groupSegments = [
      { id: "relay-18", type: "relay", pin: "18", title: "Light", group: "living" },
    ];
    const auxNode = {
      nodeId: 1,
      name: "Living ESP",
      mac: "AA:BB:CC:DD:EE:FF",
      pinCapacity: 4,
      chipType: "esp32",
      groupName: "living",
    };
    const segments = [
      ...groupSegments,
      {
        id: "remote-1",
        type: "relay",
        pin: "40",
        title: "Remote light",
        group: "living",
        isVirtual: true,
        nodeId: 1,
        remotePin: 2,
      },
    ];
    const state = {
      auxNodes: [auxNode],
      groupConfigs: { living: { maxCols: 3 } },
      segments,
      pinsState: { "18": false, "40": false },
      openAuxNodeModal,
    };
    const selector = createCanvasGroupNodeSelector("living", groupSegments);
    const first = selector(state);

    assert.strictEqual(first.auxNode, auxNode);
    assert.equal(first.auxUsedCount, 1);

    const nextSegments = selector({
      ...state,
      segments: [
        ...segments,
        {
          id: "remote-2",
          type: "relay",
          pin: "41",
          title: "Remote light 2",
          group: "living",
          isVirtual: true,
          nodeId: 1,
          remotePin: 3,
        },
      ],
    });

    assert.equal(nextSegments.auxUsedCount, 2);
  });
});
