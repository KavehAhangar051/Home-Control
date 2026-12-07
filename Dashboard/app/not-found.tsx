import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";

export default function NotFound() {
  return (
    <main
      dir="rtl"
      className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-8 text-center text-foreground font-sans"
    >
      <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-border bg-card p-6 sm:p-8">
        <span className="font-mono text-4xl font-bold tabular-nums text-accent3">۴۰۴</span>
        <h1 className="text-lg font-bold text-foreground">صفحه مورد نظر یافت نشد</h1>
        <p className="text-xs leading-6 text-muted-foreground">
          نشانی واردشده در داشبورد وجود ندارد یا جابه‌جا شده است. برای ادامه به صفحه اصلی بازگردید.
        </p>
        <Link
          href="/"
          className={buttonVariants({
            variant: "default",
            size: "default",
            className: "mt-1 min-h-11 rounded-xl px-5 text-sm font-semibold",
          })}
        >
          بازگشت به داشبورد
        </Link>
      </div>
    </main>
  );
}
