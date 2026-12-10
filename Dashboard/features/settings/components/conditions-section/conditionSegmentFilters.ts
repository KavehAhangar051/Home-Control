import type { Segment } from "@/features/iot";
import { isAnalogInputSegment, isDigitalSensorInput } from "@/features/iot";

export type ConditionSegmentKindFilter = "all" | "digital" | "analog";

export type ConditionComponentFilter =
  | "all"
  | "switch"
  | "pir"
  | "digital-generic"
  | "lm35"
  | "ldr"
  | "analog-sensor"
  | "resistor";

export const CONDITION_COMPONENT_FILTERS: Array<{
  value: Exclude<ConditionComponentFilter, "all">;
  label: string;
}> = [
  { value: "switch", label: "کلید یا شستی" },
  { value: "pir", label: "سنسور حرکتی · PIR" },
  { value: "digital-generic", label: "سنسور دیجیتال عمومی" },
  { value: "lm35", label: "سنسور دما · LM35" },
  { value: "ldr", label: "سنسور نوری · LDR" },
  { value: "analog-sensor", label: "سنسور آنالوگ" },
  { value: "resistor", label: "ورودی مقاومتی" },
];

export function parseConditionComponentFilter(value: string): ConditionComponentFilter {
  if (value === "all") return value;

  return CONDITION_COMPONENT_FILTERS.find((option) => option.value === value)?.value ?? "all";
}

export function getConditionSegmentKind(segment: Segment): "digital" | "analog" {
  return isAnalogInputSegment(segment) ? "analog" : "digital";
}

export function getConditionComponentFilter(
  segment: Segment,
): Exclude<ConditionComponentFilter, "all"> {
  if (isAnalogInputSegment(segment)) {
    if (segment.analogInputSource === "resistor") return "resistor";

    if (segment.analogInterpretation?.model === "lm35") return "lm35";

    if (segment.analogInterpretation?.model === "ldr") return "ldr";

    return "analog-sensor";
  }

  if (!isDigitalSensorInput(segment.type, segment.digitalInputSource)) return "switch";

  return segment.digitalSensorModel === "pir" ? "pir" : "digital-generic";
}

export function getConditionComponentLabel(segment: Segment): string {
  const filter = getConditionComponentFilter(segment);

  return CONDITION_COMPONENT_FILTERS.find((option) => option.value === filter)?.label ?? "قطعه";
}

function normalizeConditionSearchText(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .toLocaleLowerCase("fa");
}

export function normalizeConditionSearchQuery(searchQuery: string): string {
  return normalizeConditionSearchText(searchQuery.trim());
}

export function matchesConditionSegment(
  segment: Segment,
  kindFilter: ConditionSegmentKindFilter,
  componentFilter: ConditionComponentFilter,
  normalizedSearchQuery: string,
): boolean {
  const kind = getConditionSegmentKind(segment);

  if (kindFilter !== "all" && kind !== kindFilter) return false;

  if (componentFilter !== "all" && getConditionComponentFilter(segment) !== componentFilter) {
    return false;
  }

  if (!normalizedSearchQuery) return true;

  const searchableText = normalizeConditionSearchText(
    [
      segment.title,
      "GPIO",
      segment.pin,
      segment.group,
      kind === "analog" ? "ورودی آنالوگ" : "ورودی دیجیتال",
      getConditionComponentLabel(segment),
      segment.analogInterpretation?.gaugeTitle ?? "",
      segment.analogInterpretation?.gaugeUnit ?? "",
    ].join(" "),
  );

  return searchableText.includes(normalizedSearchQuery);
}
