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
import { type DashboardFontId, DEFAULT_DASHBOARD_FONT } from "@/lib/fonts";
import {
  isJsonBoolean,
  isJsonNumber,
  isJsonObject,
  isJsonString,
  type JsonValue,
} from "@/lib/json";
import { type DecodedJson, isDecodedJson } from "../services/jsonBoundary";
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
import type {
  DailyIconAssignment,
  DailyIconDay,
  DailyIconKind,
  DailyIconProfileAssignments,
} from "./store/dailyIcons";
import { readSavedDisplayMode } from "./store/slices/createUiSlice";
import type { WorkspaceDisplayMode } from "./store/types";

/** Whether a value is a preferences snapshot object at all (not null, primitive or array). */
function isPreferencesSnapshotObject(value: DecodedJson): boolean {
  return isJsonObject(value) && !Array.isArray(value);
}

/**
 * Admits the persisted preferences value handed to `migrate`.
 *
 * The stored value is app-owned, but it comes back through localStorage/IndexedDB, which a
 * corrupted or older document can leave as `null`, a primitive or an array. Only an object is a
 * snapshot; anything else migrates from an empty one, so every default below applies.
 */
function readPersistedPreferences(value: DecodedJson): PersistedPreferencesSnapshot {
  // SAFETY: `isJsonObject` has established that the value is a plain object with JSON values;
  // `PersistedPreferencesSnapshot` is the same object read as the store's own optional fields,
  // and every field is re-read on its own below, so an absent or mistyped field cannot leak.
  return isPreferencesSnapshotObject(value) ? (value as PersistedPreferencesSnapshot) : {};
}

/**
 * The persisted preferences snapshot as `migrate` receives it.
 *
 * Everything is optional — older versions stored fewer fields — and the fields whose
 * representation changed are declared as JSON so they are decoded rather than trusted.
 */
interface PersistedPreferencesSnapshot
  extends Omit<
    Partial<PreferencesStoreState>,
    "animationsFps" | "notificationLevel" | "themeTransitionVariant" | "userProfile"
  > {
  animationsFps?: JsonValue;
  notificationLevel?: JsonValue;
  themeTransitionVariant?: JsonValue;
  userProfile?: JsonValue;
}

export type UserProfileGender = "" | "female" | "male" | "non-binary" | "prefer-not-to-say";

export interface UserProfile {
  /** Stable profile scope; authenticated sessions use the corresponding AuthUser ID. */
  profileId: string;
  firstName: string;
  lastName: string;
  age: number | null;
  gender: UserProfileGender;
  avatarDataUrl: string | null;
}

const USER_PROFILE_GENDERS = [
  "female",
  "male",
  "non-binary",
  "prefer-not-to-say",
] as const satisfies readonly UserProfileGender[];

/** Reads an optional stored age: a missing or non-numeric value means "not given". */
function readStoredAge(value: JsonValue | undefined): number | null {
  return isJsonNumber(value) && Number.isFinite(value) ? value : null;
}

/** Reads an optional stored avatar: only a non-empty data string is a usable avatar. */
function readStoredAvatar(value: JsonValue | undefined): string | null {
  return isJsonString(value) && value.length > 0 ? value : null;
}

/** Narrows a stored string to one of the genders this profile model understands. */
function isUserProfileGender(value: string): value is UserProfileGender {
  return USER_PROFILE_GENDERS.some((member) => member === value);
}

/** Reads one gender member from storage, falling back to "not stated". */
function readStoredGender(value: JsonValue | undefined): UserProfileGender {
  if (!isJsonString(value)) return "";

  return isUserProfileGender(value) ? value : "";
}

/**
 * Rebuilds the stored user profile from the persisted preferences snapshot.
 *
 * Zustand hands the migration an unvalidated JSON snapshot written by an older version of this
 * store, so every field is read on its own and falls back to the live default. A snapshot that
 * is not an object at all keeps the whole default profile.
 */
function readStoredUserProfile(raw: JsonValue | undefined): UserProfile {
  if (!isJsonObject(raw)) return DEFAULT_USER_PROFILE;

  return {
    profileId: isJsonString(raw.profileId) ? raw.profileId : DEFAULT_USER_PROFILE.profileId,
    firstName: isJsonString(raw.firstName) ? raw.firstName : DEFAULT_USER_PROFILE.firstName,
    lastName: isJsonString(raw.lastName) ? raw.lastName : DEFAULT_USER_PROFILE.lastName,
    age: readStoredAge(raw.age),
    gender: readStoredGender(raw.gender),
    avatarDataUrl: readStoredAvatar(raw.avatarDataUrl),
  };
}

const DEFAULT_USER_PROFILE: UserProfile = {
  profileId: "",
  firstName: "",
  lastName: "",
  age: null,
  gender: "",
  avatarDataUrl: null,
};

export interface SavedTrellisLayout {
  id: string;
  name: string;
  preset: TrellisLayoutPreset;
  document: LayoutDocument;
  updatedAt: number;
}

export interface SegmentPersonalization {
  backgroundColor?: string;
  accentColor?: string;
  sliderVariant?: SliderStylePreference;
}

export type GroupBackgroundPattern = "dots" | "grid" | "diagonal" | "stripes" | "crosshatch";

export type AnimationToggleEffect = "grain" | "block-fill" | "standard";

export interface GroupPersonalization {
  backgroundColor?: string;
  accentColor?: string;
  backgroundPattern?: GroupBackgroundPattern;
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
}

type VoicePreferenceChange = {
  [K in keyof VoicePreferences]: [key: K, value: VoicePreferences[K]];
}[keyof VoicePreferences];

export interface PreferencesStoreState extends VoicePreferences {
  /** Browser-local dashboard layout and appearance; never synchronized to the ESP/Cloudflare config. */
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
  /**
   * Browser-local notification visibility. `"all"` shows every in-app toast,
   * `"important"` keeps warnings, errors and toasts that carry an action, `"none"`
   * hides the stack entirely. Never synced to ESP32 or Cloudflare.
   */
  notificationsMode: NotificationDisplayMode;
  setNotificationsMode: (mode: NotificationDisplayMode) => void;
  animationToggleEffect: AnimationToggleEffect;
  setAnimationToggleEffect: (effect: AnimationToggleEffect) => void;
  /** Browser-local visibility preference for per-segment settings menus. */
  showSegmentSettingsMenus: boolean;
  setShowSegmentSettingsMenus: (enabled: boolean) => void;
  /** Browser-local appearance overrides keyed by stable segment id; never sent to Cloudflare or ESP32. */
  segmentPersonalizations: Record<string, SegmentPersonalization>;
  setSegmentPersonalization: (segmentId: string, updates: Partial<SegmentPersonalization>) => void;
  resetSegmentPersonalization: (segmentId: string) => void;
  /** Browser-local group appearance defaults; per-segment values override matching fields. */
  groupPersonalizations: Record<string, GroupPersonalization>;
  setGroupPersonalization: (groupName: string, updates: Partial<GroupPersonalization>) => void;
  resetGroupPersonalization: (groupName: string) => void;
  themeTransitionVariant: ThemeVariant;
  setThemeTransitionVariant: (variant: ThemeVariant) => void;
  resetThemeTransitionVariant: () => void;
  headerTitle: string;
  selectedFont: DashboardFontId;
  isSidebarCollapsed: boolean;
  manualSaveMode: boolean;
  hasMigratedLegacyDashboardSettings: boolean;
  /** Browser-local toggle for mobile/touch Vibration API haptic feedback. */
  hapticsEnabled: boolean;
  setHapticsEnabled: (enabled: boolean) => void;
  /** Browser-local toggle for Screen Wake Lock API (keeps wall-mounted tablets/phones awake). */
  wakeLockEnabled: boolean;
  setWakeLockEnabled: (enabled: boolean) => void;
  /** User-selected beUI motion slider design (`"auto"` picks the best variant per UI context). */
  sliderStyle: SliderStylePreference;
  setSliderStyle: (style: SliderStylePreference) => void;
  resetSliderStyle: () => void;
  setVoicePreference: (...change: VoicePreferenceChange) => void;
  /** User-saved custom Trellis workspace arrangements stored locally in the browser. */
  savedTrellisLayouts: SavedTrellisLayout[];
  /** Personal profile is local to this browser and never enters IoT/Cloudflare payloads. */
  userProfile: UserProfile;
  setUserProfile: (profile: UserProfile) => void;
  ensureUserProfileId: () => string;
  /** User-scoped icon references; image/GIF binaries stay in profile-qualified IndexedDB. */
  dailyIconAssignmentsByProfile: Record<string, DailyIconProfileAssignments>;
  dailyIconsEnabledByProfile: Record<string, boolean>;
  /** Per-profile opt-in for the animated Android home-screen widget; absent entries stay disabled. */
  animatedHomeWidgetEnabledByProfile: Record<string, boolean>;
  setDailyIconAssignment: (
    profileId: string,
    day: DailyIconDay,
    kind: DailyIconKind,
    assignment: DailyIconAssignment | null,
  ) => void;
  setDailyIconsEnabled: (profileId: string, enabled: boolean) => void;
  setAnimatedHomeWidgetEnabled: (profileId: string, enabled: boolean) => void;
  saveTrellisLayout: (input: {
    name: string;
    preset: TrellisLayoutPreset;
    document: LayoutDocument;
  }) => SavedTrellisLayout;
  deleteTrellisLayout: (id: string) => void;
}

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

    if (!isJsonObject(parsed) || !isJsonObject(parsed.state)) return null;
    const revision = parsed.revision ?? 0;

    if (!isJsonNumber(revision) || !Number.isSafeInteger(revision) || revision < 0) return null;

    if (parsed.version !== undefined && !isJsonNumber(parsed.version)) return null;

    // SAFETY: The Zustand envelope and object state were checked above; older versions still run migrate.
    return {
      state: parsed.state as Partial<PreferencesStoreState>,
      version: parsed.version,
      revision,
    };
  } catch {
    return null;
  }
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

/**
 * Dedicated Zustand 5 persisted store for strictly browser-local UX preferences
 * (layout, appearance, haptics, wake lock, slider style, & custom Trellis workspace snapshots).
 * Kept separate from `useIoTStore` so ESP32 / Cloudflare KV payloads remain 100% pure.
 */
function createLocalProfileId(): string {
  const randomId = globalThis.crypto?.randomUUID?.();

  return (
    "profile-" +
    (randomId ?? Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10))
  );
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

            if (!recommended) {
              set({ personaPlace: resolved });

              return;
            }

            set({ personaPlace: resolved, dashboardTheme: recommended });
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
          resetAccent4Cycle: () =>
            set({
              accent4Secondary: "#F59E0B",
              accent4CycleEnabled: false,
            }),
          darkBlackness: 70,
          lightWhiteness: 70,
          animationsEnabled: true,
          notificationsMode: "all",
          setNotificationsMode: (notificationsMode) => set({ notificationsMode }),
          animationToggleEffect: "grain",
          setAnimationToggleEffect: (animationToggleEffect) => set({ animationToggleEffect }),
          showSegmentSettingsMenus: true,
          setShowSegmentSettingsMenus: (showSegmentSettingsMenus) =>
            set({ showSegmentSettingsMenus }),
          segmentPersonalizations: {},
          setSegmentPersonalization: (segmentId, updates) =>
            set((state) => ({
              segmentPersonalizations: {
                ...state.segmentPersonalizations,
                [segmentId]: {
                  ...state.segmentPersonalizations[segmentId],
                  ...updates,
                },
              },
            })),
          resetSegmentPersonalization: (segmentId) =>
            set((state) => {
              const remaining = { ...state.segmentPersonalizations };
              delete remaining[segmentId];

              return { segmentPersonalizations: remaining };
            }),
          groupPersonalizations: {},
          setGroupPersonalization: (groupName, updates) =>
            set((state) => ({
              groupPersonalizations: {
                ...state.groupPersonalizations,
                [groupName]: {
                  ...state.groupPersonalizations[groupName],
                  ...updates,
                },
              },
            })),
          resetGroupPersonalization: (groupName) =>
            set((state) => {
              const remaining = { ...state.groupPersonalizations };
              delete remaining[groupName];

              return { groupPersonalizations: remaining };
            }),
          themeTransitionVariant: DEFAULT_THEME_VARIANT,
          setThemeTransitionVariant: (themeTransitionVariant) => set({ themeTransitionVariant }),
          resetThemeTransitionVariant: () => set({ themeTransitionVariant: DEFAULT_THEME_VARIANT }),
          headerTitle: "سامانه کنترل هوشمند IoT",
          selectedFont: DEFAULT_DASHBOARD_FONT,
          isSidebarCollapsed: false,
          manualSaveMode: false,
          hasMigratedLegacyDashboardSettings: false,

          hapticsEnabled: true,
          setHapticsEnabled: (hapticsEnabled) => set({ hapticsEnabled }),

          wakeLockEnabled: false,
          setWakeLockEnabled: (wakeLockEnabled) => set({ wakeLockEnabled }),

          sliderStyle: DEFAULT_SLIDER_STYLE,
          setSliderStyle: (style) => set({ sliderStyle: resolveSliderStyle(style) }),
          resetSliderStyle: () => set({ sliderStyle: DEFAULT_SLIDER_STYLE }),

          setVoicePreference: (key, value) => {
            writingVoicePreference = true;

            try {
              set({ [key]: value });
            } finally {
              writingVoicePreference = false;
            }
          },
          alwaysOnContinueWhenAppClosed: false,
          alwaysOnVoiceEnabled: true,
          voskGrammarBiasEnabled: true,
          alwaysOnWakeWordEnabled: true,
          alwaysOnWakeWord: "هی خانه",
          alwaysOnWakeFeedbackEnabled: true,
          alwaysOnSensitivity: "quiet",
          alwaysOnFeedbackNotification: true,
          alwaysOnConversationGuardEnabled: true,
          alwaysOnLowBatteryGuardEnabled: true,

          savedTrellisLayouts: [],
          userProfile: DEFAULT_USER_PROFILE,
          setUserProfile: (profile) =>
            set((state) => ({
              userProfile: {
                ...profile,
                profileId:
                  profile.profileId || state.userProfile.profileId || createLocalProfileId(),
              },
            })),
          ensureUserProfileId: () => {
            const current = get().userProfile;

            if (current.profileId) return current.profileId;
            const profileId = createLocalProfileId();
            set({ userProfile: { ...current, profileId } });

            return profileId;
          },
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
          saveTrellisLayout: ({ name, preset, document }) => {
            const trimmed = name.trim() || "چیدمان سفارشی";

            const entry: SavedTrellisLayout = {
              id: `trellis-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              name: trimmed,
              preset,
              document,
              updatedAt: Date.now(),
            };

            set((state) => {
              const filtered = state.savedTrellisLayouts.filter(
                (item) => item.name.trim() !== trimmed,
              );

              return {
                savedTrellisLayouts: [entry, ...filtered].slice(0, MAX_SAVED_TRELLIS_LAYOUTS),
              };
            });

            return entry;
          },

          deleteTrellisLayout: (id) =>
            set((state) => ({
              savedTrellisLayouts: state.savedTrellisLayouts.filter((item) => item.id !== id),
            })),
        }),
        {
          name: PREFERENCES_STORAGE_KEY,
          version: 16,
          migrate: (persistedState, version) => {
            const persisted = readPersistedPreferences(
              isDecodedJson(persistedState) ? persistedState : {},
            );

            const {
              animationsFps: _legacyAnimationsFps,
              notificationLevel: _legacyNotificationLevel,
              ...preferences
            } = persisted;

            void [_legacyAnimationsFps, _legacyNotificationLevel];

            const themeTransitionVariant =
              THEME_VARIANTS.find((variant) => variant === persisted.themeTransitionVariant) ??
              DEFAULT_THEME_VARIANT;

            const hasLegacyCustomTheme =
              (Boolean(persisted.accent3) && persisted.accent3?.toUpperCase() !== "#E5E7EB") ||
              (Boolean(persisted.accent4) && persisted.accent4?.toUpperCase() !== "#3B82F6") ||
              (persisted.darkBlackness !== undefined && persisted.darkBlackness !== 70) ||
              (persisted.lightWhiteness !== undefined && persisted.lightWhiteness !== 70);

            const themePreset = resolveDashboardThemePresetId(
              persisted.themePreset ?? (hasLegacyCustomTheme ? "custom" : DEFAULT_THEME_PRESET_ID),
            );

            const themeOverrides = isJsonObject(persisted.themeOverrides)
              ? persisted.themeOverrides
              : {};

            const dashboardTheme = resolveDashboardThemeId(persisted.dashboardTheme);
            const personaPlace = resolvePersonaPlace(persisted.personaPlace);

            const workspaceDisplayMode =
              persisted.workspaceDisplayMode === "grid" ||
              persisted.workspaceDisplayMode === "trellis" ||
              persisted.workspaceDisplayMode === "canvas" ||
              persisted.workspaceDisplayMode === "spatial"
                ? persisted.workspaceDisplayMode
                : readSavedDisplayMode();

            const userProfile = readStoredUserProfile(persisted.userProfile);

            const alwaysOnSensitivity =
              persisted.alwaysOnSensitivity === "quiet" ||
              persisted.alwaysOnSensitivity === "balanced" ||
              persisted.alwaysOnSensitivity === "noisy"
                ? persisted.alwaysOnSensitivity
                : "quiet";

            // SAFETY: Zustand persist supplies the stored partial snapshot here; merging it over current defaults reconstructs every required PreferencesStoreState field.
            return {
              ...preferences,
              themeTransitionVariant,
              dashboardTheme,
              personaPlace,
              workspaceDisplayMode,
              themePreset,
              themeOverrides,
              userProfile,
              dailyIconAssignmentsByProfile: isJsonObject(persisted.dailyIconAssignmentsByProfile)
                ? persisted.dailyIconAssignmentsByProfile
                : {},
              dailyIconsEnabledByProfile: isJsonObject(persisted.dailyIconsEnabledByProfile)
                ? persisted.dailyIconsEnabledByProfile
                : {},
              animatedHomeWidgetEnabledByProfile: isJsonObject(
                persisted.animatedHomeWidgetEnabledByProfile,
              )
                ? persisted.animatedHomeWidgetEnabledByProfile
                : {},
              alwaysOnContinueWhenAppClosed: persisted.alwaysOnContinueWhenAppClosed === true,
              alwaysOnVoiceEnabled: isJsonBoolean(persisted.alwaysOnVoiceEnabled)
                ? persisted.alwaysOnVoiceEnabled
                : true,
              voskGrammarBiasEnabled: isJsonBoolean(persisted.voskGrammarBiasEnabled)
                ? persisted.voskGrammarBiasEnabled
                : true,
              alwaysOnWakeWordEnabled: isJsonBoolean(persisted.alwaysOnWakeWordEnabled)
                ? persisted.alwaysOnWakeWordEnabled
                : true,
              alwaysOnWakeWord:
                isJsonString(persisted.alwaysOnWakeWord) &&
                persisted.alwaysOnWakeWord.trim().length > 0
                  ? persisted.alwaysOnWakeWord
                  : "هی خانه",
              alwaysOnWakeFeedbackEnabled: isJsonBoolean(persisted.alwaysOnWakeFeedbackEnabled)
                ? persisted.alwaysOnWakeFeedbackEnabled
                : true,
              alwaysOnSensitivity,
              ...(version < 16 && {
                alwaysOnVoiceEnabled: true,
                alwaysOnWakeWordEnabled: true,
                alwaysOnWakeWord: "هی خانه",
                alwaysOnSensitivity: "quiet" as const,
              }),
              alwaysOnFeedbackNotification: isJsonBoolean(persisted.alwaysOnFeedbackNotification)
                ? persisted.alwaysOnFeedbackNotification
                : true,
              alwaysOnConversationGuardEnabled: isJsonBoolean(
                persisted.alwaysOnConversationGuardEnabled,
              )
                ? persisted.alwaysOnConversationGuardEnabled
                : true,
              alwaysOnLowBatteryGuardEnabled: isJsonBoolean(
                persisted.alwaysOnLowBatteryGuardEnabled,
              )
                ? persisted.alwaysOnLowBatteryGuardEnabled
                : true,
              segmentPersonalizations: isJsonObject(persisted.segmentPersonalizations)
                ? persisted.segmentPersonalizations
                : {},
              groupPersonalizations: isJsonObject(persisted.groupPersonalizations)
                ? persisted.groupPersonalizations
                : {},
              notificationsMode: isNotificationDisplayMode(persisted.notificationsMode)
                ? persisted.notificationsMode
                : "all",
            } as PreferencesStoreState;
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
            notificationsMode: state.notificationsMode,
            animationToggleEffect: state.animationToggleEffect,
            showSegmentSettingsMenus: state.showSegmentSettingsMenus,
            segmentPersonalizations: state.segmentPersonalizations,
            groupPersonalizations: state.groupPersonalizations,
            themeTransitionVariant: state.themeTransitionVariant,
            headerTitle: state.headerTitle,
            selectedFont: state.selectedFont,
            isSidebarCollapsed: state.isSidebarCollapsed,
            manualSaveMode: state.manualSaveMode,
            hasMigratedLegacyDashboardSettings: state.hasMigratedLegacyDashboardSettings,
            hapticsEnabled: state.hapticsEnabled,
            wakeLockEnabled: state.wakeLockEnabled,
            sliderStyle: state.sliderStyle,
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
            savedTrellisLayouts: state.savedTrellisLayouts,
            userProfile: state.userProfile,
            dailyIconAssignmentsByProfile: state.dailyIconAssignmentsByProfile,
            dailyIconsEnabledByProfile: state.dailyIconsEnabledByProfile,
            animatedHomeWidgetEnabledByProfile: state.animatedHomeWidgetEnabledByProfile,
          }),
        },
      ),
    ),
    {
      name: "HomeControlPreferences",
      enabled: process.env.NODE_ENV === "development",
    },
  ),
);
