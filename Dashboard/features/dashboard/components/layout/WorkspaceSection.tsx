"use client";

import type { LucideIcon } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { Activity, type ComponentProps, useDeferredValue, useEffect, useState } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { HoldConfirmButton } from "@/components/microinteractions/hold-confirm";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { TextReveal } from "@/components/motion/text-reveal";
import { Alert } from "@/components/reui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { Container } from "@/components/ui/grid";
import { Cpu } from "@/components/ui/hugeicons-groups/controls";
import { createRetryableLazy } from "@/components/ui/retryable-lazy";
import { useDashboard, useDashboardActions } from "@/features/dashboard/context/DashboardContext";
import {
  AUTOMATIONS_TABS,
  type AutomationsTabId,
  LIGHTING_TABS,
  MODULES_TABS,
  type ModulesTabId,
  resolveSettingsTabId,
  SETTINGS_TABS,
  type SettingsTabId,
  WORKSPACE_VIEW_META,
} from "@/features/dashboard/navigation";
import { persistStoreConfigToCloudflare } from "@/features/iot/hooks/achaemenidState/core/buildEspConfig";
import { useIoTStore } from "@/features/iot/hooks/useIoTStore";
import {
  publishDeleteAuxNodeCommand,
  publishDeleteSegmentCommand,
} from "@/features/iot/services/mqtt/segmentPublishers";
import { FEATURE_FLAGS } from "@/lib/featureFlags";
import {
  FormPanelSkeleton,
  ListPanelSkeleton,
  WorkflowStudioSkeleton,
} from "./WorkspaceSectionSkeletons";

const AutomationForm = createRetryableLazy(
  () => import("@/features/iot/components/AutomationsDrawer/components/AutomationForm"),
  {
    loading: <FormPanelSkeleton />,
  },
);

const AutomationList = createRetryableLazy(
  () => import("@/features/iot/components/AutomationsDrawer/components/AutomationList"),
  {
    loading: <ListPanelSkeleton />,
  },
);

type AutomationProviderProps = ComponentProps<
  typeof import("@/features/iot/components/AutomationsDrawer/context/AutomationContext").AutomationProvider
>;

const AutomationProvider = createRetryableLazy<AutomationProviderProps>(() =>
  import("@/features/iot/components/AutomationsDrawer/context/AutomationContext").then((mod) => ({
    default: mod.AutomationProvider,
  })),
);

const WorkflowStudio = createRetryableLazy(
  () => import("@/features/iot/components/workflows/WorkflowStudio"),
  { loading: <WorkflowStudioSkeleton /> },
);

const AddSegmentForm = createRetryableLazy(
  () => import("@/features/iot/components/modules-drawer/components/AddSegmentForm"),
  {
    loading: <FormPanelSkeleton />,
  },
);

const SegmentList = createRetryableLazy(
  () => import("@/features/iot/components/modules-drawer/components/SegmentList"),
  {
    loading: <ListPanelSkeleton />,
  },
);

const SegmentPersonalizationSection = createRetryableLazy(
  () => import("@/features/iot/components/modules-drawer/components/SegmentPersonalizationWorkspace"),
  {
    loading: <ListPanelSkeleton />,
  },
);

const AudioSection = createRetryableLazy(
  () => import("@/features/settings/components/audio-section/AudioSection"),
  {
    loading: <FormPanelSkeleton />,
  },
);

const ColorsSection = createRetryableLazy(
  () => import("@/features/settings/components/colors-section/ColorsSection"),
  {
    loading: <FormPanelSkeleton />,
  },
);

const ConditionsSection = createRetryableLazy(
  () => import("@/features/settings/components/conditions-section/ConditionsSection"),
  {
    loading: <FormPanelSkeleton />,
  },
);

const LayoutSection = createRetryableLazy(
  () => import("@/features/settings/components/layout-section/LayoutSection"),
  {
    loading: <FormPanelSkeleton />,
  },
);

const MacrosSection = createRetryableLazy(
  () => import("@/features/settings/components/macros-section/MacrosSection"),
  {
    loading: <FormPanelSkeleton />,
  },
);

const MqttSection = createRetryableLazy(
  () => import("@/features/settings/components/mqtt-section/MqttSection"),
  {
    loading: <FormPanelSkeleton />,
  },
);

type InlineStabilitySectionProps = ComponentProps<
  typeof import("@/features/settings/components/StabilitySection").InlineStabilitySection
>;

const InlineStabilitySection = createRetryableLazy<InlineStabilitySectionProps>(
  () =>
    import("@/features/settings/components/StabilitySection").then((mod) => ({
      default: mod.InlineStabilitySection,
    })),
  { loading: <FormPanelSkeleton /> },
);

const VoiceCommandsSection = createRetryableLazy(
  () => import("@/features/settings/components/voice-commands-section/VoiceCommandsSection"),
  {
    loading: <FormPanelSkeleton />,
  },
);

const WifiSection = createRetryableLazy(
  () => import("@/features/settings/components/wifi-section/WifiSection"),
  {
    loading: <FormPanelSkeleton />,
  },
);

const OtaSection = createRetryableLazy(
  () => import("@/features/settings/components/ota-section/OtaSection"),
  { loading: <FormPanelSkeleton /> },
);

const LightingWorkspace = createRetryableLazy(
  () => import("@/features/lighting/components/LightingWorkspace"),
  { loading: <FormPanelSkeleton /> },
);

type WorkspaceSectionView = "modules" | "lighting" | "automations" | "settings";

function useActiveSubsectionMeta(view: WorkspaceSectionView) {
  const activeModulesTab = useIoTStore((state) => state.activeModulesTab);
  const activeLightingTab = useIoTStore((state) => state.activeLightingTab);
  const activeAutomationsTab = useIoTStore((state) => state.activeAutomationsTab);
  const rawActiveSettingsTab = useIoTStore((state) => state.activeSettingsTab);

  if (view === "modules") {
    const found = MODULES_TABS.find((t) => t.id === activeModulesTab) ?? MODULES_TABS[0];

    return { title: found.title, icon: found.icon };
  }

  if (view === "lighting") {
    const found = LIGHTING_TABS.find((t) => t.id === activeLightingTab) ?? LIGHTING_TABS[0];

    return { title: found.title, icon: found.icon };
  }

  if (view === "automations") {
    const found =
      AUTOMATIONS_TABS.find((t) => t.id === activeAutomationsTab) ?? AUTOMATIONS_TABS[0];

    return { title: found.title, icon: found.icon };
  }

  const resolvedSettingsTab = resolveSettingsTabId(rawActiveSettingsTab);
  const found = SETTINGS_TABS.find((t) => t.id === resolvedSettingsTab) ?? SETTINGS_TABS[0];

  return { title: found.title, icon: found.icon };
}

export default function WorkspaceSection({ view }: { view: WorkspaceSectionView }) {
  const meta = WORKSPACE_VIEW_META[view];
  const Icon = meta.sectionIcon;
  const activeSubsection = useActiveSubsectionMeta(view);
  const SubsectionIcon = activeSubsection.icon;
  const activeAutomationsTab = useIoTStore((state) => state.activeAutomationsTab);

  if (view === "automations" && activeAutomationsTab === "workflows") {
    return <WorkflowsCanvasSection />;
  }

  return (
    <Container
      size="lg"
      className="@container/workspace max-w-5xl space-y-3 px-0 py-1 text-right sm:space-y-6 sm:px-4 sm:py-6 lg:px-6 @lg/workspace:py-8"
      dir="rtl"
    >
      <header className="flex items-center justify-between gap-2.5 border-b border-border-color pb-3 sm:pb-5 md:items-end md:pb-6">
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <div className="hidden size-12 shrink-0 items-center justify-center rounded-xl border border-border-color bg-card-bg text-accent3 dark:shadow-[inset_0_1px_0_0_oklch(1_0_0/0.08)] md:flex">
            <Icon className="size-6" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <span className="hidden items-center gap-1.5 text-xs font-medium text-text-secondary md:inline-flex">
              <SubsectionIcon className="size-3.5 shrink-0 text-accent3" aria-hidden="true" />
              <span>{meta.title}</span>
            </span>
            <TextReveal
              key={`${view}-${activeSubsection.title}`}
              as="h1"
              text={activeSubsection.title}
              stagger={0.045}
              blur={6}
              yOffset="22%"
              className="min-w-0 truncate text-lg font-bold leading-snug tracking-tight text-balance text-text-primary sm:text-[1.75rem] lg:text-[2rem]"
            />
          </div>
        </div>
      </header>

      {view === "modules" && <ModulesWorkspace />}
      {view === "lighting" && <LightingWorkspace />}
      {view === "automations" && <AutomationsWorkspace />}
      {view === "settings" && <SettingsWorkspace />}
    </Container>
  );
}

function SubsectionTabs<T extends string>({
  items,
  activeId,
  onSelect,
  ariaLabel,
  stretch = false,
}: {
  items: ReadonlyArray<{ id: T; compactTitle: string; icon: LucideIcon }>;
  activeId: T;
  onSelect: (id: T) => void;
  ariaLabel: string;
  stretch?: boolean;
}) {
  return (
    <Tabs
      value={activeId}
      onValueChange={(nextId) => {
        const selectedTab = items.find((tab) => tab.id === nextId);

        if (selectedTab) onSelect(selectedTab.id);
      }}
      variant="pill"
      icons="selected"
      sound
      className={stretch ? "min-w-0 flex-1" : undefined}
    >
      <TabsList
        aria-label={ariaLabel}
        className={
          stretch ? "w-full shadow-none [&>div]:flex-1 [&>div>button]:w-full" : "shadow-xs"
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
                  ? "min-h-11 min-w-0 flex-1 px-2 py-1.5 text-xs font-semibold"
                  : "min-h-9 px-3 py-1.5 text-xs font-semibold sm:px-3.5 sm:text-xs"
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

  const markVisited = (tab: T) => {
    setVisitedTabs((visited) => (visited.has(tab) ? visited : new Set(visited).add(tab)));
  };

  return { visitedTabs, markVisited };
}

function ModulesWorkspace() {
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

  const handleModulesTabSelect = (tab: ModulesTabId) => {
    markModuleTabVisited(tab);
    setActiveModulesTab(tab);
  };

  const shouldRenderAddForm = activeModulesTab === "add" || visitedModulesTabs.has("add");
  const shouldRenderSegmentList = activeModulesTab === "list" || visitedModulesTabs.has("list");

  const shouldRenderPersonalization =
    activeModulesTab === "customize" || visitedModulesTabs.has("customize");

  const handleDevelopmentReset = async () => {
    if (!FEATURE_FLAGS.developerReset || isResettingDevelopmentData) return;

    setIsResettingDevelopmentData(true);

    try {
      // Persist the empty development configuration first. If the server rejects
      // the write, keep the current dashboard and device state intact.
      const { result } = await persistStoreConfigToCloudflare({
        overrides: {
          segments: [],
          auxNodes: [],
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
      current.setAuxNodes([]);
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
  };

  const targetPlaceholder = targetPlaceholderId
    ? segments.find((seg) => seg.id === targetPlaceholderId)
    : undefined;

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1">
          <SubsectionTabs
            items={MODULES_TABS}
            activeId={activeModulesTab}
            onSelect={handleModulesTabSelect}
            ariaLabel="زیربخش‌های پالایه و ماژول‌ها"
            stretch
          />
        </div>
        <button
          type="button"
          onClick={() => openAuxNodeModal()}
          aria-label="افزودن برد کمکی"
          className={
            "inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border-color bg-card-bg px-3 text-xs font-semibold text-text-secondary hover:border-accent3/60 hover:bg-card-hover-bg hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 " +
            (animationsEnabled ? "transition-colors duration-150" : "transition-none") +
            " motion-reduce:transition-none sm:w-auto sm:text-sm"
          }
        >
          <Cpu className="size-4 shrink-0 text-accent3" strokeWidth={1.75} aria-hidden="true" />
          <span className="hidden sm:inline">افزودن برد کمکی</span>
        </button>
      </div>

      {FEATURE_FLAGS.developerReset && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/35 bg-warning-soft p-3.5">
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
            label={isResettingDevelopmentData ? "در حال پاک‌سازی..." : "پاک‌سازی داده‌های توسعه"}
            holdingLabel="نگه دارید برای پاک‌سازی…"
            confirmedLabel="در حال پاک‌سازی…"
            onConfirm={() => void handleDevelopmentReset()}
            buttonClassName="min-w-44 px-4 text-xs"
            dialog={{
              label: "تأیید پاک‌سازی داده‌های توسعه",
              question:
                "تمام قطعات، گروه‌ها، بردهای کمکی، شرط‌ها، اتوماسیون‌ها، دکمه‌های سفارشی و فرمان‌های صوتی حذف می‌شوند. تنظیمات Wi-Fi و MQTT حفظ خواهند شد. ادامه می‌دهید؟",
              cancel: "انصراف",
              confirm: "پاک‌سازی کامل",
            }}
          />
        </div>
      )}

      <AutoHeight deps={[Boolean(targetPlaceholder)]} className="-mx-1 px-1 py-0.5">
        <AnimatePresence initial={false}>
          {targetPlaceholder && (
            <Effect key="target-placeholder-banner" fade slide={{ direction: "down", offset: 6 }}>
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
                  onClick={() => {
                    clearTargetPlaceholder();
                    setActiveWorkspaceView("home");
                  }}
                  className="cursor-pointer rounded-md border border-border-color bg-card-bg px-3 py-1 text-xs font-medium text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                >
                  انصراف و بازگشت
                </button>
              </Alert>
            </Effect>
          )}
        </AnimatePresence>
      </AutoHeight>

      {/* React 19.2 Activity preserves in-progress AddSegmentForm inputs while checking SegmentList */}
      <Activity mode={activeModulesTab === "add" ? "visible" : "hidden"}>
        {shouldRenderAddForm && (
          <div className="min-w-0">
            <AddSegmentForm
              onAddSegment={handleAddSegment}
              onClose={() => {
                if (targetPlaceholderId) {
                  setActiveWorkspaceView("home");
                }
              }}
              segments={segments}
              animationsEnabled={animationsEnabled}
              targetPlaceholder={targetPlaceholder}
            />
          </div>
        )}
      </Activity>

      <Activity mode={activeModulesTab === "list" ? "visible" : "hidden"}>
        {shouldRenderSegmentList && (
          <div className="min-w-0 sm:bezel-shell">
            <div className="bezel-core min-w-0 p-3 sm:p-4 @md/workspace:p-5">
              <SegmentList
                segments={segments}
                onRemoveSegment={handleRemoveSegment}
                onRequestAdd={() => setActiveModulesTab("add")}
              />
            </div>
          </div>
        )}
      </Activity>

      <Activity mode={activeModulesTab === "customize" ? "visible" : "hidden"}>
        {shouldRenderPersonalization && (
          <div className="min-w-0 sm:bezel-shell">
            <div className="bezel-core min-w-0 p-3 sm:p-4 @md/workspace:p-5">
              <SegmentPersonalizationSection />
            </div>
          </div>
        )}
      </Activity>
    </div>
  );
}

function AutomationsWorkspace() {
  const activeAutomationsTab = useIoTStore((state) => state.activeAutomationsTab);
  const setActiveAutomationsTab = useIoTStore((state) => state.setActiveAutomationsTab);

  const { visitedTabs: visitedAutomationTabs, markVisited: markAutomationTabVisited } =
    useVisitedTabs<AutomationsTabId>(activeAutomationsTab);

  const handleAutomationTabSelect = (tab: AutomationsTabId) => {
    markAutomationTabVisited(tab);
    setActiveAutomationsTab(tab);
  };

  const shouldRenderAutomationForm =
    activeAutomationsTab === "create" || visitedAutomationTabs.has("create");

  const shouldRenderAutomationList =
    activeAutomationsTab === "manage" || visitedAutomationTabs.has("manage");

  return (
    <div className="space-y-5">
      <SubsectionTabs
        items={AUTOMATIONS_TABS}
        activeId={activeAutomationsTab}
        onSelect={handleAutomationTabSelect}
        ariaLabel="زیربخش‌های اتوماسیون‌ها"
      />

      <AutomationProvider>
        <div className="min-w-0">
          {/* React 19.2 Activity preserves in-progress AutomationForm state when browsing existing rules */}
          <Activity mode={activeAutomationsTab === "create" ? "visible" : "hidden"}>
            {shouldRenderAutomationForm && <AutomationForm />}
          </Activity>
          <Activity mode={activeAutomationsTab === "manage" ? "visible" : "hidden"}>
            {shouldRenderAutomationList && <AutomationList />}
          </Activity>
        </div>
      </AutomationProvider>
    </div>
  );
}

function WorkflowsCanvasSection() {
  const { handleTogglePin, handleSetPinState } = useDashboardActions();

  return (
    <div className="relative flex size-full min-h-0 flex-1 flex-col overflow-hidden">
      <WorkflowStudio onTogglePin={handleTogglePin} onSetPinState={handleSetPinState} />
    </div>
  );
}

function ActiveSettingsPanel({ activeTab }: { activeTab: string }) {
  const animationsEnabled = useIoTStore((state) => state.animationsEnabled);
  const setAnimationsEnabled = useIoTStore((state) => state.setAnimationsEnabled);
  const headerTitle = useIoTStore((state) => state.headerTitle);
  const setHeaderTitle = useIoTStore((state) => state.setHeaderTitle);
  const isDark = useIoTStore((state) => state.isDark);

  switch (resolveSettingsTabId(activeTab)) {
    case "colors":
      return <ColorsSection />;
    case "mqtt":
      return <MqttSection />;
    case "wifi":
      return <WifiSection />;
    case "audio":
      return <AudioSection />;
    case "conditions":
      return <ConditionsSection />;
    case "voice":
      return <VoiceCommandsSection />;
    case "macros":
      return <MacrosSection />;
    case "stability":
      return (
        <InlineStabilitySection
          animationsEnabled={animationsEnabled}
          setAnimationsEnabled={setAnimationsEnabled}
          isDark={isDark}
        />
      );
    case "updates":
      return <OtaSection />;
    default:
      return <LayoutSection headerTitle={headerTitle} setHeaderTitle={setHeaderTitle} />;
  }
}

function SettingsWorkspace() {
  const rawActiveTab = useIoTStore((state) => state.activeSettingsTab);
  const setActiveTab = useIoTStore((state) => state.setActiveSettingsTab);
  const activeTab = resolveSettingsTabId(rawActiveTab);
  const deferredActiveTab = useDeferredValue(activeTab);

  const { visitedTabs: visitedSettingsTabs, markVisited: markSettingsTabVisited } =
    useVisitedTabs<SettingsTabId>(deferredActiveTab);

  const activeSettings = SETTINGS_TABS.find((tab) => tab.id === activeTab) ?? SETTINGS_TABS[0];

  const handleSettingsTabSelect = (tab: SettingsTabId) => {
    markSettingsTabVisited(tab);
    setActiveTab(tab);
  };

  return (
    <div className="min-w-0 space-y-3 sm:space-y-4">
      <SubsectionTabs
        items={SETTINGS_TABS}
        activeId={activeTab}
        onSelect={handleSettingsTabSelect}
        ariaLabel="دسته‌بندی تنظیمات"
      />

      <div className="min-w-0 sm:bezel-shell">
        <Card
          aria-label={activeSettings.title}
          className="@container/settings-card bezel-core min-w-0 !gap-0 !overflow-visible !py-0 !ring-0"
        >
          <CardContent className="min-w-0 p-3.5 sm:p-5 @md/settings-card:p-6">
            <AutoHeight deps={[deferredActiveTab]} className="-mx-1 px-1 py-0.5">
              {/* Hidden Activity pre-renders children; gate first mount to defer unvisited panel chunks. */}
              {SETTINGS_TABS.map((tab) => {
                const isActive = deferredActiveTab === tab.id;
                const shouldRenderPanel = isActive || visitedSettingsTabs.has(tab.id);

                return (
                  <Activity key={tab.id} mode={isActive ? "visible" : "hidden"}>
                    {shouldRenderPanel && (
                      <Effect
                        fade
                        blur={{ initialBlur: 5, blur: 0 }}
                        slide={{ direction: "up", offset: 12 }}
                        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                      >
                        <ActiveSettingsPanel activeTab={tab.id} />
                      </Effect>
                    )}
                  </Activity>
                );
              })}
            </AutoHeight>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
