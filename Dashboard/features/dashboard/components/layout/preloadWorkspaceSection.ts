/**
 * @file features/dashboard/components/layout/preloadWorkspaceSection.ts
 * @description Intent-triggered preloader for the non-home WorkspaceSection chunk
 * (modules, automations, settings) so the Home view keeps a minimal JS heap until
 * the user hovers, focuses, or opens a secondary navigation section.
 */

let workspaceSectionPreloadPromise: Promise<unknown> | null = null;

export function preloadWorkspaceSection(): void {
  if (!workspaceSectionPreloadPromise) {
    workspaceSectionPreloadPromise = import("./WorkspaceSection");
  }
}
