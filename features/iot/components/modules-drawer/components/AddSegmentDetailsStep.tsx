"use client";

import FormDetailsInput from "./FormDetailsInput";
import { getSegmentTypeMeta } from "./segmentWizardMeta";

interface AddSegmentDetailsStepProps {
  selectedType: string;
  customTitle: string;
  setCustomTitle: (val: string) => void;
  activeStateLabel: string;
  setActiveStateLabel: (val: string) => void;
  inactiveStateLabel: string;
  setInactiveStateLabel: (val: string) => void;
  groupName: string;
  setGroupName: (val: string) => void;
  segmentIcon: string;
  setSegmentIcon: (val: string) => void;
  groupIcon: string;
  setGroupIcon: (val: string) => void;
  existingGroups: string[];
  lockedGroupName?: string;
}

/**
 * Step 2 of AddSegmentForm: custom name, smart quick-fill suggestions, icon,
 * and display group selection.
 */
export default function AddSegmentDetailsStep({
  selectedType,
  customTitle,
  setCustomTitle,
  activeStateLabel,
  setActiveStateLabel,
  inactiveStateLabel,
  setInactiveStateLabel,
  groupName,
  setGroupName,
  segmentIcon,
  setSegmentIcon,
  groupIcon,
  setGroupIcon,
  existingGroups,
  lockedGroupName,
}: AddSegmentDetailsStepProps) {
  const typeMeta = getSegmentTypeMeta(selectedType);

  return (
    <div className="space-y-5 sm:space-y-6">
      <h2 className="text-base font-semibold leading-snug text-text-primary sm:text-lg">
        نام قطعه و گروه نمایش
      </h2>

      <FormDetailsInput
        selectedType={selectedType}
        customTitle={customTitle}
        setCustomTitle={setCustomTitle}
        activeStateLabel={activeStateLabel}
        setActiveStateLabel={setActiveStateLabel}
        inactiveStateLabel={inactiveStateLabel}
        setInactiveStateLabel={setInactiveStateLabel}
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
