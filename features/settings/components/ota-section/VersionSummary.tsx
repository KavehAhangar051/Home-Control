import type { ReactNode } from "react";
import { TextCascade } from "@/components/motion/text-cascade";
import { TextShimmer } from "@/components/motion/text-shimmer";

function VersionValue({ value }: { value: string }) {
  return (
    <bdi
      dir="auto"
      className="min-w-0 wrap-anywhere text-sm font-semibold tabular-nums text-text-primary"
    >
      {value === "در حال دریافت..." ? (
        <TextShimmer duration={1.6}>در حال دریافت…</TextShimmer>
      ) : (
        <TextCascade text={value} className="max-w-full align-middle [&_[aria-hidden]]:flex-wrap" />
      )}
    </bdi>
  );
}

export default function VersionSummary({
  dashboard,
  native,
  nativeStatus,
}: {
  dashboard: string;
  native: string;
  nativeStatus?: ReactNode;
}) {
  return (
    <dl
      aria-label="نسخه‌های نصب‌شده"
      className="grid min-w-0 grid-cols-1 gap-2 rounded-xl bg-bg-main/70 px-3 py-2 text-start text-xs text-text-secondary min-[360px]:grid-cols-2"
    >
      <div className="min-w-0 space-y-1">
        <dt>داشبورد فعال</dt>
        <dd>
          <VersionValue value={dashboard} />
        </dd>
      </div>
      <div className="min-w-0 space-y-1 border-t border-border-color pt-2 min-[360px]:border-s min-[360px]:border-t-0 min-[360px]:ps-3 min-[360px]:pt-0">
        <dt>نسخه بومی</dt>
        <dd className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <VersionValue value={native} />
          {nativeStatus}
        </dd>
      </div>
    </dl>
  );
}
