import { KOBYO_INKBRUSH_ICON_PATHS } from "@/lib/koboyoInkbrushIcons";

const DASHBOARD_BASE_PATH = process.env.NEXT_PUBLIC_DASHBOARD_BASE_PATH ?? "";

export interface InkbrushIconProps extends React.HTMLAttributes<HTMLSpanElement> {
  name: string;
  size?: number | string;
  color?: string;
  ref?: React.Ref<HTMLSpanElement>;
}

/** Renders a locally hosted Koboyo Inkbrush glyph as a colorable CSS mask. */
export function InkbrushIcon({ name, size = 24, color, style, ...props }: InkbrushIconProps) {
  const iconPath = KOBYO_INKBRUSH_ICON_PATHS[name as keyof typeof KOBYO_INKBRUSH_ICON_PATHS];
  if (!iconPath) return null;

  const dimension = typeof size === "number" ? `${size}px` : size;
  const maskUrl = `url("${DASHBOARD_BASE_PATH}${iconPath}")`;

  return (
    <span
      {...props}
      style={{
        ...style,
        display: "inline-block",
        flexShrink: 0,
        width: dimension,
        height: dimension,
        backgroundColor: color ?? "currentColor",
        maskImage: maskUrl,
        maskMode: "alpha",
        maskPosition: "center",
        maskRepeat: "no-repeat",
        maskSize: "contain",
        WebkitMaskImage: maskUrl,
        WebkitMaskPosition: "center",
        WebkitMaskRepeat: "no-repeat",
        WebkitMaskSize: "contain",
      }}
    />
  );
}
