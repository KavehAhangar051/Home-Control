"use client";

import DashboardContainer from "./DashboardContainer";

export default function DashboardShell() {
  return (
    <DashboardProvider>
      <DashboardContainer />
    </DashboardProvider>
  );
}
