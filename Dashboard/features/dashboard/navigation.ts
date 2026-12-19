import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
import { Activity } from "@/components/ui/hugeicons-groups/controls";
import {
  Clock3,
  House,
  Layers,
  Lightbulb,
  Settings,
  Settings2,
  ShieldCheck,
} from "@/components/ui/hugeicons-groups/navigation";
import { Workflow } from "@/components/ui/hugeicons-groups/welcome";
import type { WorkspaceView } from "@/features/iot";

export {
  AUTOMATIONS_TABS,
  type AutomationsTabId,
  EASY_SETUP_TABS,
  type EasySetupTabId,
  getVisibleSettingsTabs,
  LIGHTING_TABS,
  MODULES_TABS,
  type ModulesTabId,
  resolveSettingsTabId,
  SETTINGS_TABS,
  type SettingsTabId,
} from "./navigation-tabs";

export interface WorkspaceViewMeta {
  id: WorkspaceView;
  title: string;
  description: string;
  navIcon: HugeIconComponent;
  sectionIcon: HugeIconComponent;
}

/**
 * Single authoritative source of truth for workspace view labels, descriptions, and icons.
 * Used across sidebar navigation, breadcrumbs, and workspace section headers (DRY).
 */
export const WORKSPACE_VIEW_META: Record<WorkspaceView, WorkspaceViewMeta> = {
  home: {
    id: "home",
    title: "داشبورد خانه",
    description: "نمای کلی و کنترل مستقیم تجهیزات خانه",
    navIcon: House,
    sectionIcon: House,
  },
  easy_setup: {
    id: "easy_setup",
    title: "راه‌اندازی آسوده سیستم",
    description:
      "مدیریت گرافیکی و گره‌محور کل قابلیت‌ها: سگمنت‌ها، شرط‌های برد، دکمه‌های سفارشی، صدا و رقص نور",
    navIcon: Workflow,
    sectionIcon: Workflow,
  },
  analytics: {
    id: "analytics",
    title: "تحلیل سنسورها",
    description: "بررسی زنده و تاریخچه داده‌های سنسورهای آنالوگ",
    navIcon: Activity,
    sectionIcon: Activity,
  },
  modules: {
    id: "modules",
    title: "پالایه و ماژول‌ها",
    description: "افزودن، مشاهده و مدیریت قطعات متصل به خانه",
    navIcon: Layers,
    sectionIcon: Layers,
  },
  lighting: {
    id: "lighting",
    title: "تجهیزات روشنایی",
    description: "مدیریت روشنایی، دیمر، رقص نور و افکت‌های چراغ‌ها",
    navIcon: Lightbulb,
    sectionIcon: Lightbulb,
  },
  automations: {
    id: "automations",
    title: "اتوماسیون‌ها",
    description: "زمان‌بندی، شرط‌ها و عملیات خودکار خانه را مدیریت کن",
    navIcon: Clock3,
    sectionIcon: Clock3,
  },
  settings: {
    id: "settings",
    title: "تنظیمات اصلی",
    description: "تنظیمات ظاهری، ارتباطی و رفتار داشبورد",
    navIcon: Settings,
    sectionIcon: Settings2,
  },
  users: {
    id: "users",
    title: "مدیریت کاربران و دسترسی‌ها",
    description: "تعریف کاربران، نقش‌ها، محدودیت دسترسی دستگاه‌ها و گزارش فعالیت‌ها",
    navIcon: ShieldCheck,
    sectionIcon: ShieldCheck,
  },
  profile: {
    id: "profile",
    title: "پروفایل کاربر",
    description: "مشاهده و ویرایش اطلاعات شخصی کاربر",
    navIcon: Settings2,
    sectionIcon: Settings2,
  },
};
