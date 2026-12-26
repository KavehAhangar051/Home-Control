import { Skeleton } from "@/components/ui/skeleton";

/**
 * Group-filter chip strip placeholder built from ReUI `Skeleton` pills
 * (`rounded-full`, sized to the real chips).
 */
export default function SkeletonLoader({ isCompact }: { isCompact: boolean }) {
  return (
    <div
      className="pointer-events-none flex max-w-full items-center justify-center overflow-hidden"
      dir="rtl"
    >
      <div
        className={`flex max-w-full flex-row items-center justify-center ${isCompact ? "gap-1" : "gap-1.5"}`}
      >
        <Skeleton
          className={`${isCompact ? "size-4" : "size-5"} rounded-full bg-text-muted opacity-20`}
        />
        <div
          className={`relative flex flex-row items-center justify-center ${isCompact ? "max-w-[300px] gap-1 p-0.5" : "max-w-[420px] gap-1.5 p-1"}`}
        >
          <Skeleton
            className={`${isCompact ? "h-8 w-[80px]" : "h-11 w-[112px]"} rounded-full border border-border-color bg-card-bg-solid opacity-40`}
          />
          <Skeleton
            className={`${isCompact ? "h-8 w-[80px]" : "h-11 w-[112px]"} rounded-full border border-accent3 bg-card-bg-solid opacity-80`}
          />
          <Skeleton
            className={`${isCompact ? "h-8 w-[80px]" : "h-11 w-[112px]"} rounded-full border border-border-color bg-card-bg-solid opacity-40`}
          />
        </div>
        <Skeleton
          className={`${isCompact ? "size-4" : "size-5"} rounded-full bg-text-muted opacity-20`}
        />
      </div>
    </div>
  );
}
