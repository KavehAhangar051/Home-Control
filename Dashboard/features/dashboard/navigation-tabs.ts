import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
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

export type ModulesTabId = "add" | "hw-modules" | "buses" | "devices" | "list" | "customize";

export interface ModulesTabMeta {
  id: ModulesTabId;
  title: string;
  compactTitle: string;
  icon: HugeIconComponent;
}

export const MODULES_TABS: readonly ModulesTabMeta[] = [
  {
    id: "add",
    title: "افزودن قطعه جدید",
    compactTitle: "افزودن قطعه",
    icon: Plus,
  },
  {
    id: "hw-modules",
    title: "قطعات آماده",
    compactTitle: "قطعات آماده",
    icon: Cpu,
  },
  {
    id: "buses",
    title: "باس‌های سخت‌افزاری",
    compactTitle: "باس‌ها",
    icon: Radio,
  },
  {
    id: "devices",
    title: "تجهیزات ترکیبی",
    compactTitle: "تجهیزات ترکیبی",
    icon: Layers,
  },
  {
    id: "list",
    title: "مدیریت و لیست قطعات",
    compactTitle: "لیست قطعات",
    icon: Menu,
  },
  {
    id: "customize",
    title: "شخصی‌سازی قطعات",
    compactTitle: "شخصی‌سازی",
    icon: Edit2,
  },
] as const;

export type LightingTabId = "flasher" | "devices";

export interface LightingTabMeta {
  id: LightingTabId;
  title: string;
  compactTitle: string;
  icon: HugeIconComponent;
}

export const LIGHTING_TABS: readonly LightingTabMeta[] = [
  {
    id: "flasher",
    title: "رقص نور و افکت‌ها",
    compactTitle: "رقص نور",
    icon: Sun,
  },
  {
    id: "devices",
    title: "کنترل تجهیزات روشنایی",
    compactTitle: "کنترل روشنایی",
    icon: Lightbulb,
  },
] as const;

export type EasySetupTabId =
  "all" | "segments" | "board_rules" | "workflows" | "macros" | "voice" | "lighting" | "system";

export interface EasySetupTabMeta {
  id: EasySetupTabId;
  title: string;
  compactTitle: string;
  icon: HugeIconComponent;
}

export const EASY_SETUP_TABS: readonly EasySetupTabMeta[] = [
  {
    id: "all",
    title: "بوم جامع کل سیستم",
    compactTitle: "کل سیستم",
    icon: Workflow,
  },
  {
    id: "segments",
    title: "سگمنت‌ها و قطعات",
    compactTitle: "سگمنت‌ها",
    icon: Cpu,
  },
  {
    id: "board_rules",
    title: "شرط‌های روی برد",
    compactTitle: "شرط‌های برد",
    icon: Sliders,
  },
  {
    id: "workflows",
    title: "گردش‌های کاری",
    compactTitle: "گردش کار",
    icon: Activity,
  },
  {
    id: "macros",
    title: "دکمه‌های سفارشی",
    compactTitle: "دکمه سفارشی",
    icon: Zap,
  },
  {
    id: "lighting",
    title: "رقص نور و افکت‌ها",
    compactTitle: "رقص نور",
    icon: Sun,
  },
  {
    id: "system",
    title: "تنظیمات و سیستم",
    compactTitle: "سیستم",
    icon: Settings2,
  },
] as const;

export type AutomationsTabId = "create" | "manage";

export interface AutomationsTabMeta {
  id: AutomationsTabId;
  title: string;
  compactTitle: string;
  icon: HugeIconComponent;
}

export const AUTOMATIONS_TABS: readonly AutomationsTabMeta[] = [
  {
    id: "create",
    title: "افزودن اتوماسیون جدید",
    compactTitle: "اتوماسیون جدید",
    icon: Plus,
  },
  {
    id: "manage",
    title: "مدیریت اتوماسیون‌ها",
    compactTitle: "مدیریت اتوماسیون‌ها",
    icon: CheckCircle,
  },
] as const;

export type SettingsTabId =
  | "layout"
  | "colors"
  | "mqtt"
  | "wifi"
  | "audio"
  | "macros"
  | "stability"
  | "voice"
  | "updates"
  | "android";

export interface SettingsTabMeta {
  id: SettingsTabId;
  title: string;
  compactTitle: string;
  icon: HugeIconComponent;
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
  },
  {
    id: "colors",
    title: "شخصی‌سازی ظاهر داشبورد",
    compactTitle: "شخصی‌سازی داشبورد",
    icon: Sun,
  },
  {
    id: "mqtt",
    title: "ارتباط MQTT",
    compactTitle: "ارتباط MQTT",
    icon: Radio,
  },
  {
    id: "wifi",
    title: "شبکه‌های وای‌فای",
    compactTitle: "وای‌فای",
    icon: Wifi01Icon,
  },
  {
    id: "audio",
    title: "صدا و بازخورد",
    compactTitle: "صدا و بازخورد",
    icon: Volume2,
  },
  {
    id: "macros",
    title: "دکمه‌های سفارشی",
    compactTitle: "دکمه‌های سفارشی",
    icon: Zap,
  },
  {
    id: "stability",
    title: "پایداری و پشتیبان‌گیری",
    compactTitle: "پایداری و بکاپ",
    icon: Activity,
  },
  {
    id: "updates",
    title: "به‌روزرسانی و دریافت",
    compactTitle: "به‌روزرسانی",
    icon: Download,
  },
  {
    id: "voice",
    title: "دستورات صوتی",
    compactTitle: "دستورات صوتی",
    icon: Mic,
  },
  {
    id: "android",
    title: "تنظیمات اندروید",
    compactTitle: "اپ اندروید",
    icon: Smartphone,
  },
] as const;

export interface VisibleSettingsTabsOptions {
  canEditHardware: boolean;
  isAndroidNative: boolean;
  canUseVoice?: boolean;
}

/**
 * Single authoritative platform + RBAC filter for Settings subsections across
 * sidebar accordion, mobile dock, and settings tab bar.
 */
export function getVisibleSettingsTabs({
  canEditHardware,
  isAndroidNative,
  canUseVoice,
}: VisibleSettingsTabsOptions): readonly SettingsTabMeta[] {
  return SETTINGS_TABS.filter((tab) => {
    if (tab.id === "android") return isAndroidNative;

    // Voice AI exists only on native Android and only for users allowed to use voice commands.
    if (tab.id === "voice") return isAndroidNative && canUseVoice === true;

    if (tab.id === "updates") return !isAndroidNative && canEditHardware;

    if (!canEditHardware && (tab.id === "mqtt" || tab.id === "wifi" || tab.id === "macros")) {
      return false;
    }

    return true;
  });
}

/**
 * Normalizes legacy or alias settings tab identifiers (e.g. "voice-commands" -> "voice")
 * and maps platform-exclusive tabs cleanly between Web ("updates") and native Android ("android").
 */
export function resolveSettingsTabId(tab: string, isAndroidNative?: boolean): SettingsTabId {
  if (tab === "android") {
    return isAndroidNative === false ? "updates" : "android";
  }

  if (tab === "voice" || tab === "voice-commands") {
    return isAndroidNative === true ? "voice" : "layout";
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
