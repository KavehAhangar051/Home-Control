import { Download, Music, SkipBack, SkipForward } from "@/components/ui/hugeicons-groups/media";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface AudioTrack {
  title: string;
  creator: string;
  isLocal: boolean;
  url: string;
}

interface Props {
  trackInfo: AudioTrack | null;
  isLoading: boolean;
  onNext: () => void;
  onPrev: () => void;
}

export function AudioTrackInfo({ trackInfo, isLoading, onNext, onPrev }: Props) {
  if (!trackInfo) return null;

  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-border-color bg-card-bg-solid p-3 sm:p-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent3-transparent">
          <Music aria-hidden="true" className="size-4 text-accent3" />
        </div>
        <div className="min-w-0 flex-1 text-start">
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  className="block truncate text-xs font-bold text-text-primary"
                  title={trackInfo.title}
                >
                  {trackInfo.title}
                </span>
              }
            />
            <TooltipContent>{trackInfo.title}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger
              render={
                <span className="mt-0.5 block truncate text-xs text-text-muted">
                  {trackInfo.creator}
                </span>
              }
            />
            <TooltipContent>{trackInfo.creator}</TooltipContent>
          </Tooltip>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 max-[359px]:w-full max-[359px]:justify-between">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="آهنگ قبلی"
            onClick={onPrev}
            disabled={isLoading}
            className="inline-flex size-10 cursor-pointer items-center justify-center rounded-lg bg-card-hover-bg text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:opacity-50"
          >
            <SkipBack aria-hidden="true" className="size-4" />
          </button>
          <button
            type="button"
            aria-label="آهنگ بعدی"
            onClick={onNext}
            disabled={isLoading}
            className="inline-flex size-10 cursor-pointer items-center justify-center rounded-lg bg-card-hover-bg text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 disabled:opacity-50"
          >
            <SkipForward aria-hidden="true" className="size-4" />
          </button>
          <Tooltip>
            <TooltipTrigger
              render={
                <a
                  href={trackInfo.url}
                  download
                  target="_blank"
                  rel="noreferrer"
                  aria-label="دانلود موزیک"
                  className="inline-flex size-10 items-center justify-center rounded-lg bg-bg-main text-text-secondary transition-colors hover:text-accent3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                >
                  <Download aria-hidden="true" className="size-4" />
                </a>
              }
            />
            <TooltipContent>دانلود موزیک</TooltipContent>
          </Tooltip>
        </div>
        <div className="flex shrink-0 gap-1" aria-hidden="true">
          {[1, 2, 3, 4].map((bar) => (
            <div
              key={bar}
              className="h-3 w-1 animate-pulse rounded-full bg-accent3 opacity-60"
              style={{ animationDelay: `${bar * 0.1}s` }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
