import { type ReactNode, useId } from "react";
import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
import { ChevronDown } from "@/components/ui/hugeicons-groups/shell";
import { PlatformIcon } from "../PlatformSettingsUI";

interface VoiceDisclosureProps {
  title: ReactNode;
  detail: ReactNode;
  icon: HugeIconComponent;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}

export function VoiceDisclosure({
  title,
  detail,
  icon,
  open,
  onToggle,
  children,
}: VoiceDisclosureProps) {
  const id = useId();

  return (
    <div className="min-w-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
        className="flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl px-3 py-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent3 pointer-fine:hover:bg-card-hover-bg"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent3/10 text-accent3">
          <PlatformIcon icon={icon} />
        </span>
        <span className="min-w-0 flex-1 space-y-1 wrap-anywhere">
          <span className="block text-sm font-semibold text-text-primary">{title}</span>
          <span aria-live="polite" className="block text-xs leading-5 text-text-secondary">
            {detail}
          </span>
        </span>
        <PlatformIcon
          icon={ChevronDown}
          className={`shrink-0 text-text-secondary ${open ? "rotate-180" : ""}`}
        />
      </button>
      <div id={id} hidden={!open} className="min-w-0 space-y-3 px-3 pb-3">
        {open && children}
      </div>
    </div>
  );
}
