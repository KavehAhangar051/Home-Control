import { AnimatePresence, m } from "motion/react";
import { useEffect, useState, type ChangeEvent } from "react";
import type React from "react";
import { DashboardSlider } from "@/components/motion/dashboard-slider";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { isAnalogOutputSegment } from "@/features/iot/utils/analogOutput";
import { DURATION, EASE_AMBIENT, TRANSITION_ENTER_QUICK, TRANSITION_EXIT_QUICK } from "@/lib/ease";
import { PresenceGate } from "@/lib/presence-gate";
import type { SegmentData } from "../core/types";

interface SegmentControlsProps {
  segment: SegmentData;
  mode: "switch" | "push";
  onUpdateSegmentMode: (id: string, mode: "switch" | "push") => void;
  onUpdateSegmentAutoOff?: (id: string, autoOff: number) => void;
  countdown?: number | null;
  showAutoOffMenu: boolean;
  setShowAutoOffMenu: (val: boolean) => void;
  autoOffButtonRef: React.RefObject<HTMLButtonElement | null>;
  autoOffMenuRef: React.RefObject<HTMLDivElement | null>;
  inlineAutoOff?: boolean;
}

const formatTime = (seconds: number) =>
  seconds === 0
    ? "غیرفعال"
    : seconds < 60
      ? `${seconds} ثانیه`
      : seconds % 60 === 0
        ? `${Math.floor(seconds / 60)} دقیقه`
        : `${Math.floor(seconds / 60)} دقیقه و ${seconds % 60} ثانیه`;

export default function SegmentControls({
  segment,
  mode,
  onUpdateSegmentMode,
  onUpdateSegmentAutoOff,
  countdown,
  showAutoOffMenu,
  setShowAutoOffMenu,
  autoOffButtonRef,
  autoOffMenuRef,
  inlineAutoOff = false,
}: SegmentControlsProps) {
  const reduceMotion = useDashboardReducedMotion();
  const autoOffValue = segment.auto_off || 0;
  const isAnalog = isAnalogOutputSegment(segment);
  const [autoOffDraft, setAutoOffDraft] = useState(String(autoOffValue));

  useEffect(() => {
    setAutoOffDraft(String(autoOffValue));
  }, [autoOffValue]);

  const updateAutoOffFromInput = (event: ChangeEvent<HTMLInputElement>) => {
    const rawValue = event.currentTarget.value;
    setAutoOffDraft(rawValue);

    if (rawValue === "") return;

    const nextValue = Math.max(0, Math.min(600, Math.round(Number(rawValue))));

    if (!Number.isFinite(nextValue)) return;

    onUpdateSegmentAutoOff?.(segment.id, nextValue);

    if (nextValue > 0 && mode === "push") onUpdateSegmentMode(segment.id, "switch");
  };

  const restoreAutoOffInput = () => {
    const parsed = Number(autoOffDraft);

    const nextValue =
      autoOffDraft.trim() === "" ? autoOffValue : Math.max(0, Math.min(600, Math.round(parsed)));

    if (!Number.isFinite(nextValue)) {
      setAutoOffDraft(String(autoOffValue));

      return;
    }

    setAutoOffDraft(String(nextValue));
    onUpdateSegmentAutoOff?.(segment.id, nextValue);

    if (nextValue > 0 && mode === "push") onUpdateSegmentMode(segment.id, "switch");
  };

  return (
    <div
      className={`@container/segment-controls relative flex min-w-0 gap-1.5 ${inlineAutoOff ? "w-full flex-col items-stretch" : "flex-wrap items-center"}`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {!isAnalog && (
        <ToggleGroup
          variant="outline"
          size="sm"
          spacing={inlineAutoOff ? 1 : 0}
          className={inlineAutoOff ? "grid w-full grid-cols-2" : undefined}
          value={[mode]}
          onValueChange={(vals) => {
            const val = vals[0];

            if (val === "switch" || val === "push") {
              onUpdateSegmentMode(segment.id, val);
            }
          }}
        >
          <Tooltip>
            <TooltipTrigger
              render={
                <ToggleGroupItem
                  value="switch"
                  className={`min-h-11 min-w-11 cursor-pointer font-sans font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 aria-pressed:bg-accent3 aria-pressed:text-accent3-foreground ${inlineAutoOff ? "h-[4.5rem] min-w-0 flex-1 flex-col items-start justify-center gap-1 rounded-xl border px-3 text-start" : "px-2.5 text-[10px]"}`}
                >
                  <span>سوئیچ</span>
                  {inlineAutoOff && (
                    <span className="text-[10px] font-normal opacity-75">ماندگار تا خاموش‌کردن</span>
                  )}
                </ToggleGroupItem>
              }
            />
            <TooltipContent>حالت کلید دائمی (روشن/خاموش)</TooltipContent>
          </Tooltip>

          {(!segment.auto_off || segment.auto_off === 0) && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <ToggleGroupItem
                    value="push"
                    className={`min-h-11 min-w-11 cursor-pointer font-sans font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 aria-pressed:bg-accent3 aria-pressed:text-accent3-foreground ${inlineAutoOff ? "h-[4.5rem] min-w-0 flex-1 flex-col items-start justify-center gap-1 rounded-xl border px-3 text-start" : "px-2.5 text-[10px]"}`}
                  >
                    <span>شستی</span>
                    {inlineAutoOff && (
                      <span className="text-[10px] font-normal opacity-75">
                        فعال فقط هنگام فشردن
                      </span>
                    )}
                  </ToggleGroupItem>
                }
              />
              <TooltipContent>حالت شستی لحظه‌ای (فشاری)</TooltipContent>
            </Tooltip>
          )}
        </ToggleGroup>
      )}

      {onUpdateSegmentAutoOff && inlineAutoOff ? (
        <div className="w-full min-w-0 rounded-xl border border-border-color bg-card-bg-solid p-3 sm:p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor={`auto-off-seconds-${segment.id}`}
              className="text-xs font-medium text-text-secondary"
            >
              زمان خاموشی خودکار (ثانیه)
            </label>
            <div className="flex items-center gap-2">
              <input
                id={`auto-off-seconds-${segment.id}`}
                type="number"
                inputMode="numeric"
                min={0}
                max={600}
                step={1}
                value={autoOffDraft}
                onChange={updateAutoOffFromInput}
                onBlur={restoreAutoOffInput}
                aria-label={`زمان خاموشی خودکار ${segment.title} بر حسب ثانیه`}
                className="box-border !w-20 !min-w-20 !max-w-20 shrink-0 min-h-11 rounded-lg border border-border-color bg-secondary px-2 text-center font-mono text-sm font-bold text-text-primary tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
              />
              {autoOffValue > 0 && (
                <button
                  type="button"
                  onClick={() => onUpdateSegmentAutoOff(segment.id, 0)}
                  className="min-h-11 rounded-lg px-3 text-xs font-semibold text-destructive hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                >
                  غیرفعال‌کردن
                </button>
              )}
            </div>
          </div>
          <DashboardSlider
            defaultVariant="ruler"
            min={0}
            max={600}
            step={1}
            value={autoOffValue}
            onValueChange={(val) => {
              onUpdateSegmentAutoOff(segment.id, val);

              if (val > 0 && mode === "push") onUpdateSegmentMode(segment.id, "switch");
            }}
            label="تایمر خاموشی خودکار"
            format={(val) => (val === 0 ? "0s" : `${val}s`)}
            unit="s"
            rulerScale={{
              min: 0,
              max: 600,
              step: 5,
              majorEvery: 12,
              gap: 10,
              unit: "ثانیه",
              toDisplay: (raw) => Math.round(raw / 5) * 5,
              fromDisplay: (display) => display,
            }}
            aria-label="زمان خاموشی خودکار بر حسب ثانیه"
            formatValueText={formatTime}
          />
          <div
            dir="ltr"
            className="mt-2 flex justify-between px-1 text-[11px] tabular-nums text-text-muted"
          >
            <span>۰ ثانیه</span>
            <span>۱۰ دقیقه</span>
          </div>
        </div>
      ) : (
        onUpdateSegmentAutoOff && (
          <div
            className={`relative flex items-center ${isAnalog ? "" : "ps-1.5 border-s border-border"}`}
          >
            <Tooltip>
              <TooltipTrigger
                render={
                  <Toggle
                    ref={autoOffButtonRef}
                    pressed={showAutoOffMenu || autoOffValue > 0}
                    onPressedChange={() => setShowAutoOffMenu(!showAutoOffMenu)}
                    aria-label={`تنظیم زمان خاموشی خودکار ${segment.title}`}
                    aria-expanded={showAutoOffMenu}
                    className={`min-h-11 min-w-11 px-1.5 gap-1 rounded-md transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] cursor-pointer group/timer-btn ${
                      autoOffValue > 0
                        ? "text-accent3 bg-accent3/15 border border-accent3/30 aria-pressed:bg-accent3/15 data-[state=on]:bg-accent3/15"
                        : "text-text-muted bg-transparent aria-pressed:bg-secondary md:hover:text-text-primary md:hover:bg-secondary"
                    }`}
                  >
                    <m.svg
                      aria-hidden="true"
                      animate={
                        autoOffValue > 0 && !reduceMotion
                          ? { rotate: [0, -4, 4, -2, 0] }
                          : { rotate: 0 }
                      }
                      transition={
                        autoOffValue > 0 && !reduceMotion
                          ? {
                              repeat: Infinity,
                              duration: DURATION.ambient,
                              ease: EASE_AMBIENT,
                              repeatDelay: 2.6,
                            }
                          : { duration: 0 }
                      }
                      style={{
                        willChange: autoOffValue > 0 && !reduceMotion ? "transform" : undefined,
                      }}
                      className="size-3.5 shrink-0 transition-transform group-hover/timer-btn:rotate-12"
                      xmlns="http://www.w3.org/2000/svg"
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <circle cx="12" cy="12" r="10" />
                      <polyline points="12 6 12 12 16 14" />
                    </m.svg>
                    {countdown !== null && countdown !== undefined ? (
                      <span className="text-[10px] font-bold text-accent3 tabular-nums" dir="ltr">
                        {countdown}s
                      </span>
                    ) : autoOffValue > 0 ? (
                      <span className="text-[9.5px] font-bold text-accent3 tabular-nums">
                        {autoOffValue}s
                      </span>
                    ) : null}
                  </Toggle>
                }
              />
              <TooltipContent>تایمر خاموشی خودکار</TooltipContent>
            </Tooltip>
          </div>
        )
      )}

      <AnimatePresence>
        {onUpdateSegmentAutoOff && !inlineAutoOff && showAutoOffMenu && (
          <m.div
            key="auto-off-menu"
            ref={autoOffMenuRef}
            initial={reduceMotion ? false : { opacity: 0, y: -4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              reduceMotion
                ? { opacity: 0, transition: { duration: 0 } }
                : { opacity: 0, y: -4, scale: 0.96, transition: TRANSITION_EXIT_QUICK }
            }
            transition={reduceMotion ? { duration: 0 } : TRANSITION_ENTER_QUICK}
            className="absolute top-[calc(100%+8px)] end-0 w-64 max-w-[calc(100vw-1.5rem)] origin-top-left [backface-visibility:hidden] bg-card-bg-solid border border-border-color rounded-xl shadow-xl z-[120] cursor-default text-start"
          >
            <PresenceGate>
              {({ gate }) => (
                <div inert={gate.inert} style={gate.style} className="p-3">
                  <div className="flex justify-between items-center mb-2.5">
                    <span className="text-[11px] font-bold text-text-primary tabular-nums">
                      تایمر: {formatTime(autoOffValue)}
                    </span>
                    {autoOffValue > 0 && (
                      <button
                        type="button"
                        onClick={() => onUpdateSegmentAutoOff(segment.id, 0)}
                        className="text-[10px] font-bold text-destructive bg-secondary px-2 py-0.5 rounded-md md:hover:bg-destructive md:hover:text-destructive-foreground transition-colors cursor-pointer"
                      >
                        غیرفعال
                      </button>
                    )}
                  </div>
                  <span className="block text-[11px] text-text-secondary mb-2">
                    زمان خاموشی خودکار (ثانیه)
                  </span>
                  <DashboardSlider
                    defaultVariant="ruler"
                    min={0}
                    max={600}
                    step={1}
                    value={autoOffValue}
                    onValueChange={(val) => {
                      onUpdateSegmentAutoOff(segment.id, val);

                      if (val > 0 && mode === "push") onUpdateSegmentMode(segment.id, "switch");
                    }}
                    label="تایمر"
                    format={(val) => (val === 0 ? "0s" : `${val}s`)}
                    unit="s"
                    rulerScale={{
                      min: 0,
                      max: 600,
                      step: 5,
                      majorEvery: 12,
                      gap: 10,
                      unit: "ثانیه",
                      toDisplay: (raw) => Math.round(raw / 5) * 5,
                      fromDisplay: (display) => display,
                    }}
                    aria-label="زمان خاموشی خودکار بر حسب ثانیه"
                    formatValueText={formatTime}
                  />
                  <div
                    dir="ltr"
                    className="flex justify-between text-[10px] text-text-muted mt-1.5 px-0.5 tabular-nums"
                  >
                    <span>غیرفعال</span>
                    <span>۱۰ دقیقه</span>
                  </div>
                </div>
              )}
            </PresenceGate>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
