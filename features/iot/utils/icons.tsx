import {
  Droplet,
  Fan,
  Home,
  Lamp,
  Lightbulb,
  Lock,
  Moon,
  Music,
  Power,
  Shield,
  Sun,
  Thermometer,
  Zap,
} from "lucide-react";
import type { ComponentType } from "react";

export const SUGGESTED_EMOJIS = [
  "💡", "🌙", "☀️", "❄️", "🔥", "🌀", "🔒", "🔓", "⚡", "🏠",
  "🛋️", "🍳", "🛏️", "💻", "🎵", "📺", "🚪", "🌡️", "💧", "🌿",
];

const ICON_MAP: Record<string, ComponentType<{ className?: string }>> = {
  lightbulb: Lightbulb,
  lamp: Lamp,
  sun: Sun,
  moon: Moon,
  fan: Fan,
  thermometer: Thermometer,
  droplet: Droplet,
  lock: Lock,
  shield: Shield,
  power: Power,
  zap: Zap,
  home: Home,
  music: Music,
};

export function hasIcon(name?: string): boolean {
  return Boolean(name && ICON_MAP[name]);
}

export function getSegmentIcon(name?: string): ComponentType<{ className?: string }> {
  return (name && ICON_MAP[name]) || Lightbulb;
}
