"use client";

import { AnimatePresence } from "motion/react";
import React, {
  Activity,
  type ComponentProps,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { HoldConfirmButton } from "@/components/microinteractions/hold-confirm";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { TextReveal } from "@/components/motion/text-reveal";
import { Alert } from "@/components/reui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { Container } from "@/components/ui/grid";
import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
import { Cpu } from "@/components/ui/hugeicons-groups/controls";
import { createRetryableLazy } from "@/components/ui/retryable-lazy";
import { Select } from "@/components/ui/select";
import { useDashboard, useDashboardActions } from "@/features/dashboard/context/DashboardContext";
import {
  AUTOMATIONS_TABS,
  type AutomationsTabId,
  getVisibleSettingsTabs,
  LIGHTING_TABS,
  MODULES_TABS,
  type ModulesTabId,
  resolveSettingsTabId,
  SETTINGS_TABS,
  type SettingsTabId,
  WORKSPACE_VIEW_META,
} from "@/features/dashboard/navigation";
import {
  ExecutionBoundaryNotice,
  isReadOnlyInputSegment,
  persistStoreConfigToCloudflare,
  publishDeleteAuxNodeCommand,
  publishDeleteSegmentCommand,
  REFRESH_CLOUDFLARE_CONFIG_EVENT,
  useBridgeAuthUser,
  useIoTStore,
} from "@/features/iot";
import type { WorkflowStudioCatalog } from "@/features/iot/public/WorkflowStudio";
import { canBridgeUserEditHardwareConfig, canBridgeUserUseVoice } from "@/lib/authSessionBridge";
import { useIsAndroidNative } from "@/lib/capacitor/usePlatformRuntime";
import { EASE_OUT } from "@/lib/ease";
import { FEATURE_FLAGS } from "@/lib/featureFlags";
import {
  FormPanelSkeleton,
  ListPanelSkeleton,
  WorkflowStudioSkeleton,
} from "./WorkspaceSectionSkeletons";

const PLACEHOLDER_BANNER_SLIDE = { direction: "down", offset: 6 } as const;
const SUBSECTION_PANEL_SLIDE = { direction: "up", offset: 10 } as const;
const SUBSECTION_PANEL_TRANSITION = { duration: 0.18, ease: EASE_OUT } as const;

const MODULES_TAB_MAP = new Map(MODULES_TABS.map((tab) => [tab.id, tab]));
const LIGHTING_TAB_MAP = new Map(LIGHTING_TABS.map((tab) => [tab.id, tab]));
const AUTOMATIONS_TAB_MAP = new Map(AUTOMATIONS_TABS.map((tab) => [tab.id, tab]));
const SETTINGS_TAB_MAP = new Map(SETTINGS_TABS.map((tab) => [tab.id, tab]));

const AutomationForm = createRetryableLazy(() => import("@/features/iot/public/AutomationForm"), {
  loading: <FormPanelSkeleton />,
});

const AutomationList = createRetryableLazy(() => import("@/features/iot/public/AutomationList"), {
  loading: <ListPanelSkeleton />,
});

type AutomationProviderProps = ComponentProps<
  typeof import("@/features/iot/public/AutomationContext").AutomationProvider
>;

const AutomationProvider = createRetryableLazy<AutomationProviderProps>(() =>
  import("@/features/iot/public/AutomationContext").then((mod) => ({
    default: mod.AutomationProvider,
  })),
);

const WorkflowStudio = createRetryableLazy(() => import("@/features/iot/public/WorkflowStudio"), {
  loading: <WorkflowStudioSkeleton />,
});

const AddSegmentForm = createRetryableLazy(() => import("@/features/iot/public/AddSegmentForm"), {
  loading: <FormPanelSkeleton />,
});

const SegmentList = createRetryableLazy(() => import("@/features/iot/public/SegmentList"), {
  loading: <ListPanelSkeleton />,
});

const CompositeDevicesWorkspace = createRetryableLazy(
  () => import("@/features/iot/public/CompositeDevicesWorkspace"),
  {
    loading: <ListPanelSkeleton />,
  },
);

const HwModulesWorkspace = createRetryableLazy(
  () => import("@/features/iot/public/HwModulesWorkspace"),
  {
    loading: <ListPanelSkeleton />,
  },
);

const SegmentPersonalizationSection = createRetryableLazy(
  () => import("@/features/iot/public/SegmentPersonalizationWorkspace"),
  {
    loading: <ListPanelSkeleton />,
  },
);

const AudioSection = createRetryableLazy(() => import("@/features/settings/public/AudioSection"), {
  loading: <FormPanelSkeleton />,
});

const ColorsSection = createRetryableLazy(
  () => import("@/features/settings/public/ColorsSection"),
  {
    loading: <FormPanelSkeleton />,
  },
);

const BoardWorkflowEditor = createRetryableLazy(
  () => import("@/features/settings/public/BoardWorkflowEditor"),
  {
    loading: <FormPanelSkeleton />,
  },
);

const LayoutSection = createRetryableLazy(
  () => import("@/features/settings/public/LayoutSection"),
  {
    loading: <FormPanelSkeleton />,
  },
);

const MacrosSection = createRetryableLazy(
  () => import("@/features/settings/public/MacrosSection"),
  {
    loading: <FormPanelSkeleton />,
  },
);

const MqttSection = createRetryableLazy(() => import("@/features/settings/public/MqttSection"), {
  loading: <FormPanelSkeleton />,
});

const StabilitySection = createRetryableLazy(
  () => import("@/features/settings/public/StabilitySection"),
  { loading: <FormPanelSkeleton /> },
);

const VoiceCommandsSection = createRetryableLazy(
  () => import("@/features/settings/public/VoiceCommandsSection"),
  {
    loading: <FormPanelSkeleton />,
  },
);

const WifiSection = createRetryableLazy(() => import("@/features/settings/public/WifiSection"), {
  loading: <FormPanelSkeleton />,
});

const OtaSection = createRetryableLazy(() => import("@/features/settings/public/OtaSection"), {
  loading: <FormPanelSkeleton />,
});

const AndroidPlatformSection = createRetryableLazy(
  () => import("@/features/settings/public/AndroidPlatformSection"),
  {
    loading: <FormPanelSkeleton />,
  },
);

const LightingWorkspace = createRetryableLazy(
  () => import("@/features/lighting/public/LightingWorkspace"),
  {
    loading: <FormPanelSkeleton />,
  },
);

type WorkspaceSectionView = "modules" | "lighting" | "automations" | "settings";

function useActiveSubsectionMeta(view: WorkspaceSectionView, isAndroidNative: boolean) {
  const activeModulesTab = useIoTStore((state) => state.activeModulesTab);
  const activeLightingTab = useIoTStore((state) => state.activeLightingTab);
  const activeAutomationsTab = useIoTStore((state) => state.activeAutomationsTab);
  const rawActiveSettingsTab = useIoTStore((state) => state.activeSettingsTab);

  if (view === "modules") {
    const found = MODULES_TAB_MAP.get(activeModulesTab) ?? MODULES_TABS[0];

    return { title: found.title };
  }

  if (view === "lighting") {
    const found = LIGHTING_TAB_MAP.get(activeLightingTab) ?? LIGHTING_TABS[0];

    return { title: found.title };
  }

  if (view === "automations") {
    const found = AUTOMATIONS_TAB_MAP.get(activeAutomationsTab) ?? AUTOMATIONS_TABS[0];

    return { title: found.title };
  }

  const resolvedSettingsTab = resolveSettingsTabId(rawActiveSettingsTab, isAndroidNative);
  const found = SETTINGS_TAB_MAP.get(resolvedSettingsTab) ?? SETTINGS_TABS[0];

  return { title: found.title };
}

export default function WorkspaceSection({ view }: { view: WorkspaceSectionView }) {
  const isAndroidNative = useIsAndroidNative();
  const meta = WORKSPACE_VIEW_META[view];
  const Icon = meta.sectionIcon;
  const activeSubsection = useActiveSubsectionMeta(view, isAndroidNative);
  const activeAutomationsTab = useIoTStore((state) => state.activeAutomationsTab);
  const { visitedTabs } = useVisitedTabs(activeAutomationsTab);
  const showCanvas = view === "automations" && activeAutomationsTab === "workflows";

  const keepStandardWorkspace =
    !showCanvas || visitedTabs.has("create") || visitedTabs.has("manage");

  return (
    <>
      {view === "automations" && (showCanvas || visitedTabs.has("workflows")) && (
        <Activity mode={showCanvas ? "visible" : "hidden"}>
          <AutomationCanvasSection />
        </Activity>
      )}
      {keepStandardWorkspace && (
        <Activity mode={showCanvas ? "hidden" : "visible"}>
          <Container
            size="lg"
            className="@container/workspace max-w-5xl space-y-fluid-sm text-start"
            dir="rtl"
          >
            <header className="border-b border-border-color pb-fluid-sm">
              <div className="flex min-w-0 items-center gap-fluid-sm">
                <div className="hidden size-12 shrink-0 items-center justify-center rounded-xl border border-border-color bg-card-bg text-accent3 dark:shadow-[inset_0_1px_0_0_oklch(1_0_0/0.08)] md:flex">
                  <Icon className="size-6" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <TextReveal
                    key={`${view}-${activeSubsection.title}`}
                    as="h1"
                    text={activeSubsection.title}
                    stagger={0.04}
                    blur={0}
                    yOffset="20%"
                    className="heading-page min-w-0"
                  />
                </div>
              </div>
            </header>

            {view === "modules" && <ModulesWorkspace />}
            {view === "lighting" && <LightingWorkspace />}
            {view === "automations" && <AutomationsWorkspace />}
            {view === "settings" && <SettingsWorkspace />}
          </Container>
        </Activity>
      )}
    </>
  );
}

interface SubsectionTabsProps<T extends string> {
  items: ReadonlyArray<{ id: T; compactTitle: string; icon: HugeIconComponent }>;
  activeId: T;
  onSelect: (id: T) => void;
  ariaLabel: string;
  stretch?: boolean;
}

function SubsectionTabs<T extends string>({
  items,
  activeId,
  onSelect,
  ariaLabel,
  stretch = false,
}: SubsectionTabsProps<T>) {
  const handleValueChange = useCallback(
    (nextId: string) => {
      for (let i = 0; i < items.length; i += 1) {
        if (items[i].id === nextId) {
          onSelect(items[i].id);

          return;
        }
      }
    },
    [items, onSelect],
  );

  return (
    <Tabs
      value={activeId}
      onValueChange={handleValueChange}
      variant="pill"
      icons="selected"
      sound
      className={stretch ? "min-w-0 max-w-full flex-1" : "min-w-0 max-w-full"}
    >
      <TabsList
        aria-label={ariaLabel}
        className={
          stretch
            ? "w-max min-w-full shadow-none [&>div]:min-w-fit [&>div]:flex-auto [&>div]:shrink-0 [&>div>button]:w-full"
            : "shadow-xs"
        }
      >
        {items.map((tab) => {
          const TabIcon = tab.icon;

          return (
            <TabsTrigger
              key={tab.id}
              value={tab.id}
              icon={<TabIcon aria-hidden="true" strokeWidth={1.75} className="size-3.5 shrink-0" />}
              className={
                stretch
                  ? "min-h-11 shrink-0 px-3 py-1.5 text-xs font-semibold sm:min-h-9 sm:px-3.5"
                  : "min-h-11 sm:min-h-9 px-3 py-1.5 text-xs font-semibold sm:px-3.5 sm:text-xs"
              }
            >
              {tab.compactTitle}
            </TabsTrigger>
          );
        })}
      </TabsList>
    </Tabs>
  );
}

function useVisitedTabs<T extends string>(activeTab: T) {
  const [visitedTabs, setVisitedTabs] = useState<ReadonlySet<T>>(() => new Set([activeTab]));

  useEffect(() => {
    setVisitedTabs((visited) =>
      visited.has(activeTab) ? visited : new Set(visited).add(activeTab),
    );
  }, [activeTab]);

  const markVisited = useCallback((tab: T) => {
    setVisitedTabs((visited) => (visited.has(tab) ? visited : new Set(visited).add(tab)));
  }, []);

  return { visitedTabs, markVisited };
}

const ModulesWorkspace = React.memo(function ModulesWorkspace() {
  const { handleAddSegment, handleRemoveSegment, targetPlaceholderId, clearTargetPlaceholder } =
    useDashboard();

  const [isResettingDevelopmentData, setIsResettingDevelopmentData] = useState(false);
  const segments = useIoTStore((state) => state.segments);
  const animationsEnabled = useIoTStore((state) => state.animationsEnabled);
  const setActiveWorkspaceView = useIoTStore((state) => state.setActiveWorkspaceView);
  const openAuxNodeModal = useIoTStore((state) => state.openAuxNodeModal);
  const activeModulesTab = useIoTStore((state) => state.activeModulesTab);
  const setActiveModulesTab = useIoTStore((state) => state.setActiveModulesTab);

  const { visitedTabs: visitedModulesTabs, markVisited: markModuleTabVisited } =
    useVisitedTabs<ModulesTabId>(activeModulesTab);

  const handleModulesTabSelect = useCallback(
    (tab: ModulesTabId) => {
      markModuleTabVisited(tab);
      setActiveModulesTab(tab);
    },
    [markModuleTabVisited, setActiveModulesTab],
  );

  const handleCloseAddForm = useCallback(() => {
    if (targetPlaceholderId) {
      setActiveWorkspaceView("home");
    }
  }, [setActiveWorkspaceView, targetPlaceholderId]);

  const handleRequestAddSegment = useCallback(() => {
    setActiveModulesTab("add");
  }, [setActiveModulesTab]);

  const handleCancelPlaceholder = useCallback(() => {
    clearTargetPlaceholder();
    setActiveWorkspaceView("home");
  }, [clearTargetPlaceholder, setActiveWorkspaceView]);

  const bridgeUser = useBridgeAuthUser();
  const canEditHardware = canBridgeUserEditHardwareConfig(bridgeUser);

  const visibleModulesTabs = useMemo(
    () =>
      canEditHardware
        ? MODULES_TABS
        : MODULES_TABS.filter((tab) => tab.id === "list" || tab.id === "customize"),
    [canEditHardware],
  );

  const effectiveModulesTab: ModulesTabId = visibleModulesTabs.some(
    (tab) => tab.id === activeModulesTab,
  )
    ? activeModulesTab
    : (visibleModulesTabs[0]?.id ?? "customize");

  const shouldRenderAddForm =
    canEditHardware && (effectiveModulesTab === "add" || visitedModulesTabs.has("add"));

  const shouldRenderHwModules =
    canEditHardware &&
    (effectiveModulesTab === "hw-modules" || visitedModulesTabs.has("hw-modules"));

  const shouldRenderCompositeDevices =
    canEditHardware && (effectiveModulesTab === "devices" || visitedModulesTabs.has("devices"));

  const shouldRenderSegmentList = effectiveModulesTab === "list" || visitedModulesTabs.has("list");

  const shouldRenderPersonalization =
    effectiveModulesTab === "customize" || visitedModulesTabs.has("customize");

  const handleDevelopmentReset = useCallback(async () => {
    if (!FEATURE_FLAGS.developerReset || isResettingDevelopmentData) return;

    setIsResettingDevelopmentData(true);

    try {
      // Persist the empty development configuration first. If the server rejects
      // the write, keep the current dashboard and device state intact.
      const { result } = await persistStoreConfigToCloudflare({
        overrides: {
          segments: [],
          compositeDevices: [],
          auxNodes: [],
          hwModules: [],
          automations: [],
          macros: [],
          voiceCommands: [],
        },
        successToast: "پیکربندی توسعه با موفقیت پاک‌سازی شد.",
        errorToast: "پاک‌سازی ناموفق بود؛ اطلاعات محلی حفظ شدند.",
      });

      if (!result.success) return;

      const current = useIoTStore.getState();
      const auxNodeIds = new Set(current.auxNodes.map((node) => node.nodeId));

      // Delete physical/orphaned segments individually. Auxiliary-node deletion
      // cascades to its virtual segments and avoids duplicate wire commands.
      for (const segment of current.segments) {
        if (segment.type === "placeholder") continue;

        if (segment.isVirtual && segment.nodeId !== undefined && auxNodeIds.has(segment.nodeId)) {
          continue;
        }

        publishDeleteSegmentCommand(segment.id, segment.pin);
      }

      for (const node of current.auxNodes) {
        publishDeleteAuxNodeCommand(node.nodeId, true, node.mac);
      }

      current.setSegments([]);
      current.setCompositeDevices([]);
      current.setAuxNodes([]);
      current.setHwModules([]);
      current.setAutomations([]);
      current.setMacros([]);
      current.setVoiceCommands([]);
      current.setGroupsOrder([]);
      current.setSegmentOrderByGroup({});
      current.setGroupConfigs({});
      current.setPinsState({});
      current.setPinsAnalogValue({});
      current.setPinsLastNonZeroValue({});
      current.setPinsPwmResolution({});
      current.setAutoOffRemaining({});
      current.setSelectedGroupFilter(null);
      current.showToast(
        "اطلاعات توسعه پاک شد؛ تنظیمات Wi-Fi و MQTT و ظاهر داشبورد حفظ شدند.",
        "success",
      );
    } catch (error) {
      console.error("[DeveloperReset] Failed to reset development configuration:", error);
      useIoTStore.getState().showToast("خطا در پاک‌سازی اطلاعات توسعه.", "error");
    } finally {
      setIsResettingDevelopmentData(false);
    }
  }, [isResettingDevelopmentData]);

  const targetPlaceholder = targetPlaceholderId
    ? segments.find((seg) => seg.id === targetPlaceholderId)
    : undefined;

  return (
    <div className="min-w-0">
      <div className="mb-fluid-md flex min-w-0 flex-col gap-fluid-xs sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <SubsectionTabs
            items={visibleModulesTabs}
            activeId={effectiveModulesTab}
            onSelect={handleModulesTabSelect}
            ariaLabel="زیربخش‌های قطعات"
            stretch
          />
        </div>
        {canEditHardware && (
          <button
            type="button"
            onClick={() => openAuxNodeModal()}
            aria-label="افزودن برد کمکی"
            className={
              "inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-xl border border-border-color bg-card-bg px-3 text-xs font-semibold text-text-secondary hover:border-accent3/60 hover:bg-card-hover-bg hover:text-text-primary [-webkit-tap-highlight-color:transparent] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 " +
              (animationsEnabled
                ? "transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)]"
                : "transition-none") +
              " motion-reduce:transition-none self-start sm:self-auto sm:w-auto sm:text-sm"
            }
          >
            <Cpu className="size-4 shrink-0 text-accent3" strokeWidth={1.75} aria-hidden="true" />
            <span className="hidden sm:inline">افزودن برد کمکی</span>
          </button>
        )}
      </div>

      {canEditHardware && FEATURE_FLAGS.developerReset && (
        <div className="mb-fluid-md flex flex-wrap items-center justify-between gap-fluid-sm rounded-xl border border-warning/35 bg-warning-soft p-fluid-sm">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-text-primary">ابزار توسعه</p>
            <p className="mt-1 text-xs leading-5 text-text-secondary">
              پاک‌سازی قطعات، گروه‌ها، بردهای کمکی و اتوماسیون‌های آزمایشی؛ تنظیمات Wi-Fi و MQTT حفظ
              می‌شوند.
            </p>
          </div>
          <HoldConfirmButton
            tone="destructive"
            disabled={isResettingDevelopmentData}
            label={isResettingDevelopmentData ? "در حال پاک‌سازی…" : "پاک‌سازی داده‌های توسعه"}
            holdingLabel="نگه دار برای پاک‌سازی…"
            confirmedLabel="در حال پاک‌سازی…"
            onConfirm={() => void handleDevelopmentReset()}
            buttonClassName="min-w-44 px-4 text-xs"
            dialog={{
              label: "تأیید پاک‌سازی داده‌های توسعه",
              question:
                "تمام قطعات، گروه‌ها، بردهای کمکی، شرط‌ها، اتوماسیون‌ها، دکمه‌های سفارشی و فرمان‌های صوتی حذف می‌شوند. تنظیمات Wi-Fi و MQTT حفظ خواهند شد. ادامه می‌دهی؟",
              cancel: "انصراف",
              confirm: "پاک‌سازی کامل",
            }}
          />
        </div>
      )}

      {canEditHardware && (
        <AutoHeight deps={[Boolean(targetPlaceholder)]}>
          <AnimatePresence initial={false}>
            {targetPlaceholder && (
              <Effect
                key="target-placeholder-banner"
                fade
                slide={PLACEHOLDER_BANNER_SLIDE}
                className="pb-fluid-md"
              >
                <Alert
                  variant="info"
                  className="!flex !flex-wrap !items-center !justify-between !gap-3 !border-accent3-medium !bg-accent3-transparent text-sm text-text-primary"
                >
                  <span>
                    {targetPlaceholder.isVirtual && targetPlaceholder.nodeId
                      ? "در حال تخصیص قطعه جدید به برد کمکی در گروه "
                      : "در حال تخصیص قطعه به جایگاه خالی در گروه "}
                    <strong className="font-bold">«{targetPlaceholder.group || "Test"}»</strong>
                  </span>
                  <button
                    type="button"
                    onClick={handleCancelPlaceholder}
                    className="inline-flex min-h-11 sm:min-h-9 cursor-pointer touch-manipulation items-center rounded-md border border-border-color bg-card-bg px-3 text-xs font-medium text-text-secondary transition-[color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:text-text-primary [-webkit-tap-highlight-color:transparent] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                  >
                    انصراف و بازگشت
                  </button>
                </Alert>
              </Effect>
            )}
          </AnimatePresence>
        </AutoHeight>
      )}

      {/* React 19.2 Activity preserves in-progress AddSegmentForm inputs while checking SegmentList */}
      <div className="min-w-0">
        <Activity mode={effectiveModulesTab === "add" ? "visible" : "hidden"}>
          {shouldRenderAddForm && (
            <Effect fade slide={SUBSECTION_PANEL_SLIDE} transition={SUBSECTION_PANEL_TRANSITION}>
              <div className="min-w-0">
                <AddSegmentForm
                  key={JSON.stringify([
                    targetPlaceholder?.id ?? null,
                    targetPlaceholder?.isVirtual ?? false,
                    targetPlaceholder?.nodeId ?? null,
                    targetPlaceholder?.group ?? "",
                  ])}
                  onAddSegment={handleAddSegment}
                  onClose={handleCloseAddForm}
                  segments={segments}
                  animationsEnabled={animationsEnabled}
                  targetPlaceholder={targetPlaceholder}
                />
              </div>
            </Effect>
          )}
        </Activity>

        <Activity mode={effectiveModulesTab === "hw-modules" ? "visible" : "hidden"}>
          {shouldRenderHwModules && (
            <Effect fade slide={SUBSECTION_PANEL_SLIDE} transition={SUBSECTION_PANEL_TRANSITION}>
              <div className="min-w-0">
                <HwModulesWorkspace />
              </div>
            </Effect>
          )}
        </Activity>

        <Activity mode={effectiveModulesTab === "devices" ? "visible" : "hidden"}>
          {shouldRenderCompositeDevices && (
            <Effect fade slide={SUBSECTION_PANEL_SLIDE} transition={SUBSECTION_PANEL_TRANSITION}>
              <div className="min-w-0">
                <CompositeDevicesWorkspace />
              </div>
            </Effect>
          )}
        </Activity>

        <Activity mode={effectiveModulesTab === "list" ? "visible" : "hidden"}>
          {shouldRenderSegmentList && (
            <Effect fade slide={SUBSECTION_PANEL_SLIDE} transition={SUBSECTION_PANEL_TRANSITION}>
              <div className="min-w-0 sm:bezel-shell">
                <div className="bezel-core min-w-0 p-fluid-md">
                  <SegmentList
                    segments={segments}
                    onRemoveSegment={handleRemoveSegment}
                    onRequestAdd={canEditHardware ? handleRequestAddSegment : () => undefined}
                  />
                </div>
              </div>
            </Effect>
          )}
        </Activity>

        <Activity mode={effectiveModulesTab === "customize" ? "visible" : "hidden"}>
          {shouldRenderPersonalization && (
            <Effect fade slide={SUBSECTION_PANEL_SLIDE} transition={SUBSECTION_PANEL_TRANSITION}>
              <div className="min-w-0 sm:bezel-shell">
                <div className="bezel-core min-w-0 p-fluid-md">
                  <SegmentPersonalizationSection />
                </div>
              </div>
            </Effect>
          )}
        </Activity>
      </div>
    </div>
  );
});

const AutomationsWorkspace = React.memo(function AutomationsWorkspace() {
  const activeAutomationsTab = useIoTStore((state) => state.activeAutomationsTab);
  const setActiveAutomationsTab = useIoTStore((state) => state.setActiveAutomationsTab);

  useEffect(() => {
    if (activeAutomationsTab !== "manage") return;

    window.dispatchEvent(
      new CustomEvent(REFRESH_CLOUDFLARE_CONFIG_EVENT, {
        detail: { silent: true },
      }),
    );
  }, [activeAutomationsTab]);

  const { visitedTabs: visitedAutomationTabs, markVisited: markAutomationTabVisited } =
    useVisitedTabs<AutomationsTabId>(activeAutomationsTab);

  const handleAutomationTabSelect = useCallback(
    (tab: AutomationsTabId) => {
      markAutomationTabVisited(tab);
      setActiveAutomationsTab(tab);
    },
    [markAutomationTabVisited, setActiveAutomationsTab],
  );

  const shouldRenderAutomationForm =
    activeAutomationsTab === "create" || visitedAutomationTabs.has("create");

  const shouldRenderAutomationList =
    activeAutomationsTab === "manage" || visitedAutomationTabs.has("manage");

  return (
    <div className="space-y-fluid-md">
      <SubsectionTabs
        items={AUTOMATIONS_TABS}
        activeId={activeAutomationsTab}
        onSelect={handleAutomationTabSelect}
        ariaLabel="زیربخش‌های اتوماسیون‌ها"
      />

      <ExecutionBoundaryNotice kind="cloudflare" />

      <AutomationProvider>
        <div className="min-w-0">
          {/* React 19.2 Activity preserves in-progress AutomationForm state when browsing existing rules */}
          <Activity mode={activeAutomationsTab === "create" ? "visible" : "hidden"}>
            {shouldRenderAutomationForm && (
              <Effect fade slide={SUBSECTION_PANEL_SLIDE} transition={SUBSECTION_PANEL_TRANSITION}>
                <AutomationForm />
              </Effect>
            )}
          </Activity>
          <Activity mode={activeAutomationsTab === "manage" ? "visible" : "hidden"}>
            {shouldRenderAutomationList && (
              <Effect fade slide={SUBSECTION_PANEL_SLIDE} transition={SUBSECTION_PANEL_TRANSITION}>
                <AutomationList />
              </Effect>
            )}
          </Activity>
        </div>
      </AutomationProvider>
    </div>
  );
});

function AutomationCanvasSection() {
  const { handleTogglePin, handleSetPinState } = useDashboardActions();
  const bridgeUser = useBridgeAuthUser();
  const canEditHardware = canBridgeUserEditHardwareConfig(bridgeUser);
  const setTab = useIoTStore((state) => state.setActiveAutomationsTab);
  const [inputRulesOpened, setInputRulesOpened] = React.useState(false);
  const [inputRulesVisible, setInputRulesVisible] = React.useState(false);
  const [inputRuleRequest, setInputRuleRequest] = React.useState<{ segmentId: string }>();
  const [dirtyBoardInputs, setDirtyBoardInputs] = useState<ReadonlySet<string>>(() => new Set());
  const [activeBoardInput, setActiveBoardInput] = useState<string | null>(null);
  const [browserCatalog, setBrowserCatalog] = useState<WorkflowStudioCatalog>();
  const [documentRequest, setDocumentRequest] = useState<{ id: string }>();
  const openInputRules = React.useCallback((segmentId: string) => {
    setInputRuleRequest({ segmentId });
    setActiveBoardInput(segmentId);
    setInputRulesOpened(true);
    setInputRulesVisible(true);
  }, []);
  const segments = useIoTStore((state) => state.segments);
  const boardInputs = useMemo(
    () => (canEditHardware ? segments.filter(isReadOnlyInputSegment) : []),
    [canEditHardware, segments],
  );
  const documentPickerId = React.useId();
  const showBoardEditor = canEditHardware && inputRulesVisible;
  const activeDocument = showBoardEditor
    ? boardInputs.some((input) => input.id === activeBoardInput)
      ? `board:${activeBoardInput}`
      : "board"
    : browserCatalog?.activeId != null
      ? `browser:${browserCatalog.activeId}`
      : "browser";

  function selectDocument(value: string) {
    if (value === "browser") {
      setInputRulesVisible(false);
      return;
    }
    if (value === "board") {
      if (!canEditHardware) return;
      setInputRulesOpened(true);
      setInputRulesVisible(true);
      return;
    }
    const id = value.slice(value.indexOf(":") + 1);
    if (value.startsWith("board:") && boardInputs.some((input) => input.id === id)) {
      openInputRules(id);
    } else if (
      value.startsWith("browser:") &&
      browserCatalog?.documents.some((document) => document.id === id)
    ) {
      setDocumentRequest({ id });
      setInputRulesVisible(false);
    }
  }

  return (
    <div dir="rtl" className="relative flex size-full min-h-0 flex-1 flex-col overflow-hidden">
      <div className="shrink-0 border-b border-border-color bg-card-bg px-3 py-1.5">
        <SubsectionTabs
          items={AUTOMATIONS_TABS}
          activeId="workflows"
          onSelect={setTab}
          ariaLabel="زیربخش‌های اتوماسیون‌ها"
        />
        <div className="flex flex-wrap items-center gap-2 border-t border-border-color pt-1.5">
          <label htmlFor={documentPickerId} className="text-xs font-semibold">
            گردش کار فعال
          </label>
          <Select
            id={documentPickerId}
            size="sm"
            value={activeDocument}
            onChange={(event) => selectDocument(event.target.value)}
            wrapperClassName="min-w-0 max-w-full sm:w-64"
          >
            <optgroup label="گردش‌های مرورگر">
              {!browserCatalog?.activeId && <option value="browser">بوم مرورگر</option>}
              {browserCatalog?.documents.map(({ id, name }) => (
                <option key={id} value={`browser:${id}`}>
                  {name}
                </option>
              ))}
            </optgroup>
            {canEditHardware && (
              <optgroup label="قواعد برد · ورودی‌ها">
                {(!boardInputs.length || activeDocument === "board") && (
                  <option value="board">بوم قواعد برد</option>
                )}
                {boardInputs.map((input) => (
                  <option key={input.id} value={`board:${input.id}`}>
                    {dirtyBoardInputs.has(input.id) ? "• " : ""}
                    {input.title} · {input.pin}
                  </option>
                ))}
              </optgroup>
            )}
          </Select>
        </div>
      </div>
      <Activity mode={showBoardEditor ? "hidden" : "visible"}>
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <WorkflowStudio
            documentRequest={documentRequest}
            onCatalogChange={setBrowserCatalog}
            onOpenInputRules={canEditHardware ? openInputRules : undefined}
            onTogglePin={(pin) => handleTogglePin(pin, "ui")}
            onSetPinState={handleSetPinState}
          />
        </div>
      </Activity>
      {canEditHardware && inputRulesOpened && (
        <Activity mode={showBoardEditor ? "visible" : "hidden"}>
          <section
            aria-label="قوانین برد و ورودی‌ها"
            className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <BoardWorkflowEditor
              inputRequest={inputRuleRequest}
              onActiveInputChange={setActiveBoardInput}
              onDirtyInputsChange={setDirtyBoardInputs}
            />
          </section>
        </Activity>
      )}
    </div>
  );
}

const ActiveSettingsPanel = React.memo(function ActiveSettingsPanel({
  activeTab,
  isAndroidNative,
  showInstallFallback,
}: {
  activeTab: string;
  isAndroidNative: boolean;
  showInstallFallback: boolean;
}) {
  const headerTitle = useIoTStore((state) => state.headerTitle);
  const setHeaderTitle = useIoTStore((state) => state.setHeaderTitle);

  switch (resolveSettingsTabId(activeTab, isAndroidNative)) {
    case "colors":
      return <ColorsSection />;
    case "mqtt":
      return <MqttSection />;
    case "wifi":
      return <WifiSection />;
    case "audio":
      return <AudioSection />;
    case "voice":
      return <VoiceCommandsSection />;
    case "macros":
      return <MacrosSection />;
    case "stability":
      return <StabilitySection />;
    case "android":
      return <AndroidPlatformSection />;
    case "updates":
      return <OtaSection />;
    default:
      return (
        <LayoutSection
          headerTitle={headerTitle}
          setHeaderTitle={setHeaderTitle}
          showInstallFallback={showInstallFallback}
        />
      );
  }
});

const SettingsWorkspace = React.memo(function SettingsWorkspace() {
  const isAndroidNative = useIsAndroidNative();
  const bridgeUser = useBridgeAuthUser();
  const canEditHardware = canBridgeUserEditHardwareConfig(bridgeUser);
  const canUseVoice = canBridgeUserUseVoice(bridgeUser);

  const visibleSettingsTabs = useMemo(
    () =>
      getVisibleSettingsTabs({
        canEditHardware,
        canUseVoice,
        isAndroidNative,
      }),
    [canEditHardware, canUseVoice, isAndroidNative],
  );

  // Web members without the Updates tab still get the install action, never the updater.
  const showInstallFallback =
    !isAndroidNative && !visibleSettingsTabs.some((tab) => tab.id === "updates");

  const rawActiveTab = useIoTStore((state) => state.activeSettingsTab);
  const setActiveTab = useIoTStore((state) => state.setActiveSettingsTab);
  const resolvedTab = resolveSettingsTabId(rawActiveTab, isAndroidNative);

  const activeTab: SettingsTabId = visibleSettingsTabs.some((t) => t.id === resolvedTab)
    ? resolvedTab
    : (visibleSettingsTabs[0]?.id ?? "layout");

  const deferredActiveTab = useDeferredValue(activeTab);

  const { visitedTabs: visitedSettingsTabs, markVisited: markSettingsTabVisited } =
    useVisitedTabs<SettingsTabId>(deferredActiveTab);

  const activeSettings =
    SETTINGS_TAB_MAP.get(activeTab) ?? visibleSettingsTabs[0] ?? SETTINGS_TABS[0];

  const handleSettingsTabSelect = useCallback(
    (tab: SettingsTabId) => {
      markSettingsTabVisited(tab);
      setActiveTab(tab);
    },
    [markSettingsTabVisited, setActiveTab],
  );

  return (
    <div className="min-w-0 space-y-fluid-md">
      <SubsectionTabs
        items={visibleSettingsTabs}
        activeId={activeTab}
        onSelect={handleSettingsTabSelect}
        ariaLabel="دسته‌بندی تنظیمات"
      />

      <div className="min-w-0 sm:bezel-shell">
        <Card
          aria-label={activeSettings.title}
          className="bezel-core min-w-0 !gap-0 !overflow-visible !py-0 !ring-0"
        >
          <CardContent className="@container/settings-card min-w-0 p-(--surface-padding)">
            <div className="min-w-0 py-0.5">
              {/* Hidden Activity pre-renders children; gate first mount to defer unvisited panel chunks. */}
              {visibleSettingsTabs.map((tab) => {
                const isActive = deferredActiveTab === tab.id;
                const shouldRenderPanel = isActive || visitedSettingsTabs.has(tab.id);

                return (
                  <Activity key={tab.id} mode={isActive ? "visible" : "hidden"}>
                    {shouldRenderPanel && (
                      <Effect
                        fade
                        slide={SUBSECTION_PANEL_SLIDE}
                        transition={SUBSECTION_PANEL_TRANSITION}
                        className="min-w-0"
                      >
                        <ActiveSettingsPanel
                          activeTab={tab.id}
                          isAndroidNative={isAndroidNative}
                          showInstallFallback={showInstallFallback}
                        />
                      </Effect>
                    )}
                  </Activity>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
});
