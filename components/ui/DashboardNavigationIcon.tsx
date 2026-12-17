"use client";

import {
  Activity,
  Check,
  CheckCircle2,
  Clock3,
  Cpu,
  Download,
  House,
  Layers,
  Lightbulb,
  Menu,
  Mic,
  Pencil,
  Plus,
  Radio,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Volume2,
  Workflow,
  Wifi,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
import { usePreferencesStore } from "@/features/iot";
import type { DashboardIconStyle, DashboardLucideIconName } from "@/lib/dashboardIconStyles";

const LUCIDE_ICONS: Record<DashboardLucideIconName, LucideIcon> = {
  activity: Activity,
  check: Check,
  "check-circle": CheckCircle2,
  clock: Clock3,
  cpu: Cpu,
  download: Download,
  house: House,
  layers: Layers,
  lightbulb: Lightbulb,
  menu: Menu,
  mic: Mic,
  pencil: Pencil,
  plus: Plus,
  radio: Radio,
  settings: Settings,
  "shield-check": ShieldCheck,
  sliders: SlidersHorizontal,
  smartphone: Smartphone,
  sun: Sun,
  volume: Volume2,
  workflow: Workflow,
  wifi: Wifi,
  zap: Zap,
};

interface DashboardNavigationIconProps {
  icon: HugeIconComponent;
  lucideIconName: DashboardLucideIconName;
  className?: string;
  strokeWidth?: number;
  iconStyleOverride?: DashboardIconStyle;
  "aria-hidden"?: boolean;
}

export default function DashboardNavigationIcon({
  icon: HugeIcon,
  lucideIconName,
  className,
  strokeWidth,
  iconStyleOverride,
  "aria-hidden": ariaHidden = true,
}: DashboardNavigationIconProps) {
  const selectedIconStyle = usePreferencesStore((state) => state.dashboardIconStyle);
  const iconStyle = iconStyleOverride ?? selectedIconStyle;
  const Icon = iconStyle === "lucide" ? LUCIDE_ICONS[lucideIconName] : HugeIcon;

  return <Icon aria-hidden={ariaHidden} className={className} strokeWidth={strokeWidth} />;
}
