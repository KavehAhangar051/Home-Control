/**
 * Public feature API for cross-feature consumers.
 * Keep implementation details behind this entry point.
 */

export { useIoTStore } from "./hooks/useIoTStore";

export { useDashboardState } from "./hooks/useDashboardState";

export { useMediaQuery } from "./hooks/useMediaQuery";

export { usePageVisibility } from "./hooks/usePageVisibility";

export { usePreferencesStore } from "./hooks/usePreferencesStore";

export type * from "./hooks/store/types";

export type * from "./services/config/types";

export type * from "./utils/digitalInput";

export { defaultDeviceSyncGateway } from "./services/deviceGatewayAdapter";

export { buildDashboardBackupBundle, restoreDashboardBackup } from "./services/configBackupService";

export { persistStoreConfigToCloudflare } from "./hooks/achaemenidState/core/buildEspConfig";

export { REFRESH_CLOUDFLARE_CONFIG_EVENT } from "./hooks/achaemenidState/useCloudflareInit";

export * from "./utils/analogInput";

export * from "./utils/analogOutput";

export * from "./utils/analogRangeActions";

export * from "./utils/auxNodeUtils";

export * from "./utils/digitalInput";

export * from "./utils/icons";

export * from "./utils/macroActionHelpers";

export * from "./utils/macroEngine";

export * from "./utils/outputDevice";

export * from "./services/cloudflareService";

export * from "./services/mqttService";

export { getLocalWs } from "./services/localWs/client";

export { isSegmentRuleActive, resolveSegmentGroup } from "./services/cloudflare/mappers";

export { default as DashboardStyles } from "./components/DashboardStyles";

export { default as IoTWorkspace } from "./components/IoTWorkspace";

export { default as WelcomePortal } from "./components/welcome-portal";

export { default as WorkspaceSkeleton } from "./components/workspace/components/WorkspaceSkeleton";

export { default as DndGridWorkspace } from "./components/workspace/components/DndGridWorkspace";

export { default as TrellisWorkspace } from "./components/trellis/TrellisWorkspace";

export { default as CanvasWorkspace } from "./components/canvas/CanvasWorkspace";

export { default as SpatialWorkspace } from "./components/spatial/SpatialWorkspace";

export { default as LowDataModeBanner } from "./components/notifications/LowDataModeBanner";

export { default as AutomationsDrawer } from "./components/AutomationsDrawer";

export { default as AutomationForm } from "./components/AutomationsDrawer/components/AutomationForm";

export { default as AutomationList } from "./components/AutomationsDrawer/components/AutomationList";

export { AutomationProvider, useOptionalAutomationContext } from "./components/AutomationsDrawer/context/AutomationContext";

export { default as AddSegmentForm } from "./components/modules-drawer/components/AddSegmentForm";

export { default as SegmentList } from "./components/modules-drawer/components/SegmentList";

export { default as SegmentPersonalizationWorkspace } from "./components/modules-drawer/components/SegmentPersonalizationWorkspace";

export { default as AuxNodeModal } from "./components/modules-drawer/components/AuxNodeModal";
