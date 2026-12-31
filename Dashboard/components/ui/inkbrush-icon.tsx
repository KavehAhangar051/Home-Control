import { KOBYO_BLOCKPRINT_ICON_PATHS } from "@/lib/koboyoBlockprintIcons";
import { KOBYO_CARTOON_ICON_PATHS } from "@/lib/koboyoCartoonIcons";
import { KOBYO_GEOMETRIC_ICON_PATHS } from "@/lib/koboyoGeometricIcons";
import { KOBYO_INKBRUSH_ICON_PATHS } from "@/lib/koboyoInkbrushIcons";
import { KOBYO_ORIGINAL_ICON_PATHS } from "@/lib/koboyoOriginalIcons";
import { KOBYO_SOLID_ICON_PATHS } from "@/lib/koboyoSolidIcons";
import { KOBYO_STICK_ICON_PATHS } from "@/lib/koboyoStickIcons";

const DASHBOARD_BASE_PATH = process.env["NEXT_PUBLIC_DASHBOARD_BASE_PATH"] ?? "";

/**
 * Optical live area of the Koboyo glyphs inside their square box.
 * Koboyo sources are cropped tightly to the artwork, so they need a smaller inset than the
 * default 20/24 (83%) live area to look the same size next to the other dashboard packs;
 * 92% keeps them close to Lucide/Hugeicons/Phosphor while staying inside the box.
 */
const KOBYO_MASK_SIZE = "92% 92%";

const KOBYO_ICON_PATHS_BY_COLLECTION = {
  original: KOBYO_ORIGINAL_ICON_PATHS,
  geometric: KOBYO_GEOMETRIC_ICON_PATHS,
  stick: KOBYO_STICK_ICON_PATHS,
  cartoon: KOBYO_CARTOON_ICON_PATHS,
  solid: KOBYO_SOLID_ICON_PATHS,
  inkbrush: KOBYO_INKBRUSH_ICON_PATHS,
  blockprint: KOBYO_BLOCKPRINT_ICON_PATHS,
} as const;

export type KoboyoIconCollection = keyof typeof KOBYO_ICON_PATHS_BY_COLLECTION;

export function isKoboyoIconCollection(value: string): value is KoboyoIconCollection {
  return Object.hasOwn(KOBYO_ICON_PATHS_BY_COLLECTION, value);
}

interface KoboyoMaskIconProps extends React.HTMLAttributes<HTMLSpanElement> {
  name: string;
  size?: number | string;
  color?: string;
  collection: KoboyoIconCollection;
  ref?: React.Ref<HTMLSpanElement>;
}

export type KoboyoIconProps = Omit<KoboyoMaskIconProps, "collection">;

export type InkbrushIconProps = KoboyoIconProps;

export type BlockprintIconProps = KoboyoIconProps;

function getKoboyoIconPath(collection: KoboyoIconCollection, name: string): string | null {
  const paths = KOBYO_ICON_PATHS_BY_COLLECTION[collection] as Record<string, string>;

  return Object.hasOwn(paths, name) ? (paths[name] ?? null) : null;
}

function KoboyoMaskIcon({
  name,
  size = 24,
  color,
  collection,
  style,
  className,
  ...props
}: KoboyoMaskIconProps) {
  const iconPath = getKoboyoIconPath(collection, name);

  if (!iconPath) return null;

  const numericSize = Number(size);
  const isNumericSize = Number.isFinite(numericSize) && String(numericSize) === String(size);
  const dimension = isNumericSize ? `${numericSize}px` : String(size);
  const maskUrl = `url("${DASHBOARD_BASE_PATH}${iconPath}")`;
  const hasWidthClass = /(?:^|\s)(?:size-|w-)/.test(className ?? "");
  const hasHeightClass = /(?:^|\s)(?:size-|h-)/.test(className ?? "");

  return (
    <span
      {...props}
      className={className}
      style={{
        ...style,
        display: "inline-block",
        flexShrink: 0,
        width: style?.width ?? (hasWidthClass ? undefined : dimension),
        height: style?.height ?? (hasHeightClass ? undefined : dimension),
        backgroundColor: color ?? "currentColor",
        maskImage: maskUrl,
        maskMode: "alpha",
        maskPosition: "center",
        maskRepeat: "no-repeat",
        maskSize: KOBYO_MASK_SIZE,
        WebkitMaskImage: maskUrl,
        WebkitMaskPosition: "center",
        WebkitMaskRepeat: "no-repeat",
        WebkitMaskSize: KOBYO_MASK_SIZE,
      }}
    />
  );
}

/** Renders a locally hosted Koboyo glyph from any of the collection's styles as a CSS mask. */
export function KoboyoIcon(props: KoboyoMaskIconProps) {
  return <KoboyoMaskIcon {...props} />;
}

/** Renders a locally hosted Koboyo Inkbrush glyph as a colorable CSS mask. */
export function InkbrushIcon(props: InkbrushIconProps) {
  return <KoboyoMaskIcon {...props} collection="inkbrush" />;
}

/** Renders a locally hosted Koboyo Blockprint glyph as a colorable CSS mask. */
export function BlockprintIcon(props: BlockprintIconProps) {
  return <KoboyoMaskIcon {...props} collection="blockprint" />;
}
