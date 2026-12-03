"use client";

import { DashboardProvider } from "../../context/DashboardContext";
import DashboardContainer from "./DashboardContainer";


export default function DashboardShell() {
  return (
    <DashboardProvider>
      <DashboardContainer />
    </DashboardProvider>
  );
}
