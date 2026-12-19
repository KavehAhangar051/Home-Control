import * as v from "valibot";
import type { EspConfig } from "@/features/iot/services/config/types";
import {
  getActiveAuthBackend,
  getAuthBearerToken,
  notifyAuthSessionExpired,
} from "@/lib/authSessionBridge";
import { isJsonObject, type JsonObject, type JsonValue } from "@/lib/json";
import {
  CircuitBreaker,
  CircuitOpenError,
  createTimeoutSignal,
  getReliabilityHealthSnapshot,
  recordCircuitOpen,
  recordIntegrationRequest,
  recordIntegrationRetry,
  type ReliabilityHealthSnapshot,
  retryWithBackoff,
} from "@/lib/resilience";
import {
  getCloudflareWorkerUrl,
  isCloudflareEnabled,
  isMixedContentWorkerUrl,
  subscribeCloudflareWorkerUrl,
} from "./config";
import { deserializeFromCloudflare, serializeToCloudflare } from "./mappers";

const REQUEST_TIMEOUT_MS = 10_000;

export const cloudflareCircuitBreaker = new CircuitBreaker({
  serviceName: "cloudflare-worker",
  failureThreshold: 3,
  resetTimeoutMs: 30_000,
});

export function resetCloudflareCircuitBreaker(): void {
  cloudflareCircuitBreaker.reset();
}

function isCloudflareAuthActive(): boolean {
  return isCloudflareEnabled() && getActiveAuthBackend() === "cloudflare";
}

subscribeCloudflareWorkerUrl(() => {
  cloudflareCircuitBreaker.reset();
});

export function buildCloudflareConfigUrl(baseUrl: string): string {
  return `${baseUrl}/config`;
}

export function getCloudflareReliabilityHealth(): ReliabilityHealthSnapshot {
  return getReliabilityHealthSnapshot({ cloudflare: cloudflareCircuitBreaker });
}

export type FetchFn = typeof fetch;

export interface CloudflareRequestOptions {
  timeoutMs?: number;
  fetchFn?: FetchFn;
  circuitBreaker?: CircuitBreaker;
  retryAttempts?: number;
}

class HttpStatusError extends Error {
  public readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpStatusError";
    this.status = status;
  }
}

function isRetryableCloudflareError(cause: unknown): boolean {
  if (cause instanceof CircuitOpenError) return false;

  if (cause instanceof HttpStatusError && cause.status >= 400 && cause.status < 500) {
    return cause.status === 408 || cause.status === 429;
  }

  return true;
}

/** What one Worker call needs to say about its own request headers. */
interface WorkerHeaderNeeds {
  accept?: boolean;
  jsonBody?: boolean;
  bearerToken: string | null;
}

/**
 * Headers for a Cloudflare Worker call.
 *
 * `Headers` is the platform owner type here: it needs no index-signature annotation, it keeps
 * the header names in one place for both call sites, and the bearer token is set the same way
 * whether or not the caller already had a token.
 */
function buildWorkerHeaders({
  accept = false,
  jsonBody = false,
  bearerToken,
}: WorkerHeaderNeeds): Headers {
  const headers = new Headers();

  if (accept) headers.set("Accept", "application/json");

  if (jsonBody) headers.set("Content-Type", "application/json");

  if (bearerToken) headers.set("Authorization", `Bearer ${bearerToken}`);

  return headers;
}

async function fetchCloudflareConfigOnce(
  url: string,
  baseUrl: string,
  executeFetch: FetchFn,
  timeoutMs: number,
): Promise<EspConfig> {
  const timeout = createTimeoutSignal(timeoutMs);

  try {
    // A retry may run after a Worker/account switch. Never issue a request from local-only auth.
    if (baseUrl !== getCloudflareWorkerUrl() || !isCloudflareAuthActive()) {
      throw new HttpStatusError(409, "Worker session changed");
    }

    const bearerToken = getActiveAuthBackend() === "cloudflare" ? getAuthBearerToken() : null;
    const headers = buildWorkerHeaders({ accept: true, bearerToken });

    const fetchInit: RequestInit & { priority?: "high" | "low" | "auto" } = {
      method: "GET",
      cache: "no-store",
      headers,
      priority: "high",
      signal: timeout.signal,
    };

    const res = await executeFetch(url, fetchInit);

    if (res.status === 401 && bearerToken && bearerToken === getAuthBearerToken()) {
      notifyAuthSessionExpired();
    }

    if (!res.ok) {
      throw new HttpStatusError(
        res.status,
        `Failed to fetch Cloudflare config from ${url}: ${res.status} ${res.statusText}`,
      );
    }

    const data = await res.json();

    if (
      baseUrl !== getCloudflareWorkerUrl() ||
      !isCloudflareAuthActive() ||
      (bearerToken && bearerToken !== getAuthBearerToken())
    ) {
      throw new HttpStatusError(409, "Worker session changed");
    }

    const parsed = deserializeFromCloudflare(data);
    // Keep active endpoint authoritative; older saved configs may contain legacy URL.
    parsed.worker_url = baseUrl;

    return parsed;
  } finally {
    timeout.cleanup();
  }
}

/**
 * Fetch the latest Worker configuration directly from `<workerUrl>/config`
 * without reusing browser HTTP cache.
 */
export async function fetchConfigFromCloudflare(
  options?: CloudflareRequestOptions,
): Promise<EspConfig | null> {
  if (!isCloudflareAuthActive()) return null;

  const baseUrl = getCloudflareWorkerUrl();

  if (isMixedContentWorkerUrl(baseUrl)) {
    throw new Error(
      `Mixed Content blocked: cannot request insecure HTTP Worker (${baseUrl}/config) from an HTTPS page. Use https:// instead.`,
    );
  }

  const configUrl = buildCloudflareConfigUrl(baseUrl);
  const executeFetch = options?.fetchFn ?? globalThis.fetch;
  const breaker = options?.circuitBreaker ?? cloudflareCircuitBreaker;
  const timeoutMs = options?.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const retryAttempts = options?.retryAttempts ?? 3;

  const startedAt = Date.now();

  try {
    const config = await breaker.execute(
      () =>
        retryWithBackoff(
          () => fetchCloudflareConfigOnce(configUrl, baseUrl, executeFetch, timeoutMs),
          {
            maxAttempts: retryAttempts,
            baseDelayMs: 250,
            maxDelayMs: 2000,
            isRetryable: isRetryableCloudflareError,
            onRetry: () => recordIntegrationRetry("cloudflare"),
          },
        ),
      { shouldCountFailure: isRetryableCloudflareError },
    );

    recordIntegrationRequest("cloudflare", Date.now() - startedAt, true);

    return config;
  } catch (error) {
    recordIntegrationRequest("cloudflare", Date.now() - startedAt, false);

    if (error instanceof CircuitOpenError) {
      recordCircuitOpen("cloudflare");
    }

    const isTimeout =
      error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");

    if (!isTimeout && !(error instanceof CircuitOpenError)) {
      console.warn("Cloudflare fetchConfig failed:", error);
    }

    throw error;
  }
}

/** نتیجه استاندارد ACK از سرور */
export interface AckResult {
  success: boolean;
  message: string;
}

const WorkerAckObjectGuard = v.custom<JsonObject>(
  (val) => isJsonObject(val),
  "Expected a JSON object",
);

const WorkerAckResponseSchema = v.intersect([
  WorkerAckObjectGuard,
  v.looseObject({
    ack: v.optional(v.boolean()),
    message: v.optional(v.string()),
    error: v.optional(v.string()),
  }),
]);

type WorkerAckResponse = v.InferOutput<typeof WorkerAckResponseSchema>;

export function parseWorkerAckPayload(raw: JsonValue): WorkerAckResponse | null {
  const parsed = v.safeParse(WorkerAckResponseSchema, raw);

  return parsed.success ? parsed.output : null;
}

type WorkerPayload =
  | ReturnType<typeof serializeToCloudflare>
  | { value: boolean; analogValue?: number; state?: boolean }
  | { actions: Array<{ pin: string; state: boolean }> };

async function parseWorkerErrorMessage(res: Response, fallbackMessage: string): Promise<string> {
  try {
    const rawJson: JsonValue = await res.json();
    const errorData = parseWorkerAckPayload(rawJson);

    if (errorData?.error) {
      return errorData.error;
    }
  } catch {
    // Non-JSON error body; fall back to contextual error message.
  }

  return fallbackMessage;
}

async function sendWorkerPostOnce(
  url: string,
  payload: WorkerPayload,
  defaultSuccessMessage: string,
  errorContextLabel: string,
  executeFetch: FetchFn,
  timeoutMs: number,
): Promise<AckResult> {
  const timeout = createTimeoutSignal(timeoutMs);

  try {
    const activeWorkerUrl = getCloudflareWorkerUrl();

    if (!activeWorkerUrl || !url.startsWith(`${activeWorkerUrl}/`) || !isCloudflareAuthActive()) {
      throw new HttpStatusError(409, "Worker session changed");
    }

    const serializedBody = JSON.stringify(payload);
    // Browser Fetch `keepalive` enforces a strict 64 KiB body cap; use conservative UTF-8 estimate.
    const canKeepalive = serializedBody.length * 3 < 60_000;

    const bearerToken = getActiveAuthBackend() === "cloudflare" ? getAuthBearerToken() : null;
    const headers = buildWorkerHeaders({ jsonBody: true, bearerToken });

    const fetchInit: RequestInit & { priority?: "high" | "low" | "auto" } = {
      method: "POST",
      cache: "no-store",
      headers,
      body: serializedBody,
      priority: "high",
      keepalive: canKeepalive,
      signal: timeout.signal,
    };

    const res = await executeFetch(url, fetchInit);

    if (
      activeWorkerUrl !== getCloudflareWorkerUrl() ||
      !isCloudflareAuthActive() ||
      (bearerToken && bearerToken !== getAuthBearerToken())
    ) {
      throw new HttpStatusError(409, "Worker session changed");
    }

    if (res.status === 401 && bearerToken && bearerToken === getAuthBearerToken()) {
      notifyAuthSessionExpired();
    }

    if (!res.ok) {
      const errorMessage = await parseWorkerErrorMessage(res, `خطا در ${errorContextLabel}.`);

      if (res.status >= 500) {
        throw new HttpStatusError(res.status, errorMessage);
      }

      return { success: false, message: errorMessage };
    }

    const rawJson: JsonValue = await res.json();
    const data = parseWorkerAckPayload(rawJson);

    if (data?.ack) {
      return { success: true, message: data.message || defaultSuccessMessage };
    }

    return { success: false, message: data?.error || `خطا در ${errorContextLabel}.` };
  } finally {
    timeout.cleanup();
  }
}

/**
 * Deep helper to execute Cloudflare Worker JSON POST requests with explicit timeout,
 * circuit breaker fast-fail protection, RED metrics, ACK parsing, and error conditions.
 */
async function postWorkerJson(
  endpoint: string,
  payload: WorkerPayload,
  defaultSuccessMessage: string,
  errorContextLabel: string,
  options?: CloudflareRequestOptions,
): Promise<AckResult> {
  if (!isCloudflareAuthActive()) {
    return {
      success: false,
      message: "برای ذخیره یا همگام‌سازی ابری، نشست احراز هویت Cloudflare لازم است.",
    };
  }

  const baseUrl = getCloudflareWorkerUrl();

  if (isMixedContentWorkerUrl(baseUrl)) {
    return {
      success: false,
      message:
        "صفحه با HTTPS باز شده است و مرورگر درخواست HTTP ناامن را مسدود می‌کند؛ نشانی ورکر را با https:// ثبت کن.",
    };
  }

  const executeFetch = options?.fetchFn ?? globalThis.fetch;
  const breaker = options?.circuitBreaker ?? cloudflareCircuitBreaker;
  const timeoutMs = options?.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const startedAt = Date.now();

  try {
    const ackResult = await breaker.execute(
      () =>
        sendWorkerPostOnce(
          `${baseUrl}${endpoint}`,
          payload,
          defaultSuccessMessage,
          errorContextLabel,
          executeFetch,
          timeoutMs,
        ),
      { shouldCountFailure: isRetryableCloudflareError },
    );

    recordIntegrationRequest("cloudflare", Date.now() - startedAt, ackResult.success);

    return ackResult;
  } catch (error) {
    recordIntegrationRequest("cloudflare", Date.now() - startedAt, false);

    if (error instanceof CircuitOpenError) {
      recordCircuitOpen("cloudflare");

      return {
        success: false,
        message: "سرویس کلودفلر موقتاً در دسترس نیست؛ کمی بعد دوباره تلاش کن.",
      };
    }

    if (error instanceof HttpStatusError) {
      return { success: false, message: error.message };
    }

    console.error(`Cloudflare ${endpoint} error:`, error);

    return { success: false, message: `تغییرات ${errorContextLabel} بنا به دلایل فنی ذخیره نشد.` };
  }
}

/**
 * Save configuration to Cloudflare Worker.
 */
export async function saveConfigToCloudflare(
  config: EspConfig,
  options?: CloudflareRequestOptions,
): Promise<AckResult> {
  const payload = serializeToCloudflare(config);

  return postWorkerJson(
    "/config",
    payload,
    "تنظیمات با موفقیت ذخیره شد.",
    "ذخیره تنظیمات",
    options,
  );
}

/**
 * Update pin state on Durable Objects via Cloudflare Worker.
 */
export async function updatePinOnCloudflare(
  pin: string,
  value: boolean,
  options?: CloudflareRequestOptions,
): Promise<AckResult> {
  return postWorkerJson(
    `/pins/${pin}`,
    { value },
    `وضعیت پین ${pin} ذخیره شد.`,
    `پین ${pin}`,
    options,
  );
}

/**
 * Update analog PWM duty value on Durable Objects via Cloudflare Worker.
 * Includes boolean `value`/`state` alongside numeric `analogValue` for Worker backwards-compatibility.
 */
export async function updateAnalogPinOnCloudflare(
  pin: string,
  analogValue: number,
  options?: CloudflareRequestOptions,
): Promise<AckResult> {
  const isOn = analogValue > 0;

  return postWorkerJson(
    `/pins/${pin}`,
    { value: isOn, state: isOn, analogValue },
    `مقدار آنالوگ پین ${pin} ذخیره شد.`,
    `پین ${pin}`,
    options,
  );
}

/**
 * Update multiple pins state simultaneously on Durable Objects via Cloudflare Worker.
 */
export async function updateBatchPinsOnCloudflare(
  actions: Array<{ pin: string; state: boolean }>,
  options?: CloudflareRequestOptions,
): Promise<AckResult> {
  if (!isCloudflareEnabled()) {
    return { success: false, message: "اتصال کلودفلر غیرفعال است." };
  }

  if (actions.length === 0) {
    return { success: true, message: "دستوری برای اجرا وجود ندارد." };
  }

  return postWorkerJson(
    "/pins/batch",
    { actions },
    `وضعیت ${actions.length} پین گروهی ذخیره شد.`,
    "گروهی",
    options,
  );
}
