import { Pencil } from "lucide-react";
import { AnimatePresence } from "motion/react";
import dynamic from "next/dynamic";
import type React from "react";
import { Plus, Settings } from "@/components/ui/hugeicons-groups/shell";
import { Toggle } from "@/components/ui/toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useBridgeAuthUser } from "@/features/iot/hooks/useBridgeAuthUser";
import type { AuxNodeConfig } from "@/features/iot/services/config/types";
import { canBridgeUserEditHardwareConfig } from "@/lib/authSessionBridge";
import LayoutSelector from "./LayoutSelector";

const GroupSettingsMenu = dynamic(() => import("./GroupSettingsMenu"), {
  ssr: false,
});

interface GroupActionsProps {
  id: string;
  maxCols: number;
  isCompact: boolean;
  isMobile: boolean;
  isSettingsOpen: boolean;
  setIsSettingsOpen: (open: boolean) => void;
  onColsChange: (cols: number) => void;
  onAddPlaceholder: (groupId: string) => void;
  onDeleteGroup: (groupId: string) => void;
  parentGroupsCols: number;
  buttonRef: React.RefObject<HTMLButtonElement | null>;
  menuRef: React.RefObject<HTMLDivElement | null>;
  auxNode?: AuxNodeConfig;
  onEditAuxNode?: () => void;
}

/**
 * Renders the action cluster for a Smart Home group header:
 * 1. Quick "Add Segment" button
 * 2. Inline column layout selector (on desktop/non-compact widths)
 * 3. Group settings & delete menu trigger
 */
export default function GroupActions({
  id,
  maxCols,
  isCompact,
  isMobile,
  isSettingsOpen,
  setIsSettingsOpen,
  onColsChange,
  onAddPlaceholder,
  onDeleteGroup,
  parentGroupsCols,
  buttonRef,
  menuRef,
  auxNode,
  onEditAuxNode,
}: GroupActionsProps) {
  const bridgeUser = useBridgeAuthUser();
  const canEditHardware = canBridgeUserEditHardwareConfig(bridgeUser);
  const isDenseHeader = parentGroupsCols === 3;
  const showAddLabel = !isDenseHeader && !isCompact && !isMobile;

  return (
    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 relative">
      {canEditHardware && auxNode && onEditAuxNode && (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={onEditAuxNode}
                aria-label={`ویرایش برد کمکی ${auxNode.name}`}
                className={`inline-flex items-center justify-center rounded-lg border border-border-color bg-card-bg text-text-secondary md:hover:border-accent3 md:hover:text-accent3 transition-colors duration-150 cursor-pointer ${
                  isDenseHeader ? "size-7" : "size-8"
                }`}
              >
                <Pencil className="size-3.5 shrink-0" strokeWidth={1.75} />
              </button>
            }
          />
          <TooltipContent>ویرایش مشخصات برد کمکی</TooltipContent>
        </Tooltip>
      )}

      {/* Quick Add Segment Button */}
      {canEditHardware && (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={() => onAddPlaceholder(id)}
                aria-label={`افزودن قطعه جدید به گروه ${id}`}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-border-color bg-card-bg text-text-primary md:hover:bg-accent3 md:hover:text-accent3-foreground md:hover:border-accent3 transition-[background-color,border-color,color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] [-webkit-tap-highlight-color:transparent] active:scale-[0.96] cursor-pointer font-sans font-medium ${
                  isDenseHeader ? "size-7" : showAddLabel ? "h-8 px-2.5 text-xs" : "size-8"
                }`}
              >
                <Plus className="size-3.5 shrink-0" strokeWidth={1.75} />
                {showAddLabel && <span>افزودن قطعه</span>}
              </button>
            }
          />
          <TooltipContent>افزودن جایگاه قطعه جدید به این گروه</TooltipContent>
        </Tooltip>
      )}

      {/* Inline Column Layout Selector on spacious viewports */}
      {!(isCompact || isMobile) && (
        <LayoutSelector
          maxCols={maxCols}
          onColsChange={onColsChange}
          parentGroupsCols={parentGroupsCols}
        />
      )}

      {/* Group Settings & Delete Menu Trigger */}
      <div className="relative flex items-center">
        <Tooltip>
          <TooltipTrigger
            render={
              <Toggle
                ref={buttonRef}
                variant="outline"
                size="sm"
                pressed={isSettingsOpen}
                onPressedChange={() => setIsSettingsOpen(!isSettingsOpen)}
                aria-expanded={isSettingsOpen}
                aria-label={`تنظیمات و مدیریت گروه ${id}`}
                className={`rounded-lg border-border-color text-text-muted md:hover:text-text-primary cursor-pointer ${
                  isDenseHeader ? "size-7 min-w-7 p-0" : "size-8 min-w-8 p-0"
                } ${
                  isSettingsOpen
                    ? "border-accent3 bg-accent3-transparent text-accent3 aria-pressed:bg-accent3-transparent"
                    : "bg-card-bg"
                }`}
              >
                <Settings className="size-4 shrink-0" strokeWidth={1.5} />
              </Toggle>
            }
          />
          <TooltipContent>تنظیمات و مدیریت گروه</TooltipContent>
        </Tooltip>

        <AnimatePresence>
          {isSettingsOpen && (
            <GroupSettingsMenu
              key="group-settings-menu"
              id={id}
              isCompact={isCompact}
              isMobile={isMobile}
              maxCols={maxCols}
              onColsChange={onColsChange}
              onAddPlaceholder={onAddPlaceholder}
              onDeleteGroup={onDeleteGroup}
              setIsSettingsOpen={setIsSettingsOpen}
              menuRef={menuRef}
              auxNode={auxNode}
              onEditAuxNode={onEditAuxNode}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
