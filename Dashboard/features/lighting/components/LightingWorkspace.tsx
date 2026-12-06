"use client";

import { useEffect, useMemo } from "react";
import { Lightbulb, Sparkles, Square } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { Button } from "@/components/ui/button";
import { LIGHTING_TABS, type LightingTabId } from "@/features/dashboard/navigation";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { isAnalogOutputSegment } from "@/features/iot/utils/analogOutput";
import { isLightingOutputSegment } from "@/features/iot/utils/outputDevice";
import {
  stopFlasher,
  syncSelectedLightingSegments,
  updateFlasherConfig,
  useLightingEngineSnapshot,
} from "../lightingEngine";
import FlasherStudioPanel from "./FlasherStudioPanel";
import LightingDevicesPanel from "./LightingDevicesPanel";

export default function LightingWorkspace() {
  const segments = useIoTStore((s) => s.segments);
  const pinsState = useIoTStore((s) => s.pinsState);
  const activeLightingTab = useIoTStore((s) => s.activeLightingTab);
  const setActiveLightingTab = useIoTStore((s) => s.setActiveLightingTab);
  const setActiveWorkspaceView = useIoTStore((s) => s.setActiveWorkspaceView);

  const snapshot = useLightingEngineSnapshot();

  const lightingSegments = useMemo(
    () => segments.filter((segment) => isLightingOutputSegment(segment)),
    [segments],
  );

  // Redirect cleanly back to Home if the user deletes or reclassifies their last lighting device.
  useEffect(() => {
    if (lightingSegments.length === 0) {
      stopFlasher("keep");
      setActiveWorkspaceView("home");
    }
  }, [lightingSegments.length, setActiveWorkspaceView]);

  // Keep flasher target selection valid and pre-select all lights on initial visit.
  useEffect(() => {
    if (lightingSegments.length === 0) return;

    const validFiltered = syncSelectedLightingSegments(lightingSegments);

    if (
      snapshot.config.selectedSegmentIds.length === 0 &&
      !snapshot.isRunning &&
      lightingSegments.length > 0
    ) {
      updateFlasherConfig({ selectedSegmentIds: lightingSegments.map((s) => s.id) });
    } else if (validFiltered.length !== snapshot.config.selectedSegmentIds.length) {
      updateFlasherConfig({ selectedSegmentIds: validFiltered });
    }
  }, [lightingSegments, snapshot.config.selectedSegmentIds.length, snapshot.isRunning]);

  if (lightingSegments.length === 0) {
    return null;
  }

  const activeCount = lightingSegments.filter((seg) => Boolean(pinsState[seg.pin])).length;
  const analogCount = lightingSegments.filter(isAnalogOutputSegment).length;
  const digitalCount = lightingSegments.length - analogCount;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Sub-navigation + Quick Stats Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={activeLightingTab}
          onValueChange={(nextId) => {
            const matched = LIGHTING_TABS.find((t) => t.id === nextId);

            if (matched) setActiveLightingTab(matched.id as LightingTabId);
          }}
          variant="pill"
          icons="selected"
          sound
        >
          <TabsList aria-label="زیربخش‌های مدیریت تجهیزات روشنایی" className="shadow-xs">
            {LIGHTING_TABS.map((tab) => {
              const TabIcon = tab.icon;

              return (
                <TabsTrigger
                  key={tab.id}
                  value={tab.id}
                  icon={
                    <TabIcon aria-hidden="true" strokeWidth={1.75} className="size-3.5 shrink-0" />
                  }
                  className="min-h-9 px-3 py-1.5 text-xs font-semibold sm:px-3.5"
                >
                  {tab.compactTitle}
                </TabsTrigger>
              );
            })}
          </TabsList>
        </Tabs>

        <div className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-border-color bg-card-bg px-2.5 py-1.5">
            <Lightbulb className="size-3.5 text-accent3" aria-hidden="true" />
            <span>
              {activeCount} از {lightingSegments.length} روشن
            </span>
          </span>
          <span className="rounded-lg border border-border-color bg-card-bg px-2.5 py-1.5">
            {digitalCount} دیجیتال · {analogCount} دیمر PWM
          </span>
          {snapshot.isRunning && (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => stopFlasher()}
              className="min-h-8 gap-1.5 text-xs font-semibold"
            >
              <Sparkles className="size-3.5 animate-pulse" aria-hidden="true" />
              <Square className="size-3 fill-current" aria-hidden="true" />
              <span>توقف رقص نور</span>
            </Button>
          )}
        </div>
      </div>

      {activeLightingTab === "devices" ? (
        <LightingDevicesPanel lightingSegments={lightingSegments} snapshot={snapshot} />
      ) : (
        <FlasherStudioPanel lightingSegments={lightingSegments} snapshot={snapshot} />
      )}
    </div>
  );
}

