"use client";

import MasterHeader from "@/components/MasterHeader";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useIoTStore } from "@/features/iot";

export default function DashboardHeader() {
  const setIsMenuOpen = useIoTStore((s) => s.setIsMenuOpen);
  const headerTitle = useIoTStore((s) => s.headerTitle);
  const animationsEnabled = useIoTStore((s) => s.animationsEnabled);
  const isSidebarCollapsed = useIoTStore((s) => s.isSidebarCollapsed);
  const setIsSidebarCollapsed = useIoTStore((s) => s.setIsSidebarCollapsed);

  return (
    <TooltipProvider>
      <nav
        className={`@container/dashboard-sidebar sticky top-0 z-20 hidden h-dvh shrink-0 flex-col overflow-hidden border-e border-sidebar-border bg-sidebar-bg transition-[width] duration-200 ease-out md:flex [&::-webkit-scrollbar]:hidden [scrollbar-width:none] ${isSidebarCollapsed ? "w-16 md:w-16" : "w-16 md:w-64"} [&_button]:min-h-11 [&_button]:min-w-11 @max-xs/dashboard-sidebar:[&_button]:gap-1`}
        aria-label="ناوبری کناری"
      >
        <MasterHeader
          setIsMenuOpen={setIsMenuOpen}
          headerTitle={headerTitle}
          animationsEnabled={animationsEnabled}
          isSidebarCollapsed={isSidebarCollapsed}
          setIsSidebarCollapsed={setIsSidebarCollapsed}
        />
      </nav>
    </TooltipProvider>
  );
}
