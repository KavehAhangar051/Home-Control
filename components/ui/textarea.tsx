import type * as React from "react";
import { cn } from "@/lib/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "custom-scrollbar flex field-sizing-content min-h-20 w-full resize-y rounded-xl border border-border-color bg-bg-main px-3 py-2 text-base leading-normal text-text-primary transition-[border-color,background-color] sm:text-sm duration-150 outline-none placeholder:text-text-muted hover:border-accent3-medium/80 focus-visible:border-accent3 focus-visible:ring-2 focus-visible:ring-accent3/25 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/25 user-invalid:border-destructive user-invalid:ring-2 user-invalid:ring-destructive/25",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
