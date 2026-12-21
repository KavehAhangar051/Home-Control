import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import type { DashboardIconStyle } from "@/lib/dashboardIconStyles";
import type { DashboardFontId } from "@/lib/fonts";
import type { NotificationDisplayMode } from "@/lib/notifications/policy";
import type { SliderStylePreference } from "@/lib/sliderStyles";
import type {
  DailyIconProfileAssignments,
  GroupPersonalization,
  SavedTrellisLayout,
  SegmentPersonalization,
  UserProfile,
  WorkspaceDisplayMode,
} from "./store/types";

export interface PreferencesState {
  theme: "dark" | "light" | "system";
  themePreset: string;
  themeOverrides: Record<string, string>;
  themeTransitionVariant: string;
  isDark: boolean;
  accentColor: string;
  accent3: string;
  accent4: string;
  accent4Secondary: string;
  accent4CycleEnabled: boolean;
  darkBlackness: number;
  lightWhiteness: number;
  animationsEnabled: boolean;
  reduceMotion: boolean;
  fontId: DashboardFontId;
  selectedFont: DashboardFontId;
  iconStyle: DashboardIconStyle;
  dashboardIconStyle: DashboardIconStyle;
  sliderStyle: SliderStylePreference;
  notificationMode: NotificationDisplayMode;
  notificationsMode: NotificationDisplayMode;
  hapticsEnabled: boolean;
  soundEnabled: boolean;
  headerOrientation: "horizontal" | "vertical";
  headerTitle: string;
  isSidebarCollapsed: boolean;
  sidebarCollapsed: boolean;
  groupCols: number;
  groupsCols: number;
  groupsOrder: string[];
  groupConfigs: Record<string, Record<string, unknown>>;
  selectedGroup: string;
  manualSaveMode: boolean;
  workspaceDisplayMode: WorkspaceDisplayMode;
  savedTrellisLayouts: SavedTrellisLayout[];
  segmentOrderByGroup: Record<string, string[]>;
  showSegmentSettingsMenus: boolean;
  swipeGroupNavigationEnabled: boolean;
  alwaysOnWakeWord: boolean;
  voskGrammarBiasEnabled: boolean;
  wakeLockEnabled: boolean;
  userProfile: UserProfile;
  groupPersonalizations: Record<string, GroupPersonalization>;
  segmentPersonalizations: Record<string, SegmentPersonalization>;
  dailyIconProfiles: DailyIconProfileAssignments;
  dailyIconsEnabledByProfile: Record<string, boolean>;
  dailyIconAssignmentsByProfile: Record<string, Record<string, string>>;
  animatedHomeWidgetEnabledByProfile: Record<string, boolean>;
  hasSeenWelcome: boolean;
  customCursorEnabled: boolean;
  setTheme: (theme: "dark" | "light" | "system") => void;
  setThemePreset: (preset: string) => void;
  setAccentColor: (color: string) => void;
  setAnimationsEnabled: (enabled: boolean) => void;
  setFontId: (fontId: DashboardFontId) => void;
  setIconStyle: (style: DashboardIconStyle) => void;
  setSliderStyle: (style: SliderStylePreference) => void;
  setNotificationMode: (mode: NotificationDisplayMode) => void;
  setHeaderOrientation: (orientation: "horizontal" | "vertical") => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setGroupCols: (cols: number) => void;
  setSelectedGroup: (group: string) => void;
  setUserProfile: (patch: Partial<UserProfile>) => void;
  setHasSeenWelcome: (seen: boolean) => void;
}

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      theme: "dark",
      themePreset: "graphite",
      themeOverrides: {},
      themeTransitionVariant: "fade",
      isDark: true,
      accentColor: "#ededed",
      accent3: "#ededed",
      accent4: "#60a5fa",
      accent4Secondary: "#a78bfa",
      accent4CycleEnabled: false,
      darkBlackness: 0,
      lightWhiteness: 0,
      animationsEnabled: true,
      reduceMotion: false,
      fontId: "dana",
      selectedFont: "dana",
      iconStyle: "hugeicons",
      dashboardIconStyle: "hugeicons",
      sliderStyle: "auto",
      notificationMode: "all",
      notificationsMode: "all",
      hapticsEnabled: true,
      soundEnabled: false,
      headerOrientation: "vertical",
      headerTitle: "خانه هوشمند",
      isSidebarCollapsed: false,
      sidebarCollapsed: false,
      groupCols: 2,
      groupsCols: 2,
      groupsOrder: [],
      groupConfigs: {},
      selectedGroup: "همه",
      manualSaveMode: false,
      workspaceDisplayMode: "grid",
      savedTrellisLayouts: [],
      segmentOrderByGroup: {},
      showSegmentSettingsMenus: true,
      swipeGroupNavigationEnabled: false,
      alwaysOnWakeWord: false,
      voskGrammarBiasEnabled: false,
      wakeLockEnabled: false,
      userProfile: {
        name: "کاربر خانه هوشمند",
        displayName: "مدیر خانه",
        gender: "unspecified",
      },
      groupPersonalizations: {},
      segmentPersonalizations: {},
      dailyIconProfiles: {},
      dailyIconsEnabledByProfile: {},
      dailyIconAssignmentsByProfile: {},
      animatedHomeWidgetEnabledByProfile: {},
      hasSeenWelcome: true,
      customCursorEnabled: false,
      setTheme: (theme) => set({ theme, isDark: theme !== "light" }),
      setThemePreset: (themePreset) => set({ themePreset }),
      setAccentColor: (accentColor) => set({ accentColor, accent3: accentColor }),
      setAnimationsEnabled: (animationsEnabled) => set({ animationsEnabled }),
      setFontId: (fontId) => set({ fontId, selectedFont: fontId }),
      setIconStyle: (iconStyle) => set({ iconStyle, dashboardIconStyle: iconStyle }),
      setSliderStyle: (sliderStyle) => set({ sliderStyle }),
      setNotificationMode: (notificationMode) =>
        set({ notificationMode, notificationsMode: notificationMode }),
      setHeaderOrientation: (headerOrientation) => set({ headerOrientation }),
      setSidebarCollapsed: (sidebarCollapsed) =>
        set({ sidebarCollapsed, isSidebarCollapsed: sidebarCollapsed }),
      setGroupCols: (groupCols) => set({ groupCols, groupsCols: groupCols }),
      setSelectedGroup: (selectedGroup) => set({ selectedGroup }),
      setUserProfile: (patch) =>
        set((s) => ({ userProfile: { ...s.userProfile, ...patch } })),
      setHasSeenWelcome: (hasSeenWelcome) => set({ hasSeenWelcome }),
    }),
    {
      name: "home-control:preferences",
      skipHydration: false,
      storage: createJSONStorage<PreferencesState>(() =>
        typeof window !== "undefined" && window.localStorage
          ? window.localStorage
          : ({
              getItem: () => null,
              setItem: () => {},
              removeItem: () => {},
            } satisfies StateStorage),
      ),
    },
  ),
);
