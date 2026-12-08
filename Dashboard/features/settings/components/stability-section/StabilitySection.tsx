"use client";

import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { Activity } from "@/components/ui/hugeicons-groups/media";
import { ChevronLeft } from "@/components/ui/hugeicons-groups/shell";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import { ACCORDION_CLIP } from "@/lib/presets";
import AnimationsToggle from "./AnimationsToggle";
import Accent4CycleToggle from "./Accent4CycleToggle";
import BackupRestoreSection from "./BackupRestoreSection";
import CloudflareIntegration from "./CloudflareIntegration";
import HapticsToggle from "./HapticsToggle";
import LowDataToggle from "./LowDataToggle";
import OptimizationToolsCard from "./OptimizationToolsCard";
import PermissionsStatusCard from "./PermissionsStatusCard";
import AndroidDeviceInfoCard from "./AndroidDeviceInfoCard";
import PwaInstallCard from "./PwaInstallCard";
import type { StabilitySectionProps } from "./types";
import WakeLockToggle from "./WakeLockToggle";

function StabilitySectionContent({
  animationsEnabled,
  setAnimationsEnabled,
  isDark = true,
}: Pick<StabilitySectionProps, "animationsEnabled" | "setAnimationsEnabled" | "isDark">) {
  const lowDataMode = useIoTStore((s) => s.lowDataMode);
  const setLowDataMode = useIoTStore((s) => s.setLowDataMode);

  return (
    <div className="space-y-4 text-right">
      <AnimationsToggle
        animationsEnabled={animationsEnabled}
        setAnimationsEnabled={setAnimationsEnabled}
      />
      <Accent4CycleToggle animationsEnabled={animationsEnabled} />
      <LowDataToggle
        lowDataMode={lowDataMode}
        setLowDataMode={setLowDataMode}
        animationsEnabled={animationsEnabled}
        isDark={isDark}
      />
      <HapticsToggle animationsEnabled={animationsEnabled} />
      <WakeLockToggle animationsEnabled={animationsEnabled} />
      <OptimizationToolsCard animationsEnabled={animationsEnabled} isDark={isDark} />
      <PermissionsStatusCard />
      <AndroidDeviceInfoCard />
      <PwaInstallCard />
      <BackupRestoreSection />
      <CloudflareIntegration isDark={isDark} />
    </div>
  );
}

export function InlineStabilitySection(
  props: Pick<StabilitySectionProps, "animationsEnabled" | "setAnimationsEnabled" | "isDark">,
) {
  return (
    <div className="min-w-0 space-y-4 text-right">
      <StabilitySectionContent {...props} />
    </div>
  );
}

export default function StabilitySection({
  animationsEnabled,
  setAnimationsEnabled,
  expandedSection,
  toggleSection,
  hideHeader = false,
  isDark = true,
}: StabilitySectionProps) {
  if (hideHeader) {
    return (
      <InlineStabilitySection
        animationsEnabled={animationsEnabled}
        setAnimationsEnabled={setAnimationsEnabled}
        isDark={isDark}
      />
    );
  }

  const isExpanded = expandedSection === "animations";

  return (
    <div
      className="border border-accent3-medium overflow-hidden transition-colors duration-300"
      style={{ clipPath: ACCORDION_CLIP }}
    >
      <button
        type="button"
        aria-expanded={isExpanded}
        onClick={() => toggleSection?.("animations")}
        className="w-full py-3 px-4 bg-card-bg-solid flex items-center justify-between text-right cursor-pointer"
      >
        <ChevronLeft
          aria-hidden="true"
          className="size-4 text-accent3 transition-transform duration-200 ease-[var(--ease-out)]"
          style={{ transform: isExpanded ? "rotate(-90deg)" : "rotate(0deg)" }}
        />
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-text-primary">کنترل پایداری و بهینه‌سازی</span>
          <Activity
            aria-hidden="true"
            className="size-4 text-accent4"
            style={{ color: "var(--accent4)" }}
          />
        </div>
      </button>
      <AutoHeight deps={[isExpanded]}>
        {isExpanded && (
          <Effect
            key="stability-accordion-content"
            fade
            slide={{ direction: "down", offset: 6 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="bg-card-bg-solid border-t border-accent3-medium/30"
          >
            <div className="p-4 space-y-4">
              <StabilitySectionContent
                animationsEnabled={animationsEnabled}
                setAnimationsEnabled={setAnimationsEnabled}
                isDark={isDark}
              />
            </div>
          </Effect>
        )}
      </AutoHeight>
    </div>
  );
}
