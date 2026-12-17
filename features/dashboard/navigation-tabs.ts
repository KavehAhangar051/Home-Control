import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
import type { DashboardLucideIconName } from "@/lib/dashboardIconStyles";
import { Activity, Edit2, Radio, Wifi01Icon } from "@/components/ui/hugeicons-groups/controls";
import { Download, Smartphone, Volume2 } from "@/components/ui/hugeicons-groups/media";
import { Cpu, Layers, Lightbulb, Settings2 } from "@/components/ui/hugeicons-groups/navigation";
import {
  CheckCircle,
  Menu,
  Mic,
  Plus,
  Sliders,
  Sun,
  Zap,
} from "@/components/ui/hugeicons-groups/shell";
import { Workflow } from "@/components/ui/hugeicons-groups/welcome";

export type ModulesTabId = "add" | "hw-modules" | "devices" | "list" | "customize";

export interface ModulesTabMeta {
  id: ModulesTabId;
  title: string;
  compactTitle: string;
  icon: HugeIconComponent;
  lucideIconName: DashboardLucideIconName;
}

export const MODULES_TABS: readonly ModulesTabMeta[] = [
  {
    id: "add",
    title: "افزودن قطعه جدید",
    compactTitle: "افزودن قطعه",
    icon: Plus,
    lucideIconName: "plus",
  },
  {
    id: "hw-modules",
    title: "قطعات آماده",
    compactTitle: "قطعات آماده",
    icon: Cpu,
    lucideIconName: "cpu",
  },
  {
    id: "devices",
    title: "تجهیزات ترکیبی",
    compactTitle: "تجهیزات ترکیبی",
    icon: Layers,
    lucideIconName: "layers",
  },
  {
    id: "list",
    title: "مدیریت و لیست قطعات",
    compactTitle: "لیست قطعات",
    icon: Menu,
    lucideIconName: "menu",
  },
  {
    id: "customize",
    title: "شخصی‌سازی قطعات",
    compactTitle: "شخصی‌سازی",
    icon: Edit2,
    lucideIconName: "pencil",
  },
] as const;

export type LightingTabId = "flasher" | "devices";

export interface LightingTabMeta {
  id: LightingTabId;
  title: string;
  compactTitle: string;
  icon: HugeIconComponent;
  lucideIconName: DashboardLucideIconName;
}

export const LIGHTING_TABS: readonly LightingTabMeta[] = [
  {
    id: "flasher",
    title: "رقص نور و افکت‌ها",
    compactTitle: "رقص نور",
    icon: Sun,
    lucideIconName: "sun",
  },
  {
    id: "devices",
    title: "کنترل تجهیزات روشنایی",
    compactTitle: "کنترل روشنایی",
    icon: Lightbulb,
    lucideIconName: "lightbulb",
  },
] as const;

export type AutomationsTabId = "create" | "manage" | "workflows";

export interface AutomationsTabMeta {
  id: AutomationsTabId;
  title: string;
  compactTitle: string;
  icon: HugeIconComponent;
  lucideIconName: DashboardLucideIconName;
}

export const AUTOMATIONS_TABS: readonly AutomationsTabMeta[] = [
  {
    id: "create",
    title: "افزودن اتوماسیون جدید",
    compactTitle: "اتوماسیون جدید",
    icon: Plus,
    lucideIconName: "plus",
  },
  {
    id: "manage",
    title: "مدیریت اتوماسیون‌ها",
    compactTitle: "مدیریت اتوماسیون‌ها",
    icon: CheckCircle,
    lucideIconName: "check-circle",
  },
  {
    id: "workflows",
    title: "گردش‌های کاری",
    compactTitle: "گردش‌های کاری",
    icon: Workflow,
    lucideIconName: "workflow",
  },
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
  | "updates"
  | "android";

export interface SettingsTabMeta {
  id: SettingsTabId;
  title: string;
  compactTitle: string;
  icon: HugeIconComponent;
  lucideIconName: DashboardLucideIconName;
}

/**
 * Authoritative registry of settings tabs and their display labels.
 */
export const SETTINGS_TABS: readonly SettingsTabMeta[] = [
  {
    id: "layout",
    title: "چیدمان و عنوان",
    compactTitle: "چیدمان",
    icon: Settings2,
    lucideIconName: "settings",
  },
  {
    id: "colors",
    title: "شخصی‌سازی ظاهر داشبورد",
    compactTitle: "شخصی‌سازی داشبورد",
    icon: Sun,
    lucideIconName: "sun",
  },
  {
    id: "mqtt",
    title: "ارتباط MQTT",
    compactTitle: "ارتباط MQTT",
    icon: Radio,
    lucideIconName: "radio",
  },
  {
    id: "wifi",
    title: "شبکه‌های وای‌فای",
    compactTitle: "وای‌فای",
    icon: Wifi01Icon,
    lucideIconName: "wifi",
  },
  {
    id: "audio",
    title: "صدا و بازخورد",
    compactTitle: "صدا و بازخورد",
    icon: Volume2,
    lucideIconName: "volume",
  },
  {
    id: "conditions",
    title: "شرط‌ها و ورودی‌ها",
    compactTitle: "شرط‌ها",
    icon: Sliders,
    lucideIconName: "sliders",
  },
  {
    id: "voice",
    title: "دستورات صوتی",
    compactTitle: "دستورات صوتی",
    icon: Mic,
    lucideIconName: "mic",
  },
  {
    id: "macros",
    title: "دکمه‌های سفارشی",
    compactTitle: "دکمه‌های سفارشی",
    icon: Zap,
    lucideIconName: "zap",
  },
  {
    id: "stability",
    title: "پایداری و پشتیبان‌گیری",
    compactTitle: "پایداری و بکاپ",
    icon: Activity,
    lucideIconName: "activity",
  },
  {
    id: "updates",
    title: "به‌روزرسانی و دریافت",
    compactTitle: "به‌روزرسانی",
    icon: Download,
    lucideIconName: "download",
  },
  {
    id: "android",
    title: "تنظیمات اندروید",
    compactTitle: "اپ اندروید",
    icon: Smartphone,
    lucideIconName: "smartphone",
  },
] as const;

export interface VisibleSettingsTabsOptions {
  canEditHardware: boolean;
  canUseVoice: boolean;
  isAndroidNative: boolean;
}

/**
 * Single authoritative platform + RBAC filter for Settings subsections across
 * sidebar accordion, mobile dock, and settings tab bar.
 */
export function getVisibleSettingsTabs({
  canEditHardware,
  canUseVoice,
  isAndroidNative,
}: VisibleSettingsTabsOptions): readonly SettingsTabMeta[] {
  return SETTINGS_TABS.filter((tab) => {
    if (tab.id === "android") return isAndroidNative;

    if (tab.id === "updates") return !isAndroidNative && canEditHardware;

    if (
      !canEditHardware &&
      (tab.id === "mqtt" ||
        tab.id === "wifi" ||
        tab.id === "conditions" ||
        tab.id === "macros" ||
        tab.id === "voice")
    ) {
      return false;
    }

    if (!canUseVoice && tab.id === "voice") return false;

    return true;
  });
}

/**
 * Normalizes legacy or alias settings tab identifiers (e.g. "voice-commands" -> "voice")
 * and maps platform-exclusive tabs cleanly between Web ("updates") and native Android ("android").
 */
export function resolveSettingsTabId(tab: string, isAndroidNative?: boolean): SettingsTabId {
  if (tab === "voice-commands") return "voice";

  if (tab === "android") {
    return isAndroidNative === false ? "updates" : "android";
  }

  if (tab === "updates" && isAndroidNative === true) {
    return "android";
  }

  if (
    tab === "theme" ||
    tab === "color" ||
    tab === "font" ||
    tab === "fonts" ||
    tab === "appearance" ||
    tab === "personalization" ||
    tab === "animations" ||
    tab === "motion"
  ) {
    return "colors";
  }

  if (tab === "feedback" || tab === "notifications" || tab === "haptics" || tab === "sound") {
    return "audio";
  }

  if (tab === "backup" || tab === "sync" || tab === "restore" || tab === "cloudflare") {
    return "stability";
  }

  if (tab === "wakelock" || tab === "display") {
    return "layout";
  }

  const matched = SETTINGS_TABS.find((item) => item.id === tab);

  return matched ? matched.id : "layout";
}
