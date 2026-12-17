import { KOBYO_INKBRUSH_ICON_PATHS } from "@/lib/koboyoInkbrushIcons";

export interface InkbrushIconProps extends React.SVGProps<SVGSVGElement> {
  name: string;
  size?: number | string;
  color?: string;
}

/** Renders a locally hosted Koboyo Inkbrush glyph as a colorable SVG mask. */
export function InkbrushIcon({ name, size = 24, color, style, ...props }: InkbrushIconProps) {
  const iconPath = KOBYO_INKBRUSH_ICON_PATHS[name as keyof typeof KOBYO_INKBRUSH_ICON_PATHS];
  if (!iconPath) return null;

  const dimension = typeof size === "number" ? `${size}px` : size;

  return (
    <svg
      {...props}
      width={dimension}
      height={dimension}
      viewBox="0 0 24 24"
      fill="none"
      style={{
        ...style,
        display: "inline-block",
        flexShrink: 0,
        backgroundColor: color ?? "currentColor",
        maskImage: `url("${iconPath}")`,
        maskMode: "alpha",
        maskPosition: "center",
        maskRepeat: "no-repeat",
        maskSize: "contain",
        WebkitMaskImage: `url("${iconPath}")`,
        WebkitMaskPosition: "center",
        WebkitMaskRepeat: "no-repeat",
        WebkitMaskSize: "contain",
      }}
    />
  );
}
