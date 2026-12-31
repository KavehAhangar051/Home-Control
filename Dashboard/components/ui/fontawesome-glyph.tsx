import type { ComponentPropsWithRef } from "react";

/** Minimal icon-definition shape shared by the Font Awesome Free packages. */
export interface FontAwesomeGlyphDefinition {
  icon: readonly [number, number, readonly string[], string, string | readonly string[]];
}

export interface FontAwesomeGlyphProps extends Omit<ComponentPropsWithRef<"svg">, "ref"> {
  definition: FontAwesomeGlyphDefinition;
  size?: number;
  ref?: ComponentPropsWithRef<"svg">["ref"];
}

/**
 * Renders a Font Awesome Free icon definition (solid, regular or brand) as an inline SVG.
 * The glyph inherits text color through `currentColor`, so callers size and color it with
 * class names exactly like the glyphs from the other packs.
 */
export function FontAwesomeGlyph({
  definition,
  size = 24,
  ref,
  "aria-hidden": ariaHidden,
  ...props
}: FontAwesomeGlyphProps) {
  const [width, height, , , pathData] = definition.icon;
  const paths = typeof pathData === "string" ? [pathData] : pathData;
  const isDecorative = ariaHidden ?? props["aria-label"] === undefined;

  return (
    // biome-ignore lint/a11y/noSvgWithoutTitle: glyphs are hidden from assistive tech unless the caller provides an aria-label.
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${width} ${height}`}
      width={size}
      height={size}
      fill="currentColor"
      focusable="false"
      {...props}
      aria-hidden={isDecorative}
      ref={ref}
    >
      {paths.map((path) => (
        <path key={path} d={path} />
      ))}
    </svg>
  );
}
