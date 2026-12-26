import { useEffect } from "react";
import { HousePlug, PanelLeftClose, PanelRightClose } from "@/components/ui/hugeicons-groups/shell";
import { createRetryableLazy } from "@/components/ui/retryable-lazy";
import { Toggle } from "@/components/ui/toggle";
import { preloadVoiceQuickButton } from "@/features/dashboard/components/layout/preloadWorkspaceSection";
import { useBridgeAuthUser } from "@/features/iot";
import { canBridgeUserUseVoice } from "@/lib/authSessionBridge";
import { useIsAndroidNative } from "@/lib/capacitor/usePlatformRuntime";

const LazyAndroidVoiceButton = createRetryableLazy(
  () => import("@/features/settings/public/AndroidVoiceButton"),
  { clientOnly: true },
);

import BrandBox from "../BrandBox";
import SidebarTooltip from "../SidebarTooltip";
import type { MasterHeaderProps } from "../types";
import ControlsIsland from "./ControlsIsland";

export default function VerticalHeader(props: MasterHeaderProps) {
  const { isSidebarCollapsed, setIsSidebarCollapsed } = props;
  const isAndroidNative = useIsAndroidNative();
  const bridgeUser = useBridgeAuthUser();
  const canUseVoice = canBridgeUserUseVoice(bridgeUser);

  useEffect(() => {
    if (isAndroidNative && canUseVoice) {
      preloadVoiceQuickButton();
    }
  }, [isAndroidNative, canUseVoice]);

  return (
    <div
      id="vertical-master-header"
      style={{ contain: "style" }}
      className="flex size-full flex-col text-start font-sans [backface-visibility:hidden] [&_span]:hidden md:[&_span]:inline [&_h1]:hidden md:[&_h1]:block [&_p]:hidden md:[&_p]:block"
      dir="rtl"
    >
      <div
        className={`flex h-14 shrink-0 items-center gap-2 border-b border-sidebar-border px-2 md:px-3 ${isSidebarCollapsed ? "justify-center" : "justify-between"}`}
      >
        {isSidebarCollapsed ? (
          <SidebarTooltip label="باز کردن منوی کناری" enabled>
            {setIsSidebarCollapsed ? (
              <Toggle
                pressed={false}
                onPressedChange={() => setIsSidebarCollapsed(false)}
                aria-label="باز کردن منوی کناری"
                className="group relative flex size-9 min-w-9 shrink-0 items-center justify-center rounded-lg bg-transparent p-0 text-sidebar-text hover:bg-sidebar-hover hover:text-sidebar-text aria-pressed:bg-transparent data-[state=on]:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
              >
                <div className="flex items-center justify-center transition-[opacity,transform] duration-150 ease-[var(--ease-out)] scale-100 opacity-100 can-hover:group-hover/toggle:scale-95 can-hover:group-hover/toggle:opacity-0 group-focus-visible/toggle:scale-95 group-focus-visible/toggle:opacity-0 motion-reduce:transition-none">
                  <HousePlug className="size-4.5" aria-hidden="true" strokeWidth={1.5} />
                </div>
                <div className="absolute inset-0 flex items-center justify-center text-sidebar-muted scale-95 opacity-0 transition-[opacity,transform,color] duration-150 ease-[var(--ease-out)] can-hover:group-hover/toggle:scale-100 can-hover:group-hover/toggle:opacity-100 can-hover:group-hover/toggle:text-sidebar-text group-focus-visible/toggle:scale-100 group-focus-visible/toggle:opacity-100 group-focus-visible/toggle:text-sidebar-text motion-reduce:transition-none">
                  <PanelLeftClose
                    className="size-4.5 rotate-180"
                    aria-hidden="true"
                    strokeWidth={1.5}
                  />
                </div>
              </Toggle>
            ) : (
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg text-sidebar-text">
                <HousePlug className="size-4.5" aria-hidden="true" strokeWidth={1.5} />
              </div>
            )}
          </SidebarTooltip>
        ) : (
          <>
            <div className="hidden min-w-0 flex-1 md:block">
              <BrandBox headerTitle={props.headerTitle} />
            </div>
            {setIsSidebarCollapsed && (
              <SidebarTooltip label="بستن منوی کناری" enabled>
                <Toggle
                  pressed={true}
                  onPressedChange={() => setIsSidebarCollapsed(true)}
                  aria-label="بستن منوی کناری"
                  className="flex size-8 min-w-8 shrink-0 items-center justify-center rounded-lg bg-transparent p-0 text-sidebar-muted transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.96] can-hover:hover:bg-sidebar-hover can-hover:hover:text-sidebar-text aria-pressed:bg-transparent data-[state=on]:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 motion-reduce:transition-none"
                >
                  <PanelRightClose className="size-4" strokeWidth={1.5} />
                </Toggle>
              </SidebarTooltip>
            )}
          </>
        )}

        {isAndroidNative && canUseVoice && <LazyAndroidVoiceButton variant="header" />}
      </div>

      <ControlsIsland props={props} />
    </div>
  );
}
