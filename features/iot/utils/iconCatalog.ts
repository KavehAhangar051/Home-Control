export type IconCategoryId = "all" | "lighting" | "climate" | "security" | "power" | "media" | "general";

export interface IconCatalogEntry {
  id: string;
  label: string;
  category: IconCategoryId;
  keywords?: string[];
  emoji?: string;
}

export const ICON_CATEGORIES: readonly { id: IconCategoryId; label: string }[] = [
  { id: "all", label: "همه" },
  { id: "lighting", label: "روشنایی" },
  { id: "climate", label: "تهویه" },
  { id: "security", label: "امنیت" },
  { id: "power", label: "برق" },
  { id: "media", label: "رسانه" },
  { id: "general", label: "عمومی" },
];

export const ICON_CATALOG: readonly IconCatalogEntry[] = [
  { id: "lightbulb", label: "چراغ", category: "lighting", keywords: ["light", "lamp", "چراغ"] },
  { id: "sun", label: "نور روز", category: "lighting", keywords: ["sun", "bright", "خورشید"] },
  { id: "moon", label: "شب", category: "lighting", keywords: ["moon", "night", "شب"] },
  { id: "fan", label: "فن", category: "climate", keywords: ["fan", "air", "تهویه"] },
  { id: "thermometer", label: "دماسنج", category: "climate", keywords: ["temp", "دما"] },
  { id: "droplet", label: "رطوبت", category: "climate", keywords: ["humidity", "water", "رطوبت"] },
  { id: "lock", label: "قفل", category: "security", keywords: ["lock", "door", "قفل"] },
  { id: "shield", label: "امنیت", category: "security", keywords: ["shield", "امنیت"] },
  { id: "power", label: "برق", category: "power", keywords: ["power", "switch", "برق"] },
  { id: "zap", label: "انرژی", category: "power", keywords: ["energy", "انرژی"] },
  { id: "home", label: "خانه", category: "general", keywords: ["home", "خانه"] },
  { id: "music", label: "موسیقی", category: "media", keywords: ["music", "صدا"] },
];

export function getIconCatalogEntry(id?: string): IconCatalogEntry | undefined {
  if (!id) return undefined;
  return ICON_CATALOG.find((e) => e.id === id);
}

export function searchIconCatalog(query = "", category: IconCategoryId = "all"): IconCatalogEntry[] {
  const q = query.trim().toLowerCase();
  return ICON_CATALOG.filter((item) => {
    if (category !== "all" && item.category !== category) return false;
    if (!q) return true;
    return (
      item.id.toLowerCase().includes(q) ||
      item.label.toLowerCase().includes(q) ||
      (item.keywords ?? []).some((k) => k.toLowerCase().includes(q))
    );
  });
}
