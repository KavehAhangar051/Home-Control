"use client";

import { Pencil } from "@/components/ui/dashboard-direct-icons";
import { m } from "motion/react";
import React, { useCallback, useMemo } from "react";
import { DEFAULT_DUST_OPTIONS, useDissolve } from "@/components/dissolve/dust";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Card } from "@/components/ui/card";
import { DeleteButton } from "@/components/ui/delete-button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useOptionalDashboardActions } from "@/features/dashboard";
import type { CompositeDevice, Segment } from "@/features/iot/hooks/store/types";
import { useBridgeAuthUser } from "@/features/iot/hooks/useBridgeAuthUser";
import { useLivePinSnapshot, useTrackedPins } from "@/features/iot/hooks/useLivePinSnapshot";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  evaluateCompositeDeviceHealth,
  getCompositeDeviceKindMeta,
  getCompositeDeviceMemberIds,
} from "@/features/iot/utils/compositeDevices";
import { getSegmentIcon, hasIcon } from "@/features/iot/utils/icons";
import { canBridgeUserEditHardwareConfig } from "@/lib/authSessionBridge";
import { SPRING_LAYOUT, TRANSITION_ENTER_STANDARD, TRANSITION_EXIT_STANDARD } from "@/lib/ease";
import CompositeMemberHealthBar from "./CompositeMemberHealthBar";
import CustomBundleCardBody from "./CustomBundleCardBody";
import RgbControllerCardBody from "./RgbControllerCardBody";
import SmartDoorCardBody from "./SmartDoorCardBody";
import ThermostatCardBody from "./ThermostatCardBody";

const CARD_MOTION_TRANSITION = {
  ...TRANSITION_ENTER_STANDARD,
  layout: SPRING_LAYOUT,
} as const;

const INSTANT_TRANSITION = { duration: 0 } as const;
const INSTANT_EXIT = { opacity: 0, transition: INSTANT_TRANSITION } as const;

const CARD_MOTION_INITIAL = { opacity: 0, y: 10, scale: 0.98 } as const;
const CARD_MOTION_ANIMATE = { opacity: 1, y: 0, scale: 1 } as const;

const CARD_MOTION_EXIT = {
  opacity: 0,
  y: -8,
  scale: 0.98,
  transition: TRANSITION_EXIT_STANDARD,
} as const;

interface CompositeDeviceCardProps {
  device: CompositeDevice;
  animationsEnabled?: boolean;
  compact?: boolean;
}

function CompositeDeviceCard({
  device,
  animationsEnabled = true,
  compact = false,
}: CompositeDeviceCardProps) {
  const dashboard = useOptionalDashboardActions();
  const dashboardReduced = useDashboardReducedMotion();
  const shouldAnimate = animationsEnabled && !dashboardReduced;

  const bridgeUser = useBridgeAuthUser();
  const canEditHardware = canBridgeUserEditHardwareConfig(bridgeUser);
  const segments = useIoTStore((state) => state.segments);
  const auxNodes = useIoTStore((state) => state.auxNodes);
  const hasReceivedMqttStatus = useIoTStore((state) => state.hasReceivedMqttStatus);
  const isMqttDeviceOnline = useIoTStore((state) => state.isMqttDeviceOnline);
  const isLocalWebSocketConnected = useIoTStore((state) => state.isLocalWebSocketConnected);
  const openCompositeDeviceEditor = useIoTStore((state) => state.openCompositeDeviceEditor);

  const { ref: dissolveRef, dissolving, dissolve } = useDissolve<HTMLDivElement>();

  const segmentsById = useMemo(() => {
    const map = new Map<string, Segment>();

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (seg) map.set(seg.id, seg);
    }

    return map;
  }, [segments]);

  const trackedPins = useTrackedPins(
    getCompositeDeviceMemberIds(device).map((segmentId) => segmentsById.get(segmentId)?.pin),
  );
  const { pinsAnalogValue } = useLivePinSnapshot(trackedPins, {
    state: false,
    resolution: false,
  });

  const memberHealth = useMemo(
    () =>
      evaluateCompositeDeviceHealth({
        device,
        segmentsById,
        pinsAnalogValue,
        auxNodes,
        hasReceivedMqttStatus,
        isMqttDeviceOnline,
        isLocalWebSocketConnected,
      }),
    [
      auxNodes,
      device,
      hasReceivedMqttStatus,
      isLocalWebSocketConnected,
      isMqttDeviceOnline,
      pinsAnalogValue,
      segmentsById,
    ],
  );

  const meta = getCompositeDeviceKindMeta(device.kind);
  const rawIcon = device.icon?.trim() ?? "";
  const isRegisteredIcon = Boolean(rawIcon) && hasIcon(rawIcon);
  const showEmojiIcon = Boolean(rawIcon) && !isRegisteredIcon && !/^[A-Za-z0-9_-]+$/.test(rawIcon);
  const DeviceIcon = getSegmentIcon(isRegisteredIcon ? rawIcon : meta.defaultIcon);

  const handleEdit = useCallback(() => {
    openCompositeDeviceEditor({ deviceId: device.id });
  }, [device.id, openCompositeDeviceEditor]);

  const handleDelete = useCallback(async () => {
    await dissolve(DEFAULT_DUST_OPTIONS);
    dashboard?.handleRemoveCompositeDevice(device.id);
  }, [dashboard, device.id, dissolve]);

  return (
    <m.div
      ref={dissolveRef}
      layout={shouldAnimate ? "position" : false}
      transition={shouldAnimate ? CARD_MOTION_TRANSITION : INSTANT_TRANSITION}
      initial={shouldAnimate ? CARD_MOTION_INITIAL : false}
      animate={CARD_MOTION_ANIMATE}
      exit={shouldAnimate ? CARD_MOTION_EXIT : INSTANT_EXIT}
      style={{
        opacity: dissolving ? 0 : 1,
        pointerEvents: dissolving ? "none" : undefined,
      }}
      className="@container/segment relative h-full min-w-0"
    >
      <Card
        data-composite-device-id={device.id}
        data-composite-device-kind={device.kind}
        className="@container/composite group relative flex h-full flex-col justify-between !overflow-visible !gap-0 !rounded-xl !border !border-accent3/35 !bg-card-bg !p-0 !ring-0 transition-[border-color,background-color] duration-150 ease-[var(--ease-out)] hover:!border-accent3/70 dark:shadow-[inset_0_1px_0_var(--edge-highlight)]"
      >
        {/* Header Row: Device Icon + Custom Title + Edit/Delete Controls */}
        <div className="flex items-center justify-between gap-2 px-3 pb-2 pt-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-accent3/30 bg-accent3/12 text-accent3"
            >
              {showEmojiIcon ? (
                <span className="text-base leading-none">{device.icon}</span>
              ) : (
                React.createElement(DeviceIcon, { className: "size-4", strokeWidth: 1.75 })
              )}
            </span>

            <div className="min-w-0 text-start">
              <h3 className="heading-item truncate font-sans">{device.title}</h3>
              <span className="block truncate text-micro font-medium text-text-muted">
                {meta.shortLabel}
              </span>
            </div>
          </div>

          {canEditHardware && (
            <div className="flex shrink-0 items-center gap-1">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      onClick={handleEdit}
                      aria-label={`ویرایش تجهیز ${device.title}`}
                      className="flex size-8 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-secondary text-text-secondary transition-colors hover:border-accent3/60 hover:text-text-primary [-webkit-tap-highlight-color:transparent] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                    >
                      <Pencil className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  }
                />
                <TooltipContent dir="rtl" className="z-150">
                  ویرایش تجهیز ترکیبی
                </TooltipContent>
              </Tooltip>

              <DeleteButton
                size="xs"
                left
                resetAfter={0}
                onConfirm={handleDelete}
                label={`حذف تجهیز ${device.title}`}
              />
            </div>
          )}
        </div>

        {/* Per-Member Health Indicator (always alerts on fault, expandable when raw members hidden) */}
        <CompositeMemberHealthBar
          health={memberHealth}
          hideMemberSegments={device.hideMemberSegments}
          canEditHardware={canEditHardware}
          onEditDevice={handleEdit}
          compact={compact}
        />

        {/* Specialized Interactive Body */}
        {device.kind === "thermostat" && (
          <ThermostatCardBody
            device={device}
            segmentsById={segmentsById}
            animationsEnabled={animationsEnabled}
            compact={compact}
          />
        )}

        {device.kind === "smart_door" && (
          <SmartDoorCardBody device={device} segmentsById={segmentsById} />
        )}

        {device.kind === "rgb_controller" && (
          <RgbControllerCardBody device={device} segmentsById={segmentsById} />
        )}

        {device.kind === "custom_bundle" && (
          <CustomBundleCardBody
            device={device}
            segmentsById={segmentsById}
            animationsEnabled={animationsEnabled}
          />
        )}
      </Card>
    </m.div>
  );
}

export default React.memo(CompositeDeviceCard);
