"use client";

import React, { type ComponentType, type ReactNode } from "react";
import { ErrorBoundary } from "@/components/ui/error-boundary";

export interface RetryableLazyOptions {
  loading?: ReactNode;
  clientOnly?: boolean;
  fallbackTitle?: string;
  fallbackDescription?: string;
}

/**
 * Creates a lazy component whose rejected React.lazy payload can be replaced
 * by a fresh payload when the user retries. Each instance owns its own boundary
 * so a failed tab panel does not take down the complete workspace.
 */
export function createRetryableLazy<P extends object>(
  load: () => Promise<{ default: ComponentType<P> }>,
  options: RetryableLazyOptions = {},
): ComponentType<P> {
  function RetryableLazyComponent(props: P) {
    const [attempt, setAttempt] = React.useState(0);
    const [isMounted, setIsMounted] = React.useState(!options.clientOnly);
    const LazyComponent = React.useMemo(() => React.lazy(load), [attempt, load]);

    React.useEffect(() => {
      if (options.clientOnly) setIsMounted(true);
    }, [options.clientOnly]);

    if (!isMounted) {
      return <>{options.loading ?? null}</>;
    }

    return (
      <ErrorBoundary
        key={attempt}
        fallbackTitle={options.fallbackTitle ?? "خطا در بارگذاری این بخش"}
        fallbackDescription={
          options.fallbackDescription ??
          "بارگذاری فایل این بخش ناموفق بود. اتصال را بررسی کنید و دوباره تلاش کنید."
        }
        onReset={() => setAttempt((current) => current + 1)}
      >
        <React.Suspense fallback={options.loading ?? null}>
          <LazyComponent {...props} />
        </React.Suspense>
      </ErrorBoundary>
    );
  }

  RetryableLazyComponent.displayName = "RetryableLazyComponent";

  return RetryableLazyComponent;
}
