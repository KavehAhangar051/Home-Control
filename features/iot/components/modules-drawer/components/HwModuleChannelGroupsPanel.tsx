"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import type { Segment } from "@/features/iot/hooks/store/types";
import { resolveSegmentGroup } from "@/features/iot/services/cloudflare/mappers";

interface HwModuleChannelGroupsPanelProps {
  modSegments: readonly Segment[];
  moduleGroupName: string;
  availableGroups: readonly string[];
  onUpdateChannelTitle: (segmentId: string, nextTitle: string) => void;
  onToggleExtraGroup: (segment: Segment, targetGroup: string, checked: boolean) => void;
}

export default function HwModuleChannelGroupsPanel({
  modSegments,
  moduleGroupName,
  availableGroups,
  onUpdateChannelTitle,
  onToggleExtraGroup,
}: HwModuleChannelGroupsPanelProps) {
  const [customExtraGroup, setCustomExtraGroup] = useState("");

  const extraGroupCandidates = availableGroups.filter(
    (g) => g !== resolveSegmentGroup(moduleGroupName),
  );

  const trimmedCustom = customExtraGroup.trim();

  const handleAssignCustom = (seg: Segment) => {
    if (!trimmedCustom) return;
    onToggleExtraGroup(seg, trimmedCustom, true);
    setCustomExtraGroup("");
  };

  return (
    <div className="space-y-fluid-sm border-t border-border-color/70 pt-fluid-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="heading-group">تخصیص هم‌زمان کانال‌های خروجی به سایر گروه‌ها</h4>
        <Input
          value={customExtraGroup}
          onChange={(e) => setCustomExtraGroup(e.target.value)}
          placeholder="نام گروه جدید…"
          className="h-10 w-40 text-base sm:h-9 sm:text-xs"
        />
      </div>

      <div className="grid grid-cols-1 gap-fluid-xs @2xl/card:grid-cols-2">
        {modSegments.map((seg) => {
          const ch = seg.moduleChannel ?? 0;
          const extraList = seg.extraGroups ?? [];

          return (
            <div
              key={seg.id}
              className="space-y-2.5 rounded-xl border border-border-color bg-card-bg-solid p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-accent3" dir="ltr">
                  CH {ch} · vPin {seg.pin}
                </span>
                <span className="text-[11px] text-text-secondary">
                  گروه پایه: {resolveSegmentGroup(seg.group)}
                </span>
              </div>

              <Input
                value={seg.title}
                onChange={(e) => onUpdateChannelTitle(seg.id, e.target.value)}
                aria-label={`عنوان خروجی ${ch + 1}`}
                className="h-10 text-base sm:h-9 sm:text-xs"
              />

              <div className="space-y-1.5">
                <span className="block text-[11px] font-medium text-text-secondary">
                  نمایش هم‌زمان در گروه‌های دیگر:
                </span>
                <div className="flex flex-wrap gap-2">
                  {extraGroupCandidates.map((grp) => (
                    <div
                      key={grp}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border-color bg-bg-main/80 px-2.5 py-1 text-xs text-text-primary transition-colors hover:border-accent3/50"
                    >
                      <Checkbox
                        size="sm"
                        checked={extraList.includes(grp)}
                        aria-label={`نمایش خروجی ${ch + 1} در گروه ${grp}`}
                        onCheckedChange={(next) => onToggleExtraGroup(seg, grp, next)}
                      />
                      <span>{grp}</span>
                    </div>
                  ))}

                  {trimmedCustom !== "" &&
                    trimmedCustom !== resolveSegmentGroup(seg.group) &&
                    !extraGroupCandidates.includes(trimmedCustom) && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleAssignCustom(seg)}
                        className="h-7 px-2 text-[11px]"
                      >
                        + افزودن به «{trimmedCustom}»
                      </Button>
                    )}

                  {extraGroupCandidates.length === 0 && trimmedCustom === "" && (
                    <span className="text-[11px] text-text-secondary">
                      گروه دیگری وجود ندارد؛ نام گروه جدید را در کادر بالا بنویس.
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
