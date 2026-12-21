"use client";
import { Alert } from "@/components/reui/alert";
import { Info } from "@/components/ui/hugeicons-groups/controls";

export function ExecutionBoundaryNotice({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <Alert className={className}>
      <Info className="size-4" />
      <p className="text-xs leading-6">
        {children ?? "در حالت نمایشی، تغییرات فقط در حافظه محلی مرورگر اعمال می‌شوند و به سخت‌افزار واقعی ارسال نمی‌شوند."}
      </p>
    </Alert>
  );
}
