"use client";

import type { IconProps } from "@animate-ui/react/icons";
import {
  Activity as LucideActivity,
  AlertTriangle as LucideAlertTriangle,
  ArrowDown as LucideArrowDown,
  ArrowRight as LucideArrowRight,
  ArrowUp as LucideArrowUp,
  ArrowUpDown as LucideArrowUpDown,
  ArrowUpLeft as LucideArrowUpLeft,
  BellDot as LucideBellDot,
  Bluetooth as LucideBluetooth,
  BluetoothConnected as LucideBluetoothConnected,
  Bookmark as LucideBookmark,
  Box as LucideBox,
  Boxes as LucideBoxes,
  Camera as LucideCamera,
  CarIcon as LucideCarIcon,
  Check as LucideCheck,
  CheckCircle2 as LucideCheckCircle2,
  CheckIcon as LucideCheckIcon,
  ChevronDown as LucideChevronDown,
  ChevronLeft as LucideChevronLeft,
  ChevronRight as LucideChevronRight,
  ChevronUp as LucideChevronUp,
  ClipboardPaste as LucideClipboardPaste,
  ClockIcon as LucideClockIcon,
  Cloud as LucideCloud,
  CoffeeIcon as LucideCoffeeIcon,
  Columns2 as LucideColumns2,
  Columns3 as LucideColumns3,
  Compass as LucideCompass,
  Copy as LucideCopy,
  Cpu as LucideCpu,
  DoorClosed as LucideDoorClosed,
  DoorOpen as LucideDoorOpen,
  Download as LucideDownload,
  Edit3 as LucideEdit3,
  ExternalLink as LucideExternalLink,
  Eye as LucideEye,
  EyeOff as LucideEyeOff,
  Files as LucideFiles,
  FilterX as LucideFilterX,
  FlagIcon as LucideFlagIcon,
  Flame as LucideFlame,
  Folder as LucideFolder,
  FolderOpen as LucideFolderOpen,
  FolderPlus as LucideFolderPlus,
  FolderTree as LucideFolderTree,
  Frame as LucideFrame,
  Globe as LucideGlobe,
  Grid as LucideGrid,
  GripHorizontal as LucideGripHorizontal,
  Hand as LucideHand,
  HeartIcon as LucideHeartIcon,
  HelpCircle as LucideHelpCircle,
  Home as LucideHome,
  Info as LucideInfo,
  KeyRound as LucideKeyRound,
  Layers as LucideLayers,
  Layers3 as LucideLayers3,
  LayoutGrid as LucideLayoutGrid,
  LeafIcon as LucideLeafIcon,
  Lightbulb as LucideLightbulb,
  LightbulbIcon as LucideLightbulbIcon,
  Loader2 as LucideLoader2,
  LoaderCircle as LucideLoaderCircle,
  Lock as LucideLock,
  LockOpen as LucideLockOpen,
  LogOut as LucideLogOut,
  Maximize as LucideMaximize,
  Minimize2 as LucideMinimize2,
  Minus as LucideMinus,
  Monitor as LucideMonitor,
  MousePointerClick as LucideMousePointerClick,
  Music as LucideMusic,
  Network as LucideNetwork,
  Orbit as LucideOrbit,
  Palette as LucidePalette,
  PanelLeft as LucidePanelLeft,
  PanelsTopLeft as LucidePanelsTopLeft,
  Pencil as LucidePencil,
  Pipette as LucidePipette,
  Play as LucidePlay,
  Plus as LucidePlus,
  Power as LucidePower,
  PowerOff as LucidePowerOff,
  Redo2 as LucideRedo2,
  RefreshCw as LucideRefreshCw,
  RotateCcw as LucideRotateCcw,
  Rows2 as LucideRows2,
  Save as LucideSave,
  Scissors as LucideScissors,
  Search as LucideSearch,
  SearchIcon as LucideSearchIcon,
  Server as LucideServer,
  Share2 as LucideShare2,
  ShieldCheck as LucideShieldCheck,
  SlidersHorizontal as LucideSlidersHorizontal,
  Smile as LucideSmile,
  SmileIcon as LucideSmileIcon,
  SmilePlusIcon as LucideSmilePlusIcon,
  Snowflake as LucideSnowflake,
  Sparkles as LucideSparkles,
  SparklesIcon as LucideSparklesIcon,
  Square as LucideSquare,
  Tablet as LucideTablet,
  Thermometer as LucideThermometer,
  Trash2 as LucideTrash2,
  TrendingDown as LucideTrendingDown,
  TrendingUp as LucideTrendingUp,
  Undo2 as LucideUndo2,
  Unlink as LucideUnlink,
  Unlock as LucideUnlock,
  UserPlus as LucideUserPlus,
  UserRound as LucideUserRound,
  UserRoundIcon as LucideUserRoundIcon,
  VolleyballIcon as LucideVolleyballIcon,
  WifiOff as LucideWifiOff,
  Workflow as LucideWorkflow,
  X as LucideX,
  XCircle as LucideXCircle,
  XIcon as LucideXIcon,
  ZoomOut as LucideZoomOut,
  type LucideIcon,
} from "lucide-react";
import type React from "react";
import { createHugeIcon } from "@/components/ui/hugeicon-factory";

function wrap(icon: LucideIcon, name: string) {
  // SAFETY: Lucide icons implement the SVG component surface expected by the shared animated factory.
  return createHugeIcon(icon as unknown as React.ComponentType<IconProps<never>>, name, true);
}

export const Activity = wrap(LucideActivity, "Activity");
export const AlertTriangle = wrap(LucideAlertTriangle, "AlertTriangle");
export const ArrowDown = wrap(LucideArrowDown, "ArrowDown");
export const ArrowRight = wrap(LucideArrowRight, "ArrowRight");
export const ArrowUp = wrap(LucideArrowUp, "ArrowUp");
export const ArrowUpDown = wrap(LucideArrowUpDown, "ArrowUpDown");
export const ArrowUpLeft = wrap(LucideArrowUpLeft, "ArrowUpLeft");
export const BellDot = wrap(LucideBellDot, "BellDot");
export const Bluetooth = wrap(LucideBluetooth, "Bluetooth");
export const BluetoothConnected = wrap(LucideBluetoothConnected, "BluetoothConnected");
export const Bookmark = wrap(LucideBookmark, "Bookmark");
export const Box = wrap(LucideBox, "Box");
export const Boxes = wrap(LucideBoxes, "Boxes");
export const Camera = wrap(LucideCamera, "Camera");
export const CarIcon = wrap(LucideCarIcon, "Car");
export const Check = wrap(LucideCheck, "Check");
export const CheckCircle2 = wrap(LucideCheckCircle2, "CheckCircle2");
export const CheckIcon = wrap(LucideCheckIcon, "Check");
export const ChevronDown = wrap(LucideChevronDown, "ChevronDown");
export const ChevronLeft = wrap(LucideChevronLeft, "ChevronLeft");
export const ChevronRight = wrap(LucideChevronRight, "ChevronRight");
export const ChevronUp = wrap(LucideChevronUp, "ChevronUp");
export const ClipboardPaste = wrap(LucideClipboardPaste, "ClipboardPaste");
export const ClockIcon = wrap(LucideClockIcon, "Clock");
export const Cloud = wrap(LucideCloud, "Cloud");
export const CoffeeIcon = wrap(LucideCoffeeIcon, "Coffee");
export const Columns2 = wrap(LucideColumns2, "Columns2");
export const Columns3 = wrap(LucideColumns3, "Columns3");
export const Compass = wrap(LucideCompass, "Compass");
export const Copy = wrap(LucideCopy, "Copy");
export const Cpu = wrap(LucideCpu, "Cpu");
export const DoorClosed = wrap(LucideDoorClosed, "DoorClosed");
export const DoorOpen = wrap(LucideDoorOpen, "DoorOpen");
export const Download = wrap(LucideDownload, "Download");
export const Edit3 = wrap(LucideEdit3, "Edit3");
export const ExternalLink = wrap(LucideExternalLink, "ExternalLink");
export const Eye = wrap(LucideEye, "Eye");
export const EyeOff = wrap(LucideEyeOff, "EyeOff");
export const Files = wrap(LucideFiles, "Files");
export const FilterX = wrap(LucideFilterX, "FilterX");
export const FlagIcon = wrap(LucideFlagIcon, "Flag");
export const Flame = wrap(LucideFlame, "Flame");
export const Folder = wrap(LucideFolder, "Folder");
export const FolderOpen = wrap(LucideFolderOpen, "FolderOpen");
export const FolderPlus = wrap(LucideFolderPlus, "FolderPlus");
export const FolderTree = wrap(LucideFolderTree, "FolderTree");
export const Frame = wrap(LucideFrame, "Frame");
export const Globe = wrap(LucideGlobe, "Globe");
export const Grid = wrap(LucideGrid, "Grid");
export const GripHorizontal = wrap(LucideGripHorizontal, "GripHorizontal");
export const Hand = wrap(LucideHand, "Hand");
export const HeartIcon = wrap(LucideHeartIcon, "Heart");
export const HelpCircle = wrap(LucideHelpCircle, "HelpCircle");
export const Home = wrap(LucideHome, "Home");
export const Info = wrap(LucideInfo, "Info");
export const KeyRound = wrap(LucideKeyRound, "KeyRound");
export const Layers = wrap(LucideLayers, "Layers");
export const Layers3 = wrap(LucideLayers3, "Layers3");
export const LayoutGrid = wrap(LucideLayoutGrid, "LayoutGrid");
export const LeafIcon = wrap(LucideLeafIcon, "Leaf");
export const Lightbulb = wrap(LucideLightbulb, "Lightbulb");
export const LightbulbIcon = wrap(LucideLightbulbIcon, "Lightbulb");
export const Loader2 = wrap(LucideLoader2, "Loader2");
export const LoaderCircle = wrap(LucideLoaderCircle, "LoaderCircle");
export const Lock = wrap(LucideLock, "Lock");
export const LockOpen = wrap(LucideLockOpen, "LockOpen");
export const LogOut = wrap(LucideLogOut, "LogOut");
export const Maximize = wrap(LucideMaximize, "Maximize");
export const Minimize2 = wrap(LucideMinimize2, "Minimize2");
export const Minus = wrap(LucideMinus, "Minus");
export const Monitor = wrap(LucideMonitor, "Monitor");
export const MousePointerClick = wrap(LucideMousePointerClick, "MousePointerClick");
export const Music = wrap(LucideMusic, "Music");
export const Network = wrap(LucideNetwork, "Network");
export const Orbit = wrap(LucideOrbit, "Orbit");
export const Palette = wrap(LucidePalette, "Palette");
export const PanelLeft = wrap(LucidePanelLeft, "PanelLeft");
export const PanelsTopLeft = wrap(LucidePanelsTopLeft, "PanelsTopLeft");
export const Pencil = wrap(LucidePencil, "Pencil");
export const Pipette = wrap(LucidePipette, "Pipette");
export const Play = wrap(LucidePlay, "Play");
export const Plus = wrap(LucidePlus, "Plus");
export const Power = wrap(LucidePower, "Power");
export const PowerOff = wrap(LucidePowerOff, "PowerOff");
export const Redo2 = wrap(LucideRedo2, "Redo2");
export const RefreshCw = wrap(LucideRefreshCw, "RefreshCw");
export const RotateCcw = wrap(LucideRotateCcw, "RotateCcw");
export const Rows2 = wrap(LucideRows2, "Rows2");
export const Save = wrap(LucideSave, "Save");
export const Scissors = wrap(LucideScissors, "Scissors");
export const Search = wrap(LucideSearch, "Search");
export const SearchIcon = wrap(LucideSearchIcon, "Search");
export const Server = wrap(LucideServer, "Server");
export const Share2 = wrap(LucideShare2, "Share2");
export const ShieldCheck = wrap(LucideShieldCheck, "ShieldCheck");
export const SlidersHorizontal = wrap(LucideSlidersHorizontal, "SlidersHorizontal");
export const Smile = wrap(LucideSmile, "Smile");
export const SmileIcon = wrap(LucideSmileIcon, "Smile");
export const SmilePlusIcon = wrap(LucideSmilePlusIcon, "SmilePlus");
export const Snowflake = wrap(LucideSnowflake, "Snowflake");
export const Sparkles = wrap(LucideSparkles, "Sparkles");
export const SparklesIcon = wrap(LucideSparklesIcon, "Sparkles");
export const Square = wrap(LucideSquare, "Square");
export const Tablet = wrap(LucideTablet, "Tablet");
export const Thermometer = wrap(LucideThermometer, "Thermometer");
export const Trash2 = wrap(LucideTrash2, "Trash2");
export const TrendingDown = wrap(LucideTrendingDown, "TrendingDown");
export const TrendingUp = wrap(LucideTrendingUp, "TrendingUp");
export const Undo2 = wrap(LucideUndo2, "Undo2");
export const Unlink = wrap(LucideUnlink, "Unlink");
export const Unlock = wrap(LucideUnlock, "Unlock");
export const UserPlus = wrap(LucideUserPlus, "UserPlus");
export const UserRound = wrap(LucideUserRound, "UserRound");
export const UserRoundIcon = wrap(LucideUserRoundIcon, "UserRound");
export const VolleyballIcon = wrap(LucideVolleyballIcon, "Volleyball");
export const WifiOff = wrap(LucideWifiOff, "WifiOff");
export const Workflow = wrap(LucideWorkflow, "Workflow");
export const X = wrap(LucideX, "X");
export const XCircle = wrap(LucideXCircle, "XCircle");
export const XIcon = wrap(LucideXIcon, "X");
export const ZoomOut = wrap(LucideZoomOut, "ZoomOut");
