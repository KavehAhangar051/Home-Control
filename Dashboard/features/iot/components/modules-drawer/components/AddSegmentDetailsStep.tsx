"use client";

import FormDetailsInput from "./FormDetailsInput";
import { getSegmentTypeMeta } from "./segmentWizardMeta";

interface AddSegmentDetailsStepProps {
  selectedType: string;
  customTitle: string;
  setCustomTitle: (val: string) => void;
  groupName: string;
  setGroupName: (val: string) => void;
  segmentIcon: string;
  setSegmentIcon: (val: string) => void;
  groupIcon: string;
  setGroupIcon: (val: string) => void;
  existingGroups: string[];
  lockedGroupName?: string;
  mobilePreview?: React.ReactNode;
}

/**
 * Step 2 of AddSegmentForm: custom name, smart quick-fill suggestions, icon,
 * and display group selection with a compact mobile preview card.
 */
export default function AddSegmentDetailsStep({
  selectedType,
  customTitle,
  setCustomTitle,
  groupName,
  setGroupName,
  segmentIcon,
  setSegmentIcon,
  groupIcon,
  setGroupIcon,
  existingGroups,
  lockedGroupName,
  mobilePreview,
}: AddSegmentDetailsStepProps) {
  const typeMeta = getSegmentTypeMeta(selectedType);

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold leading-snug text-text-primary sm:text-lg">
          نام قطعه و گروه نمایش
        </h2>
        <span className="text-xs text-text-secondary">چیدمان نهایی در داشبورد</span>
      </div>

      {mobilePreview && <div className="lg:hidden">{mobilePreview}</div>}

      <FormDetailsInput
        customTitle={customTitle}
        setCustomTitle={setCustomTitle}
        groupName={groupName}
        setGroupName={setGroupName}
        segmentIcon={segmentIcon}
        setSegmentIcon={setSegmentIcon}
        groupIcon={groupIcon}
        setGroupIcon={setGroupIcon}
        existingGroups={existingGroups}
        lockedGroupName={lockedGroupName}
        titleSuggestions={typeMeta.titleSuggestions}
      />
    </div>
  );
}
