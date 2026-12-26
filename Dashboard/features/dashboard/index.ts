/**
 * Public feature API for cross-feature consumers.
 * Keep dashboard widget implementation details behind this entry point.
 */

export { MacroGlyph } from "./components/widgets/MacroSidebar";

export {
  useDashboard,
  useDashboardActions,
  useDashboardReadiness,
  useDashboardStatus,
  useOptionalDashboard,
  useOptionalDashboardActions,
} from "./context/DashboardContext";

export type {
  DashboardActions,
  DashboardContextValue,
  DashboardState,
} from "./context/DashboardContext";

export * from "./navigation";
