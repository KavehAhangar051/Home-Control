"use client";

import { View as ViewSource } from "@/components/animate-ui/icons/hugeicons/view";
import type { ChangeEventHandler, RefObject } from "react";
import { createHugeIcon } from "@/components/ui/hugeicon-factory";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const View = createHugeIcon(ViewSource, "View");

interface WifiPasswordInputProps {
  id: string;
  name: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  value: string;
  onChange: ChangeEventHandler<HTMLInputElement>;
  showPassword: boolean;
  onTogglePassword: () => void;
  maxLength?: number;
  autoComplete?: string;
  dir?: "ltr" | "rtl" | "auto";
  placeholder?: string;
  className?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

export function WifiPasswordInput({
  id,
  name,
  inputRef,
  value,
  onChange,
  showPassword,
  onTogglePassword,
  maxLength = 63,
  autoComplete = "new-password",
  dir = "ltr",
  placeholder,
  className,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: WifiPasswordInputProps) {
  return (
    <div className="relative" dir={dir}>
      <Input
        id={id}
        {...(inputRef !== undefined ? { ref: inputRef } : {})}
        name={name}
        type={showPassword ? "text" : "password"}
        value={value}
        onChange={onChange}
        maxLength={maxLength}
        autoComplete={autoComplete}
        autoCapitalize="none"
        spellCheck={false}
        dir={dir}
        placeholder={placeholder}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        className={cn("pe-12 font-mono", className)}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onTogglePassword}
        aria-label={showPassword ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}
        aria-pressed={showPassword}
        className="absolute inset-y-0 end-0 my-auto h-11 w-11 rounded-s-none text-text-secondary hover:bg-transparent hover:text-text-primary"
      >
        <span className="relative grid place-items-center" aria-hidden="true">
          <View className="size-4" />
          {!showPassword && (
            <span className="absolute inset-x-1 top-1/2 h-px rotate-45 bg-current" />
          )}
        </span>
      </Button>
    </div>
  );
}
