"use client";

import { createElement } from "react";
import { Zap } from "@/components/ui/hugeicons-groups/shell";
import type { Macro } from "@/features/iot/hooks/store/types";
import { getSegmentIcon, hasIcon } from "@/features/iot/utils/icons";
import { cn } from "@/lib/utils";

const BIDI_CHARS_REGEX = /[\u200c\u200f\u202a-\u202e]/g;
const MULTI_SPACE_REGEX = /\s+/g;

export function filterVisibleMacros(macros: readonly Macro[]): Macro[] {
  return macros.filter(
    (macro) =>
      macro.title.replace(BIDI_CHARS_REGEX, "").replace(MULTI_SPACE_REGEX, " ").trim() !==
      "تمام سگمنت ها روشن",
  );
}

export function isMultiCharTextIcon(icon?: string): boolean {
  if (!icon || hasIcon(icon)) return false;

  const trimmed = icon.trim();

  return trimmed.length > 2 && /^[\w.-]+$/.test(trimmed);
}

export function MacroGlyph({
  icon,
  className = "size-3.5",
}: {
  icon?: string;
  className?: string;
}) {
  if (icon) {
    if (hasIcon(icon)) {
      return createElement(getSegmentIcon(icon), {
        className: cn(className, "shrink-0"),
        strokeWidth: 1.9,
        "aria-hidden": true,
      });
    }

    if (isMultiCharTextIcon(icon)) {
      return (
        <span
          aria-hidden="true"
          className="inline-flex shrink-0 items-center justify-center px-1 font-mono text-[10px] font-semibold tracking-tight leading-none"
          dir="ltr"
        >
          {icon.trim()}
        </span>
      );
    }

    return (
      <span
        aria-hidden="true"
        className="inline-flex shrink-0 items-center justify-center text-sm leading-none"
      >
        {icon}
      </span>
    );
  }

  return <Zap aria-hidden="true" strokeWidth={1.9} className={cn(className, "shrink-0")} />;
}
