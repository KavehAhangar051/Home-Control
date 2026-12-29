"use client";

import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import type { Icon as PhosphorIconComponent } from "@phosphor-icons/react";
import type { TablerIcon } from "@tabler/icons-react";
import type { LucideIcon } from "lucide-react";
import {
  Accessibility,
  AirVent,
  AlarmClock,
  AlertTriangle,
  Antenna,
  Aperture,
  Apple,
  Armchair,
  AudioLines,
  AudioWaveform,
  Award,
  Baby,
  Banana,
  Bath,
  BatteryCharging,
  BatteryLow,
  BatteryMedium,
  BedDouble,
  BedSingle,
  BellDot,
  BellOff,
  BellPlus,
  BellRing,
  Blinds,
  BluetoothConnected,
  Bolt,
  Bookmark,
  BookOpen,
  Briefcase,
  Brush,
  Building,
  Building2,
  Bus,
  Cable,
  Cake,
  Calendar,
  CalendarCheck,
  CalendarDays,
  CarFront,
  Cast,
  Cctv,
  Cherry,
  CircuitBoard,
  Citrus,
  Clapperboard,
  CloudCog,
  CloudDrizzle,
  CloudFog,
  CloudHail,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Compass,
  Cookie,
  CookingPot,
  Crown,
  Database,
  Disc,
  Disc2,
  Disc3,
  DiscAlbum,
  DoorClosed,
  DoorOpen,
  Download,
  Dumbbell,
  Egg,
  EthernetPort,
  EyeOff,
  Fence,
  Film,
  Fingerprint,
  Flag,
  FlameKindling,
  Flashlight,
  FlashlightOff,
  Flower,
  Flower2,
  Folder,
  Footprints,
  Frown,
  Gauge,
  Gem,
  Gift,
  GlassWater,
  Globe,
  GraduationCap,
  Hammer,
  HardDrive,
  Headphones,
  Heart,
  HeartPulse,
  Heater,
  Hourglass,
  Image,
  Images,
  Info,
  Keyboard,
  KeyRound,
  KeySquare,
  Lamp,
  LampCeiling,
  LampDesk,
  LampFloor,
  LampWallDown,
  LampWallUp,
  Laptop,
  Laugh,
  LightbulbOff,
  Link2,
  ListMusic,
  Locate,
  LocateFixed,
  LockKeyhole,
  LockKeyholeOpen,
  LogIn,
  LogOut,
  Magnet,
  Map as MapIcon,
  Megaphone,
  MemoryStick,
  Microwave,
  Minus,
  MonitorSmartphone,
  Mountain,
  Mouse,
  Music2,
  Music3,
  Navigation,
  PartyPopper,
  Pencil,
  PersonStanding,
  Pill,
  Pizza,
  Plane,
  Plug,
  Plug2,
  PlugZap,
  Plus,
  Podcast,
  Printer,
  Projector,
  Radar,
  RadioTower,
  Rainbow,
  Refrigerator,
  Repeat,
  Rocket,
  Router,
  Ruler,
  Salad,
  Sandwich,
  SatelliteDish,
  Scale,
  ScanBarcode,
  ScanEye,
  ScanFace,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  ShieldQuestion,
  Shirt,
  ShowerHead,
  Shuffle,
  Signal,
  SignalHigh,
  SignalLow,
  Siren,
  SkipBack,
  SkipForward,
  Sliders,
  SlidersHorizontal,
  SlidersVertical,
  Smile,
  Sofa,
  Soup,
  Sparkle,
  Sparkles,
  SprayCan,
  SquareStop,
  Star,
  Stethoscope,
  SunDim,
  SunMedium,
  SunMoon,
  Sunrise,
  SunSnow,
  Sunset,
  Syringe,
  Tablet,
  Tag,
  Tent,
  ThermometerSnowflake,
  ThumbsDown,
  ThumbsUp,
  ToggleLeft,
  ToggleRight,
  Toilet,
  TrainFront,
  Trash2,
  TreePine,
  Trees,
  Trophy,
  TvMinimal,
  Umbrella,
  Upload,
  Usb,
  Utensils,
  Vibrate,
  VolumeOff,
  Warehouse,
  WashingMachine,
  Watch,
  Webcam,
  WifiOff,
  Wrench,
  ZapOff,
} from "lucide-react";
import React from "react";
import type { HugeIconComponent, HugeIconProps } from "@/components/ui/hugeicon-factory";
import { BlockprintIcon, InkbrushIcon } from "@/components/ui/inkbrush-icon";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import type { DashboardIconStyle } from "@/lib/dashboardIconStyles";
import { isJsonBoolean, isJsonString } from "@/lib/json";

let tablerSegmentIconsPromise: Promise<typeof import("./tablerSegmentIcons")> | null = null;
let hugeiconsSegmentIconsPromise: Promise<typeof import("./hugeiconsSegmentIcons")> | null = null;
let phosphorSegmentIconsPromise: Promise<typeof import("./phosphorSegmentIcons")> | null = null;

function loadTablerSegmentIcons() {
  tablerSegmentIconsPromise ??= import("./tablerSegmentIcons").catch((cause: unknown) => {
    tablerSegmentIconsPromise = null;

    if (cause instanceof Error) throw cause;
    throw new Error("بارگذاری آیکون‌های Tabler ناموفق بود.");
  });

  return tablerSegmentIconsPromise;
}

function loadHugeiconsSegmentIcons() {
  hugeiconsSegmentIconsPromise ??= import("./hugeiconsSegmentIcons").catch((cause: unknown) => {
    hugeiconsSegmentIconsPromise = null;

    if (cause instanceof Error) throw cause;
    throw new Error("بارگذاری آیکون‌های Hugeicons ناموفق بود.");
  });

  return hugeiconsSegmentIconsPromise;
}

function loadPhosphorSegmentIcons() {
  phosphorSegmentIconsPromise ??= import("./phosphorSegmentIcons").catch((cause: unknown) => {
    phosphorSegmentIconsPromise = null;

    if (cause instanceof Error) throw cause;
    throw new Error("بارگذاری آیکون‌های Phosphor ناموفق بود.");
  });

  return phosphorSegmentIconsPromise;
}

/**
 * Warms the segment-icon registry of the selected pack. Segment glyphs resolve through a
 * lazy chunk with a Lucide base as the loading fallback, so starting the fetch before the
 * segment cards mount keeps a non-Lucide pack (Phosphor is the default) from painting a
 * Lucide glyph first.
 */
export function preloadSegmentIconPack(style: DashboardIconStyle): void {
  const loader =
    style === "phosphor"
      ? loadPhosphorSegmentIcons()
      : style === "tabler"
        ? loadTablerSegmentIcons()
        : style === "hugeicons"
          ? loadHugeiconsSegmentIcons()
          : null;

  void loader?.catch(() => undefined);
}

function wrapLucideSegmentIcon(Icon: LucideIcon, displayName: string): HugeIconComponent {
  const Wrapped = ({
    size = 24,
    strokeWidth = 1.75,
    color,
    className = "",
    animateOnHover: _animateOnHover,
    animate: _animate,
    ref,
    iconStyleOverride,
    "aria-hidden": ariaHidden,
    "aria-label": ariaLabel,
    role,
  }: HugeIconProps) => {
    const dashboardIconStyle = usePreferencesStore((state) => state.dashboardIconStyle);
    const selectedIconStyle = iconStyleOverride ?? dashboardIconStyle;

    const styleClassName =
      selectedIconStyle === "inkbrush" ? `${className} dashboard-icon-inkbrush` : className;

    const [TablerIcon, setTablerIcon] = React.useState<TablerIcon | null>(null);

    const [hugeiconsGlyph, setHugeiconsGlyph] = React.useState<IconSvgElement | null>(null);

    const [LoadedPhosphorIcon, setPhosphorIcon] = React.useState<PhosphorIconComponent | null>(
      null,
    );

    React.useEffect(() => {
      if (selectedIconStyle !== "phosphor") {
        setPhosphorIcon(null);

        return;
      }

      let cancelled = false;
      void loadPhosphorSegmentIcons()
        .then(({ PHOSPHOR_SEGMENT_ICONS }) => {
          if (!cancelled) setPhosphorIcon(() => PHOSPHOR_SEGMENT_ICONS[displayName] ?? null);
        })
        .catch(() => {
          if (!cancelled) setPhosphorIcon(null);
        });

      return () => {
        cancelled = true;
      };
    }, [selectedIconStyle]);

    React.useEffect(() => {
      if (selectedIconStyle !== "hugeicons") {
        setHugeiconsGlyph(null);

        return;
      }

      let cancelled = false;
      void loadHugeiconsSegmentIcons()
        .then(({ HUGEICONS_SEGMENT_ICONS }) => {
          if (!cancelled) setHugeiconsGlyph(HUGEICONS_SEGMENT_ICONS[displayName] ?? null);
        })
        .catch(() => {
          if (!cancelled) setHugeiconsGlyph(null);
        });

      return () => {
        cancelled = true;
      };
    }, [selectedIconStyle]);

    React.useEffect(() => {
      if (selectedIconStyle !== "tabler") {
        setTablerIcon(null);

        return;
      }

      let cancelled = false;
      void loadTablerSegmentIcons()
        .then(({ getTablerSegmentIcon }) => {
          const icon = getTablerSegmentIcon(displayName);

          if (!cancelled) setTablerIcon(() => icon ?? null);
        })
        .catch(() => {
          if (!cancelled) setTablerIcon(null);
        });

      return () => {
        cancelled = true;
      };
    }, [selectedIconStyle]);

    if (selectedIconStyle === "inkbrush") {
      // SAFETY: The factory's public ref targets the span rendered by the Inkbrush wrapper.
      const inkbrushProps: React.ComponentProps<typeof InkbrushIcon> = {
        ref: ref as React.Ref<HTMLSpanElement>,
        name: displayName,
        size: Number(size) || 24,
        ...(color !== undefined ? { color } : {}),
        className: styleClassName,
      };

      if (isJsonBoolean(ariaHidden) || ariaHidden === "true" || ariaHidden === "false") {
        inkbrushProps["aria-hidden"] = ariaHidden;
      }

      if (isJsonString(ariaLabel)) inkbrushProps["aria-label"] = ariaLabel;

      if (isJsonString(role)) inkbrushProps.role = role;

      return React.createElement(InkbrushIcon, inkbrushProps);
    }

    if (selectedIconStyle === "blockprint") {
      // SAFETY: The factory's public ref targets the span rendered by the Blockprint wrapper.
      const blockprintProps: React.ComponentProps<typeof BlockprintIcon> = {
        ref: ref as React.Ref<HTMLSpanElement>,
        name: displayName,
        size: Number(size) || 24,
        ...(color !== undefined ? { color } : {}),
        className,
      };

      if (isJsonBoolean(ariaHidden) || ariaHidden === "true" || ariaHidden === "false") {
        blockprintProps["aria-hidden"] = ariaHidden;
      }

      if (isJsonString(ariaLabel)) blockprintProps["aria-label"] = ariaLabel;

      if (isJsonString(role)) blockprintProps.role = role;

      return React.createElement(BlockprintIcon, blockprintProps);
    }

    if (selectedIconStyle === "phosphor" && LoadedPhosphorIcon) {
      const phosphorProps: React.ComponentPropsWithRef<PhosphorIconComponent> = {
        ref,
        size: Number(size) || 24,
        weight: "regular",
        className: styleClassName,
      };

      if (color !== undefined) phosphorProps.color = color;

      if (isJsonBoolean(ariaHidden) || ariaHidden === "true" || ariaHidden === "false") {
        phosphorProps["aria-hidden"] = ariaHidden;
      }

      if (isJsonString(ariaLabel)) phosphorProps["aria-label"] = ariaLabel;

      if (isJsonString(role)) phosphorProps.role = role;

      return React.createElement(LoadedPhosphorIcon, phosphorProps);
    }

    if (selectedIconStyle === "tabler" && TablerIcon) {
      const tablerProps: React.ComponentPropsWithRef<TablerIcon> = {
        ref,
        size: Number(size) || 24,
        stroke: strokeWidth,
        className: styleClassName,
      };

      if (color !== undefined) tablerProps.color = color;

      if (isJsonBoolean(ariaHidden) || ariaHidden === "true" || ariaHidden === "false") {
        tablerProps["aria-hidden"] = ariaHidden;
      }

      if (isJsonString(ariaLabel)) tablerProps["aria-label"] = ariaLabel;

      if (isJsonString(role)) tablerProps.role = role;

      return React.createElement(TablerIcon, tablerProps);
    }

    // Lucide is this catalog's native glyph set and the fallback when Hugeicons has no equivalent.
    const iconProps: React.ComponentPropsWithRef<typeof Icon> = {
      ref,
      size: Number(size) || 24,
      strokeWidth,
      className: styleClassName,
    };

    if (color !== undefined) iconProps.color = color;

    if (isJsonBoolean(ariaHidden) || ariaHidden === "true" || ariaHidden === "false") {
      iconProps["aria-hidden"] = ariaHidden;
    }

    if (isJsonString(ariaLabel)) iconProps["aria-label"] = ariaLabel;

    if (isJsonString(role)) iconProps.role = role;

    if (selectedIconStyle === "hugeicons" && hugeiconsGlyph) {
      const hugeiconsProps: React.ComponentProps<typeof HugeiconsIcon> = {
        icon: hugeiconsGlyph,
        ref,
        size: Number(size) || 24,
        strokeWidth: Number(strokeWidth) || 2,
        className: styleClassName,
      };

      if (color !== undefined) hugeiconsProps.color = color;

      if (isJsonBoolean(ariaHidden) || ariaHidden === "true" || ariaHidden === "false") {
        hugeiconsProps["aria-hidden"] = ariaHidden;
      }

      if (isJsonString(ariaLabel)) hugeiconsProps["aria-label"] = ariaLabel;

      if (isJsonString(role)) hugeiconsProps.role = role;

      return React.createElement(HugeiconsIcon, hugeiconsProps);
    }

    return React.createElement(Icon, iconProps);
  };

  Wrapped.displayName = `LucideSegmentIcon(${displayName})`;

  return React.memo(Wrapped);
}

export const LUCIDE_SEGMENT_ICONS = {
  LampDesk: wrapLucideSegmentIcon(LampDesk, "LampDesk"),
  LampFloor: wrapLucideSegmentIcon(LampFloor, "LampFloor"),
  LampCeiling: wrapLucideSegmentIcon(LampCeiling, "LampCeiling"),
  Flashlight: wrapLucideSegmentIcon(Flashlight, "Flashlight"),
  Plug: wrapLucideSegmentIcon(Plug, "Plug"),
  PlugZap: wrapLucideSegmentIcon(PlugZap, "PlugZap"),
  BatteryCharging: wrapLucideSegmentIcon(BatteryCharging, "BatteryCharging"),
  Bolt: wrapLucideSegmentIcon(Bolt, "Bolt"),
  Sparkles: wrapLucideSegmentIcon(Sparkles, "Sparkles"),
  Sparkle: wrapLucideSegmentIcon(Sparkle, "Sparkle"),
  ToggleRight: wrapLucideSegmentIcon(ToggleRight, "ToggleRight"),
  SlidersHorizontal: wrapLucideSegmentIcon(SlidersHorizontal, "SlidersHorizontal"),
  Sunrise: wrapLucideSegmentIcon(Sunrise, "Sunrise"),
  Sunset: wrapLucideSegmentIcon(Sunset, "Sunset"),
  Gauge: wrapLucideSegmentIcon(Gauge, "Gauge"),
  Heater: wrapLucideSegmentIcon(Heater, "Heater"),
  AirVent: wrapLucideSegmentIcon(AirVent, "AirVent"),
  ThermometerSnowflake: wrapLucideSegmentIcon(ThermometerSnowflake, "ThermometerSnowflake"),
  CloudSun: wrapLucideSegmentIcon(CloudSun, "CloudSun"),
  CloudMoon: wrapLucideSegmentIcon(CloudMoon, "CloudMoon"),
  CloudRain: wrapLucideSegmentIcon(CloudRain, "CloudRain"),
  Umbrella: wrapLucideSegmentIcon(Umbrella, "Umbrella"),
  Rainbow: wrapLucideSegmentIcon(Rainbow, "Rainbow"),
  ShieldAlert: wrapLucideSegmentIcon(ShieldAlert, "ShieldAlert"),
  ShieldCheck: wrapLucideSegmentIcon(ShieldCheck, "ShieldCheck"),
  Siren: wrapLucideSegmentIcon(Siren, "Siren"),
  KeyRound: wrapLucideSegmentIcon(KeyRound, "KeyRound"),
  DoorOpen: wrapLucideSegmentIcon(DoorOpen, "DoorOpen"),
  DoorClosed: wrapLucideSegmentIcon(DoorClosed, "DoorClosed"),
  BellRing: wrapLucideSegmentIcon(BellRing, "BellRing"),
  BellOff: wrapLucideSegmentIcon(BellOff, "BellOff"),
  Cctv: wrapLucideSegmentIcon(Cctv, "Cctv"),
  ScanFace: wrapLucideSegmentIcon(ScanFace, "ScanFace"),
  Fingerprint: wrapLucideSegmentIcon(Fingerprint, "Fingerprint"),
  Sofa: wrapLucideSegmentIcon(Sofa, "Sofa"),
  BedDouble: wrapLucideSegmentIcon(BedDouble, "BedDouble"),
  Bath: wrapLucideSegmentIcon(Bath, "Bath"),
  Utensils: wrapLucideSegmentIcon(Utensils, "Utensils"),
  CookingPot: wrapLucideSegmentIcon(CookingPot, "CookingPot"),
  Refrigerator: wrapLucideSegmentIcon(Refrigerator, "Refrigerator"),
  WashingMachine: wrapLucideSegmentIcon(WashingMachine, "WashingMachine"),
  Armchair: wrapLucideSegmentIcon(Armchair, "Armchair"),
  Warehouse: wrapLucideSegmentIcon(Warehouse, "Warehouse"),
  Building2: wrapLucideSegmentIcon(Building2, "Building2"),
  Trees: wrapLucideSegmentIcon(Trees, "Trees"),
  Flower2: wrapLucideSegmentIcon(Flower2, "Flower2"),
  Fence: wrapLucideSegmentIcon(Fence, "Fence"),
  Tent: wrapLucideSegmentIcon(Tent, "Tent"),
  Headphones: wrapLucideSegmentIcon(Headphones, "Headphones"),
  Film: wrapLucideSegmentIcon(Film, "Film"),
  Clapperboard: wrapLucideSegmentIcon(Clapperboard, "Clapperboard"),
  Disc3: wrapLucideSegmentIcon(Disc3, "Disc3"),
  Cast: wrapLucideSegmentIcon(Cast, "Cast"),
  Podcast: wrapLucideSegmentIcon(Podcast, "Podcast"),
  VolumeOff: wrapLucideSegmentIcon(VolumeOff, "VolumeOff"),
  SkipForward: wrapLucideSegmentIcon(SkipForward, "SkipForward"),
  SkipBack: wrapLucideSegmentIcon(SkipBack, "SkipBack"),
  SquareStop: wrapLucideSegmentIcon(SquareStop, "SquareStop"),
  Shuffle: wrapLucideSegmentIcon(Shuffle, "Shuffle"),
  Repeat: wrapLucideSegmentIcon(Repeat, "Repeat"),
  Radar: wrapLucideSegmentIcon(Radar, "Radar"),
  Magnet: wrapLucideSegmentIcon(Magnet, "Magnet"),
  Compass: wrapLucideSegmentIcon(Compass, "Compass"),
  Scale: wrapLucideSegmentIcon(Scale, "Scale"),
  Ruler: wrapLucideSegmentIcon(Ruler, "Ruler"),
  Hourglass: wrapLucideSegmentIcon(Hourglass, "Hourglass"),
  AlarmClock: wrapLucideSegmentIcon(AlarmClock, "AlarmClock"),
  Calendar: wrapLucideSegmentIcon(Calendar, "Calendar"),
  Router: wrapLucideSegmentIcon(Router, "Router"),
  Cable: wrapLucideSegmentIcon(Cable, "Cable"),
  CircuitBoard: wrapLucideSegmentIcon(CircuitBoard, "CircuitBoard"),
  HardDrive: wrapLucideSegmentIcon(HardDrive, "HardDrive"),
  Database: wrapLucideSegmentIcon(Database, "Database"),
  CloudCog: wrapLucideSegmentIcon(CloudCog, "CloudCog"),
  RadioTower: wrapLucideSegmentIcon(RadioTower, "RadioTower"),
  SatelliteDish: wrapLucideSegmentIcon(SatelliteDish, "SatelliteDish"),
  EthernetPort: wrapLucideSegmentIcon(EthernetPort, "EthernetPort"),
  Usb: wrapLucideSegmentIcon(Usb, "Usb"),
  Wrench: wrapLucideSegmentIcon(Wrench, "Wrench"),
  Hammer: wrapLucideSegmentIcon(Hammer, "Hammer"),
  Sliders: wrapLucideSegmentIcon(Sliders, "Sliders"),
  Bookmark: wrapLucideSegmentIcon(Bookmark, "Bookmark"),
  Star: wrapLucideSegmentIcon(Star, "Star"),
  Heart: wrapLucideSegmentIcon(Heart, "Heart"),
  Flag: wrapLucideSegmentIcon(Flag, "Flag"),
  Tag: wrapLucideSegmentIcon(Tag, "Tag"),
  Folder: wrapLucideSegmentIcon(Folder, "Folder"),
  Trash2: wrapLucideSegmentIcon(Trash2, "Trash2"),
  Download: wrapLucideSegmentIcon(Download, "Download"),
  Upload: wrapLucideSegmentIcon(Upload, "Upload"),
  Send: wrapLucideSegmentIcon(Send, "Send"),
  Plus: wrapLucideSegmentIcon(Plus, "Plus"),
  Minus: wrapLucideSegmentIcon(Minus, "Minus"),
  AlertTriangle: wrapLucideSegmentIcon(AlertTriangle, "AlertTriangle"),
  Info: wrapLucideSegmentIcon(Info, "Info"),
  Globe: wrapLucideSegmentIcon(Globe, "Globe"),
  Link2: wrapLucideSegmentIcon(Link2, "Link2"),
  Rocket: wrapLucideSegmentIcon(Rocket, "Rocket"),
  Blinds: wrapLucideSegmentIcon(Blinds, "Blinds"),
  LampWallDown: wrapLucideSegmentIcon(LampWallDown, "LampWallDown"),
  LampWallUp: wrapLucideSegmentIcon(LampWallUp, "LampWallUp"),
  SunDim: wrapLucideSegmentIcon(SunDim, "SunDim"),
  SunMedium: wrapLucideSegmentIcon(SunMedium, "SunMedium"),
  SunMoon: wrapLucideSegmentIcon(SunMoon, "SunMoon"),
  ZapOff: wrapLucideSegmentIcon(ZapOff, "ZapOff"),
  Plug2: wrapLucideSegmentIcon(Plug2, "Plug2"),
  ToggleLeft: wrapLucideSegmentIcon(ToggleLeft, "ToggleLeft"),
  SlidersVertical: wrapLucideSegmentIcon(SlidersVertical, "SlidersVertical"),
  Projector: wrapLucideSegmentIcon(Projector, "Projector"),
  LightbulbOff: wrapLucideSegmentIcon(LightbulbOff, "LightbulbOff"),
  FlashlightOff: wrapLucideSegmentIcon(FlashlightOff, "FlashlightOff"),
  BatteryMedium: wrapLucideSegmentIcon(BatteryMedium, "BatteryMedium"),
  BatteryLow: wrapLucideSegmentIcon(BatteryLow, "BatteryLow"),
  Lamp: wrapLucideSegmentIcon(Lamp, "Lamp"),
  CloudDrizzle: wrapLucideSegmentIcon(CloudDrizzle, "CloudDrizzle"),
  CloudSnow: wrapLucideSegmentIcon(CloudSnow, "CloudSnow"),
  CloudLightning: wrapLucideSegmentIcon(CloudLightning, "CloudLightning"),
  CloudHail: wrapLucideSegmentIcon(CloudHail, "CloudHail"),
  CloudFog: wrapLucideSegmentIcon(CloudFog, "CloudFog"),
  FlameKindling: wrapLucideSegmentIcon(FlameKindling, "FlameKindling"),
  SunSnow: wrapLucideSegmentIcon(SunSnow, "SunSnow"),
  ShowerHead: wrapLucideSegmentIcon(ShowerHead, "ShowerHead"),
  GlassWater: wrapLucideSegmentIcon(GlassWater, "GlassWater"),
  LockKeyhole: wrapLucideSegmentIcon(LockKeyhole, "LockKeyhole"),
  LockKeyholeOpen: wrapLucideSegmentIcon(LockKeyholeOpen, "LockKeyholeOpen"),
  KeySquare: wrapLucideSegmentIcon(KeySquare, "KeySquare"),
  ShieldOff: wrapLucideSegmentIcon(ShieldOff, "ShieldOff"),
  ShieldQuestion: wrapLucideSegmentIcon(ShieldQuestion, "ShieldQuestion"),
  BellDot: wrapLucideSegmentIcon(BellDot, "BellDot"),
  BellPlus: wrapLucideSegmentIcon(BellPlus, "BellPlus"),
  EyeOff: wrapLucideSegmentIcon(EyeOff, "EyeOff"),
  ScanEye: wrapLucideSegmentIcon(ScanEye, "ScanEye"),
  ScanBarcode: wrapLucideSegmentIcon(ScanBarcode, "ScanBarcode"),
  LogIn: wrapLucideSegmentIcon(LogIn, "LogIn"),
  LogOut: wrapLucideSegmentIcon(LogOut, "LogOut"),
  Megaphone: wrapLucideSegmentIcon(Megaphone, "Megaphone"),
  CarFront: wrapLucideSegmentIcon(CarFront, "CarFront"),
  Microwave: wrapLucideSegmentIcon(Microwave, "Microwave"),
  Soup: wrapLucideSegmentIcon(Soup, "Soup"),
  Salad: wrapLucideSegmentIcon(Salad, "Salad"),
  Pizza: wrapLucideSegmentIcon(Pizza, "Pizza"),
  Sandwich: wrapLucideSegmentIcon(Sandwich, "Sandwich"),
  Apple: wrapLucideSegmentIcon(Apple, "Apple"),
  Banana: wrapLucideSegmentIcon(Banana, "Banana"),
  Cherry: wrapLucideSegmentIcon(Cherry, "Cherry"),
  Citrus: wrapLucideSegmentIcon(Citrus, "Citrus"),
  Egg: wrapLucideSegmentIcon(Egg, "Egg"),
  Cake: wrapLucideSegmentIcon(Cake, "Cake"),
  Cookie: wrapLucideSegmentIcon(Cookie, "Cookie"),
  Shirt: wrapLucideSegmentIcon(Shirt, "Shirt"),
  SprayCan: wrapLucideSegmentIcon(SprayCan, "SprayCan"),
  Brush: wrapLucideSegmentIcon(Brush, "Brush"),
  BedSingle: wrapLucideSegmentIcon(BedSingle, "BedSingle"),
  Toilet: wrapLucideSegmentIcon(Toilet, "Toilet"),
  Building: wrapLucideSegmentIcon(Building, "Building"),
  TreePine: wrapLucideSegmentIcon(TreePine, "TreePine"),
  Mountain: wrapLucideSegmentIcon(Mountain, "Mountain"),
  Flower: wrapLucideSegmentIcon(Flower, "Flower"),
  Bus: wrapLucideSegmentIcon(Bus, "Bus"),
  TrainFront: wrapLucideSegmentIcon(TrainFront, "TrainFront"),
  Plane: wrapLucideSegmentIcon(Plane, "Plane"),
  AudioLines: wrapLucideSegmentIcon(AudioLines, "AudioLines"),
  AudioWaveform: wrapLucideSegmentIcon(AudioWaveform, "AudioWaveform"),
  ListMusic: wrapLucideSegmentIcon(ListMusic, "ListMusic"),
  Music2: wrapLucideSegmentIcon(Music2, "Music2"),
  Music3: wrapLucideSegmentIcon(Music3, "Music3"),
  Disc: wrapLucideSegmentIcon(Disc, "Disc"),
  Disc2: wrapLucideSegmentIcon(Disc2, "Disc2"),
  DiscAlbum: wrapLucideSegmentIcon(DiscAlbum, "DiscAlbum"),
  MonitorSmartphone: wrapLucideSegmentIcon(MonitorSmartphone, "MonitorSmartphone"),
  TvMinimal: wrapLucideSegmentIcon(TvMinimal, "TvMinimal"),
  Image: wrapLucideSegmentIcon(Image, "Image"),
  Images: wrapLucideSegmentIcon(Images, "Images"),
  Aperture: wrapLucideSegmentIcon(Aperture, "Aperture"),
  Trophy: wrapLucideSegmentIcon(Trophy, "Trophy"),
  HeartPulse: wrapLucideSegmentIcon(HeartPulse, "HeartPulse"),
  Stethoscope: wrapLucideSegmentIcon(Stethoscope, "Stethoscope"),
  Pill: wrapLucideSegmentIcon(Pill, "Pill"),
  Syringe: wrapLucideSegmentIcon(Syringe, "Syringe"),
  Baby: wrapLucideSegmentIcon(Baby, "Baby"),
  Accessibility: wrapLucideSegmentIcon(Accessibility, "Accessibility"),
  Dumbbell: wrapLucideSegmentIcon(Dumbbell, "Dumbbell"),
  Footprints: wrapLucideSegmentIcon(Footprints, "Footprints"),
  PersonStanding: wrapLucideSegmentIcon(PersonStanding, "PersonStanding"),
  Vibrate: wrapLucideSegmentIcon(Vibrate, "Vibrate"),
  LocateFixed: wrapLucideSegmentIcon(LocateFixed, "LocateFixed"),
  Locate: wrapLucideSegmentIcon(Locate, "Locate"),
  Map: wrapLucideSegmentIcon(MapIcon, "Map"),
  Navigation: wrapLucideSegmentIcon(Navigation, "Navigation"),
  CalendarDays: wrapLucideSegmentIcon(CalendarDays, "CalendarDays"),
  CalendarCheck: wrapLucideSegmentIcon(CalendarCheck, "CalendarCheck"),
  MemoryStick: wrapLucideSegmentIcon(MemoryStick, "MemoryStick"),
  Laptop: wrapLucideSegmentIcon(Laptop, "Laptop"),
  Printer: wrapLucideSegmentIcon(Printer, "Printer"),
  Keyboard: wrapLucideSegmentIcon(Keyboard, "Keyboard"),
  Mouse: wrapLucideSegmentIcon(Mouse, "Mouse"),
  Tablet: wrapLucideSegmentIcon(Tablet, "Tablet"),
  Watch: wrapLucideSegmentIcon(Watch, "Watch"),
  Webcam: wrapLucideSegmentIcon(Webcam, "Webcam"),
  WifiOff: wrapLucideSegmentIcon(WifiOff, "WifiOff"),
  BluetoothConnected: wrapLucideSegmentIcon(BluetoothConnected, "BluetoothConnected"),
  Signal: wrapLucideSegmentIcon(Signal, "Signal"),
  SignalHigh: wrapLucideSegmentIcon(SignalHigh, "SignalHigh"),
  SignalLow: wrapLucideSegmentIcon(SignalLow, "SignalLow"),
  Antenna: wrapLucideSegmentIcon(Antenna, "Antenna"),
  Smile: wrapLucideSegmentIcon(Smile, "Smile"),
  Laugh: wrapLucideSegmentIcon(Laugh, "Laugh"),
  Frown: wrapLucideSegmentIcon(Frown, "Frown"),
  ThumbsUp: wrapLucideSegmentIcon(ThumbsUp, "ThumbsUp"),
  ThumbsDown: wrapLucideSegmentIcon(ThumbsDown, "ThumbsDown"),
  Crown: wrapLucideSegmentIcon(Crown, "Crown"),
  Gem: wrapLucideSegmentIcon(Gem, "Gem"),
  Award: wrapLucideSegmentIcon(Award, "Award"),
  Gift: wrapLucideSegmentIcon(Gift, "Gift"),
  PartyPopper: wrapLucideSegmentIcon(PartyPopper, "PartyPopper"),
  Briefcase: wrapLucideSegmentIcon(Briefcase, "Briefcase"),
  GraduationCap: wrapLucideSegmentIcon(GraduationCap, "GraduationCap"),
  BookOpen: wrapLucideSegmentIcon(BookOpen, "BookOpen"),
  Pencil: wrapLucideSegmentIcon(Pencil, "Pencil"),
} as const satisfies Record<string, HugeIconComponent>;

export type LucideSegmentIconKey = keyof typeof LUCIDE_SEGMENT_ICONS;
