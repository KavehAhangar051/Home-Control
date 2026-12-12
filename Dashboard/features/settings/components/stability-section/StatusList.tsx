import type { HugeIconComponent } from "@/components/ui/hugeicon-factory";
import { PlatformIcon } from "../PlatformSettingsUI";

interface Reading {
  label: string;
  value: string;
  Icon: HugeIconComponent;
  color?: string;
}

/** Both columns can wrap independently, including long ABI and permission details. */
export default function StatusList({ rows }: { rows: readonly Reading[] }) {
  return (
    <dl className="min-w-0 divide-y divide-border-color/70 border-y border-border-color/70 text-xs leading-5">
      {rows.map(({ label, value, Icon, color }) => (
        <div
          key={label}
          className="grid min-w-0 grid-cols-1 items-baseline gap-x-3 gap-y-1 py-2.5 @min-[20rem]/settings-card:grid-cols-2"
        >
          <dt className="flex min-w-0 items-baseline gap-1.5 text-text-secondary">
            <PlatformIcon icon={Icon} className={`mt-0.5 size-3.5 self-start ${color ?? ""}`} />
            <span className="min-w-0">{label}</span>
          </dt>
          <dd
            className={`min-w-0 wrap-anywhere text-start font-medium @min-[20rem]/settings-card:text-end ${color ?? "text-text-primary"}`}
          >
            <bdi>{value}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}
