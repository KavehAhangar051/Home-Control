import React, { type RefCallback, useMemo } from "react";
import { GripVertical } from "@/components/ui/hugeicons-groups/shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import type { SegmentData } from "../core/types";
import { useCardHeaderLayout } from "../hooks/useCardHeaderLayout";
import SegmentActions from "./SegmentActions";

const STOP_POINTER_DOWN = (event: React.PointerEvent<HTMLDivElement>) => {
  event.stopPropagation();
};

interface CardHeaderProps {
  segment: SegmentData;
  isPinOn: boolean;
  isUltraCompact: boolean;
  isCompact: boolean;
  mode: "switch" | "push";
  onRemove: (id: string) => void;
  onUpdateSegmentMode?: (id: string, mode: "switch" | "push") => void;
  onUpdateSegmentAutoOff?: (id: string, autoOff: number) => void;
  countdown?: number | null;
  handleRef?: RefCallback<HTMLElement>;
  groupMaxCols?: number;
}

/**
 * Renders the floating top-left utility controls (drag handle and settings trigger)
 * as a sibling of the full-card Toggle button so dragging or opening settings
 * does not trigger the device relay.
 */
function CardHeader({
  segment,
  isPinOn,
  isUltraCompact,
  isCompact,
  mode,
  onRemove,
  onUpdateSegmentMode,
  onUpdateSegmentAutoOff,
  countdown,
  handleRef,
}: CardHeaderProps) {
  const {
    isSettingsOpen,
    setIsSettingsOpen,
    showAutoOffMenu,
    setShowAutoOffMenu,
    menuPosition,
    buttonRef,
    menuRef,
    autoOffButtonRef,
    autoOffMenuRef,
  } = useCardHeaderLayout(segment.id);
  const dragDropLockEnabled = usePreferencesStore((state) => state.dragDropLockEnabled);

  const autoOffMenuProps = useMemo(
    () => ({
      showAutoOffMenu,
      setShowAutoOffMenu,
      autoOffButtonRef,
      autoOffMenuRef,
    }),
    [showAutoOffMenu, setShowAutoOffMenu, autoOffButtonRef, autoOffMenuRef],
  );

  return (
    <div
      className={`absolute z-20 flex items-center gap-1 ${
        isUltraCompact ? "top-2 end-2" : "top-2.5 end-2.5"
      }`}
      onPointerDown={STOP_POINTER_DOWN}
    >
      {!dragDropLockEnabled && (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                ref={handleRef}
                aria-label={`جابه‌جایی کارت ${segment.title}`}
                className="touch-pan-y flex size-11 min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-transparent text-text-muted transition-[color,background-color,border-color,transform] duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 cursor-grab active:cursor-grabbing md:hover:text-text-primary md:hover:bg-secondary md:hover:border-border-color"
              >
                <GripVertical className="size-3.5" strokeWidth={2} />
              </button>
            }
          />
          <TooltipContent>کشیدن برای جابه‌جایی</TooltipContent>
        </Tooltip>
      )}

      <SegmentActions
        segment={segment}
        isPinOn={isPinOn}
        isUltraCompact={isUltraCompact}
        isCompact={isCompact}
        onRemove={onRemove}
        {...(onUpdateSegmentMode !== undefined ? { onUpdateSegmentMode } : {})}
        {...(onUpdateSegmentAutoOff !== undefined ? { onUpdateSegmentAutoOff } : {})}
        mode={mode}
        {...(countdown !== undefined ? { countdown } : {})}
        isSettingsOpen={isSettingsOpen}
        setIsSettingsOpen={setIsSettingsOpen}
        menuPosition={menuPosition}
        buttonRef={buttonRef}
        menuRef={menuRef}
        autoOffMenuProps={autoOffMenuProps}
      />
    </div>
  );
}

export default React.memo(CardHeader);
