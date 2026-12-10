import {
  CalendarPlus,
  Cpu,
  Download,
  Gauge,
  GitBranch,
  Layers,
  LayoutGrid,
  LayoutList,
  ListChecks,
  type LucideIcon,
  Lightbulb as LucideLightbulb,
  Mic,
  PackagePlus,
  Paintbrush,
  Palette,
  Radio,
  Sparkles,
  Volume2,
  Wifi,
  Workflow,
  Zap,
} from "lucide-react";

export type ModulesTabId = "add" | "hw-modules" | "devices" | "list" | "customize";

export interface ModulesTabMeta {
  id: ModulesTabId;
  title: string;
  compactTitle: string;
  icon: LucideIcon;
}

export const MODULES_TABS: readonly ModulesTabMeta[] = [
  { id: "add", title: "افزودن قطعه جدید", compactTitle: "افزودن قطعه", icon: PackagePlus },
  { id: "hw-modules", title: "ماژول‌های آماده", compactTitle: "ماژول‌ها", icon: Cpu },
  { id: "devices", title: "تجهیزات ترکیبی", compactTitle: "تجهیزات ترکیبی", icon: Layers },
  { id: "list", title: "مدیریت و لیست قطعات", compactTitle: "لیست قطعات", icon: LayoutList },
  { id: "customize", title: "شخصی‌سازی قطعات", compactTitle: "شخصی‌سازی", icon: Paintbrush },
] as const;

export type LightingTabId = "flasher" | "devices";

export interface LightingTabMeta {
  id: LightingTabId;
  title: string;
  compactTitle: string;
  icon: LucideIcon;
}

export const LIGHTING_TABS: readonly LightingTabMeta[] = [
  { id: "flasher", title: "رقص نور و افکت‌ها", compactTitle: "رقص نور", icon: Sparkles },
  {
    id: "devices",
    title: "کنترل تجهیزات روشنایی",
    compactTitle: "کنترل روشنایی",
    icon: LucideLightbulb,
  },
] as const;

export type AutomationsTabId = "create" | "manage" | "workflows";

export interface AutomationsTabMeta {
  id: AutomationsTabId;
  title: string;
  compactTitle: string;
  icon: LucideIcon;
}

export const AUTOMATIONS_TABS: readonly AutomationsTabMeta[] = [
  {
    id: "create",
    title: "افزودن اتوماسیون جدید",
    compactTitle: "اتوماسیون جدید",
    icon: CalendarPlus,
  },
  {
    id: "manage",
    title: "مدیریت اتوماسیون‌ها",
    compactTitle: "مدیریت اتوماسیون‌ها",
    icon: ListChecks,
  },
  { id: "workflows", title: "گردش‌های کاری", compactTitle: "گردش‌های کاری", icon: Workflow },
] as const;

export type SettingsTabId =
  | "layout"
  | "colors"
  | "mqtt"
  | "wifi"
  | "audio"
  | "conditions"
  | "voice"
  | "macros"
  | "stability"
  | "updates";

export interface SettingsTabMeta {
  id: SettingsTabId;
  title: string;
  compactTitle: string;
  icon: LucideIcon;
}

/**
 * Authoritative registry of settings tabs and their display labels.
 */
export const SETTINGS_TABS: readonly SettingsTabMeta[] = [
  { id: "layout", title: "چیدمان و عنوان", compactTitle: "چیدمان", icon: LayoutGrid },
  {
    id: "colors",
    title: "شخصی‌سازی ظاهر داشبورد",
    compactTitle: "شخصی‌سازی داشبورد",
    icon: Palette,
  },
  { id: "mqtt", title: "ارتباط MQTT", compactTitle: "ارتباط MQTT", icon: Radio },
  { id: "wifi", title: "شبکه‌های وای‌فای", compactTitle: "وای‌فای", icon: Wifi },
  { id: "audio", title: "صدا و موسیقی", compactTitle: "صدا", icon: Volume2 },
  { id: "conditions", title: "شرط‌ها و ورودی‌ها", compactTitle: "شرط‌ها", icon: GitBranch },
  { id: "voice", title: "دستورات صوتی", compactTitle: "دستورات صوتی", icon: Mic },
  { id: "macros", title: "دکمه‌های سفارشی", compactTitle: "دکمه‌های سفارشی", icon: Zap },
  { id: "stability", title: "پایداری و بهینه‌سازی", compactTitle: "پایداری", icon: Gauge },
  { id: "updates", title: "به‌روزرسانی اپلیکیشن", compactTitle: "به‌روزرسانی", icon: Download },
] as const;

/**
 * Normalizes legacy or alias settings tab identifiers (e.g. "voice-commands" -> "voice")
 * to guarantee a valid SettingsTabId contract.
 */
export function resolveSettingsTabId(tab: string): SettingsTabId {
  if (tab === "voice-commands") return "voice";

  if (
    tab === "theme" ||
    tab === "color" ||
    tab === "font" ||
    tab === "fonts" ||
    tab === "appearance" ||
    tab === "personalization"
  )
    return "colors";
  const matched = SETTINGS_TABS.find((item) => item.id === tab);

  return matched ? matched.id : "layout";
}
