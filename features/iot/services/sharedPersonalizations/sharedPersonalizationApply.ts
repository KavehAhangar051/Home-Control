/**
 * @file features/iot/services/sharedPersonalizations/sharedPersonalizationApply.ts
 * @description Applies a validated shared personalization snapshot to local dashboard stores.
 */

import type {
  SharedPersonalizationSnapshot,
} from "@/features/auth/public/AuthTypes";
import {
  useIoTStore,
} from "../../hooks/useIoTStore";
import {
  usePreferencesStore,
} from "../../hooks/usePreferencesStore";
import {
  DASHBOARD_PRESENTATION_RESTORED_EVENT,
} from "../dashboardPresentationEvents";
import {
  readCanvasWorkspaceBackup,
  restoreCanvasWorkspace,
} from "../configBackup.workspaces";
import {
  type DecodedJson,
  isDecodedJson,
} from "../jsonBoundary";
import {
  readSharedPersonalizationSnapshot,
} from "./sharedPersonalizationSnapshot";

export function applySharedPersonalizationSnapshot(
  raw: SharedPersonalizationSnapshot | DecodedJson,
): boolean {
  if (!isDecodedJson(raw)) return false;

  const normalized = readSharedPersonalizationSnapshot(raw);

  if (!normalized) return false;

  // Only spread the allow-listed decoder output, never the imported object or its metadata.
  const {
    version: _version,
    updatedAt: _updatedAt,
    canvasWorkspace: _canvasWorkspace,
    ...preferences
  } = normalized;
  usePreferencesStore.setState(preferences);

  if (normalized.canvasWorkspace) {
    const recipientCanvas = readCanvasWorkspaceBackup();

    restoreCanvasWorkspace({
      settings: {
        ...normalized.canvasWorkspace.settings,
        isLocked: recipientCanvas?.settings.isLocked ?? false,
      },
      nodes: normalized.canvasWorkspace.nodes,
      viewports: recipientCanvas?.viewports ?? {},
    });
  }

  useIoTStore.setState({
    isDark: normalized.isDark,
    accent3: normalized.accent3,
    accent4: normalized.accent4,
    darkBlackness: normalized.darkBlackness,
    lightWhiteness: normalized.lightWhiteness,
    animationsEnabled: normalized.animationsEnabled,
    headerTitle: normalized.headerTitle,
    selectedFont: normalized.selectedFont,
    isSidebarCollapsed: normalized.isSidebarCollapsed,
    workspaceDisplayMode: normalized.workspaceDisplayMode,
    groupsCols: normalized.groupsCols,
    selectedGroupFilter: null,
  });

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(DASHBOARD_PRESENTATION_RESTORED_EVENT));
  }

  return true;
}
