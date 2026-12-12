import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
import { PlatformIcon } from "../PlatformSettingsUI";

interface Reading {
  label: string;
  value: string;
  Icon: HugeIconComponent;
  color?: string;
}

/** Single-column right-aligned reading layout on narrow screens (<370px), two-column on wider cards. */
export default function StatusList({ rows }: { rows: readonly Reading[] }) {
  return (
    <dl className="min-w-0 divide-y divide-border-color/70 border-y border-border-color/70 text-xs leading-5">
      {rows.map(({ label, value, Icon, color }) => (
        <div
          key={label}
          className="grid min-w-0 grid-cols-1 items-baseline gap-x-3 gap-y-1.5 py-2.5 @min-[22rem]/settings-card:grid-cols-2 @min-[22rem]/settings-card:gap-y-1"
        >
          <dt className="flex min-w-0 items-baseline gap-1.5 text-text-secondary">
            <PlatformIcon icon={Icon} className={`mt-0.5 size-3.5 self-start ${color ?? ""}`} />
            <span className="min-w-0 break-words">{label}</span>
          </dt>
          <dd
            className={`min-w-0 ps-5 text-start font-medium leading-5 wrap-break-word @min-[22rem]/settings-card:ps-0 @min-[22rem]/settings-card:text-end ${color ?? "text-text-primary"}`}
          >
            <bdi dir="auto" className="inline-block max-w-full wrap-break-word">
              {value}
            </bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}
