import type { CompositeDevice, Macro, Segment } from "@/features/iot";
import { getFooterMacros } from "@/features/iot/utils/macroGroupUtils";
import { type BridgeAuthUserSnapshot, canBridgeUserExecuteMacro } from "@/lib/authSessionBridge";

const BIDI_CHARS_REGEX = /[\u200c\u200f\u202a-\u202e]/g;
const MULTI_SPACE_REGEX = /\s+/g;

export function filterVisibleMacros(
  macros: readonly Macro[],
  rbac?: {
    bridgeUser: BridgeAuthUserSnapshot | null;
    segments: readonly Segment[];
    compositeDevices: readonly CompositeDevice[];
  },
): Macro[] {
  return macros.filter((macro) => {
    const cleanTitle = macro.title
      .replace(BIDI_CHARS_REGEX, "")
      .replace(MULTI_SPACE_REGEX, " ")
      .trim();

    if (cleanTitle === "تمام سگمنت ها روشن") {
      return false;
    }

    if (
      rbac?.bridgeUser &&
      !canBridgeUserExecuteMacro(rbac.bridgeUser, macro, rbac.segments, rbac.compositeDevices)
    ) {
      return false;
    }

    return true;
  });
}


/** Group-assigned macros are launched from their group card, not the footer. */
export function filterFooterMacros(
  macros: readonly Macro[],
  rbac?: {
    bridgeUser: BridgeAuthUserSnapshot | null;
    segments: readonly Segment[];
    compositeDevices: readonly CompositeDevice[];
  },
): Macro[] {
  return getFooterMacros(filterVisibleMacros(macros, rbac));
}
