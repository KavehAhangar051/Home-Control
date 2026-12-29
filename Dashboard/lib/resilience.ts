export interface TimeoutSignalHandle {
  signal: AbortSignal;
  cleanup: () => void;
}

export function createTimeoutSignal(timeoutMs: number): TimeoutSignalHandle {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => {
    controller.abort(new DOMException(`Timed out after ${timeoutMs}ms`, "TimeoutError"));
  }, Math.max(1, timeoutMs));

  return {
    signal: controller.signal,
    cleanup: () => {
      globalThis.clearTimeout(timer);
    },
  };
}

export function computeFullJitterDelayMs(
  attempt: number,
  baseDelayMs: number,
  maxDelayMs: number,
  randomFn: () => number = Math.random,
): number {
  const cap = Math.min(maxDelayMs, baseDelayMs * 2 ** Math.max(0, attempt));
  return Math.max(0, Math.round(randomFn() * cap));
}

export class CircuitOpenError extends Error {
  public readonly serviceName: string;

  constructor(serviceName: string, message?: string) {
    super(message ?? `Circuit breaker is open for ${serviceName}`);
    this.name = "CircuitOpenError";
    this.serviceName = serviceName;
  }
}

export type CircuitState = "closed" | "open" | "half-open";

export interface CircuitBreakerOptions {
  serviceName: string;
  failureThreshold: number;
  resetTimeoutMs: number;
}

export class CircuitBreaker {
  public readonly serviceName: string;
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private state: CircuitState = "closed";
  private failureCount = 0;
  private openedAt: number | null = null;

  constructor(options: CircuitBreakerOptions) {
    this.serviceName = options.serviceName;
    this.failureThreshold = Math.max(1, options.failureThreshold);
    this.resetTimeoutMs = Math.max(1, options.resetTimeoutMs);
  }

  public getState(): CircuitState {
    if (this.state === "open" && this.openedAt !== null) {
      if (Date.now() - this.openedAt >= this.resetTimeoutMs) {
        return "half-open";
      }
    }
    return this.state;
  }

  public reset(): void {
    this.state = "closed";
    this.failureCount = 0;
    this.openedAt = null;
  }

  public async execute<T>(
    operation: () => Promise<T>,
    options?: { shouldCountFailure?: (error: unknown) => boolean },
  ): Promise<T> {
    const currentState = this.getState();
    if (currentState === "open") {
      throw new CircuitOpenError(this.serviceName);
    }

    try {
      const result = await operation();
      this.reset();
      return result;
    } catch (error) {
      const shouldCount = options?.shouldCountFailure ? options.shouldCountFailure(error) : true;
      if (shouldCount) {
        this.failureCount += 1;
        if (this.failureCount >= this.failureThreshold) {
          this.state = "open";
          this.openedAt = Date.now();
        }
      }
      throw error;
    }
  }
}

export interface RetryWithBackoffOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  isRetryable?: (error: unknown) => boolean;
  onRetry?: (attempt: number, error: unknown) => void;
}

export async function retryWithBackoff<T>(
  operation: () => Promise<T>,
  options: RetryWithBackoffOptions = {},
): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? 200);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? 2000);

  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const canRetry =
        attempt + 1 < maxAttempts && (options.isRetryable ? options.isRetryable(error) : true);
      if (!canRetry) throw error;
      options.onRetry?.(attempt + 1, error);
      const delay = computeFullJitterDelayMs(attempt, baseDelayMs, maxDelayMs);
      await new Promise((resolve) => globalThis.setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

export interface IntegrationReliabilityMetrics {
  requests: number;
  failures: number;
  retries: number;
  circuitOpens: number;
  lastLatencyMs: number | null;
}

export interface ReliabilityHealthSnapshot {
  integrations: Record<string, IntegrationReliabilityMetrics>;
  circuits: Record<string, CircuitState>;
  updatedAt: number;
}

const metricsByService = new Map<string, IntegrationReliabilityMetrics>();

function ensureMetrics(service: string): IntegrationReliabilityMetrics {
  let entry = metricsByService.get(service);
  if (!entry) {
    entry = { requests: 0, failures: 0, retries: 0, circuitOpens: 0, lastLatencyMs: null };
    metricsByService.set(service, entry);
  }
  return entry;
}

export function recordIntegrationRequest(service: string, latencyMs: number, ok: boolean): void {
  const entry = ensureMetrics(service);
  entry.requests += 1;
  entry.lastLatencyMs = Math.max(0, Math.round(latencyMs));
  if (!ok) entry.failures += 1;
}

export function recordIntegrationRetry(service: string): void {
  const entry = ensureMetrics(service);
  entry.retries += 1;
}

export function recordCircuitOpen(service: string): void {
  const entry = ensureMetrics(service);
  entry.circuitOpens += 1;
}

export function getReliabilityHealthSnapshot(
  breakers: Record<string, CircuitBreaker> = {},
): ReliabilityHealthSnapshot {
  const integrations: Record<string, IntegrationReliabilityMetrics> = {};
  for (const [k, v] of metricsByService.entries()) {
    integrations[k] = { ...v };
  }
  const circuits: Record<string, CircuitState> = {};
  for (const [k, b] of Object.entries(breakers)) {
    circuits[k] = b.getState();
  }
  return {
    integrations,
    circuits,
    updatedAt: Date.now(),
  };
}
