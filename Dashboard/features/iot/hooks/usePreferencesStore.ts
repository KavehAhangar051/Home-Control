"use client";

import type { LayoutDocument } from "@danfessler/trellis-react";
import { create } from "zustand";
import { devtools, persist, type StorageValue, subscribeWithSelector } from "zustand/middleware";
import {
  type DashboardThemeId,
  DEFAULT_DASHBOARD_THEME,
  getPersonaRecommendation,
  resolveDashboardThemeId,
  resolvePersonaPlace,
} from "@/components/motion/dashboard-themes";
import {
  type DashboardThemeOverrides,
  type DashboardThemePresetId,
  DEFAULT_THEME_PRESET_ID,
  resolveDashboardThemePresetId,
} from "@/components/motion/theme-presets";
import {
  DEFAULT_THEME_VARIANT,
  THEME_VARIANTS,
  type ThemeVariant,
} from "@/components/motion/theme-toggle-config";
import type { TrellisLayoutPreset } from "@/features/iot/components/trellis/trellisLayout";
import { cancelIdleStorageWrite, scheduleIdleStorageWrite } from "@/lib/asyncScheduler";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import {
  type DashboardFontId,
  DEFAULT_DASHBOARD_BODY_SCALE,
  DEFAULT_DASHBOARD_FONT,
  DEFAULT_DASHBOARD_HEADING_SCALE,
  getStoredDashboardFont,
  resolveDashboardBodyScale,
  resolveDashboardFontId,
  resolveDashboardHeadingScale,
} from "@/lib/fonts";
import {
  DEFAULT_DASHBOARD_ICON_STYLE,
  DEFAULT_DASHBOARD_ICON_VARIANT,
  resolveDashboardIconStyle,
  resolveDashboardIconVariant,
  resolveLegacySolarIconVariant,
  type DashboardIconStyle,
  type DashboardIconVariant,
} from "@/lib/dashboardIconStyles";
import { isJsonBoolean, isJsonNumber, isJsonObject, isJsonString } from "@/lib/json";
import { readKvSync, removeKv, writeKvSync } from "@/lib/localDb/indexedKv";
import {
  isNotificationDisplayMode,
  type NotificationDisplayMode,
} from "@/lib/notifications/policy";
import {
  DEFAULT_SLIDER_STYLE,
  resolveSliderStyle,
  type SliderStylePreference,
} from "@/lib/sliderStyles";
import { type DecodedJson, type JsonRecord, isDecodedJson } from "../services/jsonBoundary";
import type {
  DailyIconAssignment,
  DailyIconDay,
  DailyIconKind,
  DailyIconProfileAssignments,
} from "./store/dailyIcons";
import { readSavedDisplayMode } from "./store/slices/createUiSlice";
import type { WorkspaceDisplayMode } from "./store/types";

export type UserProfileGender = "" | "female" | "male" | "non-binary" | "prefer-not-to-say";

export type AnimationToggleEffect = "grain" | "block-fill" | "standard";

export interface UserProfile {
  profileId: string;
  firstName: string;
  lastName: string;
  age: string;
  gender: UserProfileGender;
  avatarDataUrl: string;
}

export const DEFAULT_USER_PROFILE: UserProfile = {
  profileId: "",
  firstName: "",
  lastName: "",
  age: "",
  gender: "",
  avatarDataUrl: "",
};

export interface SegmentPersonalization {
  title?: string;
  icon?: string;
  accentColor?: string;
  backgroundColor?: string;
  sliderVariant?: SliderStylePreference;
}

export type GroupBackgroundPattern = "dots" | "grid" | "diagonal" | "stripes" | "crosshatch";

export interface GroupPersonalization {
  backgroundColor?: string;
  borderColor?: string;
  accentColor?: string;
  backgroundPattern?: GroupBackgroundPattern;
  /** Legacy persisted alias retained for backwards compatibility. */
  pattern?: string;
}

export interface SavedTrellisLayout {
  id: string;
  name: string;
  preset: TrellisLayoutPreset;
  document: LayoutDocument;
  updatedAt: number;
}

interface VoicePreferences {
  /** Local Android Vosk quality/always-on preferences (never synced to ESP32/Cloudflare). */
  alwaysOnContinueWhenAppClosed: boolean;
  alwaysOnVoiceEnabled: boolean;
  voskGrammarBiasEnabled: boolean;
  alwaysOnWakeWordEnabled: boolean;
  alwaysOnWakeWord: string;
  alwaysOnWakeFeedbackEnabled: boolean;
  alwaysOnSensitivity: "quiet" | "balanced" | "noisy";
  alwaysOnFeedbackNotification: boolean;
  alwaysOnConversationGuardEnabled: boolean;
  alwaysOnLowBatteryGuardEnabled: boolean;
  setVoicePreference: <K extends keyof Omit<VoicePreferences, "setVoicePreference">>(
    key: K,
    value: VoicePreferences[K],
  ) => void;
}

export interface PreferencesStoreState extends VoicePreferences {
  groupsOrder: string[];
  segmentOrderByGroup: Record<string, string[]>;
  groupConfigs: Record<string, { maxCols: number; icon?: string }>;
  groupsCols: number;
  workspaceDisplayMode: WorkspaceDisplayMode;
  themePreset: DashboardThemePresetId;
  themeOverrides: DashboardThemeOverrides;
  setThemePreset: (preset: DashboardThemePresetId) => void;
  setThemeOverride: (key: keyof DashboardThemeOverrides, value: string) => void;
  resetThemeOverrides: () => void;
  /**
   * Structural dashboard theme mode ("normal" | "pixel"). Browser-local,
   * orthogonal to the color preset layer — switching it never changes colors.
   */
  dashboardTheme: DashboardThemeId;
  setDashboardTheme: (theme: DashboardThemeId) => void;
  /** Place the user automates ("home" | "gaming-room" | ...). Drives the theme engine. */
  personaPlace: string;
  /** Selecting a persona applies the engine's recommended theme. */
  setPersonaPlace: (place: string) => void;
  /** Restores the theme engine defaults (normal theme, no persona). */
  resetDashboardTheme: () => void;
  isDark: boolean;
  accent3: string;
  accent4: string;
  accent4Secondary: string;
  accent4CycleEnabled: boolean;
  setAccent4Secondary: (color: string) => void;
  setAccent4CycleEnabled: (enabled: boolean) => void;
  resetAccent4Cycle: () => void;
  darkBlackness: number;
  lightWhiteness: number;
  animationsEnabled: boolean;
  animationToggleEffect: AnimationToggleEffect;
  setAnimationToggleEffect: (effect: AnimationToggleEffect) => void;
  themeTransitionVariant: ThemeVariant;
  setThemeTransitionVariant: (variant: ThemeVariant) => void;
  resetThemeTransitionVariant: () => void;
  headerTitle: string;
  selectedFont: DashboardFontId;
  headingScale: number;
  bodyScale: number;
  setHeadingScale: (scale: number) => void;
  setBodyScale: (scale: number) => void;
  resetFontScales: () => void;
  isSidebarCollapsed: boolean;
  manualSaveMode: boolean;
  hapticsEnabled: boolean;
  setHapticsEnabled: (enabled: boolean) => void;
  wakeLockEnabled: boolean;
  setWakeLockEnabled: (enabled: boolean) => void;
  sliderStyle: SliderStylePreference;
  setSliderStyle: (style: SliderStylePreference) => void;
  dashboardIconStyle: DashboardIconStyle;
  setDashboardIconStyle: (style: DashboardIconStyle) => void;
  resetDashboardIconStyle: () => void;
  dashboardIconVariant: DashboardIconVariant;
  setDashboardIconVariant: (variant: DashboardIconVariant) => void;
  resetDashboardIconVariant: () => void;
  resetSliderStyle: () => void;
  userProfile: UserProfile;
  ensureUserProfileId: () => string;
  setUserProfile: (profile: Partial<UserProfile>) => void;
  resetUserProfile: () => void;
  dailyIconAssignmentsByProfile: Record<string, DailyIconProfileAssignments>;
  dailyIconsEnabledByProfile: Record<string, boolean>;
  animatedHomeWidgetEnabledByProfile: Record<string, boolean>;
  setDailyIconAssignment: (
    profileId: string,
    day: DailyIconDay,
    kind: DailyIconKind,
    assignment: DailyIconAssignment | null,
  ) => void;
  setDailyIconsEnabled: (profileId: string, enabled: boolean) => void;
  setAnimatedHomeWidgetEnabled: (profileId: string, enabled: boolean) => void;
  segmentPersonalizations: Record<string, SegmentPersonalization>;
  groupPersonalizations: Record<string, GroupPersonalization>;
  setSegmentPersonalization: (segmentId: string, patch: SegmentPersonalization | null) => void;
  setGroupPersonalization: (groupName: string, patch: GroupPersonalization | null) => void;
  notificationsMode: NotificationDisplayMode;
  setNotificationsMode: (mode: NotificationDisplayMode) => void;
  showSegmentSettingsMenus: boolean;
  setShowSegmentSettingsMenus: (show: boolean) => void;
  /** When true, grid-workspace drag & drop for groups and segments is fully disabled and hidden. */
  dragDropLockEnabled: boolean;
  setDragDropLockEnabled: (locked: boolean) => void;
  /** Opt-in horizontal swipe navigation between group filters in the mobile grid workspace. */
  swipeGroupNavigationEnabled: boolean;
  setSwipeGroupNavigationEnabled: (enabled: boolean) => void;
  savedTrellisLayouts: SavedTrellisLayout[];
  /** Legacy backup marker; retained as optional for old backup type compatibility. */
  hasMigratedLegacyDashboardSettings?: boolean;
  saveTrellisLayout: (
    layout: Omit<SavedTrellisLayout, "id" | "updatedAt"> & { id?: string },
  ) => SavedTrellisLayout | null;
  deleteTrellisLayout: (id: string) => void;
}

type PersonaPlacePatch = Pick<PreferencesStoreState, "personaPlace"> &
  Partial<Pick<PreferencesStoreState, "dashboardTheme">>;

export const PREFERENCES_STORAGE_KEY = STORAGE_KEYS.PREFERENCES;
const MAX_SAVED_TRELLIS_LAYOUTS = 12;

type PreferenceSnapshot = StorageValue<Partial<PreferencesStoreState>> & { revision: number };

const pendingPreferenceWrites = new Map<string, PreferenceSnapshot>();
let lastRevision = 0;
let writingVoicePreference = false;

function decodeSnapshot(raw: string | null): PreferenceSnapshot | null {
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);

    if (!isJsonObject(parsed) || !isJsonObject(parsed["state"])) return null;
    const revision = parsed["revision"] ?? 0;

    if (!isJsonNumber(revision) || !Number.isSafeInteger(revision) || revision < 0) return null;

    if (parsed["version"] !== undefined && !isJsonNumber(parsed["version"])) return null;

    // SAFETY: The Zustand envelope and object state were checked above; older versions still run migrate.
    return {
      state: parsed["state"] as Partial<PreferencesStoreState>,
      ...(parsed["version"] !== undefined ? { version: parsed["version"] } : {}),
      revision,
    };
  } catch {
    return null;
  }
}

/**
 * Stores written before schema 18 seeded `hugeicons` as the dashboard icon default, so a
 * persisted `hugeicons` there is indistinguishable from an untouched default. Those move to
 * the current default (Phosphor) once; anything the user picked later is left alone.
 */
function resolveMigratedIconStyle(style: string, persistedVersion: number): string {
  return persistedVersion < 18 && style === "hugeicons" ? DEFAULT_DASHBOARD_ICON_STYLE : style;
}

const idlePreferenceStorage = {
  getItem: (name: string) => {
    const pending = pendingPreferenceWrites.get(name);

    if (pending) return pending;

    if (typeof window === "undefined") return null;

    let latest = decodeSnapshot(readKvSync(name));

    try {
      // The vault can finish after Zustand's first read. Compare on every rehydrate, not just boot.
      const mirror = decodeSnapshot(window.localStorage.getItem(STORAGE_KEYS.PREFERENCES_MIRROR));

      if (mirror && (!latest || mirror.revision > latest.revision)) latest = mirror;
    } catch {
      // A restricted WebView may still have an available KV backend.
    }

    lastRevision = Math.max(lastRevision, latest?.revision ?? 0);

    return latest;
  },
  setItem: (name: string, value: StorageValue<Partial<PreferencesStoreState>>) => {
    if (typeof window === "undefined") return;
    lastRevision = Math.max(Date.now(), lastRevision + 1);
    const snapshot = { ...value, revision: lastRevision };
    const serialized = JSON.stringify(snapshot);

    try {
      window.localStorage.setItem(STORAGE_KEYS.PREFERENCES_MIRROR, serialized);
    } catch {
      // A full or denied localStorage must not block IndexedDB/OPFS.
    }

    if (writingVoicePreference) {
      cancelIdleStorageWrite(name);
      pendingPreferenceWrites.delete(name);
      void writeKvSync(name, serialized);

      return;
    }

    pendingPreferenceWrites.set(name, snapshot);
    scheduleIdleStorageWrite(name, () => {
      pendingPreferenceWrites.delete(name);

      return serialized;
    });
  },
  removeItem: (name: string) => {
    pendingPreferenceWrites.delete(name);
    cancelIdleStorageWrite(name);

    if (typeof window === "undefined") return;

    try {
      window.localStorage.removeItem(STORAGE_KEYS.PREFERENCES_MIRROR);
    } catch {
      // Clear the vault even if the WebView blocks synchronous storage.
    }

    void removeKv(name);
  },
};

/** Keeps persisted values in their validated JSON domain until each preference is migrated. */
function readPersistedPreferences(raw: DecodedJson): Partial<JsonRecord> {
  // Persisted JSON can be null, primitive, or an array after interrupted/corrupt writes.
  // Only object payloads are eligible for field migration.
  const record = isJsonObject(raw) ? raw : {};

  return {
    groupsOrder: record["groupsOrder"],
    segmentOrderByGroup: record["segmentOrderByGroup"],
    groupConfigs: record["groupConfigs"],
    groupsCols: record["groupsCols"],
    workspaceDisplayMode: record["workspaceDisplayMode"],
    themePreset: record["themePreset"],
    themeOverrides: record["themeOverrides"],
    dashboardTheme: record["dashboardTheme"],
    personaPlace: record["personaPlace"],
    isDark: record["isDark"],
    accent3: record["accent3"],
    accent4: record["accent4"],
    accent4Secondary: record["accent4Secondary"],
    accent4CycleEnabled: record["accent4CycleEnabled"],
    darkBlackness: record["darkBlackness"],
    lightWhiteness: record["lightWhiteness"],
    animationsEnabled: record["animationsEnabled"],
    animationToggleEffect: record["animationToggleEffect"],
    themeTransitionVariant: record["themeTransitionVariant"],
    headerTitle: record["headerTitle"],
    selectedFont: record["selectedFont"],
    headingScale: record["headingScale"],
    bodyScale: record["bodyScale"],
    isSidebarCollapsed: record["isSidebarCollapsed"],
    manualSaveMode: record["manualSaveMode"],
    hapticsEnabled: record["hapticsEnabled"],
    wakeLockEnabled: record["wakeLockEnabled"],
    sliderStyle: record["sliderStyle"],
    dashboardIconStyle: record["dashboardIconStyle"] ?? record["dockIconStyle"],
    dashboardIconVariant: record["dashboardIconVariant"],
    userProfile: record["userProfile"],
    dailyIconAssignmentsByProfile: record["dailyIconAssignmentsByProfile"],
    dailyIconsEnabledByProfile: record["dailyIconsEnabledByProfile"],
    animatedHomeWidgetEnabledByProfile: record["animatedHomeWidgetEnabledByProfile"],
    alwaysOnContinueWhenAppClosed: record["alwaysOnContinueWhenAppClosed"],
    alwaysOnVoiceEnabled: record["alwaysOnVoiceEnabled"],
    voskGrammarBiasEnabled: record["voskGrammarBiasEnabled"],
    alwaysOnWakeWordEnabled: record["alwaysOnWakeWordEnabled"],
    alwaysOnWakeWord: record["alwaysOnWakeWord"],
    alwaysOnWakeFeedbackEnabled: record["alwaysOnWakeFeedbackEnabled"],
    alwaysOnSensitivity: record["alwaysOnSensitivity"],
    alwaysOnFeedbackNotification: record["alwaysOnFeedbackNotification"],
    alwaysOnConversationGuardEnabled: record["alwaysOnConversationGuardEnabled"],
    alwaysOnLowBatteryGuardEnabled: record["alwaysOnLowBatteryGuardEnabled"],
    segmentPersonalizations: record["segmentPersonalizations"],
    groupPersonalizations: record["groupPersonalizations"],
    notificationsMode: record["notificationsMode"],
    showSegmentSettingsMenus: record["showSegmentSettingsMenus"],
    dragDropLockEnabled: record["dragDropLockEnabled"],
    swipeGroupNavigationEnabled: record["swipeGroupNavigationEnabled"],
    savedTrellisLayouts: record["savedTrellisLayouts"],
  };
}

export const usePreferencesStore = create<PreferencesStoreState>()(
  devtools(
    subscribeWithSelector(
      persist(
        (set, get) => ({
          groupsOrder: [],
          segmentOrderByGroup: {},
          groupConfigs: {},
          groupsCols: 1,
          workspaceDisplayMode: readSavedDisplayMode(),
          themePreset: DEFAULT_THEME_PRESET_ID,
          themeOverrides: {},
          setThemePreset: (themePreset) => set({ themePreset, themeOverrides: {} }),
          setThemeOverride: (key, value) =>
            set((state) => ({
              themeOverrides: { ...state.themeOverrides, [key]: value },
            })),
          resetThemeOverrides: () => set({ themeOverrides: {} }),
          dashboardTheme: DEFAULT_DASHBOARD_THEME,
          setDashboardTheme: (dashboardTheme) => set({ dashboardTheme }),
          personaPlace: "",
          setPersonaPlace: (place) => {
            const resolved = resolvePersonaPlace(place);
            const recommended = getPersonaRecommendation(resolved);

            const next: PersonaPlacePatch = {
              personaPlace: resolved,
            };

            if (recommended) next.dashboardTheme = recommended;
            set(next);
          },
          resetDashboardTheme: () =>
            set({ dashboardTheme: DEFAULT_DASHBOARD_THEME, personaPlace: "" }),
          isDark: true,
          accent3: "#E5E7EB",
          accent4: "#3B82F6",
          accent4Secondary: "#F59E0B",
          accent4CycleEnabled: false,
          setAccent4Secondary: (accent4Secondary) => set({ accent4Secondary }),
          setAccent4CycleEnabled: (accent4CycleEnabled) => set({ accent4CycleEnabled }),
          resetAccent4Cycle: () => set({ accent4Secondary: "#F59E0B", accent4CycleEnabled: false }),
          darkBlackness: 70,
          lightWhiteness: 70,
          animationsEnabled: true,
          animationToggleEffect: "grain",
          setAnimationToggleEffect: (animationToggleEffect) => set({ animationToggleEffect }),
          themeTransitionVariant: DEFAULT_THEME_VARIANT,
          setThemeTransitionVariant: (themeTransitionVariant) => set({ themeTransitionVariant }),
          resetThemeTransitionVariant: () => set({ themeTransitionVariant: DEFAULT_THEME_VARIANT }),
          headerTitle: "کنترل هوشمند خانه",
          selectedFont: DEFAULT_DASHBOARD_FONT,
          headingScale: DEFAULT_DASHBOARD_HEADING_SCALE,
          bodyScale: DEFAULT_DASHBOARD_BODY_SCALE,
          setHeadingScale: (scale) => set({ headingScale: resolveDashboardHeadingScale(scale) }),
          setBodyScale: (scale) => set({ bodyScale: resolveDashboardBodyScale(scale) }),
          resetFontScales: () =>
            set({
              headingScale: DEFAULT_DASHBOARD_HEADING_SCALE,
              bodyScale: DEFAULT_DASHBOARD_BODY_SCALE,
            }),
          isSidebarCollapsed: false,
          manualSaveMode: false,
          hapticsEnabled: true,
          setHapticsEnabled: (hapticsEnabled) => set({ hapticsEnabled }),
          wakeLockEnabled: false,
          setWakeLockEnabled: (wakeLockEnabled) => set({ wakeLockEnabled }),
          sliderStyle: DEFAULT_SLIDER_STYLE,
          setSliderStyle: (style) => set({ sliderStyle: resolveSliderStyle(style) }),
          resetSliderStyle: () => set({ sliderStyle: DEFAULT_SLIDER_STYLE }),
          dashboardIconStyle: DEFAULT_DASHBOARD_ICON_STYLE,
          setDashboardIconStyle: (style) =>
            set({ dashboardIconStyle: resolveDashboardIconStyle(style) }),
          resetDashboardIconStyle: () => set({ dashboardIconStyle: DEFAULT_DASHBOARD_ICON_STYLE }),
          dashboardIconVariant: DEFAULT_DASHBOARD_ICON_VARIANT,
          setDashboardIconVariant: (variant) =>
            set({ dashboardIconVariant: resolveDashboardIconVariant(variant) }),
          resetDashboardIconVariant: () =>
            set({ dashboardIconVariant: DEFAULT_DASHBOARD_ICON_VARIANT }),

          setVoicePreference: (key, value) => {
            writingVoicePreference = true;

            try {
              set({ [key]: value });
            } finally {
              writingVoicePreference = false;
            }
          },
          alwaysOnContinueWhenAppClosed: true,
          alwaysOnVoiceEnabled: true,
          voskGrammarBiasEnabled: true,
          alwaysOnWakeWordEnabled: true,
          alwaysOnWakeWord: "هی خانه",
          alwaysOnWakeFeedbackEnabled: true,
          alwaysOnSensitivity: "balanced",
          alwaysOnFeedbackNotification: true,
          alwaysOnConversationGuardEnabled: true,
          alwaysOnLowBatteryGuardEnabled: true,
          userProfile: DEFAULT_USER_PROFILE,
          ensureUserProfileId: () => {
            const existing = get().userProfile.profileId;

            if (existing) return existing;

            const profileId =
              typeof crypto !== "undefined"
                ? crypto.randomUUID()
                : `profile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

            set((state) => ({
              userProfile: { ...state.userProfile, profileId },
            }));

            return profileId;
          },
          setUserProfile: (profile) =>
            set((state) => ({
              userProfile: {
                ...state.userProfile,
                ...profile,
              },
            })),
          resetUserProfile: () => set({ userProfile: DEFAULT_USER_PROFILE }),
          dailyIconAssignmentsByProfile: {},
          dailyIconsEnabledByProfile: {},
          animatedHomeWidgetEnabledByProfile: {},
          setDailyIconAssignment: (profileId, day, kind, assignment) => {
            if (!profileId) return;

            set((state) => {
              const profileAssignments = {
                ...state.dailyIconAssignmentsByProfile[profileId],
              };

              const dayAssignments = { ...profileAssignments[day] };

              if (assignment) dayAssignments[kind] = assignment;
              else delete dayAssignments[kind];

              if (Object.keys(dayAssignments).length > 0) profileAssignments[day] = dayAssignments;
              else delete profileAssignments[day];

              return {
                dailyIconAssignmentsByProfile: {
                  ...state.dailyIconAssignmentsByProfile,
                  [profileId]: profileAssignments,
                },
              };
            });
          },
          setDailyIconsEnabled: (profileId, enabled) => {
            if (!profileId) return;

            set((state) => ({
              dailyIconsEnabledByProfile: {
                ...state.dailyIconsEnabledByProfile,
                [profileId]: enabled,
              },
            }));
          },
          setAnimatedHomeWidgetEnabled: (profileId, enabled) => {
            if (!profileId) return;

            set((state) => ({
              animatedHomeWidgetEnabledByProfile: {
                ...state.animatedHomeWidgetEnabledByProfile,
                [profileId]: enabled,
              },
            }));
          },
          segmentPersonalizations: {},
          groupPersonalizations: {},
          setSegmentPersonalization: (segmentId, patch) => {
            if (!segmentId) return;

            set((state) => {
              const next = { ...state.segmentPersonalizations };

              if (!patch) {
                delete next[segmentId];
              } else {
                const current = next[segmentId] ?? {};
                const merged: SegmentPersonalization = { ...current, ...patch };

                if (!merged.title) delete merged.title;

                if (!merged.icon) delete merged.icon;

                if (!merged.accentColor) delete merged.accentColor;

                if (!merged.backgroundColor) delete merged.backgroundColor;

                if (!merged.sliderVariant) delete merged.sliderVariant;

                if (Object.keys(merged).length === 0) delete next[segmentId];
                else next[segmentId] = merged;
              }

              return { segmentPersonalizations: next };
            });
          },
          setGroupPersonalization: (groupName, patch) => {
            const key = groupName.trim();

            if (!key) return;

            set((state) => {
              const next = { ...state.groupPersonalizations };

              if (!patch) {
                delete next[key];
              } else {
                const current = next[key] ?? {};
                const merged: GroupPersonalization = { ...current, ...patch };

                if (!merged.backgroundColor) delete merged.backgroundColor;

                if (!merged.borderColor) delete merged.borderColor;

                if (!merged.accentColor) delete merged.accentColor;

                if (!merged.pattern || merged.pattern === "none") delete merged.pattern;

                if (!merged.backgroundPattern) delete merged.backgroundPattern;

                if (Object.keys(merged).length === 0) delete next[key];
                else next[key] = merged;
              }

              return { groupPersonalizations: next };
            });
          },
          notificationsMode: "all",
          setNotificationsMode: (notificationsMode) => set({ notificationsMode }),
          showSegmentSettingsMenus: true,
          setShowSegmentSettingsMenus: (showSegmentSettingsMenus) =>
            set({ showSegmentSettingsMenus }),
          dragDropLockEnabled: true,
          setDragDropLockEnabled: (dragDropLockEnabled) => set({ dragDropLockEnabled }),
          swipeGroupNavigationEnabled: false,
          setSwipeGroupNavigationEnabled: (swipeGroupNavigationEnabled) =>
            set({ swipeGroupNavigationEnabled }),
          savedTrellisLayouts: [],
          saveTrellisLayout: (layout) => {
            const trimmedName = layout.name.trim();

            if (!trimmedName) return null;

            const saved: SavedTrellisLayout = {
              id: layout.id ?? `layout-${Date.now()}`,
              name: trimmedName,
              preset: layout.preset,
              document: layout.document,
              updatedAt: Date.now(),
            };

            set((state) => {
              const filtered = state.savedTrellisLayouts.filter((item) => item.id !== saved.id);

              return {
                savedTrellisLayouts: [saved, ...filtered].slice(0, MAX_SAVED_TRELLIS_LAYOUTS),
              };
            });

            return saved;
          },
          deleteTrellisLayout: (id) =>
            set((state) => ({
              savedTrellisLayouts: state.savedTrellisLayouts.filter((item) => item.id !== id),
            })),
        }),
        {
          name: PREFERENCES_STORAGE_KEY,
          version: 19,
          migrate: (persistedState, version) => {
            const persisted = readPersistedPreferences(
              isDecodedJson(persistedState) ? persistedState : {},
            );

            const themeTransitionVariant =
              THEME_VARIANTS.find((variant) => variant === persisted["themeTransitionVariant"]) ??
              DEFAULT_THEME_VARIANT;

            const hasLegacyCustomTheme =
              (isJsonString(persisted["accent3"]) && persisted["accent3"].toUpperCase() !== "#E5E7EB") ||
              (isJsonString(persisted["accent4"]) && persisted["accent4"].toUpperCase() !== "#3B82F6") ||
              (persisted["darkBlackness"] !== undefined && persisted["darkBlackness"] !== 70) ||
              (persisted["lightWhiteness"] !== undefined && persisted["lightWhiteness"] !== 70);

            const themePreset = resolveDashboardThemePresetId(
              (isJsonString(persisted["themePreset"]) ? persisted["themePreset"] : undefined) ??
                (hasLegacyCustomTheme ? "custom" : DEFAULT_THEME_PRESET_ID),
            );

            const themeOverrides = isJsonObject(persisted["themeOverrides"])
              ? persisted["themeOverrides"]
              : {};

            const dashboardTheme = resolveDashboardThemeId(
              isJsonString(persisted["dashboardTheme"]) ? persisted["dashboardTheme"] : undefined,
            );

            const personaPlace = resolvePersonaPlace(
              isJsonString(persisted["personaPlace"]) ? persisted["personaPlace"] : undefined,
            );

            const workspaceDisplayMode =
              persisted["workspaceDisplayMode"] === "grid" ||
              persisted["workspaceDisplayMode"] === "trellis" ||
              persisted["workspaceDisplayMode"] === "canvas" ||
              persisted["workspaceDisplayMode"] === "spatial"
                ? persisted["workspaceDisplayMode"]
                : readSavedDisplayMode();

            const rawProfile = persisted["userProfile"];

            const userProfile: UserProfile = isJsonObject(rawProfile)
              ? {
                  profileId: isJsonString(rawProfile["profileId"]) ? rawProfile["profileId"] : "",
                  firstName: isJsonString(rawProfile["firstName"]) ? rawProfile["firstName"] : "",
                  lastName: isJsonString(rawProfile["lastName"]) ? rawProfile["lastName"] : "",
                  age: isJsonString(rawProfile["age"])
                    ? rawProfile["age"]
                    : isJsonNumber(rawProfile["age"])
                      ? String(rawProfile["age"])
                      : "",
                  gender:
                    rawProfile["gender"] === "female" ||
                    rawProfile["gender"] === "male" ||
                    rawProfile["gender"] === "non-binary" ||
                    rawProfile["gender"] === "prefer-not-to-say"
                      ? rawProfile["gender"]
                      : "",
                  avatarDataUrl: isJsonString(rawProfile["avatarDataUrl"])
                    ? rawProfile["avatarDataUrl"]
                    : "",
                }
              : DEFAULT_USER_PROFILE;

            const alwaysOnSensitivity =
              persisted["alwaysOnSensitivity"] === "quiet" ||
              persisted["alwaysOnSensitivity"] === "balanced" ||
              persisted["alwaysOnSensitivity"] === "noisy"
                ? persisted["alwaysOnSensitivity"]
                : "balanced";

            // Older builds persisted the font only in the standalone
            // `dashboard_font_family` KV entry. Carry that legacy value into the
            // snapshot while the dashboard no longer overwrites the live selection
            // from storage on every render.
            const selectedFont = isJsonString(persisted["selectedFont"])
              ? resolveDashboardFontId(persisted["selectedFont"])
              : getStoredDashboardFont();

            const persistedIconStyle = isJsonString(persisted["dashboardIconStyle"])
              ? resolveMigratedIconStyle(persisted["dashboardIconStyle"], version)
              : undefined;
            const migratedSolarVariant = resolveLegacySolarIconVariant(persistedIconStyle);

            // SAFETY: Zustand persist supplies the stored partial snapshot here; merging it over current defaults reconstructs every required PreferencesStoreState field.
            return {
              ...persisted,
              themeTransitionVariant,
              dashboardTheme,
              personaPlace,
              workspaceDisplayMode,
              themePreset,
              themeOverrides,
              selectedFont,
              headingScale: resolveDashboardHeadingScale(persisted["headingScale"]),
              bodyScale: resolveDashboardBodyScale(persisted["bodyScale"]),
              userProfile,
              dailyIconAssignmentsByProfile: isJsonObject(persisted["dailyIconAssignmentsByProfile"])
                ? persisted["dailyIconAssignmentsByProfile"]
                : {},
              dailyIconsEnabledByProfile: isJsonObject(persisted["dailyIconsEnabledByProfile"])
                ? persisted["dailyIconsEnabledByProfile"]
                : {},
              animatedHomeWidgetEnabledByProfile: isJsonObject(
                persisted["animatedHomeWidgetEnabledByProfile"],
              )
                ? persisted["animatedHomeWidgetEnabledByProfile"]
                : {},
              alwaysOnContinueWhenAppClosed: persisted["alwaysOnContinueWhenAppClosed"] !== false,
              alwaysOnVoiceEnabled: isJsonBoolean(persisted["alwaysOnVoiceEnabled"])
                ? persisted["alwaysOnVoiceEnabled"]
                : true,
              voskGrammarBiasEnabled: isJsonBoolean(persisted["voskGrammarBiasEnabled"])
                ? persisted["voskGrammarBiasEnabled"]
                : true,
              alwaysOnWakeWordEnabled: isJsonBoolean(persisted["alwaysOnWakeWordEnabled"])
                ? persisted["alwaysOnWakeWordEnabled"]
                : true,
              alwaysOnWakeWord:
                isJsonString(persisted["alwaysOnWakeWord"]) &&
                persisted["alwaysOnWakeWord"].trim().length > 0
                  ? persisted["alwaysOnWakeWord"]
                  : "هی خانه",
              alwaysOnWakeFeedbackEnabled: isJsonBoolean(persisted["alwaysOnWakeFeedbackEnabled"])
                ? persisted["alwaysOnWakeFeedbackEnabled"]
                : true,
              alwaysOnSensitivity,
              ...(version < 16 && {
                alwaysOnVoiceEnabled: true,
                alwaysOnWakeWordEnabled: true,
                alwaysOnWakeWord: "هی خانه",
                alwaysOnSensitivity: "quiet" as const,
              }),
              alwaysOnFeedbackNotification: isJsonBoolean(persisted["alwaysOnFeedbackNotification"])
                ? persisted["alwaysOnFeedbackNotification"]
                : true,
              alwaysOnConversationGuardEnabled: isJsonBoolean(
                persisted["alwaysOnConversationGuardEnabled"],
              )
                ? persisted["alwaysOnConversationGuardEnabled"]
                : true,
              alwaysOnLowBatteryGuardEnabled: isJsonBoolean(
                persisted["alwaysOnLowBatteryGuardEnabled"],
              )
                ? persisted["alwaysOnLowBatteryGuardEnabled"]
                : true,
              segmentPersonalizations: isJsonObject(persisted["segmentPersonalizations"])
                ? persisted["segmentPersonalizations"]
                : {},
              groupPersonalizations: isJsonObject(persisted["groupPersonalizations"])
                ? persisted["groupPersonalizations"]
                : {},
              notificationsMode: isNotificationDisplayMode(persisted["notificationsMode"])
                ? persisted["notificationsMode"]
                : "all",
              showSegmentSettingsMenus: isJsonBoolean(persisted["showSegmentSettingsMenus"])
                ? persisted["showSegmentSettingsMenus"]
                : true,
              dragDropLockEnabled: isJsonBoolean(persisted["dragDropLockEnabled"])
                ? persisted["dragDropLockEnabled"]
                : true,
              swipeGroupNavigationEnabled: isJsonBoolean(persisted["swipeGroupNavigationEnabled"])
                ? persisted["swipeGroupNavigationEnabled"]
                : false,
              animationToggleEffect:
                persisted["animationToggleEffect"] === "grain" ||
                persisted["animationToggleEffect"] === "block-fill" ||
                persisted["animationToggleEffect"] === "standard"
                  ? persisted["animationToggleEffect"]
                  : "grain",
              sliderStyle: resolveSliderStyle(
                isJsonString(persisted["sliderStyle"]) ? persisted["sliderStyle"] : undefined,
              ),
              dashboardIconStyle: resolveDashboardIconStyle(persistedIconStyle),
              dashboardIconVariant:
                migratedSolarVariant ??
                resolveDashboardIconVariant(
                  isJsonString(persisted["dashboardIconVariant"])
                    ? persisted["dashboardIconVariant"]
                    : undefined,
                ),
            } as Partial<PreferencesStoreState>;
          },
          storage: idlePreferenceStorage,
          partialize: (state) => ({
            groupsOrder: state.groupsOrder,
            segmentOrderByGroup: state.segmentOrderByGroup,
            groupConfigs: state.groupConfigs,
            groupsCols: state.groupsCols,
            workspaceDisplayMode: state.workspaceDisplayMode,
            themePreset: state.themePreset,
            themeOverrides: state.themeOverrides,
            dashboardTheme: state.dashboardTheme,
            personaPlace: state.personaPlace,
            isDark: state.isDark,
            accent3: state.accent3,
            accent4: state.accent4,
            accent4Secondary: state.accent4Secondary,
            accent4CycleEnabled: state.accent4CycleEnabled,
            darkBlackness: state.darkBlackness,
            lightWhiteness: state.lightWhiteness,
            animationsEnabled: state.animationsEnabled,
            animationToggleEffect: state.animationToggleEffect,
            themeTransitionVariant: state.themeTransitionVariant,
            headerTitle: state.headerTitle,
            selectedFont: state.selectedFont,
            headingScale: state.headingScale,
            bodyScale: state.bodyScale,
            isSidebarCollapsed: state.isSidebarCollapsed,
            manualSaveMode: state.manualSaveMode,
            hapticsEnabled: state.hapticsEnabled,
            wakeLockEnabled: state.wakeLockEnabled,
            sliderStyle: state.sliderStyle,
            dashboardIconStyle: state.dashboardIconStyle,
            dashboardIconVariant: state.dashboardIconVariant,
            userProfile: state.userProfile,
            dailyIconAssignmentsByProfile: state.dailyIconAssignmentsByProfile,
            dailyIconsEnabledByProfile: state.dailyIconsEnabledByProfile,
            animatedHomeWidgetEnabledByProfile: state.animatedHomeWidgetEnabledByProfile,
            alwaysOnContinueWhenAppClosed: state.alwaysOnContinueWhenAppClosed,
            alwaysOnVoiceEnabled: state.alwaysOnVoiceEnabled,
            voskGrammarBiasEnabled: state.voskGrammarBiasEnabled,
            alwaysOnWakeWordEnabled: state.alwaysOnWakeWordEnabled,
            alwaysOnWakeWord: state.alwaysOnWakeWord,
            alwaysOnWakeFeedbackEnabled: state.alwaysOnWakeFeedbackEnabled,
            alwaysOnSensitivity: state.alwaysOnSensitivity,
            alwaysOnFeedbackNotification: state.alwaysOnFeedbackNotification,
            alwaysOnConversationGuardEnabled: state.alwaysOnConversationGuardEnabled,
            alwaysOnLowBatteryGuardEnabled: state.alwaysOnLowBatteryGuardEnabled,
            segmentPersonalizations: state.segmentPersonalizations,
            groupPersonalizations: state.groupPersonalizations,
            notificationsMode: state.notificationsMode,
            showSegmentSettingsMenus: state.showSegmentSettingsMenus,
            dragDropLockEnabled: state.dragDropLockEnabled,
            swipeGroupNavigationEnabled: state.swipeGroupNavigationEnabled,
            savedTrellisLayouts: state.savedTrellisLayouts,
          }),
        },
      ),
    ),
    { name: "HomeControlPreferencesStore" },
  ),
);
