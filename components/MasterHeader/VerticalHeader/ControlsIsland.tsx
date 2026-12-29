import ProfileWidget from "../ProfileWidget";
import QuickAccessControls from "../QuickAccessControls";
import type { MasterHeaderProps } from "../types";

export default function ControlsIsland({ props }: { props: MasterHeaderProps }) {
  const { isSidebarCollapsed } = props;

  return (
    <div className="flex min-h-0 flex-1 flex-col justify-between overflow-hidden">
      <div className="custom-scrollbar flex min-w-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto overscroll-contain px-2 py-3 md:px-3">
        <QuickAccessControls
          setIsMenuOpen={props.setIsMenuOpen}
          {...(props.animationsEnabled !== undefined
            ? { animationsEnabled: props.animationsEnabled }
            : {})}
          variant="vertical"
          {...(isSidebarCollapsed !== undefined ? { isSidebarCollapsed } : {})}
          {...(props.setIsSidebarCollapsed !== undefined
            ? { setIsSidebarCollapsed: props.setIsSidebarCollapsed }
            : {})}
        />
      </div>

      <div className="hidden shrink-0 flex-col justify-center gap-2 border-t border-sidebar-border px-2 py-2 md:flex md:px-3">
        <ProfileWidget {...(isSidebarCollapsed !== undefined ? { isSidebarCollapsed } : {})} />
      </div>
    </div>
  );
}
