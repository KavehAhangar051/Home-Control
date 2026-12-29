import type { CompositeDevice } from "@/features/iot/services/config/types";
import { resolveCompositeGroupName } from "./compositeDevices.normalize";

/** Returns all unique base segment IDs referenced by a composite device. */
export function getCompositeDeviceMemberIds(device: CompositeDevice): string[] {
  if (device.kind === "thermostat") {
    const ids: string[] = [device.thermostat.sensorSegmentId];

    for (let i = 0; i < device.thermostat.outputs.length; i++) {
      const output = device.thermostat.outputs[i];
      if (!output) continue;
      const id = output.segmentId;

      if (!ids.includes(id)) ids.push(id);
    }

    return ids;
  }

  if (device.kind === "smart_door") {
    const ids: string[] = [device.smartDoor.sensorSegmentId, device.smartDoor.controlSegmentId];

    if (device.smartDoor.lockSegmentId && !ids.includes(device.smartDoor.lockSegmentId)) {
      ids.push(device.smartDoor.lockSegmentId);
    }

    return ids;
  }

  if (device.kind === "rgb_controller") {
    const ids: string[] = [
      device.rgbController.redSegmentId,
      device.rgbController.greenSegmentId,
      device.rgbController.blueSegmentId,
    ];

    if (device.rgbController.whiteSegmentId && !ids.includes(device.rgbController.whiteSegmentId)) {
      ids.push(device.rgbController.whiteSegmentId);
    }

    return ids;
  }

  return [...device.customBundle.memberSegmentIds];
}

/**
 * Collects the set of base segment IDs that should be hidden on the Home dashboard
 * because they are encapsulated inside at least one composite device with
 * `hideMemberSegments !== false`.
 */
export function collectHiddenCompositeSegmentIds(
  devices: readonly CompositeDevice[],
): ReadonlySet<string> {
  const hidden = new Set<string>();

  for (let i = 0; i < devices.length; i++) {
    const device = devices[i];

    if (!device || !device.hideMemberSegments) continue;

    const memberIds = getCompositeDeviceMemberIds(device);

    for (let j = 0; j < memberIds.length; j++) {
      const memberId = memberIds[j];
      if (memberId !== undefined) hidden.add(memberId);
    }
  }

  return hidden;
}

/** Returns all composite devices assigned to a given group name. */
export function getCompositeDevicesForGroup(
  devices: readonly CompositeDevice[],
  groupName: string,
): CompositeDevice[] {
  const result: CompositeDevice[] = [];

  for (let i = 0; i < devices.length; i++) {
    const device = devices[i];
    if (device && resolveCompositeGroupName(device.group) === groupName) {
      result.push(device);
    }
  }

  return result;
}

/** Maps each base segment ID to the titles of composite devices referencing it. */
export function buildSegmentCompositeUsageMap(
  devices: readonly CompositeDevice[],
): ReadonlyMap<string, string[]> {
  const usage = new Map<string, string[]>();

  for (let i = 0; i < devices.length; i++) {
    const device = devices[i];
    if (!device) continue;
    const memberIds = getCompositeDeviceMemberIds(device);

    for (let j = 0; j < memberIds.length; j++) {
      const segId = memberIds[j];
      if (segId === undefined) continue;
      const list = usage.get(segId);

      if (list) {
        list.push(device.title);
      } else {
        usage.set(segId, [device.title]);
      }
    }
  }

  return usage;
}
