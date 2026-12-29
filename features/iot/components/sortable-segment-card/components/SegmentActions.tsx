import dynamic from "next/dynamic";
import type React from "react";
import { Settings } from "@/components/ui/hugeicons-groups/shell";
import { useCallback, useEffect, useRef, useState } from "react";
import { Toggle } from "@/components/ui/toggle";
import { useBridgeAuthUser } from "@/features/iot/hooks/useBridgeAuthUser";
import { usePreferencesStore } from "@/features/iot/hooks/usePreferencesStore";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { canBridgeUserEditHardwareConfig } from "@/lib/authSessionBridge";
import type { SegmentData } from "../core/types";
import type { SegmentMenuPosition } from "../hooks/useCardHeaderLayout";

const SegmentSettingsMenu = dynamic(() => import("./SegmentSettingsMenu"), {
  ssr: false,
});

interface SegmentActionsProps {
  segment: SegmentData;
  isPinOn: boolean;
  isUltraCompact: boolean;
  isCompact: boolean;
  inHeaderBar?: boolean;
  onRemove: (id: string) => void;
  onUpdateSegmentMode?: (id: string, mode: "switch" | "push") => void;
  onUpdateSegmentAutoOff?: (id: string, autoOff: number) => void;
  mode: "switch" | "push";
  countdown?: number | null;
  isSettingsOpen: boolean;
  setIsSettingsOpen: (val: boolean) => void;
  menuPosition: SegmentMenuPosition | null;
  buttonRef: React.RefObject<HTMLButtonElement | null>;
  menuRef: React.RefObject<HTMLDivElement | null>;
  shapeSettingsContent?: React.ReactNode;
  autoOffMenuProps: {
    showAutoOffMenu: boolean;
    setShowAutoOffMenu: (val: boolean) => void;
    autoOffButtonRef: React.RefObject<HTMLButtonElement | null>;
    autoOffMenuRef: React.RefObject<HTMLDivElement | null>;
  };
}

/**
 * Renders the secondary utility trigger (settings & delete popover) on the
 * top-left corner of a segment card tile.
 */
export default function SegmentActions({
  segment,
  isPinOn,
  isUltraCompact,
  inHeaderBar = false,
  onRemove,
  onUpdateSegmentMode,
  onUpdateSegmentAutoOff,
  mode,
  countdown,
  isSettingsOpen,
  setIsSettingsOpen,
  menuPosition,
  buttonRef,
  menuRef,
  shapeSettingsContent,
  autoOffMenuProps,
}: SegmentActionsProps) {
  const showSegmentSettingsMenus = usePreferencesStore((state) => state.showSegmentSettingsMenus);
  const bridgeUser = useBridgeAuthUser();
  const canEditHardware = canBridgeUserEditHardwareConfig(bridgeUser);
  const wasSettingsOpenRef = useRef(isSettingsOpen);
  const [retainSettingsMenu, setRetainSettingsMenu] = useState(false);

  useEffect(() => {
    if (isSettingsOpen) setRetainSettingsMenu(true);
  }, [isSettingsOpen]);

  const handleSettingsExitComplete = useCallback(() => {
    if (!isSettingsOpen) setRetainSettingsMenu(false);
  }, [isSettingsOpen]);

  useEffect(() => {
    if (
      wasSettingsOpenRef.current &&
      !isSettingsOpen &&
      (document.activeElement === document.body || !(document.activeElement instanceof HTMLElement))
    ) {
      buttonRef.current?.focus({ preventScroll: true });
    }

    wasSettingsOpenRef.current = isSettingsOpen;
  }, [buttonRef, isSettingsOpen]);

  const buttonSizeClass = "size-11 min-h-11 min-w-11 shrink-0 p-0";

  if (!showSegmentSettingsMenus || !canEditHardware) return null;

  return (
    <div className="relative flex items-center gap-1 shrink-0">
      <Tooltip>
        <TooltipTrigger
          render={
            <Toggle
              ref={buttonRef}
              variant="outline"
              size="sm"
              pressed={isSettingsOpen}
              onPressedChange={() => setIsSettingsOpen(!isSettingsOpen)}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              aria-label={`تنظیمات قطعه ${segment.title}`}
              aria-expanded={isSettingsOpen}
              className={`${inHeaderBar ? "rounded-md" : "rounded-lg"} transition-colors cursor-pointer ${buttonSizeClass} ${
                isSettingsOpen
                  ? "border-accent3 text-accent3 bg-accent3-transparent aria-pressed:bg-accent3-transparent"
                  : "border-transparent bg-transparent text-text-muted md:hover:text-text-primary md:hover:bg-secondary md:hover:border-border-color"
              }`}
            >
              <Settings className="size-3.5 shrink-0" />
            </Toggle>
          }
        />
        <TooltipContent>تنظیمات و مدیریت قطعه</TooltipContent>
      </Tooltip>

      {(isSettingsOpen || retainSettingsMenu) && (
        <SegmentSettingsMenu
          segment={segment}
          isSettingsOpen={isSettingsOpen}
          onExitComplete={handleSettingsExitComplete}
          onCloseMenu={() => setIsSettingsOpen(false)}
          menuPosition={menuPosition}
          menuRef={menuRef}
          showIconInMenu={true}
          isPinOn={isPinOn}
          isUltraCompact={isUltraCompact}
          onRemove={onRemove}
          {...(onUpdateSegmentMode !== undefined ? { onUpdateSegmentMode } : {})}
          {...(onUpdateSegmentAutoOff !== undefined ? { onUpdateSegmentAutoOff } : {})}
          mode={mode}
          {...(countdown !== undefined ? { countdown } : {})}
          autoOffMenuProps={autoOffMenuProps}
          shapeSettingsContent={shapeSettingsContent}
        />
      )}
    </div>
  );
}
