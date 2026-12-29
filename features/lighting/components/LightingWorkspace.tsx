"use client";

import { Lightbulb, Sparkles, Square } from "@/components/ui/dashboard-direct-icons";
import { useEffect, useMemo } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Button } from "@/components/ui/button";
import { LIGHTING_TABS } from "@/features/dashboard";
import type { Segment } from "@/features/iot";
import { isAnalogOutputSegment, isLightingOutputSegment, useIoTStore } from "@/features/iot";
import {
  setLightingPreviewActive,
  stopFlasher,
  syncSelectedLightingSegments,
  updateFlasherConfig,
  useLightingEngineIsRunning,
  useLightingEngineSnapshot,
} from "../lightingEngine";
import FlasherStudioPanel from "./FlasherStudioPanel";
import LightingDevicesPanel from "./LightingDevicesPanel";

function FlasherStudioContainer({ lightingSegments }: { lightingSegments: Segment[] }) {
  const snapshot = useLightingEngineSnapshot();

  return <FlasherStudioPanel lightingSegments={lightingSegments} snapshot={snapshot} />;
}

export default function LightingWorkspace() {
  const segments = useIoTStore((s) => s.segments);
  const activeWorkspaceView = useIoTStore((s) => s.activeWorkspaceView);
  const activeLightingTab = useIoTStore((s) => s.activeLightingTab);
  const setActiveLightingTab = useIoTStore((s) => s.setActiveLightingTab);
  const setActiveWorkspaceView = useIoTStore((s) => s.setActiveWorkspaceView);

  const isRunning = useLightingEngineIsRunning();
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const dashboardReduced = useDashboardReducedMotion();
  const reduceMotion = dashboardReduced;

  const lightingSegments = useMemo(
    () => segments.filter((segment) => isLightingOutputSegment(segment)),
    [segments],
  );
  // Primitive selector: re-render only when the number of active lighting pins changes.
  const activeCount = useIoTStore((s) => {
    let count = 0;

    for (let i = 0; i < lightingSegments.length; i++) {
      const seg = lightingSegments[i];
      if (seg && s.pinsState[seg.pin]) count += 1;
    }

    return count;
  });

  // Only emit live per-tick preview frames while the user is actively viewing the Flasher Studio tab.
  useEffect(() => {
    const isPreviewVisible = activeWorkspaceView === "lighting" && activeLightingTab === "flasher";
    setLightingPreviewActive(isPreviewVisible);

    return () => {
      setLightingPreviewActive(false);
    };
  }, [activeLightingTab, activeWorkspaceView]);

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

    if (validFiltered.length === 0 && !isRunning && lightingSegments.length > 0) {
      updateFlasherConfig({ selectedSegmentIds: lightingSegments.map((s) => s.id) });
    }
  }, [isRunning, lightingSegments]);

  if (lightingSegments.length === 0) {
    return null;
  }

  const analogCount = lightingSegments.filter(isAnalogOutputSegment).length;
  const digitalCount = lightingSegments.length - analogCount;

  return (
    <div className="@container/lighting-workspace min-w-0 space-y-fluid-md @3xl/lighting-workspace:space-y-fluid-lg">
      {/* Sub-navigation + Quick Stats Bar */}
      <div className="flex min-w-0 flex-col gap-fluid-sm @2xl/lighting-workspace:flex-row @2xl/lighting-workspace:flex-wrap @2xl/lighting-workspace:items-center @2xl/lighting-workspace:justify-between">
        <Tabs
          value={activeLightingTab}
          onValueChange={(nextId) => {
            const matched = LIGHTING_TABS.find((t) => t.id === nextId);

            if (matched) setActiveLightingTab(matched.id);
          }}
          variant="pill"
          icons="selected"
          sound
          className="min-w-0 max-w-full"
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
                  className="min-h-11 min-w-11 shrink-0 px-3 py-1.5 text-xs font-semibold @sm/lighting-workspace:px-3.5"
                >
                  {tab.compactTitle}
                </TabsTrigger>
              );
            })}
          </TabsList>
        </Tabs>

        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-text-secondary @2xl/lighting-workspace:justify-end">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-border-color bg-card-bg px-2.5 py-1.5 tabular-nums">
            <Lightbulb className="size-3.5 text-accent3" aria-hidden="true" />
            <span>
              {activeCount} از {lightingSegments.length} روشن
            </span>
          </span>
          <span className="rounded-lg border border-border-color bg-card-bg px-2.5 py-1.5 tabular-nums">
            {digitalCount} دیجیتال · {analogCount} دیمر PWM
          </span>
          {isRunning && (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => stopFlasher()}
              className="min-h-11 min-w-11 gap-1.5 text-xs font-semibold"
            >
              <Sparkles
                className={`size-3.5 ${animationsEnabled && !reduceMotion ? "animate-pulse" : ""}`}
                aria-hidden="true"
              />
              <Square className="size-3 fill-current" aria-hidden="true" />
              <span>توقف رقص نور</span>
            </Button>
          )}
        </div>
      </div>

      {activeLightingTab === "devices" ? (
        <LightingDevicesPanel lightingSegments={lightingSegments} isFlasherRunning={isRunning} />
      ) : (
        <FlasherStudioContainer lightingSegments={lightingSegments} />
      )}
    </div>
  );
}
