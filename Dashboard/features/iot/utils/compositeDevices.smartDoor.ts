import type { Segment } from "@/features/iot/hooks/store/types";
import type { SmartDoorCompositeDevice } from "@/features/iot/services/config/types";

export interface SmartDoorEvaluation {
  isOpen: boolean;
  isControlActive: boolean;
  hasLock: boolean;
  isLocked: boolean;
  statusLabel: string;
  primaryActionLabel: string;
}

/** Evaluates live open/closed and lock status for a Smart Door composite device. */
export function evaluateSmartDoorState(params: {
  device: SmartDoorCompositeDevice;
  sensorSegment: Segment | undefined;
  controlSegment: Segment | undefined;
  lockSegment: Segment | undefined;
  pinsState: Readonly<Record<string, boolean>>;
}): SmartDoorEvaluation {
  const { device, sensorSegment, controlSegment, lockSegment, pinsState } = params;
  const rawSensorHigh = sensorSegment ? Boolean(pinsState[sensorSegment.pin]) : false;
  const isOpen = device.smartDoor.activeMeansOpen ? rawSensorHigh : !rawSensorHigh;
  const isControlActive = controlSegment ? Boolean(pinsState[controlSegment.pin]) : false;
  const hasLock = Boolean(lockSegment && lockSegment.pin);
  const isLocked = lockSegment && lockSegment.pin ? Boolean(pinsState[lockSegment.pin]) : false;

  const primaryActionLabel =
    device.smartDoor.actionMode === "pulse"
      ? isOpen
        ? "فرمان بستن در"
        : "فرمان باز کردن در"
      : isOpen
        ? "بستن در"
        : "باز کردن در";

  return {
    isOpen,
    isControlActive,
    hasLock,
    isLocked,
    statusLabel: isOpen ? "باز است" : "بسته است",
    primaryActionLabel,
  };
}
