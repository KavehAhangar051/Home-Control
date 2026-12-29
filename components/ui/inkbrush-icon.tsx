import { KOBYO_BLOCKPRINT_ICON_PATHS } from "@/lib/koboyoBlockprintIcons";
import { KOBYO_INKBRUSH_ICON_PATHS } from "@/lib/koboyoInkbrushIcons";

const DASHBOARD_BASE_PATH = process.env["NEXT_PUBLIC_DASHBOARD_BASE_PATH"] ?? "";

/**
 * Optical live area of the Koboyo glyphs inside their square box.
 * Koboyo sources are cropped tightly to the artwork, so they need a smaller inset than the
 * default 20/24 (83%) live area to look the same size next to the other dashboard packs;
 * 92% keeps them close to Lucide/Hugeicons/Phosphor while staying inside the box.
 */
const KOBYO_MASK_SIZE = "92% 92%";

type KoboyoIconCollection = "inkbrush" | "blockprint";

interface KoboyoMaskIconProps extends React.HTMLAttributes<HTMLSpanElement> {
  name: string;
  size?: number | string;
  color?: string;
  collection: KoboyoIconCollection;
  ref?: React.Ref<HTMLSpanElement>;
}

export type InkbrushIconProps = Omit<KoboyoMaskIconProps, "collection">;

export type BlockprintIconProps = Omit<KoboyoMaskIconProps, "collection">;

function isBlockprintIconName(name: string): name is keyof typeof KOBYO_BLOCKPRINT_ICON_PATHS {
  return Object.hasOwn(KOBYO_BLOCKPRINT_ICON_PATHS, name);
}

function isInkbrushIconName(name: string): name is keyof typeof KOBYO_INKBRUSH_ICON_PATHS {
  return Object.hasOwn(KOBYO_INKBRUSH_ICON_PATHS, name);
}

function getKoboyoIconPath(collection: KoboyoIconCollection, name: string): string | null {
  if (collection === "blockprint" && isBlockprintIconName(name)) {
    return KOBYO_BLOCKPRINT_ICON_PATHS[name];
  }

  if (collection === "inkbrush" && isInkbrushIconName(name)) {
    return KOBYO_INKBRUSH_ICON_PATHS[name];
  }

  return null;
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

/** Renders a locally hosted Koboyo Inkbrush glyph as a colorable CSS mask. */
export function InkbrushIcon(props: InkbrushIconProps) {
  return <KoboyoMaskIcon {...props} collection="inkbrush" />;
}

/** Renders a locally hosted Koboyo Blockprint glyph as a colorable CSS mask. */
export function BlockprintIcon(props: BlockprintIconProps) {
  return <KoboyoMaskIcon {...props} collection="blockprint" />;
}
