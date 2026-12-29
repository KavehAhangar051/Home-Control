/**
 * @file features/iot/hooks/achaemenidState/core/segmentOperations/segmentOperationTypes.ts
 * @description Public input and decision types for planning segment additions.
 */

import type {
  Segment,
  SegmentStateLabels,
} from "@/features/iot/hooks/store/types";
import type {
  AnalogInputSegmentOptions,
} from "@/features/iot/utils/analogInput";
import type {
  AnalogSegmentOptions,
} from "@/features/iot/utils/analogOutput";
import type {
  DigitalInputSegmentOptions,
} from "@/features/iot/utils/digitalInput";
import type {
  OutputDeviceCategory,
} from "@/features/iot/utils/outputDevice";

export interface AddSegmentInput {
  type: string;
  pin: string;
  title?: string;
  group?: string;
  mode?: "switch" | "push";
  auto_off?: number;
  icon?: string;
  groupIcon?: string;
  analogConfig?: AnalogSegmentOptions;
  analogInputConfig?: AnalogInputSegmentOptions;
  digitalInputConfig?: DigitalInputSegmentOptions;
  stateLabels?: SegmentStateLabels;
  outputCategory?: OutputDeviceCategory;
  invertOutput?: boolean;
  isVirtual?: boolean;
  nodeId?: number;
  remotePin?: number;
}

export type AddSegmentDecision =
  | { ok: false; errorMessage: string }
  | {
      ok: true;
      newSegment: Segment;
      finalGroup: string;
      nextSegments: Segment[];
      replacedPlaceholder: boolean;
    };
