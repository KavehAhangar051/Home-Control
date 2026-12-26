import type { Macro } from "@/features/iot/services/config/types";

/** Keeps custom buttons assigned to exactly one existing dashboard group. */
export function getMacrosForGroup(macros: readonly Macro[], groupName: string): Macro[] {
  return macros.filter((macro) => macro.group?.trim() === groupName);
}

/** Only unassigned custom buttons remain in the legacy footer launcher. */
export function getFooterMacros(macros: readonly Macro[]): Macro[] {
  return macros.filter((macro) => !macro.group?.trim());
}
