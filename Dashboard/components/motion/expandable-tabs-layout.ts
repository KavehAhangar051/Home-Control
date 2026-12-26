/**
 * @file components/motion/expandable-tabs-layout.ts
 * @description Navigation resolution helpers for ExpandableTabs / MobileDock.
 */

/**
 * Resolves the next open panel ID and whether to navigate immediately when a mobile dock tab is tapped.
 * Tapping "home" from another section jumps straight to Home without opening a submenu;
 * tapping "home" while already on Home toggles the Home quick-controls panel.
 */
export function resolveMobileDockTabAction<TView extends string>(params: {
  clickedTabId: TView;
  activeWorkspaceView: TView;
  openPanelId: TView | null;
  directNavigateViews?: readonly TView[];
}) {
  const { clickedTabId, activeWorkspaceView, openPanelId, directNavigateViews = [] } = params;

  if (directNavigateViews.includes(clickedTabId) && activeWorkspaceView !== clickedTabId) {
    return {
      nextOpenPanelId: null,
      navigateToView: clickedTabId,
    };
  }

  return {
    nextOpenPanelId: openPanelId === clickedTabId ? null : clickedTabId,
    navigateToView: null,
  };
}
