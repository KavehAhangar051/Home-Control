import { create } from "zustand";
import type {
  Automation,
  AuxNodeConfig,
  CompositeDevice,
  HwModuleConfig,
  Macro,
  SavedTrellisLayout,
  Segment,
  VoiceCommand,
  WorkspaceDisplayMode,
  WorkspaceView,
} from "./store/types";

export interface IoTStoreState {
  segments: Segment[];
  groups: string[];
  groupsOrder: string[];
  groupConfigs: Record<string, Record<string, unknown>>;
  macros: Macro[];
  automations: Automation[];
  auxNodes: AuxNodeConfig[];
  compositeDevices: CompositeDevice[];
  hwModules: HwModuleConfig[];
  voiceCommands: VoiceCommand[];
  savedTrellisLayouts: SavedTrellisLayout[];
  workspaceDisplayMode: WorkspaceDisplayMode;
  activeWorkspaceView: WorkspaceView;
  activeSettingsTab: string;
  activeModulesTab: string;
  activeAutomationsTab: string;
  activeEasySetupTab: string;
  activeLightingTab: string;
  activeSegmentId: string | null;
  activeGroupId: string | null;
  selectedGroup: string;
  selectedGroupFilter: string;
  groupCols: number;
  groupsCols: number;
  headerTitle: string;
  isDark: boolean;
  isLocal: boolean;
  isSidebarCollapsed: boolean;
  isAutomationsMenuOpen: boolean;
  isAuxNodeModalOpen: boolean;
  isMenuOpen: boolean;
  animationsEnabled: boolean;
  manualSaveMode: boolean;
  unsavedChangesCount: number;
  accent3: string;
  accent4: string;
  darkBlackness: number;
  lightWhiteness: number;
  selectedFont: string;
  toast: { id?: string; message?: string; type?: string; [key: string]: unknown } | null;
  connected: boolean;
  wsConnected: boolean;
  mqttConnected: boolean;
  bleConnected: boolean;
  demoMode: boolean;
  lowDataMode: boolean;
  loading: boolean;
  lastSyncedAt: number | null;
  pinStates: Record<string, boolean | number>;
  pinsState: Record<string, boolean>;
  pinsAnalogValue: Record<string, number>;
  pinsLastNonZeroValue: Record<string, number>;
  pinsPwmResolution: Record<string, number>;
  autoOffRemaining: Record<string, number>;
  segmentOrderByGroup: Record<string, string[]>;
  telemetry: {
    temperature: number;
    humidity: number;
    powerKw: number;
    energyTodayKwh: number;
    airQualityAqi: number;
  };
  toggleSegment: (id: string) => void;
  setSegmentState: (id: string, state: boolean | number) => void;
  setSegmentValue: (id: string, value: number) => void;
  setSegments: (segments: Segment[]) => void;
  addSegment: (segment: Segment) => void;
  updateSegment: (id: string, patch: Partial<Segment>) => void;
  deleteSegment: (id: string) => void;
  setAutomations: (automations: Automation[]) => void;
  addAutomation: (automation: Automation) => void;
  updateAutomation: (id: string, patch: Partial<Automation>) => void;
  deleteAutomation: (id: string) => void;
  toggleAutomation: (id: string) => void;
  setMacros: (macros: Macro[]) => void;
  addMacro: (macro: Macro) => void;
  executeMacro: (id: string) => void;
  deleteMacro: (id: string) => void;
  setAuxNodes: (nodes: AuxNodeConfig[]) => void;
  setCompositeDevices: (devices: CompositeDevice[]) => void;
  setHwModules: (modules: HwModuleConfig[]) => void;
  setVoiceCommands: (cmds: VoiceCommand[]) => void;
  setGroupConfigs: (configs: Record<string, Record<string, unknown>>) => void;
  setGroupsOrder: (order: string[]) => void;
  setGroupsCols: (cols: number) => void;
  setGroupCols: (cols: number) => void;
  setSelectedGroup: (group: string) => void;
  setSelectedGroupFilter: (group: string) => void;
  setSegmentOrderByGroup: (order: Record<string, string[]>) => void;
  setWorkspaceDisplayMode: (mode: WorkspaceDisplayMode) => void;
  setActiveWorkspaceView: (view: WorkspaceView) => void;
  setActiveSettingsTab: (tab: string) => void;
  setActiveModulesTab: (tab: string) => void;
  setActiveAutomationsTab: (tab: string) => void;
  setActiveEasySetupTab: (tab: string) => void;
  setHeaderTitle: (title: string) => void;
  setIsDark: (isDark: boolean) => void;
  toggleTheme: () => void;
  setAnimationsEnabled: (enabled: boolean) => void;
  setIsSidebarCollapsed: (collapsed: boolean) => void;
  setIsAutomationsMenuOpen: (open: boolean) => void;
  setIsMenuOpen: (open: boolean) => void;
  openAuxNodeModal: () => void;
  closeAuxNodeModal: () => void;
  openCompositeDeviceEditor: (id?: string | null) => void;
  setManualSaveMode: (enabled: boolean) => void;
  setLowDataMode: (enabled: boolean) => void;
  setPinsState: (next: Record<string, boolean>) => void;
  setPinsAnalogValue: (next: Record<string, number>) => void;
  setPinsLastNonZeroValue: (next: Record<string, number>) => void;
  setPinsPwmResolution: (next: Record<string, number>) => void;
  setAutoOffRemaining: (next: Record<string, number>) => void;
  showToast: (toast: unknown, type?: string) => void;
  clearToast: () => void;
}

const DEMO_GROUPS = ["پذیرایی", "آشپزخانه", "اتاق کار", "امنیت", "سنسورها"];

const DEMO_SEGMENTS: Segment[] = [
  {
    id: "seg-living-main",
    name: "چراغ اصلی پذیرایی",
    title: "چراغ اصلی پذیرایی",
    group: "پذیرایی",
    pin: 12,
    type: "light",
    category: "light",
    state: true,
    value: 80,
    icon: "lightbulb",
    description: "نورپردازی سقفی اصلی",
  },
  {
    id: "seg-living-ambient",
    name: "نور مخفی دکوراتیو",
    title: "نور مخفی دکوراتیو",
    group: "پذیرایی",
    pin: 13,
    type: "dimmer",
    category: "light",
    state: true,
    value: 45,
    icon: "sun",
    description: "دیمر PWM نورپردازی نرم",
  },
  {
    id: "seg-kitchen-lights",
    name: "روشنایی آشپزخانه",
    title: "روشنایی آشپزخانه",
    group: "آشپزخانه",
    pin: 14,
    type: "light",
    category: "light",
    state: false,
    value: 100,
    icon: "lightbulb",
  },
  {
    id: "seg-fan-living",
    name: "تهویه هوشمند",
    title: "تهویه هوشمند",
    group: "پذیرایی",
    pin: 27,
    type: "fan",
    category: "fan",
    state: true,
    value: 38,
    icon: "fan",
  },
  {
    id: "seg-front-door",
    name: "قفل درب ورودی",
    title: "قفل درب ورودی",
    group: "امنیت",
    pin: 25,
    type: "lock",
    category: "lock",
    state: true,
    icon: "lock",
    description: "قفل خودکار فعال است",
  },
  {
    id: "seg-temp-living",
    name: "دمای سالن",
    title: "دمای سالن",
    group: "سنسورها",
    pin: 34,
    type: "analog_input",
    state: 21.5,
    value: 21.5,
    unit: "°C",
    icon: "thermometer",
  },
  {
    id: "seg-humidity-living",
    name: "رطوبت محیط",
    title: "رطوبت محیط",
    group: "سنسورها",
    pin: 35,
    type: "analog_input",
    state: 48,
    value: 48,
    unit: "%",
    icon: "droplet",
  },
  {
    id: "seg-study-desk",
    name: "چراغ میز کار",
    title: "چراغ میز کار",
    group: "اتاق کار",
    pin: 26,
    type: "light",
    category: "light",
    state: true,
    value: 70,
    icon: "lamp",
  },
];

const DEMO_MACROS: Macro[] = [
  {
    id: "macro-evening",
    name: "حالت عصرگاهی",
    title: "حالت عصرگاهی",
    icon: "moon",
    description: "نور ملایم پذیرایی و خاموشی آشپزخانه",
    showInSidebar: true,
    actions: [
      { segmentId: "seg-living-main", action: "on", value: 40 },
      { segmentId: "seg-living-ambient", action: "on", value: 65 },
      { segmentId: "seg-kitchen-lights", action: "off" },
    ],
  },
  {
    id: "macro-all-off",
    name: "خروج از خانه",
    title: "خروج از خانه",
    icon: "power",
    description: "خاموش کردن چراغ‌ها و قفل درب ورودی",
    showInSidebar: true,
    actions: [
      { segmentId: "seg-living-main", action: "off" },
      { segmentId: "seg-living-ambient", action: "off" },
      { segmentId: "seg-kitchen-lights", action: "off" },
      { segmentId: "seg-study-desk", action: "off" },
      { segmentId: "seg-front-door", action: "on" },
    ],
  },
];

const DEMO_AUTOMATIONS: Automation[] = [
  {
    id: "auto-sunset",
    title: "روشن‌سازی غروب",
    enabled: true,
    type: "schedule",
    time: "18:45",
    days: [0, 1, 2, 3, 4, 5, 6],
    actions: [{ segmentId: "seg-living-ambient", action: "on", value: 60 }],
  },
  {
    id: "auto-night-lock",
    title: "قفل ایمنی شبانه",
    enabled: true,
    type: "schedule",
    time: "23:30",
    days: [0, 1, 2, 3, 4, 5, 6],
    actions: [{ segmentId: "seg-front-door", action: "on" }],
  },
];

export const useIoTStore = create<IoTStoreState>((set, get) => ({
  segments: DEMO_SEGMENTS,
  groups: ["همه", ...DEMO_GROUPS],
  groupsOrder: DEMO_GROUPS,
  groupConfigs: {},
  macros: DEMO_MACROS,
  automations: DEMO_AUTOMATIONS,
  auxNodes: [],
  compositeDevices: [],
  hwModules: [
    { id: "mod-esp32-main", name: "کنترلر اصلی ESP32", type: "esp32", enabled: true, pins: [12, 13, 14, 25, 26, 27, 34, 35] },
  ],
  voiceCommands: [],
  savedTrellisLayouts: [],
  workspaceDisplayMode: "grid",
  activeWorkspaceView: "home",
  activeSettingsTab: "layout",
  activeModulesTab: "modules",
  activeAutomationsTab: "list",
  activeEasySetupTab: "overview",
  activeLightingTab: "effects",
  activeSegmentId: null,
  activeGroupId: null,
  selectedGroup: "همه",
  selectedGroupFilter: "همه",
  groupCols: 2,
  groupsCols: 2,
  headerTitle: "خانه هوشمند",
  isDark: true,
  isLocal: true,
  isSidebarCollapsed: false,
  isAutomationsMenuOpen: false,
  isAuxNodeModalOpen: false,
  isMenuOpen: false,
  animationsEnabled: true,
  manualSaveMode: false,
  unsavedChangesCount: 0,
  accent3: "#ededed",
  accent4: "#60a5fa",
  darkBlackness: 0,
  lightWhiteness: 0,
  selectedFont: "dana",
  toast: null,
  connected: true,
  wsConnected: false,
  mqttConnected: false,
  bleConnected: false,
  demoMode: true,
  lowDataMode: false,
  loading: false,
  lastSyncedAt: Date.now(),
  pinStates: { "12": true, "13": true, "14": false, "25": true, "26": true, "27": true, "34": 21.5, "35": 48 },
  pinsState: { "12": true, "13": true, "14": false, "25": true, "26": true, "27": true },
  pinsAnalogValue: { "12": 204, "13": 115, "26": 178, "27": 97, "34": 21.5, "35": 48 },
  pinsLastNonZeroValue: { "12": 204, "13": 115, "14": 255, "26": 178, "27": 97 },
  pinsPwmResolution: { "12": 8, "13": 8, "26": 8, "27": 8 },
  autoOffRemaining: {},
  segmentOrderByGroup: {},
  telemetry: {
    temperature: 21.5,
    humidity: 48,
    powerKw: 2.4,
    energyTodayKwh: 14.2,
    airQualityAqi: 32,
  },
  toggleSegment: (id) =>
    set((s) => ({
      segments: s.segments.map((seg) =>
        seg.id === id
          ? { ...seg, state: typeof seg.state === "boolean" ? !seg.state : seg.state > 0 ? 0 : 1 }
          : seg,
      ),
    })),
  setSegmentState: (id, state) =>
    set((s) => ({
      segments: s.segments.map((seg) => (seg.id === id ? { ...seg, state } : seg)),
    })),
  setSegmentValue: (id, value) =>
    set((s) => ({
      segments: s.segments.map((seg) =>
        seg.id === id ? { ...seg, value, state: value > 0 } : seg,
      ),
    })),
  setSegments: (segments) => set({ segments }),
  addSegment: (segment) => set((s) => ({ segments: [...s.segments, segment] })),
  updateSegment: (id, patch) =>
    set((s) => ({
      segments: s.segments.map((seg) => (seg.id === id ? { ...seg, ...patch } : seg)),
    })),
  deleteSegment: (id) => set((s) => ({ segments: s.segments.filter((seg) => seg.id !== id) })),
  setAutomations: (automations) => set({ automations }),
  addAutomation: (automation) => set((s) => ({ automations: [...s.automations, automation] })),
  updateAutomation: (id, patch) =>
    set((s) => ({
      automations: s.automations.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    })),
  deleteAutomation: (id) =>
    set((s) => ({ automations: s.automations.filter((a) => a.id !== id) })),
  toggleAutomation: (id) =>
    set((s) => ({
      automations: s.automations.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a)),
    })),
  setMacros: (macros) => set({ macros }),
  addMacro: (macro) => set((s) => ({ macros: [...s.macros, macro] })),
  executeMacro: (id) => {
    const macro = get().macros.find((m) => m.id === id);
    if (!macro) return;
    set((s) => ({
      segments: s.segments.map((seg) => {
        const act = macro.actions.find((a) => a.segmentId === seg.id);
        if (!act) return seg;
        if (act.action === "off") return { ...seg, state: false };
        if (act.action === "on")
          return {
            ...seg,
            state: true,
            value: typeof act.value === "number" ? act.value : seg.value,
          };
        if (act.action === "toggle") return { ...seg, state: !seg.state };
        return seg;
      }),
    }));
  },
  deleteMacro: (id) => set((s) => ({ macros: s.macros.filter((m) => m.id !== id) })),
  setAuxNodes: (auxNodes) => set({ auxNodes }),
  setCompositeDevices: (compositeDevices) => set({ compositeDevices }),
  setHwModules: (hwModules) => set({ hwModules }),
  setVoiceCommands: (voiceCommands) => set({ voiceCommands }),
  setGroupConfigs: (groupConfigs) => set({ groupConfigs }),
  setGroupsOrder: (groupsOrder) => set({ groupsOrder }),
  setGroupsCols: (cols) => set({ groupsCols: cols, groupCols: cols }),
  setGroupCols: (cols) => set({ groupCols: cols, groupsCols: cols }),
  setSelectedGroup: (group) => set({ selectedGroup: group, selectedGroupFilter: group }),
  setSelectedGroupFilter: (group) => set({ selectedGroupFilter: group, selectedGroup: group }),
  setSegmentOrderByGroup: (segmentOrderByGroup) => set({ segmentOrderByGroup }),
  setWorkspaceDisplayMode: (workspaceDisplayMode) => set({ workspaceDisplayMode }),
  setActiveWorkspaceView: (activeWorkspaceView) => set({ activeWorkspaceView }),
  setActiveSettingsTab: (activeSettingsTab) => set({ activeSettingsTab }),
  setActiveModulesTab: (activeModulesTab) => set({ activeModulesTab }),
  setActiveAutomationsTab: (activeAutomationsTab) => set({ activeAutomationsTab }),
  setActiveEasySetupTab: (activeEasySetupTab) => set({ activeEasySetupTab }),
  setHeaderTitle: (headerTitle) => set({ headerTitle }),
  setIsDark: (isDark) => set({ isDark }),
  toggleTheme: () => set((s) => ({ isDark: !s.isDark })),
  setAnimationsEnabled: (animationsEnabled) => set({ animationsEnabled }),
  setIsSidebarCollapsed: (isSidebarCollapsed) => set({ isSidebarCollapsed }),
  setIsAutomationsMenuOpen: (isAutomationsMenuOpen) => set({ isAutomationsMenuOpen }),
  setIsMenuOpen: (isMenuOpen) => set({ isMenuOpen }),
  openAuxNodeModal: () => set({ isAuxNodeModalOpen: true }),
  closeAuxNodeModal: () => set({ isAuxNodeModalOpen: false }),
  openCompositeDeviceEditor: () => {},
  setManualSaveMode: (manualSaveMode) => set({ manualSaveMode }),
  setLowDataMode: (lowDataMode) => set({ lowDataMode }),
  setPinsState: (pinsState) => set({ pinsState }),
  setPinsAnalogValue: (pinsAnalogValue) => set({ pinsAnalogValue }),
  setPinsLastNonZeroValue: (pinsLastNonZeroValue) => set({ pinsLastNonZeroValue }),
  setPinsPwmResolution: (pinsPwmResolution) => set({ pinsPwmResolution }),
  setAutoOffRemaining: (autoOffRemaining) => set({ autoOffRemaining }),
  showToast: (toast, type) =>
    set({
      toast:
        typeof toast === "string"
          ? { id: String(Date.now()), message: toast, type }
          : (toast as Record<string, unknown>),
    }),
  clearToast: () => set({ toast: null }),
}));
