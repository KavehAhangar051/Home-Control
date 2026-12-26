"use client";

/**
 * @file components/layout/theme-toggle.tsx
 * @description Desktop footer theme toggle using the saved beUI View Transition reveal preference.
 */

import type React from "react";
import { ActionSwapIcon } from "@/components/motion/action-swap";
import { useThemeToggle } from "@/components/motion/theme-toggle";
import { Moon, Sun } from "@/components/ui/hugeicons-groups/shell";
import { Toggle } from "@/components/ui/toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * Renders the desktop footer theme switcher with the user's selected reveal.
 *
 * @returns {React.JSX.Element} The rendered ThemeToggle component.
 */
export function ThemeToggle({ touchTarget = false }: { touchTarget?: boolean }): React.JSX.Element {
  const { isDark, mounted, toggle } = useThemeToggle();

  const titleText = isDark ? "تغییر به حالت روز (روشن)" : "تغییر به حالت شب (تاریک)";

  return (
    <div className="flex items-center">
      <Tooltip>
        <TooltipTrigger
          render={
            <Toggle
              pressed={isDark}
              onClick={toggle}
              aria-label={titleText}
              className={`group relative inline-flex ${
                touchTarget ? "size-11 min-w-11" : "size-9 min-w-9"
              } shrink-0 cursor-pointer touch-manipulation items-center justify-center gap-0 rounded-lg border border-border-color bg-card-bg-solid p-0 text-text-secondary transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] can-hover:hover:bg-card-hover-bg can-hover:hover:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-accent3 active:scale-[0.96] motion-reduce:transition-none`}
            >
              <span
                className="relative flex size-4 items-center justify-center shrink-0"
                aria-hidden="true"
              >
                {mounted ? (
                  <ActionSwapIcon
                    value={isDark ? "dark" : "light"}
                    animation="blur"
                    className="size-4"
                  >
                    {isDark ? (
                      <Sun aria-hidden="true" className="size-4" strokeWidth={1.5} />
                    ) : (
                      <Moon aria-hidden="true" className="size-4" strokeWidth={1.5} />
                    )}
                  </ActionSwapIcon>
                ) : (
                  <span className="size-4 inline-block" />
                )}
              </span>
            </Toggle>
          }
        />
        <TooltipContent side="top">{titleText}</TooltipContent>
      </Tooltip>
    </div>
  );
}
