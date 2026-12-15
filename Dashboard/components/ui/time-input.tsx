"use client";

import * as React from "react";
import { Clock } from "@/components/ui/hugeicons-groups/shell";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn, disabled as disabledClass } from "@/lib/utils";

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));
const SECONDS = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));
const QUICK_PRESETS = ["06:00", "08:00", "12:00", "18:00", "21:00", "00:00"] as const;

function parseTimeParts(value: string) {
  const match = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/.exec(value.trim());

  if (!match) {
    return { hour: "08", minute: "00", second: "00" };
  }

  const h = Math.max(0, Math.min(23, Number(match[1]) || 0));
  const m = Math.max(0, Math.min(59, Number(match[2]) || 0));
  const s = Math.max(0, Math.min(59, Number(match[3]) || 0));

  return {
    hour: String(h).padStart(2, "0"),
    minute: String(m).padStart(2, "0"),
    second: String(s).padStart(2, "0"),
  };
}

function formatTimeParts(
  hour: string,
  minute: string,
  second: string,
  showSeconds: boolean,
): string {
  return showSeconds ? `${hour}:${minute}:${second}` : `${hour}:${minute}`;
}

function normalizeTypedTime(raw: string, fallback: string, showSeconds: boolean): string {
  const cleaned = raw.replace(/[^0-9:]/g, "").trim();

  if (!cleaned) return fallback;

  if (cleaned.includes(":")) {
    const [hStr = "0", mStr = "0", sStr = "0"] = cleaned.split(":");
    const h = Math.max(0, Math.min(23, Number.parseInt(hStr, 10) || 0));
    const m = Math.max(0, Math.min(59, Number.parseInt(mStr, 10) || 0));
    const s = Math.max(0, Math.min(59, Number.parseInt(sStr, 10) || 0));

    return formatTimeParts(
      String(h).padStart(2, "0"),
      String(m).padStart(2, "0"),
      String(s).padStart(2, "0"),
      showSeconds,
    );
  }

  if (cleaned.length <= 2) {
    const h = Math.max(0, Math.min(23, Number.parseInt(cleaned, 10) || 0));

    return formatTimeParts(String(h).padStart(2, "0"), "00", "00", showSeconds);
  }

  if (showSeconds && cleaned.length > 4) {
    const padded = cleaned.slice(0, 6).padStart(6, "0");
    const h = Math.max(0, Math.min(23, Number.parseInt(padded.slice(0, 2), 10) || 0));
    const m = Math.max(0, Math.min(59, Number.parseInt(padded.slice(2, 4), 10) || 0));
    const s = Math.max(0, Math.min(59, Number.parseInt(padded.slice(4, 6), 10) || 0));

    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  const padded = cleaned.slice(0, 4).padStart(4, "0");
  const h = Math.max(0, Math.min(23, Number.parseInt(padded.slice(0, 2), 10) || 0));
  const m = Math.max(0, Math.min(59, Number.parseInt(padded.slice(2, 4), 10) || 0));

  return formatTimeParts(String(h).padStart(2, "0"), String(m).padStart(2, "0"), "00", showSeconds);
}

export type TimeInputSize = "xs" | "sm" | "md";

const CONTAINER_SIZE_CLASSES: Record<TimeInputSize, string> = {
  xs: "h-7 rounded-lg text-xs",
  sm: "h-9 rounded-xl text-xs",
  md: "h-10 rounded-xl text-sm",
};

export interface TimeInputProps {
  id?: string;
  value: string;
  onChange: (nextTime: string) => void;
  showSeconds?: boolean;
  disabled?: boolean;
  size?: TimeInputSize;
  className?: string;
  wrapperClassName?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  onPointerDown?: React.PointerEventHandler<HTMLDivElement>;
}

/**
 * Dashboard-themed 24-hour time selector replacing raw `<input type="time">`.
 * Supports direct LTR keyboard typing (`HH:MM` or `HH:MM:SS`) and a themed Popover wheel/preset picker
 * with zero native browser clock icons or OS popups.
 */
export function TimeInput({
  id,
  value,
  onChange,
  showSeconds = false,
  disabled,
  size = "md",
  className,
  wrapperClassName,
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
  onPointerDown,
}: TimeInputProps) {
  const generatedId = React.useId();
  const inputId = id ?? generatedId;

  const { hour, minute, second } = React.useMemo(
    () => parseTimeParts(value || (showSeconds ? "08:00:00" : "08:00")),
    [showSeconds, value],
  );

  const formattedParts = formatTimeParts(hour, minute, second, showSeconds);

  const displayDraft = value
    ? showSeconds && /^\d{1,2}:\d{1,2}$/.test(value.trim())
      ? formattedParts
      : value
    : formattedParts;

  const [draft, setDraft] = React.useState(displayDraft);
  const [isOpen, setIsOpen] = React.useState(false);

  React.useEffect(() => {
    setDraft(displayDraft);
  }, [displayDraft]);

  const commitDraft = React.useCallback(() => {
    const normalized = normalizeTypedTime(draft, formattedParts, showSeconds);
    setDraft(normalized);

    if (normalized !== value) {
      onChange(normalized);
    }
  }, [draft, formattedParts, onChange, showSeconds, value]);

  const handleSelectHour = (nextHour: string) => {
    onChange(formatTimeParts(nextHour, minute, second, showSeconds));
  };

  const handleSelectMinute = (nextMinute: string) => {
    onChange(formatTimeParts(hour, nextMinute, second, showSeconds));
  };

  const handleSelectSecond = (nextSecond: string) => {
    onChange(formatTimeParts(hour, minute, nextSecond, showSeconds));
  };

  const handleSelectNow = () => {
    const now = new Date();
    const h = String(now.getHours()).padStart(2, "0");
    const m = String(now.getMinutes()).padStart(2, "0");
    const s = String(now.getSeconds()).padStart(2, "0");
    onChange(formatTimeParts(h, m, s, showSeconds));
    setIsOpen(false);
  };

  return (
    <div
      dir="ltr"
      onPointerDown={onPointerDown}
      className={cn(
        "flex w-full items-center overflow-hidden border border-border-color bg-bg-main text-text-primary transition-[border-color,background-color] duration-150 hover:border-accent3-medium focus-within:border-accent3 focus-within:ring-2 focus-within:ring-accent3/25",
        CONTAINER_SIZE_CLASSES[size],
        disabled && disabledClass,
        wrapperClassName,
        className,
      )}
    >
      <input
        id={inputId}
        type="text"
        inputMode="numeric"
        dir="ltr"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid || undefined}
        aria-describedby={ariaDescribedBy}
        value={draft}
        placeholder={showSeconds ? "08:00:00" : "08:00"}
        maxLength={showSeconds ? 8 : 5}
        onChange={(e) => {
          const filtered = e.target.value.replace(/[^0-9:]/g, "");
          setDraft(filtered);

          const isComplete = showSeconds
            ? /^\d{2}:\d{2}:\d{2}$/.test(filtered)
            : /^\d{2}:\d{2}$/.test(filtered);

          if (isComplete) {
            const normalized = normalizeTypedTime(filtered, formattedParts, showSeconds);

            if (normalized !== value) onChange(normalized);
          }
        }}
        onBlur={commitDraft}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            commitDraft();
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            const nextMin = (Number(minute) + 5) % 60;
            onChange(formatTimeParts(hour, String(nextMin).padStart(2, "0"), second, showSeconds));
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            const nextMin = (Number(minute) - 5 + 60) % 60;
            onChange(formatTimeParts(hour, String(nextMin).padStart(2, "0"), second, showSeconds));
          }
        }}
        className={cn(
          "h-full min-w-0 flex-1 bg-transparent font-mono font-semibold tabular-nums text-text-primary outline-none placeholder:text-text-muted",
          size === "xs" ? "px-2 text-base sm:text-xs" : "px-3 text-base sm:text-sm",
        )}
      />

      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger
          disabled={disabled}
          aria-label="باز کردن انتخاب‌گر ساعت"
          className={cn(
            "inline-flex h-full shrink-0 cursor-pointer items-center justify-center border-s border-border-color/70 text-text-muted transition-colors hover:bg-card-hover-bg hover:text-accent3 focus-visible:bg-card-hover-bg focus-visible:text-accent3 focus-visible:outline-none data-popup-open:bg-accent3/12 data-popup-open:text-accent3",
            size === "xs" ? "w-7" : "w-9",
          )}
        >
          <Clock
            className={size === "xs" ? "size-3.5" : "size-4"}
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </PopoverTrigger>

        <PopoverContent
          align="end"
          side="bottom"
          sideOffset={6}
          onPointerDown={(e) => e.stopPropagation()}
          className={cn(
            "z-[120] max-w-[calc(100vw-1rem)] rounded-2xl border border-border-color bg-card-bg-solid p-2 text-text-primary shadow-xl ring-1 ring-foreground/5",
            showSeconds ? "w-80" : "w-64",
          )}
        >
          <div dir="rtl" className="space-y-2.5">
            <div className="flex items-center justify-between border-b border-border-color/70 pb-2">
              <span className="text-[11px] font-semibold text-text-secondary">انتخاب زمان</span>
              <div className="flex items-center gap-2">
                <span dir="ltr" className="font-mono text-xs font-bold tabular-nums text-accent3">
                  {formattedParts}
                </span>
                <button
                  type="button"
                  onClick={handleSelectNow}
                  className="cursor-pointer rounded-md border border-border-color bg-bg-main px-2 py-0.5 text-[10px] font-semibold text-text-secondary [-webkit-tap-highlight-color:transparent] transition-colors hover:border-accent3 hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                >
                  اکنون
                </button>
              </div>
            </div>

            <div
              className={cn("grid gap-2", showSeconds ? "grid-cols-3" : "grid-cols-2")}
              dir="ltr"
            >
              <div className="space-y-1">
                <span className="block text-center text-[10px] font-medium text-text-muted">
                  ساعت
                </span>
                <div className="custom-scrollbar grid max-h-40 grid-cols-2 gap-1 overflow-y-auto overscroll-contain rounded-lg border border-border-color/70 bg-bg-main/60 p-1">
                  {HOURS.map((h) => {
                    const active = h === hour;

                    return (
                      <button
                        key={h}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleSelectHour(h)}
                        className={cn(
                          "h-7 cursor-pointer rounded-sm font-mono text-xs font-semibold tabular-nums [-webkit-tap-highlight-color:transparent] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                          active
                            ? "bg-accent3 text-accent3-foreground"
                            : "text-text-secondary hover:bg-sidebar-hover hover:text-text-primary",
                        )}
                      >
                        {h}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <span className="block text-center text-[10px] font-medium text-text-muted">
                  دقیقه
                </span>
                <div className="custom-scrollbar grid max-h-40 grid-cols-2 gap-1 overflow-y-auto overscroll-contain rounded-lg border border-border-color/70 bg-bg-main/60 p-1">
                  {MINUTES.map((m) => {
                    const active = m === minute;

                    return (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleSelectMinute(m)}
                        className={cn(
                          "h-7 cursor-pointer rounded-sm font-mono text-xs font-semibold tabular-nums [-webkit-tap-highlight-color:transparent] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                          active
                            ? "bg-accent3 text-accent3-foreground"
                            : "text-text-secondary hover:bg-sidebar-hover hover:text-text-primary",
                        )}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
              </div>

              {showSeconds && (
                <div className="space-y-1">
                  <span className="block text-center text-[10px] font-medium text-text-muted">
                    ثانیه
                  </span>
                  <div className="custom-scrollbar grid max-h-40 grid-cols-2 gap-1 overflow-y-auto overscroll-contain rounded-lg border border-border-color/70 bg-bg-main/60 p-1">
                    {SECONDS.map((s) => {
                      const active = s === second;

                      return (
                        <button
                          key={s}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleSelectSecond(s)}
                          className={cn(
                            "h-7 cursor-pointer rounded-sm font-mono text-xs font-semibold tabular-nums [-webkit-tap-highlight-color:transparent] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                            active
                              ? "bg-accent3 text-accent3-foreground"
                              : "text-text-secondary hover:bg-sidebar-hover hover:text-text-primary",
                          )}
                        >
                          {s}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1 border-t border-border-color/70 pt-2" dir="ltr">
              {QUICK_PRESETS.map((preset) => {
                const presetValue = showSeconds ? `${preset}:00` : preset;
                const active = formattedParts === presetValue;

                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      onChange(presetValue);
                      setIsOpen(false);
                    }}
                    className={cn(
                      "h-7 cursor-pointer rounded-lg border font-mono text-[11px] font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3",
                      active
                        ? "border-accent3 bg-accent3/15 text-accent3"
                        : "border-border-color bg-bg-main text-text-secondary hover:border-accent3/60 hover:text-text-primary",
                    )}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
