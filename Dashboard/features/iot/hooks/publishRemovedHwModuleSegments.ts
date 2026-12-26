import type { Segment } from "@/features/iot/hooks/store/types";
import { withSegmentPublishers } from "@/features/iot/services/mqtt/lazyPublishers";

/** Dispatches removal commands for channels removed from the local hardware-module plan. */
export function publishRemovedHwModuleSegments(segments: readonly Segment[]): void {
  if (segments.length === 0) return;

  withSegmentPublishers(({ publishDeleteSegmentCommand }) => {
    for (const segment of segments) {
      publishDeleteSegmentCommand(segment.id, segment.pin);
    }
  });
}
