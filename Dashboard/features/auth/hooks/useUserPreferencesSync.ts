"use client";

import { useEffect, useRef } from "react";
import { useIoTStore, usePreferencesStore } from "@/features/iot";
import { fetchOwnUserPreferences, saveOwnUserPreferences } from "../services/authClient";
import type { AuthUser, UserPreferencesSnapshot } from "../types";
import { useAuthStore } from "./useAuthStore";

const PREFERENCES_SAVE_DEBOUNCE_MS = 600;

function collectCurrentPreferencesSnapshot(user: AuthUser): UserPreferencesSnapshot {
  const prefs = usePreferencesStore.getState();

  return {
    version: 1,
    updatedAt: Date.now(),
    groupsOrder: [...prefs.groupsOrder],
    segmentOrderByGroup: { ...prefs.segmentOrderByGroup },
    groupConfigs: { ...prefs.groupConfigs },
    groupsCols: prefs.groupsCols,
    workspaceDisplayMode: prefs.workspaceDisplayMode,
    themePreset: prefs.themePreset,
    themeOverrides: { ...prefs.themeOverrides },
    isDark: prefs.isDark,
    accent3: prefs.accent3,
    accent4: prefs.accent4,
    accent4Secondary: prefs.accent4Secondary,
    accent4CycleEnabled: prefs.accent4CycleEnabled,
    darkBlackness: prefs.darkBlackness,
    lightWhiteness: prefs.lightWhiteness,
    animationsEnabled: prefs.animationsEnabled,
    showSegmentSettingsMenus: prefs.showSegmentSettingsMenus,
    segmentPersonalizations: { ...prefs.segmentPersonalizations },
    groupPersonalizations: { ...prefs.groupPersonalizations },
    themeTransitionVariant: prefs.themeTransitionVariant,
    headerTitle: prefs.headerTitle || user.profile.displayName || "سامانه کنترل هوشمند IoT",
    selectedFont: prefs.selectedFont,
    isSidebarCollapsed: prefs.isSidebarCollapsed,
    manualSaveMode: prefs.manualSaveMode,
    hapticsEnabled: prefs.hapticsEnabled,
    wakeLockEnabled: prefs.wakeLockEnabled,
    sliderStyle: prefs.sliderStyle,
    savedTrellisLayouts: [...prefs.savedTrellisLayouts],
    dailyIconAssignments: { ...prefs.dailyIconAssignmentsByProfile[user.id] },
    dailyIconsEnabled: prefs.dailyIconsEnabledByProfile[user.id] !== false,
    animatedHomeWidgetEnabled: prefs.animatedHomeWidgetEnabledByProfile[user.id] === true,
  };
}

async function persistPreferencesSnapshot(snapshot: UserPreferencesSnapshot): Promise<void> {
  try {
    const result = await saveOwnUserPreferences(snapshot);

    if (!result.ok) {
      console.warn(
        "[Auth] Failed to save the signed-in user's dashboard preferences.",
        result.error,
      );
    }
  } catch (error) {
    console.warn("[Auth] Failed to save the signed-in user's dashboard preferences.", error);
  }
}

function applySnapshotToStores(snapshot: UserPreferencesSnapshot, user: AuthUser): void {
  const prefs = usePreferencesStore.getState();

  usePreferencesStore.setState({
    groupsOrder: snapshot.groupsOrder ?? prefs.groupsOrder,
    segmentOrderByGroup: snapshot.segmentOrderByGroup ?? prefs.segmentOrderByGroup,
    groupConfigs: snapshot.groupConfigs ?? prefs.groupConfigs,
    groupsCols: snapshot.groupsCols ?? prefs.groupsCols,
    workspaceDisplayMode: snapshot.workspaceDisplayMode ?? prefs.workspaceDisplayMode,
    themePreset: snapshot.themePreset ?? prefs.themePreset,
    themeOverrides: snapshot.themeOverrides ?? prefs.themeOverrides,
    isDark: snapshot.isDark ?? prefs.isDark,
    accent3: snapshot.accent3 ?? prefs.accent3,
    accent4: snapshot.accent4 ?? prefs.accent4,
    accent4Secondary: snapshot.accent4Secondary ?? prefs.accent4Secondary,
    accent4CycleEnabled: snapshot.accent4CycleEnabled ?? prefs.accent4CycleEnabled,
    darkBlackness: snapshot.darkBlackness ?? prefs.darkBlackness,
    lightWhiteness: snapshot.lightWhiteness ?? prefs.lightWhiteness,
    animationsEnabled: snapshot.animationsEnabled ?? prefs.animationsEnabled,
    showSegmentSettingsMenus: snapshot.showSegmentSettingsMenus ?? prefs.showSegmentSettingsMenus,
    segmentPersonalizations: snapshot.segmentPersonalizations ?? prefs.segmentPersonalizations,
    groupPersonalizations: snapshot.groupPersonalizations ?? prefs.groupPersonalizations,
    themeTransitionVariant: snapshot.themeTransitionVariant ?? prefs.themeTransitionVariant,
    headerTitle: snapshot.headerTitle ?? prefs.headerTitle,
    selectedFont: snapshot.selectedFont ?? prefs.selectedFont,
    isSidebarCollapsed: snapshot.isSidebarCollapsed ?? prefs.isSidebarCollapsed,
    manualSaveMode: snapshot.manualSaveMode ?? prefs.manualSaveMode,
    hapticsEnabled: snapshot.hapticsEnabled ?? prefs.hapticsEnabled,
    wakeLockEnabled: snapshot.wakeLockEnabled ?? prefs.wakeLockEnabled,
    sliderStyle: snapshot.sliderStyle ?? prefs.sliderStyle,
    savedTrellisLayouts: snapshot.savedTrellisLayouts ?? prefs.savedTrellisLayouts,
    dailyIconAssignmentsByProfile: {
      ...prefs.dailyIconAssignmentsByProfile,
      [user.id]: snapshot.dailyIconAssignments ?? {},
    },
    dailyIconsEnabledByProfile: {
      ...prefs.dailyIconsEnabledByProfile,
      [user.id]: snapshot.dailyIconsEnabled ?? true,
    },
    animatedHomeWidgetEnabledByProfile: {
      ...prefs.animatedHomeWidgetEnabledByProfile,
      [user.id]: snapshot.animatedHomeWidgetEnabled === true,
    },
    userProfile: {
      profileId: user.id,
      firstName: user.profile.firstName,
      lastName: user.profile.lastName,
      age: user.profile.age === null ? "" : String(user.profile.age),
      gender: user.profile.gender,
      avatarDataUrl: user.profile.avatarDataUrl ?? "",
    },
  });

  useIoTStore.setState({
    isDark: snapshot.isDark ?? prefs.isDark,
    accent3: snapshot.accent3 ?? prefs.accent3,
    accent4: snapshot.accent4 ?? prefs.accent4,
    darkBlackness: snapshot.darkBlackness ?? prefs.darkBlackness,
    lightWhiteness: snapshot.lightWhiteness ?? prefs.lightWhiteness,
    animationsEnabled: snapshot.animationsEnabled ?? prefs.animationsEnabled,
    headerTitle: snapshot.headerTitle ?? prefs.headerTitle,
    selectedFont: snapshot.selectedFont ?? prefs.selectedFont,
    isSidebarCollapsed: snapshot.isSidebarCollapsed ?? prefs.isSidebarCollapsed,
    workspaceDisplayMode: snapshot.workspaceDisplayMode ?? prefs.workspaceDisplayMode,
    groupsCols: snapshot.groupsCols ?? prefs.groupsCols,
    selectedGroupFilter: null,
  });
}

function syncActiveProfileToPreferencesStore(user: AuthUser): void {
  usePreferencesStore.setState({
    userProfile: {
      profileId: user.id,
      firstName: user.profile.firstName,
      lastName: user.profile.lastName,
      age: user.profile.age === null ? "" : String(user.profile.age),
      gender: user.profile.gender,
      avatarDataUrl: user.profile.avatarDataUrl ?? "",
    },
  });
}

/**
 * Synchronizes personalized dashboard preferences (layout, theme preset, fonts, group/segment
 * visual customizations, and user profile) separately per authenticated user ID.
 */
export function useUserPreferencesSync(): void {
  const activeSession = useAuthStore((s) => s.session);
  const activeUser = activeSession?.deviceGuest ? null : (activeSession?.user ?? null);
  const hydratedUserIdRef = useRef<string | null>(null);
  const isApplyingRemoteRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!activeUser) {
      const previousUserId = hydratedUserIdRef.current;

      if (previousUserId) {
        const currentProfile = usePreferencesStore.getState().userProfile;

        if (currentProfile.profileId === previousUserId) {
          usePreferencesStore.setState({ userProfile: { ...currentProfile, profileId: "" } });
        }
      }

      hydratedUserIdRef.current = null;

      if (saveTimerRef.current) {
        globalThis.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      return;
    }

    if (hydratedUserIdRef.current === activeUser.id) {
      syncActiveProfileToPreferencesStore(activeUser);

      return;
    }

    let cancelled = false;
    isApplyingRemoteRef.current = true;

    void fetchOwnUserPreferences()
      .then((res) => {
        if (cancelled) return;

        if (res.ok && res.data) {
          applySnapshotToStores(res.data, activeUser);
        } else {
          syncActiveProfileToPreferencesStore(activeUser);
          const initialSnapshot = collectCurrentPreferencesSnapshot(activeUser);
          void persistPreferencesSnapshot(initialSnapshot);
        }

        hydratedUserIdRef.current = activeUser.id;
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          const errorMessage = cause instanceof Error ? cause.message : String(cause);
          console.warn(
            "[Auth] Failed to load the signed-in user's dashboard preferences.",
            errorMessage,
          );
        }
      })
      .finally(() => {
        if (!cancelled) isApplyingRemoteRef.current = false;
      });

    return () => {
      cancelled = true;
      isApplyingRemoteRef.current = false;
    };
  }, [activeUser]);

  useEffect(() => {
    if (!activeUser) return;

    const unsubscribe = usePreferencesStore.subscribe(() => {
      if (isApplyingRemoteRef.current || hydratedUserIdRef.current !== activeUser.id) {
        return;
      }

      if (saveTimerRef.current) {
        globalThis.clearTimeout(saveTimerRef.current);
      }

      saveTimerRef.current = globalThis.setTimeout(() => {
        saveTimerRef.current = null;
        const snapshot = collectCurrentPreferencesSnapshot(activeUser);
        void persistPreferencesSnapshot(snapshot);
      }, PREFERENCES_SAVE_DEBOUNCE_MS);
    });

    return () => {
      unsubscribe();

      if (saveTimerRef.current) {
        globalThis.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [activeUser]);
}
