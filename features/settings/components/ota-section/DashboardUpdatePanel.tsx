import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { HoldConfirmButton, PluckedLink } from "@/components/microinteractions";
import { TextScramble } from "@/components/motion/text-scramble";
import { TextShimmer } from "@/components/motion/text-shimmer";
import { ShieldCheck } from "@/components/ui/hugeicons-groups/controls";
import { Download } from "@/components/ui/hugeicons-groups/media";
import { RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import {
  PlatformHeading,
  PlatformIcon,
  primaryAction,
  secondaryAction,
  UpdateNotice,
} from "../PlatformSettingsUI";
import { formatPackageSize } from "./formatPackageSize";
import { type OtaRelease, summarizeReleaseNotes } from "@/features/settings/services/ota/otaReleaseService";

export type OtaStatus =
  | "idle"
  | "checking"
  | "available"
  | "up-to-date"
  | "downloading"
  | "ready"
  | "error";

interface DashboardUpdatePanelProps {
  nested: boolean;
  status: OtaStatus;
  release: OtaRelease | null;
  pendingVersion: string | null;
  versionWarning: string | null;
  error: string | null;
  progress: number;
  onCheck: () => void;
  onDownload: () => void;
  onApply: () => void;
}

export default function DashboardUpdatePanel({
  nested,
  status,
  release,
  pendingVersion,
  versionWarning,
  error,
  progress,
  onCheck,
  onDownload,
  onApply,
}: DashboardUpdatePanelProps) {
  return (
    <section className="min-w-0 space-y-3">
      <PlatformHeading as={nested ? "h3" : "h2"} icon={ShieldCheck}>
        به‌روزرسانی داشبورد
      </PlatformHeading>
      <AutoHeight>
        <div className="space-y-2">
          {pendingVersion && !error && (
            <UpdateNotice tone="warning">
              نسخهٔ <bdi dir="ltr">{pendingVersion}</bdi> در انتظار انتشار است.
            </UpdateNotice>
          )}
          {versionWarning && !error && <UpdateNotice tone="warning">{versionWarning}</UpdateNotice>}
          {error && (
            <Effect
              key={`ota-error-${error}`}
              fade
              slide={{ direction: "up", offset: 8 }}
              blur={{ initialBlur: 4 }}
            >
              <UpdateNotice tone="error">{error}</UpdateNotice>
            </Effect>
          )}
          {status === "available" && release && (
            <Effect
              key={`ota-available-${release.version}`}
              fade
              slide={{ direction: "up", offset: 8 }}
              blur={{ initialBlur: 4 }}
            >
              <div className="min-w-0 space-y-2">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-text-secondary">
                  <span>
                    نسخهٔ جدید{" "}
                    <bdi dir="ltr" className="font-semibold text-text-primary">
                      <TextScramble
                        text={release.version}
                        className="whitespace-normal wrap-anywhere"
                      />
                    </bdi>
                  </span>
                  <span>{formatPackageSize(release.deltaDownloadSize ?? release.size)}</span>
                  <span>
                    {release.manifest
                      ? `افزایشی · ${release.deltaFileCount ?? 0} فایل`
                      : "بستهٔ کامل"}
                  </span>
                </div>
                <p className="hidden wrap-anywhere text-xs leading-5 text-text-secondary sm:block">
                  {summarizeReleaseNotes(release.notes)}
                </p>
                <button type="button" onClick={onDownload} className={primaryAction}>
                  <PlatformIcon icon={Download} />
                  دریافت نسخه جدید
                </button>
                <PluckedLink
                  href={release.releaseUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-11 w-full justify-center text-xs text-accent3 sm:w-fit"
                >
                  توضیحات نسخه
                </PluckedLink>
              </div>
            </Effect>
          )}
          {status === "downloading" && (
            <Effect
              key="ota-downloading"
              fade
              slide={{ direction: "up", offset: 8 }}
              blur={{ initialBlur: 4 }}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <TextShimmer duration={1.6}>در حال دریافت فایل‌ها…</TextShimmer>
                  <bdi dir="ltr" className="tabular-nums text-text-secondary">
                    {progress}%
                  </bdi>
                </div>
                <div
                  role="progressbar"
                  aria-label="درصد دریافت بسته"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progress}
                  className="h-2 overflow-hidden rounded-full bg-border-color"
                >
                  <div
                    className="h-full w-full origin-right rounded-full bg-accent3 transition-transform duration-200"
                    style={{ transform: `scaleX(${Math.max(0, Math.min(100, progress)) / 100})` }}
                  />
                </div>
              </div>
            </Effect>
          )}
          {status === "ready" && (
            <Effect
              key="ota-ready"
              fade
              slide={{ direction: "up", offset: 8 }}
              blur={{ initialBlur: 4 }}
            >
              <div className="space-y-2">
                <UpdateNotice tone="success">
                  نسخه آماده است؛ برای اعمال، دکمه را نگه دارید.
                </UpdateNotice>
                <HoldConfirmButton
                  label="اعمال و راه‌اندازی مجدد"
                  holdingLabel="همچنان نگه دارید…"
                  confirmedLabel="در حال راه‌اندازی…"
                  dialog={{
                    label: "تأیید اعمال نسخه جدید",
                    question:
                      "برای اعمال نسخه جدید، داشبورد یک‌بار راه‌اندازی مجدد می‌شود. پیش از ادامه، فرمان‌ها و عملیات جاری دستگاه‌ها را تمام کنید. ادامه می‌دهید؟",
                    cancel: "انصراف",
                    confirm: "اعمال و راه‌اندازی مجدد",
                  }}
                  onConfirm={onApply}
                  className="w-full max-sm:[&_dialog_button]:w-full"
                  buttonClassName="w-full min-w-0"
                />
              </div>
            </Effect>
          )}
          {status === "up-to-date" && (
            <Effect
              key="ota-up-to-date"
              fade
              slide={{ direction: "up", offset: 8 }}
              blur={{ initialBlur: 4 }}
            >
              <UpdateNotice tone="success">داشبورد به‌روز است.</UpdateNotice>
            </Effect>
          )}
          <button
            type="button"
            onClick={onCheck}
            disabled={status === "checking" || status === "downloading"}
            className={secondaryAction}
          >
            <PlatformIcon
              icon={RefreshCw}
              className={status === "checking" ? "animate-spin" : undefined}
            />
            {status === "checking" ? (
              <TextShimmer duration={1.6}>در حال بررسی…</TextShimmer>
            ) : (
              "بررسی نسخه جدید"
            )}
          </button>
        </div>
      </AutoHeight>
    </section>
  );
}
