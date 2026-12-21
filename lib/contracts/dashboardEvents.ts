export const DASHBOARD_EVENTS = {
  RUNTIME_ERROR: "home-control:runtime-error",
  PAGE_VISIBILITY: "home-control:page-visibility",
  WORKFLOWS_UPDATED: "home-control:workflows-updated",
  PRESENTATION_RESTORED: "home-control:presentation-restored",
  REFRESH_CONFIG: "home-control:refresh-config",
} as const;

export interface DashboardPageVisibilityDetail {
  visible: boolean;
  hidden: boolean;
}

export function dispatchRuntimeErrorEvent(detail: {
  message: string;
  stack?: string;
  componentStack?: string;
}): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(DASHBOARD_EVENTS.RUNTIME_ERROR, { detail }));
}

export function readDashboardPageVisibilityDetail(event?: Event): DashboardPageVisibilityDetail {
  if (event instanceof CustomEvent && event.detail && typeof event.detail === "object") {
    const d = event.detail as Partial<DashboardPageVisibilityDetail>;
    const hidden = typeof d.hidden === "boolean" ? d.hidden : document.hidden;
    return { visible: !hidden, hidden };
  }
  const hidden = typeof document !== "undefined" ? document.hidden : false;
  return { visible: !hidden, hidden };
}

export function subscribeDashboardPageVisibility(
  cb: (detail: DashboardPageVisibilityDetail) => void,
): () => void {
  if (typeof document === "undefined") return () => {};
  const handler = () => cb({ visible: !document.hidden, hidden: document.hidden });
  document.addEventListener("visibilitychange", handler);
  return () => document.removeEventListener("visibilitychange", handler);
}
