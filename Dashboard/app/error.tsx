"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[AppError] Route boundary caught error:", error);
  }, [error]);

  return (
    <main
      dir="rtl"
      role="alert"
      className="flex min-h-dvh w-full flex-col items-center justify-center bg-background px-4 py-8 text-center text-foreground font-sans"
    >
      <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-border bg-card p-6 sm:p-8">
        <h1 className="text-lg font-bold text-foreground">خطایی در داشبورد رخ داد</h1>
        <p className="text-xs leading-6 text-muted-foreground">
          مشکلی در اجرای صفحه پیش آمد. برای بازیابی وضعیت، دوباره تلاش کنید یا به صفحه اصلی
          بازگردید.
        </p>
        {error.message && (
          <p
            dir="ltr"
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-left font-mono text-xs text-muted-foreground break-words"
          >
            {error.message}
          </p>
        )}
        <div className="flex w-full flex-wrap items-center justify-center gap-2 pt-1">
          <Button
            type="button"
            variant="default"
            size="default"
            onClick={reset}
            className="min-h-11 rounded-xl px-5 text-sm font-semibold"
          >
            تلاش مجدد
          </Button>
          <Link
            href="/"
            className={buttonVariants({
              variant: "outline",
              size: "default",
              className: "min-h-11 rounded-xl px-5 text-sm font-semibold",
            })}
          >
            بازگشت به داشبورد
          </Link>
        </div>
      </div>
    </main>
  );
}
