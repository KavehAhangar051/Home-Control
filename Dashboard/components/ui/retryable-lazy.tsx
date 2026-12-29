"use client";

import React, { type ComponentType, type ReactNode } from "react";
import { ErrorBoundary } from "@/components/ui/error-boundary";

export interface RetryableLazyOptions {
  loading?: ReactNode;
  clientOnly?: boolean;
  fallbackTitle?: string;
  fallbackDescription?: string;
}

interface RetryableLazyState<P extends object> {
  attempt: number;
  isMounted: boolean;
  LazyComponent: React.LazyExoticComponent<ComponentType<P>>;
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
  return class RetryableLazyComponent extends React.Component<P, RetryableLazyState<P>> {
    constructor(props: P) {
      super(props);
      this.state = {
        attempt: 0,
        isMounted: !options.clientOnly,
        LazyComponent: React.lazy(load),
      };
    }

    override componentDidMount(): void {
      if (options.clientOnly) {
        this.setState({ isMounted: true });
      }
    }

    private handleRetry = (): void => {
      this.setState((state) => ({
        attempt: state.attempt + 1,
        LazyComponent: React.lazy(load),
      }));
    };

    override render(): ReactNode {
      const { attempt, isMounted, LazyComponent } = this.state;

      if (!isMounted) {
        return <>{options.loading ?? null}</>;
      }

      return (
        <ErrorBoundary
          key={attempt}
          fallbackTitle={options.fallbackTitle ?? "خطا در بارگذاری این بخش"}
          fallbackDescription={
            options.fallbackDescription ??
            "بارگذاری فایل این بخش ناموفق بود. اتصال را بررسی کن و دوباره تلاش کن."
          }
          onReset={this.handleRetry}
        >
          <React.Suspense fallback={options.loading ?? null}>
            <LazyComponent {...this.props} />
          </React.Suspense>
        </ErrorBoundary>
      );
    }
  };
}
