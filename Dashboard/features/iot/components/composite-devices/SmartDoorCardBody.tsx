"use client";

import { DoorClosed, DoorOpen, Lock, LockOpen } from "@/components/ui/dashboard-direct-icons";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useOptionalDashboardActions } from "@/features/dashboard";
import type { Segment, SmartDoorCompositeDevice } from "@/features/iot/hooks/store/types";
import { useLivePinSnapshot, useTrackedPins } from "@/features/iot/hooks/useLivePinSnapshot";
import { evaluateSmartDoorState } from "@/features/iot/utils/compositeDevices";

const DOOR_PULSE_DURATION_MS = 650;

interface SmartDoorCardBodyProps {
  device: SmartDoorCompositeDevice;
  segmentsById: ReadonlyMap<string, Segment>;
}

function SmartDoorCardBody({ device, segmentsById }: SmartDoorCardBodyProps) {
  const dashboard = useOptionalDashboardActions();
  const sensorSegment = segmentsById.get(device.smartDoor.sensorSegmentId);
  const controlSegment = segmentsById.get(device.smartDoor.controlSegmentId);
  const lockSegment = device.smartDoor.lockSegmentId
    ? segmentsById.get(device.smartDoor.lockSegmentId)
    : undefined;
  const trackedPins = useTrackedPins([sensorSegment?.pin, controlSegment?.pin, lockSegment?.pin]);
  const { pinsState } = useLivePinSnapshot(trackedPins, { analog: false, resolution: false });
  const [isPulsing, setIsPulsing] = useState(false);
  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) {
        clearTimeout(pulseTimerRef.current);
        pulseTimerRef.current = null;
      }
    };
  }, []);

  const evaluation = useMemo(
    () =>
      evaluateSmartDoorState({
        device,
        sensorSegment,
        controlSegment,
        lockSegment,
        pinsState,
      }),
    [controlSegment, device, lockSegment, pinsState, sensorSegment],
  );

  const handlePrimaryDoorAction = useCallback(() => {
    if (!dashboard || !controlSegment?.pin) return;

    if (device.smartDoor.actionMode === "pulse") {
      if (isPulsing) return;

      setIsPulsing(true);
      void dashboard.handleSetPinState(controlSegment.pin, true, "ui");

      const hasHardwareAutoOff = (controlSegment.auto_off ?? 0) > 0;

      pulseTimerRef.current = setTimeout(() => {
        pulseTimerRef.current = null;
        setIsPulsing(false);

        if (!hasHardwareAutoOff) {
          void dashboard.handleSetPinState(controlSegment.pin, false, "ui");
        }
      }, DOOR_PULSE_DURATION_MS);

      return;
    }

    void dashboard.handleTogglePin(controlSegment.pin, "ui");
  }, [controlSegment, dashboard, device.smartDoor.actionMode, isPulsing]);

  const handleToggleLock = useCallback(() => {
    if (!dashboard || !lockSegment?.pin) return;

    void dashboard.handleTogglePin(lockSegment.pin, "ui");
  }, [dashboard, lockSegment?.pin]);

  const statusSurfaceClass = evaluation.isOpen
    ? "border-warning/40 bg-warning/10 text-warning"
    : "border-success/35 bg-success/10 text-success";

  return (
    <div className="flex flex-1 flex-col justify-between gap-3 px-3 pb-3 pt-1 text-start">
      {/* Live Door Sensor Status Banner */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-border-color bg-bg-main/70 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`flex size-10 shrink-0 items-center justify-center rounded-xl border ${statusSurfaceClass}`}
          >
            {evaluation.isOpen ? (
              <DoorOpen className="size-5" strokeWidth={1.8} />
            ) : (
              <DoorClosed className="size-5" strokeWidth={1.8} />
            )}
          </span>

          <div className="min-w-0">
            <span className="block text-micro font-medium text-text-muted">وضعیت فعلی در</span>
            <span
              className={`block text-sm font-bold ${
                evaluation.isOpen ? "text-warning" : "text-success"
              }`}
            >
              {evaluation.statusLabel}
            </span>
          </div>
        </div>

        {evaluation.hasLock && (
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-micro font-semibold ${
              evaluation.isLocked
                ? "border-accent3/40 bg-accent3/12 text-accent3"
                : "border-border-color bg-card-bg-solid text-text-secondary"
            }`}
          >
            {evaluation.isLocked ? (
              <Lock className="size-3" aria-hidden="true" />
            ) : (
              <LockOpen className="size-3" aria-hidden="true" />
            )}
            <span>{evaluation.isLocked ? "قفل" : "باز"}</span>
          </span>
        )}
      </div>

      {/* Primary Door Command + Optional Lock Toggle */}
      <div className={evaluation.hasLock ? "grid grid-cols-[1fr_auto] gap-2" : "flex"}>
        <button
          type="button"
          onClick={handlePrimaryDoorAction}
          disabled={!controlSegment?.pin || isPulsing}
          className={`inline-flex min-h-11 w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-[background-color,border-color,color,transform] duration-150 [-webkit-tap-highlight-color:transparent] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:cursor-not-allowed disabled:opacity-50 ${
            evaluation.isControlActive || isPulsing
              ? "border-accent3 bg-accent3 text-accent3-foreground shadow-2xs"
              : "border-accent3/50 bg-accent3-transparent text-text-primary hover:bg-accent3 hover:text-accent3-foreground"
          }`}
        >
          {evaluation.isOpen ? (
            <DoorClosed className="size-4 shrink-0" aria-hidden="true" />
          ) : (
            <DoorOpen className="size-4 shrink-0" aria-hidden="true" />
          )}
          <span>{isPulsing ? "در حال ارسال فرمان…" : evaluation.primaryActionLabel}</span>
        </button>

        {evaluation.hasLock && (
          <button
            type="button"
            onClick={handleToggleLock}
            aria-pressed={evaluation.isLocked}
            aria-label={evaluation.isLocked ? "باز کردن قفل در" : "قفل کردن در"}
            className={`inline-flex min-h-11 shrink-0 cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-[background-color,border-color,color,transform] duration-150 [-webkit-tap-highlight-color:transparent] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
              evaluation.isLocked
                ? "border-accent3 bg-accent3 text-accent3-foreground"
                : "border-border-color bg-secondary text-text-secondary hover:border-accent3/60 hover:text-text-primary"
            }`}
          >
            {evaluation.isLocked ? (
              <Lock className="size-4 shrink-0" aria-hidden="true" />
            ) : (
              <LockOpen className="size-4 shrink-0" aria-hidden="true" />
            )}
            <span>{evaluation.isLocked ? "باز کردن قفل" : "قفل"}</span>
          </button>
        )}
      </div>
    </div>
  );
}

export default React.memo(SmartDoorCardBody);
