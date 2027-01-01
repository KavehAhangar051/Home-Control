import {
  getCloudflareWorkerUrl,
  isCloudflareEnabled,
  isMixedContentWorkerUrl,
  isDecodedJson,
  readSharedPersonalizationSnapshot,
} from "@/features/iot";
import {
  getActiveAuthBackend,
  getActiveAuthUserSnapshot,
  getAuthBearerToken,
  notifyAuthSessionExpired,
} from "@/lib/authSessionBridge";
import {
  isJsonBoolean,
  isJsonNumber,
  isJsonObject,
  isJsonString,
  type JsonValue,
} from "@/lib/json";
import type {
  AuditLogEntry,
  AuthActionResult,
  AuthBackendKind,
  AuthOfflineReason,
  AuthSession,
  AuthStatusSnapshot,
  AuthUser,
  BootstrapOwnerInput,
  CreateUserInput,
  LoginInput,
  SharedPersonalizationRecord,
  SharedPersonalizationSnapshot,
  SharedPersonalizationSummary,
  UpdateOwnProfileInput,
  UpdateUserInput,
  UserPreferencesSnapshot,
} from "../types";
import { defaultLocalAuthVault, getRemoteOfflineAuthVault } from "./localAuthVault";
import type { TabSession } from "./tabSession";
import { readWorkerPrincipal, readWorkerSession } from "./workerSession";

const AUTH_REQUEST_TIMEOUT_MS = 8000;
const STATUS_PROBE_TIMEOUT_MS = 7000;
const SESSION_RESTORE_TIMEOUT_MS = 7000;
const RETRY_DELAYS_MS = [500, 1200] as const;

function isTransientHttpStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

function waitForRetry(attempt: number, maxAttempts: number): Promise<void> {
  if (attempt >= maxAttempts - 1) return Promise.resolve();

  const delay = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)] ?? 0;

  return new Promise((resolve) => {
    globalThis.setTimeout(resolve, delay);
  });
}

interface BackendResolution {
  backend: AuthBackendKind;
  status: AuthStatusSnapshot;
}

const resolvedBackendCache = new Map<string, AuthBackendKind>();
const offlineFallbackWorkerUrls = new Set<string>();

interface WorkerErrorPayload {
  error: string;
  retryAfterSeconds?: number;
}

interface WorkerUsersListResponse {
  users?: AuthUser[];
}

interface WorkerAuditResponse {
  entries?: AuditLogEntry[];
}

interface WorkerPreferencesResponse {
  preferences?: UserPreferencesSnapshot | null;
}

const SHARED_PERSONALIZATION_MAX_BYTES = 128 * 1024;
const SHARED_PERSONALIZATIONS_ENDPOINT = "/me/shared-personalizations";

function parseSharedPersonalizationSummary(value: JsonValue): SharedPersonalizationSummary | null {
  if (!isJsonObject(value)) return null;

  if (
    !isJsonString(value["id"]) ||
    !isJsonString(value["title"]) ||
    !isJsonString(value["authorDisplayName"]) ||
    !isJsonNumber(value["createdAt"]) ||
    !isJsonNumber(value["updatedAt"]) ||
    !isJsonBoolean(value["isOwner"])
  ) {
    return null;
  }

  return {
    id: value["id"],
    title: value["title"],
    authorDisplayName: value["authorDisplayName"],
    createdAt: value["createdAt"],
    updatedAt: value["updatedAt"],
    isOwner: value["isOwner"],
  };
}

function sharedPersonalizationsRequireCloudflare(): AuthActionResult<never> {
  return {
    ok: false,
    error: "برای اشتراک‌گذاری تنظیمات بین کاربران، اتصال احراز هویت به Cloudflare Worker لازم است.",
  };
}

/**
 * Headers for one Worker call.
 *
 * A `Headers` instance is the owner type for HTTP headers: it needs no dictionary annotation to
 * satisfy `fetch`, it keeps the header names in one place, and `readBearerToken` can read the
 * token back out of it to detect a session swap mid-flight.
 */
function buildAuthHeaders(
  includeJsonContentType = false,
  token = getActiveAuthBackend() === "cloudflare" ? getAuthBearerToken() : null,
): Headers {
  const headers = new Headers({ Accept: "application/json" });

  if (includeJsonContentType) headers.set("Content-Type", "application/json");

  if (token) headers.set("Authorization", `Bearer ${token}`);

  return headers;
}

/** Reads the bearer token a request was built with, without assuming the header container kind. */
function readBearerToken(headers: RequestInit["headers"]): string | null {
  if (!headers) return null;

  if (headers instanceof Headers) {
    const header = headers.get("Authorization");

    return header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : null;
  }

  if (Array.isArray(headers)) {
    const authorization = headers.find(([name]) => name.toLowerCase() === "authorization")?.[1];

    return authorization?.startsWith("Bearer ") ? authorization.slice("Bearer ".length) : null;
  }

  const authorization = headers["Authorization"];

  return authorization?.startsWith("Bearer ") ? authorization.slice("Bearer ".length) : null;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = AUTH_REQUEST_TIMEOUT_MS,
  detachedBearer = false,
): Promise<Response> {
  const activeWorkerUrl = getCloudflareWorkerUrl();
  const headers = init.headers;

  const requestToken = readBearerToken(headers);

  if (
    requestToken &&
    !detachedBearer &&
    (requestToken !== getAuthBearerToken() || !url.startsWith(`${activeWorkerUrl}/`))
  ) {
    throw new Error("Worker session changed");
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...init,
      cache: "no-store",
      signal: controller.signal,
    });

    if (
      requestToken &&
      !detachedBearer &&
      (activeWorkerUrl !== getCloudflareWorkerUrl() || requestToken !== getAuthBearerToken())
    ) {
      throw new Error("Worker session changed");
    }

    return response;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

async function readWorkerError(
  res: Response,
  fallback: string,
  triggerSessionExpiry = true,
): Promise<WorkerErrorPayload> {
  if (triggerSessionExpiry && res.status === 401 && getActiveAuthBackend() === "cloudflare") {
    notifyAuthSessionExpired();
  }

  try {
    const payload = await res.json();
    const json = isDecodedJson(payload) ? payload : null;

    if (!isJsonObject(json)) return { error: fallback };

    return {
      error: isJsonString(json["error"]) && json["error"].trim() ? json["error"] : fallback,
      ...(isJsonNumber(json["retryAfterSeconds"])
        ? { retryAfterSeconds: json["retryAfterSeconds"] }
        : {}),
    };
  } catch {
    return { error: fallback };
  }
}

function isAuthStatusResponse(json: JsonValue): json is {
  authEnabled: boolean;
  initialized: boolean;
  workspaceName?: string;
  requiresSetupKey?: boolean;
} {
  if (!isJsonObject(json)) return false;

  return isJsonBoolean(json["initialized"]) && isJsonBoolean(json["authEnabled"]);
}

function resolveAuthStatusResponse(
  baseUrl: string,
  json: JsonValue,
): AuthActionResult<BackendResolution> {
  offlineFallbackWorkerUrls.delete(baseUrl);

  if (!isAuthStatusResponse(json)) {
    return resolveLocalAuthFallback(baseUrl, "server_unavailable");
  }

  resolvedBackendCache.set(baseUrl, "cloudflare");

  return {
    ok: true,
    data: {
      backend: "cloudflare",
      status: {
        authEnabled: json.authEnabled,
        initialized: json.initialized,
        workspaceName:
          isJsonString(json.workspaceName) && json.workspaceName.trim()
            ? json.workspaceName.trim()
            : "خانه هوشمند",
        requiresSetupKey: Boolean(json.requiresSetupKey),
        backend: "cloudflare",
      },
    },
  };
}

export function clearAuthBackendCache(workerUrl?: string): void {
  if (workerUrl) {
    resolvedBackendCache.delete(workerUrl);
    offlineFallbackWorkerUrls.delete(workerUrl);

    return;
  }

  resolvedBackendCache.clear();
  offlineFallbackWorkerUrls.clear();
}

export async function clearLocalOnlyAuthMode(): Promise<void> {
  await defaultLocalAuthVault.setLocalOnlyMode(false);
  clearAuthBackendCache();
}

function resolveOfflineAuthFallback(
  baseUrl: string,
  offlineReason?: AuthOfflineReason,
): AuthActionResult<BackendResolution> | null {
  const vault = getRemoteOfflineAuthVault(baseUrl);
  const status = vault.getStatus();

  if (!status.initialized) return null;

  offlineFallbackWorkerUrls.add(baseUrl);
  resolvedBackendCache.set(baseUrl, "local");

  const resolvedStatus = {
    ...status,
    backend: "local" as const,
    offlineFallback: true as const,
  };

  if (offlineReason) resolvedStatus.offlineReason = offlineReason;

  return {
    ok: true,
    data: {
      backend: "local",
      status: resolvedStatus,
    },
  };
}

function resolveLocalAuthFallback(
  baseUrl?: string,
  offlineReason?: AuthOfflineReason,
): AuthActionResult<BackendResolution> {
  if (baseUrl) {
    offlineFallbackWorkerUrls.delete(baseUrl);
    resolvedBackendCache.set(baseUrl, "local");
  }

  const status = defaultLocalAuthVault.getStatus();

  const resolvedStatus = {
    ...status,
    backend: "local" as const,
    localOnly: true as const,
  };

  if (offlineReason) resolvedStatus.offlineReason = offlineReason;

  return {
    ok: true,
    data: {
      backend: "local",
      status: resolvedStatus,
    },
  };
}

function isAbortError(cause: unknown): boolean {
  return cause instanceof Error && cause.name === "AbortError";
}

function isCaptivePortalResponse(res: Response): boolean {
  if (res.type === "opaqueredirect" || (res.status >= 300 && res.status < 400)) {
    return true;
  }

  const contentType = res.headers.get("content-type")?.toLowerCase() ?? "";

  if (!contentType) return false;

  return !contentType.includes("application/json") && !contentType.includes("+json");
}

export function getInstantLocalFallbackStatus(
  offlineReason: AuthOfflineReason = "offline",
): AuthStatusSnapshot {
  const status = defaultLocalAuthVault.getStatus();

  return {
    ...status,
    backend: "local",
    localOnly: true,
    offlineReason,
  };
}

export async function quickStartLocalAccount(
  workspaceName?: string,
): Promise<AuthActionResult<AuthSession>> {
  const result = await defaultLocalAuthVault.bootstrapQuickLocalOwner(workspaceName);

  if (result.ok && result.data) {
    clearAuthBackendCache();

    return {
      ...result,
      data: { ...result.data, localOnly: true },
    };
  }

  return result;
}

export async function restoreLocalOnlyAuthMode(): Promise<void> {
  await defaultLocalAuthVault.setLocalOnlyMode(true);
  clearAuthBackendCache();
}

function getActiveLocalAuthVault() {
  if (isCloudflareEnabled()) {
    const baseUrl = getCloudflareWorkerUrl();

    if (offlineFallbackWorkerUrls.has(baseUrl)) return getRemoteOfflineAuthVault(baseUrl);
  }

  return defaultLocalAuthVault;
}

/** Messages a Worker call can fail with; every caller states what it was trying to do. */
interface WorkerCallFailure {
  /** Fallback shown when the Worker response has no readable `error` string. */
  request: string;
  /** Shown when the request never completed (offline, CORS, timeout). */
  transport: string;
}

interface WorkerRequest {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Path relative to the active Worker URL, e.g. `/users/${id}`. */
  path: string;
  /** When present, the body is serialized as JSON and sent with a JSON content type. */
  json?: object;
  /** A body already serialized by the caller (used when it must be size-checked first). */
  rawJson?: string;
  /** Omit the bearer token and the session-changed guard (login/bootstrap only). */
  anonymous?: boolean;
  timeoutMs?: number;
  failure: WorkerCallFailure;
}

/**
 * Sends one Cloudflare Worker request and returns its parsed JSON body.
 *
 * This is the module's single local/Cloudflare error boundary. Before it existed, every
 * account operation repeated the same ceremony: `fetchWithTimeout`, `if (!res.ok)
 * readWorkerError(...)`, and `catch { return { ok: false, error: ... } }`. Adding a field
 * or changing how a 401 or a timeout is reported meant editing a dozen call sites; now
 * it means editing this function. Callers only declare the request and its failure text.
 *
 * A `{ ok: true }` result guarantees a JSON body was received with a 2xx status; shape
 * validation of that body stays with each caller, because only the caller knows its
 * endpoint contract.
 */
async function requestWorkerJson(request: WorkerRequest): Promise<AuthActionResult<JsonValue>> {
  const body =
    request.rawJson ?? (request.json === undefined ? undefined : JSON.stringify(request.json));

  try {
    const res = await fetchWithTimeout(
      `${getCloudflareWorkerUrl()}${request.path}`,
      {
        method: request.method,
        headers: buildAuthHeaders(body !== undefined, request.anonymous ? null : undefined),
        ...(body !== undefined ? { body } : {}),
      },
      request.timeoutMs,
      request.anonymous ?? false,
    );

    if (!res.ok) {
      const err = await readWorkerError(res, request.failure.request, !request.anonymous);

      return {
        ok: false,
        error: err.error,
        ...(err.retryAfterSeconds !== undefined
          ? { retryAfterSeconds: err.retryAfterSeconds }
          : {}),
      };
    }

    // SAFETY: every Worker endpoint used here answers with JSON; the caller validates the shape.
    return { ok: true, data: (await res.json()) as JsonValue };
  } catch {
    return { ok: false, error: request.failure.transport };
  }
}

/**
 * Dispatches an account operation to the active backend.
 *
 * The local backend and the Worker expose the same operations, so every public function
 * would otherwise start with the same `if (getActiveBackendKind() === "local")` branch.
 * Keeping that decision here means the routing rule lives in one place and each operation
 * reads as its own intent.
 */
function withBackend<T>(
  local: (
    vault: typeof defaultLocalAuthVault,
    token: string | null,
  ) => Promise<AuthActionResult<T>> | AuthActionResult<T>,
  worker: () => Promise<AuthActionResult<T>>,
): Promise<AuthActionResult<T>> {
  return getActiveBackendKind() === "local"
    ? Promise.resolve(local(getActiveLocalAuthVault(), getAuthBearerToken()))
    : worker();
}

/**
 * Shared presets exist only on the Worker backend. This keeps the "requires Cloudflare"
 * rule in one place instead of repeating it at every shared-preset entry point.
 */
function workerOnlyRequest(request: WorkerRequest): Promise<AuthActionResult<JsonValue>> {
  return getActiveBackendKind() === "local"
    ? Promise.resolve(sharedPersonalizationsRequireCloudflare())
    : requestWorkerJson(request);
}

export async function probeAuthStatus(): Promise<AuthActionResult<BackendResolution>> {
  const localStatus = defaultLocalAuthVault.getStatus();
  const baseUrl = isCloudflareEnabled() ? getCloudflareWorkerUrl() : "";

  // An explicitly local-only workspace never uses or probes the configured Worker.
  if (localStatus.localOnly) return resolveLocalAuthFallback(baseUrl || undefined);

  if (!isCloudflareEnabled()) return resolveLocalAuthFallback();

  if (globalThis.navigator?.onLine === false) {
    return (
      resolveOfflineAuthFallback(baseUrl, "offline") ?? resolveLocalAuthFallback(baseUrl, "offline")
    );
  }

  if (isMixedContentWorkerUrl(baseUrl)) {
    return (
      resolveOfflineAuthFallback(baseUrl, "server_unavailable") ??
      resolveLocalAuthFallback(baseUrl, "server_unavailable")
    );
  }

  const maxAttempts = 2;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const res = await fetchWithTimeout(
        `${baseUrl}/auth/status`,
        {
          method: "GET",
          headers: buildAuthHeaders(false, null),
          redirect: "manual",
        },
        STATUS_PROBE_TIMEOUT_MS,
      );

      if (isCaptivePortalResponse(res)) {
        return (
          resolveOfflineAuthFallback(baseUrl, "captive_portal") ??
          resolveLocalAuthFallback(baseUrl, "captive_portal")
        );
      }

      if (res.status === 404 || res.status === 501) {
        return resolveLocalAuthFallback(baseUrl, "server_unavailable");
      }

      if (!res.ok) {
        if (isTransientHttpStatus(res.status) && attempt < maxAttempts - 1) {
          await waitForRetry(attempt, maxAttempts);
          continue;
        }

        // Auth/status may be unavailable or protected by an upstream access policy. That
        // must never block the device-local workspace or make local control require Worker auth.
        return (
          resolveOfflineAuthFallback(baseUrl, "server_unavailable") ??
          resolveLocalAuthFallback(baseUrl, "server_unavailable")
        );
      }

      // SAFETY: the Worker payload is validated before it becomes the backend status.
      const json = (await res.json()) as JsonValue;

      return resolveAuthStatusResponse(baseUrl, json);
    } catch (error) {
      if (attempt < maxAttempts - 1) {
        await waitForRetry(attempt, maxAttempts);
        continue;
      }

      const reason: AuthOfflineReason = isAbortError(error) ? "timeout" : "server_unavailable";

      return (
        resolveOfflineAuthFallback(baseUrl, reason) ?? resolveLocalAuthFallback(baseUrl, reason)
      );
    }
  }

  return resolveLocalAuthFallback(baseUrl, "server_unavailable");
}

function getActiveBackendKind(): AuthBackendKind {
  if (!isCloudflareEnabled()) return "local";

  const baseUrl = getCloudflareWorkerUrl();

  return getActiveAuthBackend() ?? resolvedBackendCache.get(baseUrl) ?? "local";
}

interface WorkerPrincipalRestoreResult {
  status: "ok" | "invalid" | "unavailable";
  user?: AuthUser;
  expiresAt?: number;
}

async function readWorkerPrincipalForRestore(
  baseUrl: string,
  accessToken: string,
): Promise<WorkerPrincipalRestoreResult> {
  const maxAttempts = globalThis.navigator?.onLine === false ? 1 : 2;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const response = await fetchWithTimeout(
        `${baseUrl}/me`,
        { method: "GET", headers: buildAuthHeaders(false, accessToken), redirect: "error" },
        SESSION_RESTORE_TIMEOUT_MS,
        true,
      );

      if (response.status === 401) return { status: "invalid" };

      if (!response.ok) {
        if (isTransientHttpStatus(response.status) && attempt < maxAttempts - 1) {
          await waitForRetry(attempt, maxAttempts);
          continue;
        }

        // A proxy/challenge/5xx/deployment error is not proof that the token was revoked.
        return { status: "unavailable" };
      }

      const principal = await readWorkerPrincipal(response);

      if (!principal) return { status: "unavailable" };

      return {
        status: "ok",
        user: principal.user,
        ...(principal.expiresAt !== undefined ? { expiresAt: principal.expiresAt } : {}),
      };
    } catch {
      if (attempt < maxAttempts - 1) {
        await waitForRetry(attempt, maxAttempts);
        continue;
      }

      return { status: "unavailable" };
    }
  }

  return { status: "unavailable" };
}

/** Validate the original token (or restore offline access for an enrolled cached user when unreachable). */
export async function restoreAuthSession(
  ticket: TabSession,
  status: AuthStatusSnapshot,
  baseUrl: string,
): Promise<AuthSession | "unavailable" | null> {
  const { backend, accessToken, expiresAt, userId } = ticket;

  if (baseUrl !== getCloudflareWorkerUrl()) return null;

  if (expiresAt <= Date.now()) return null;

  let user: AuthUser | null = null;
  let nextExpiresAt = expiresAt;

  if (backend === "cloudflare") {
    if (status.backend === "cloudflare" && (!status.initialized || !status.authEnabled))
      return null;

    if (!baseUrl || isMixedContentWorkerUrl(baseUrl)) return null;

    const principal = await readWorkerPrincipalForRestore(baseUrl, accessToken);

    if (principal.status === "invalid") return null;

    if (principal.status === "unavailable" || !principal.user) {
      if (status.offlineFallback) {
        return (
          (await getRemoteOfflineAuthVault(baseUrl).restoreCachedSession(userId)) ?? "unavailable"
        );
      }

      return "unavailable";
    }

    user = principal.user;
    nextExpiresAt =
      principal.expiresAt && principal.expiresAt > expiresAt ? principal.expiresAt : expiresAt;
  } else {
    if (status.backend !== "local") return null;

    if (!status.initialized || !status.authEnabled) return null;

    const vault = status.offlineFallback
      ? getRemoteOfflineAuthVault(baseUrl)
      : defaultLocalAuthVault;
    const result = await vault.restoreSession(accessToken);

    if (result.ok && result.data) {
      user = result.data.user;
      nextExpiresAt = result.data.expiresAt;
    }
  }

  if (
    !user ||
    user.id !== userId ||
    nextExpiresAt <= Date.now() ||
    baseUrl !== getCloudflareWorkerUrl()
  ) {
    return null;
  }

  if (backend === "cloudflare") getRemoteOfflineAuthVault(baseUrl).updateCachedRemoteUser(user);

  if (user.status !== "active") return null;

  const session: AuthSession = {
    backend,
    accessToken,
    expiresAt: nextExpiresAt,
    user,
  };

  if (backend === "local" && status.localOnly) {
    session.localOnly = true;
  }

  return session;
}

type WorkerSignInOutcome =
  | { kind: "session"; session: AuthSession }
  | { kind: "rejected"; result: AuthActionResult<AuthSession> }
  | { kind: "unavailable" };

async function authenticateWithWorker(
  baseUrl: string,
  input: LoginInput | BootstrapOwnerInput,
  bootstrap: boolean,
): Promise<WorkerSignInOutcome> {
  const maxAttempts = 2;
  const fallback = bootstrap
    ? "راه‌اندازی حساب رئیس سامانه ناموفق بود."
    : "نام کاربری یا رمز عبور نادرست است.";

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const res = await fetchWithTimeout(
        `${baseUrl}/auth/${bootstrap ? "bootstrap" : "login"}`,
        {
          method: "POST",
          headers: buildAuthHeaders(true, null),
          body: JSON.stringify(input),
        },
        AUTH_REQUEST_TIMEOUT_MS,
      );

      if (!res.ok) {
        if (res.status === 404 || res.status === 405 || res.status === 501) {
          return { kind: "unavailable" };
        }

        if (isTransientHttpStatus(res.status) && attempt < maxAttempts - 1) {
          try {
            await res.body?.cancel();
          } catch {
            // The retry only needs the status code, not the discarded body.
          }
          await waitForRetry(attempt, maxAttempts);
          continue;
        }

        const err = await readWorkerError(res, fallback, false);

        return {
          kind: "rejected",
          result: {
            ok: false,
            error: err.error,
            ...(err.retryAfterSeconds !== undefined
              ? { retryAfterSeconds: err.retryAfterSeconds }
              : {}),
          },
        };
      }

      const session = await readWorkerSession(res);

      if (!session) {
        return {
          kind: "rejected",
          result: { ok: false, error: "پاسخ سرور برای نشست کاربری معتبر نیست." },
        };
      }

      return { kind: "session", session };
    } catch {
      if (attempt < maxAttempts - 1) {
        await waitForRetry(attempt, maxAttempts);
        continue;
      }

      return { kind: "unavailable" };
    }
  }

  return { kind: "unavailable" };
}

export async function signInAccount(
  input: LoginInput | BootstrapOwnerInput,
): Promise<AuthActionResult<AuthSession>> {
  const baseUrl = getCloudflareWorkerUrl();
  const bootstrap = "workspaceName" in input;
  const localOnlyMode = defaultLocalAuthVault.getStatus().localOnly;
  const preferWorker =
    isCloudflareEnabled() &&
    !localOnlyMode &&
    baseUrl !== "" &&
    globalThis.navigator?.onLine !== false;

  if (preferWorker) {
    const outcome = await authenticateWithWorker(baseUrl, input, bootstrap);

    if (baseUrl !== getCloudflareWorkerUrl()) {
      return { ok: false, error: "نشانی سرور تغییر کرد؛ دوباره وارد شو." };
    }

    if (outcome.kind === "session") {
      clearAuthBackendCache(baseUrl);

      try {
        const offlineVault = getRemoteOfflineAuthVault(baseUrl);
        const workspaceName =
          ("workspaceName" in input ? input.workspaceName.trim() : "") ||
          offlineVault.getStatus().workspaceName ||
          "خانه هوشمند";

        await offlineVault.cacheRemoteAccount(input, outcome.session.user, workspaceName);
      } catch {
        // Online sign-in remains successful even when local storage is unavailable.
      }

      return { ok: true, data: outcome.session };
    }

    if (outcome.kind === "rejected") return outcome.result;

    if (!bootstrap) {
      const offline = await getRemoteOfflineAuthVault(baseUrl).login(input);

      if (offline.ok) return offline;

      return { ok: false, error: "خطا در برقراری ارتباط با سرور برای ورود." };
    }
  }

  const probe = await probeAuthStatus();

  if (!probe.ok || !probe.data) {
    return { ok: false, error: probe.error || "خطا در بررسی وضعیت سامانه." };
  }

  if (baseUrl !== getCloudflareWorkerUrl()) {
    return { ok: false, error: "نشانی سرور تغییر کرد؛ دوباره وارد شو." };
  }

  if (probe.data.backend === "local") {
    if (bootstrap && probe.data.status.offlineFallback) {
      return { ok: false, error: "در حالت آفلاین امکان ایجاد حساب سرور وجود ندارد." };
    }

    const isDeviceLocal = !probe.data.status.offlineFallback;

    const vault = probe.data.status.offlineFallback
      ? getRemoteOfflineAuthVault(baseUrl)
      : getActiveLocalAuthVault();

    const result = bootstrap
      ? await vault.bootstrapOwner(input, { localOnly: isDeviceLocal })
      : await vault.login(input);

    if (result.ok && result.data && isDeviceLocal) {
      await vault.setLocalOnlyMode(true);

      return { ...result, data: { ...result.data, localOnly: true } };
    }

    return result;
  }

  try {
    const res = await fetchWithTimeout(`${baseUrl}/auth/${bootstrap ? "bootstrap" : "login"}`, {
      method: "POST",
      headers: buildAuthHeaders(true, null),
      body: JSON.stringify(input),
    });

    if (!res.ok) {
      const err = await readWorkerError(
        res,
        bootstrap ? "راه‌اندازی حساب رئیس سامانه ناموفق بود." : "نام کاربری یا رمز عبور نادرست است.",
        false,
      );

      return {
        ok: false,
        error: err.error,
        ...(err.retryAfterSeconds !== undefined
          ? { retryAfterSeconds: err.retryAfterSeconds }
          : {}),
      };
    }

    const session = await readWorkerSession(res);

    if (!session) {
      return { ok: false, error: "پاسخ سرور برای نشست کاربری معتبر نیست." };
    }

    try {
      await getRemoteOfflineAuthVault(baseUrl).cacheRemoteAccount(
        input,
        session.user,
        probe.data.status.workspaceName,
      );
    } catch {
      // Online sign-in remains successful even when local storage is unavailable.
    }

    return { ok: true, data: session };
  } catch {
    return { ok: false, error: "خطا در برقراری ارتباط با سرور برای ورود." };
  }
}

export async function logoutAccount(): Promise<void> {
  const token = getAuthBearerToken();

  if (!token) return;

  if (getActiveBackendKind() === "local") {
    await getActiveLocalAuthVault().logout(token);

    return;
  }

  const baseUrl = getCloudflareWorkerUrl();

  try {
    await fetchWithTimeout(`${baseUrl}/auth/logout`, {
      method: "POST",
      headers: buildAuthHeaders(false),
    });
  } catch {
    // Clearing local session token still completes sign-out cleanly.
  }
}

export async function fetchAllUsers(): Promise<AuthActionResult<AuthUser[]>> {
  return withBackend(
    (vault, token) => vault.listUsers(token),
    async () => {
      const result = await requestWorkerJson({
        method: "GET",
        path: "/users",
        failure: {
          request: "دریافت فهرست کاربران ناموفق بود.",
          transport: "خطا در دریافت فهرست کاربران از سرور.",
        },
      });

      if (!result.ok) {
        return result.error !== undefined ? { ok: false, error: result.error } : { ok: false };
      }

      // SAFETY: GET /users returns `{ users: AuthUser[] }`; other shapes degrade to an empty list.
      const payload = result.data as WorkerUsersListResponse;
      const users = Array.isArray(payload?.users) ? payload.users : [];

      getRemoteOfflineAuthVault(getCloudflareWorkerUrl()).syncCachedRemoteUsers(users);

      return { ok: true, data: users };
    },
  );
}

export async function createUserAccount(
  input: CreateUserInput,
): Promise<AuthActionResult<AuthUser>> {
  return withBackend(
    (vault, token) => vault.createUser(token, input),
    async () => {
      const result = await requestWorkerJson({
        method: "POST",
        path: "/users",
        json: input,
        failure: {
          request: "ایجاد کاربر جدید ناموفق بود.",
          transport: "خطا در ایجاد کاربر جدید در سرور.",
        },
      });

      if (!result.ok) {
        return result.error !== undefined ? { ok: false, error: result.error } : { ok: false };
      }

      // SAFETY: POST /users returns `{ user: AuthUser }`; the envelope check below rejects anything else.
      const payload = result.data as { user?: AuthUser };

      return payload?.user
        ? { ok: true, data: payload.user }
        : { ok: false, error: "پاسخ سرور برای کاربر جدید ناقص است." };
    },
  );
}

export type AccountUpdate =
  | { target: "profile"; input: UpdateOwnProfileInput }
  | { target: "user"; userId: string; input: UpdateUserInput };

/** Keep self-service and administrator permissions distinct, but reconcile the same user envelope. */
export async function updateUserAccount(
  change: AccountUpdate,
): Promise<AuthActionResult<AuthUser>> {
  return withBackend(
    (vault, token) =>
      change.target === "profile"
        ? vault.updateOwnProfile(token, change.input)
        : vault.updateUser(token, change.userId, change.input),
    async () => {
      const own = change.target === "profile";

      const result = await requestWorkerJson({
        method: own ? "PUT" : "PATCH",
        path: own ? "/me/profile" : `/users/${encodeURIComponent(change.userId)}`,
        json: change.input,
        failure: own
          ? {
              request: "ذخیره پروفایل در سرور ناموفق بود.",
              transport: "خطا در ذخیره پروفایل کاربری در سرور.",
            }
          : {
              request: "به‌روزرسانی اطلاعات کاربر ناموفق بود.",
              transport: "تغییرات کاربر ذخیره نشد. اتصال به سرور را بررسی کن و دوباره تلاش کن.",
            },
      });

      if (!result.ok) {
        return result.error !== undefined ? { ok: false, error: result.error } : { ok: false };
      }

      // SAFETY: Both Worker routes return `{ user: AuthUser }`; reject a missing user before caching.
      const payload = result.data as { user?: AuthUser };

      if (!payload?.user)
        return {
          ok: false,
          error: own ? "پاسخ سرور برای پروفایل ناقص است." : "پاسخ سرور برای ویرایش کاربر ناقص است.",
        };

      getRemoteOfflineAuthVault(getCloudflareWorkerUrl()).updateCachedRemoteUser(payload.user);

      return { ok: true, data: payload.user };
    },
  );
}

export async function deleteUserAccount(userId: string): Promise<AuthActionResult<void>> {
  return withBackend(
    (vault, token) => vault.deleteUser(token, userId),
    async () => {
      const result = await requestWorkerJson({
        method: "DELETE",
        path: `/users/${encodeURIComponent(userId)}`,
        failure: { request: "حذف کاربر ناموفق بود.", transport: "خطا در حذف کاربر از سرور." },
      });

      if (!result.ok) {
        return result.error !== undefined ? { ok: false, error: result.error } : { ok: false };
      }

      getRemoteOfflineAuthVault(getCloudflareWorkerUrl()).removeCachedRemoteUser(userId);

      return { ok: true };
    },
  );
}

export async function resetUserAccountPassword(
  userId: string,
  newPassword: string,
): Promise<AuthActionResult<void>> {
  return withBackend(
    (vault, token) => vault.resetUserPassword(token, userId, newPassword),
    async () => {
      const result = await requestWorkerJson({
        method: "POST",
        path: `/users/${encodeURIComponent(userId)}/reset-password`,
        json: { newPassword },
        failure: {
          request: "بازنشانی رمز عبور ناموفق بود.",
          transport: "خطا در بازنشانی رمز عبور در سرور.",
        },
      });

      if (!result.ok) {
        return result.error !== undefined ? { ok: false, error: result.error } : { ok: false };
      }

      // Do not keep an administrator-entered replacement password as another user’s offline credential.
      getRemoteOfflineAuthVault(getCloudflareWorkerUrl()).removeCachedRemoteUser(userId);

      return { ok: true };
    },
  );
}

export async function changeOwnAccountPassword(
  currentPassword: string,
  newPassword: string,
): Promise<AuthActionResult<void>> {
  return withBackend(
    (vault, token) => vault.changeOwnPassword(token, currentPassword, newPassword),
    () => changeOwnPasswordOnWorker(currentPassword, newPassword),
  );
}

async function changeOwnPasswordOnWorker(
  currentPassword: string,
  newPassword: string,
): Promise<AuthActionResult<void>> {
  const result = await requestWorkerJson({
    method: "POST",
    path: "/auth/password",
    json: { currentPassword, newPassword },
    failure: {
      request: "تغییر رمز عبور ناموفق بود.",
      transport: "خطا در تغییر رمز عبور در سرور.",
    },
  });

  if (!result.ok) {
    return result.error !== undefined ? { ok: false, error: result.error } : { ok: false };
  }

  const activeUser = getActiveAuthUserSnapshot();

  if (activeUser) {
    await getRemoteOfflineAuthVault(getCloudflareWorkerUrl()).updateCachedRemotePassword(
      activeUser.id,
      newPassword,
    );
  }

  return { ok: true };
}

export async function fetchOwnUserPreferences(): Promise<
  AuthActionResult<UserPreferencesSnapshot | null>
> {
  return withBackend(
    (vault, token) => vault.getUserPreferences(token),
    async () => {
      const result = await requestWorkerJson({
        method: "GET",
        path: "/me/preferences",
        failure: {
          request: "دریافت تنظیمات شخصی کاربر ناموفق بود.",
          transport: "خطا در دریافت چیدمان و تم شخصی کاربر.",
        },
      });

      if (!result.ok) {
        return result.error !== undefined ? { ok: false, error: result.error } : { ok: false };
      }

      // SAFETY: GET /me/preferences returns `{ preferences: UserPreferencesSnapshot | null }`
      const payload = result.data as WorkerPreferencesResponse;

      return { ok: true, data: payload?.preferences ?? null };
    },
  );
}

export async function saveOwnUserPreferences(
  snapshot: UserPreferencesSnapshot,
): Promise<AuthActionResult<void>> {
  return withBackend(
    (vault, token) => vault.saveUserPreferences(token, snapshot),
    async () => {
      const result = await requestWorkerJson({
        method: "PUT",
        path: "/me/preferences",
        json: snapshot,
        failure: {
          request: "ذخیره تنظیمات شخصی کاربر ناموفق بود.",
          transport: "خطا در ذخیره تنظیمات شخصی در سرور.",
        },
      });

      return result.ok
        ? { ok: true }
        : result.error !== undefined
          ? { ok: false, error: result.error }
          : { ok: false };
    },
  );
}

/** List published appearance/layout presets visible to authenticated workspace members. */
export async function listSharedPersonalizations(): Promise<
  AuthActionResult<SharedPersonalizationSummary[]>
> {
  const result = await workerOnlyRequest({
    method: "GET",
    path: SHARED_PERSONALIZATIONS_ENDPOINT,
    failure: {
      request: "دریافت فهرست تنظیمات اشتراکی ناموفق بود.",
      transport: "خطا در دریافت فهرست تنظیمات اشتراکی از سرور.",
    },
  });

  if (!result.ok) {
    return result.error !== undefined ? { ok: false, error: result.error } : { ok: false };
  }

  if (!isJsonObject(result.data) || !Array.isArray(result.data["personalizations"])) {
    return { ok: false, error: "پاسخ فهرست تنظیمات اشتراکی معتبر نیست." };
  }

  const personalizations = result.data["personalizations"].flatMap((item) => {
    const parsed = parseSharedPersonalizationSummary(item);

    return parsed === null ? [] : [parsed];
  });

  return { ok: true, data: personalizations };
}

/** Publish a portable subset of the current user's local preferences. */
export async function createSharedPersonalization(
  title: string,
  snapshot: SharedPersonalizationSnapshot,
): Promise<AuthActionResult<SharedPersonalizationSummary>> {
  let serialized: string;

  try {
    serialized = JSON.stringify({ title, snapshot });
  } catch {
    return { ok: false, error: "ساختار تنظیمات برای انتشار قابل تبدیل به JSON نیست." };
  }

  if (new TextEncoder().encode(serialized).byteLength > SHARED_PERSONALIZATION_MAX_BYTES) {
    return { ok: false, error: "حجم تنظیمات برای اشتراک‌گذاری بیش از 128 کیلوبایت است." };
  }

  const result = await workerOnlyRequest({
    method: "POST",
    path: SHARED_PERSONALIZATIONS_ENDPOINT,
    rawJson: serialized,
    failure: {
      request: "انتشار تنظیمات اشتراکی ناموفق بود.",
      transport: "خطا در انتشار تنظیمات اشتراکی روی سرور.",
    },
  });

  if (!result.ok) {
    return result.error !== undefined ? { ok: false, error: result.error } : { ok: false };
  }

  if (!isJsonObject(result.data) || !isJsonObject(result.data["personalization"])) {
    return { ok: false, error: "پاسخ انتشار تنظیمات اشتراکی معتبر نیست." };
  }

  const personalization = parseSharedPersonalizationSummary(result.data["personalization"]);

  return personalization
    ? { ok: true, data: personalization }
    : { ok: false, error: "اطلاعات تنظیمات منتشرشده ناقص است." };
}

/** Retrieve one shared snapshot; it is applied only after explicit user action. */
export async function fetchSharedPersonalization(
  id: string,
): Promise<AuthActionResult<SharedPersonalizationRecord>> {
  const result = await workerOnlyRequest({
    method: "GET",
    path: `${SHARED_PERSONALIZATIONS_ENDPOINT}/${encodeURIComponent(id)}`,
    failure: {
      request: "دریافت تنظیمات انتخاب‌شده ناموفق بود.",
      transport: "خطا در دریافت تنظیمات اشتراکی از سرور.",
    },
  });

  if (!result.ok) {
    return result.error !== undefined ? { ok: false, error: result.error } : { ok: false };
  }

  if (!isJsonObject(result.data) || !isJsonObject(result.data["personalization"])) {
    return { ok: false, error: "پاسخ تنظیمات اشتراکی معتبر نیست." };
  }

  const summary = parseSharedPersonalizationSummary(result.data["personalization"]);
  const snapshot = result.data["personalization"]["snapshot"];

  if (!summary || !isJsonObject(snapshot)) {
    return { ok: false, error: "محتوای تنظیمات اشتراکی معتبر نیست." };
  }

  const decodedSnapshot = readSharedPersonalizationSnapshot(snapshot);

  if (decodedSnapshot === null) {
    return { ok: false, error: "محتوای تنظیمات اشتراکی معتبر نیست." };
  }

  return { ok: true, data: { ...summary, snapshot: decodedSnapshot } };
}

/** The Worker independently verifies ownership before deleting a published preset. */
export async function deleteSharedPersonalization(id: string): Promise<AuthActionResult<void>> {
  const result = await workerOnlyRequest({
    method: "DELETE",
    path: `${SHARED_PERSONALIZATIONS_ENDPOINT}/${encodeURIComponent(id)}`,
    failure: {
      request: "حذف تنظیمات اشتراکی ناموفق بود.",
      transport: "خطا در حذف تنظیمات اشتراکی از سرور.",
    },
  });

  return result.ok
    ? { ok: true }
    : result.error !== undefined
      ? { ok: false, error: result.error }
      : { ok: false };
}

export async function fetchAuthAuditLogs(): Promise<AuthActionResult<AuditLogEntry[]>> {
  return withBackend(
    (vault, token) => vault.getAuditLogs(token),
    async () => {
      const result = await requestWorkerJson({
        method: "GET",
        path: "/audit?limit=150",
        failure: {
          request: "دریافت گزارش فعالیت‌ها ناموفق بود.",
          transport: "خطا در دریافت گزارش فعالیت‌ها از سرور.",
        },
      });

      if (!result.ok) {
        return result.error !== undefined ? { ok: false, error: result.error } : { ok: false };
      }

      // SAFETY: GET /audit returns `{ entries: AuditLogEntry[] }`; other shapes degrade to an empty list.
      const payload = result.data as WorkerAuditResponse;

      return { ok: true, data: Array.isArray(payload?.entries) ? payload.entries : [] };
    },
  );
}

export async function recordLocalAuditActivity(
  action: "device.pin_updated" | "device.macro_executed" | "access.denied",
  target: string,
  allowed: boolean,
  detail: string,
): Promise<void> {
  if (getActiveBackendKind() !== "local") return;

  await getActiveLocalAuthVault().appendActivityEvent(
    getAuthBearerToken(),
    action,
    target,
    allowed,
    detail,
  );
}

export interface BackgroundPushConfig {
  webEnabled: boolean;
  webPublicKey: string | null;
  androidEnabled: boolean;
}

/** A successful response always contains validated configuration; failures never expose data. */
export type BackgroundPushConfigResult =
  { ok: true; data: BackgroundPushConfig } | { ok: false; error: string };

export async function fetchBackgroundPushConfig(): Promise<BackgroundPushConfigResult> {
  if (getActiveAuthBackend() !== "cloudflare") {
    return {
      ok: false,
      error: "اعلان در پس‌زمینه به حساب آنلاین متصل به Cloudflare نیاز دارد.",
    };
  }

  const result = await requestWorkerJson({
    method: "GET",
    path: "/me/push-config",
    failure: {
      request: "دریافت تنظیمات اعلان ناموفق بود.",
      transport: "اتصال به سرویس اعلان Cloudflare برقرار نشد.",
    },
  });
  if (!result.ok || result.data === undefined) {
    return {
      ok: false,
      error: result.error ?? "پاسخ تنظیمات اعلان از سرور دریافت نشد.",
    };
  }
  if (
    !isJsonObject(result.data) ||
    !isJsonBoolean(result.data["webEnabled"]) ||
    !isJsonBoolean(result.data["androidEnabled"])
  ) {
    return { ok: false, error: "پاسخ تنظیمات اعلان از سرور معتبر نیست." };
  }

  const webPublicKey = isJsonString(result.data["webPublicKey"])
    ? result.data["webPublicKey"]
    : null;
  return {
    ok: true,
    data: {
      webEnabled: result.data["webEnabled"],
      webPublicKey,
      androidEnabled: result.data["androidEnabled"],
    },
  };
}

function backgroundPushRequiresCloudflare(): AuthActionResult<void> {
  return {
    ok: false,
    error: "اعلان در پس‌زمینه به حساب آنلاین متصل به Cloudflare نیاز دارد.",
  };
}

export interface BrowserPushSubscriptionPayload {
  endpoint: string;
  expirationTime: number | null;
  keys: { p256dh: string; auth: string };
}

export async function saveBrowserPushSubscription(
  subscription: BrowserPushSubscriptionPayload,
): Promise<AuthActionResult<void>> {
  if (getActiveAuthBackend() !== "cloudflare") return backgroundPushRequiresCloudflare();
  const result = await requestWorkerJson({
    method: "POST",
    path: "/me/push-subscriptions",
    json: { platform: "web", subscription },
    failure: {
      request: "ثبت اشتراک اعلان مرورگر ناموفق بود.",
      transport: "اشتراک اعلان در حساب کاربری ذخیره نشد.",
    },
  });
  return result.ok
    ? { ok: true }
    : result.error !== undefined
      ? { ok: false, error: result.error }
      : { ok: false };
}

export async function saveAndroidPushToken(token: string): Promise<AuthActionResult<void>> {
  if (getActiveAuthBackend() !== "cloudflare") return backgroundPushRequiresCloudflare();
  const result = await requestWorkerJson({
    method: "POST",
    path: "/me/push-subscriptions",
    json: { platform: "android", token },
    failure: {
      request: "ثبت شناسه اعلان اندروید ناموفق بود.",
      transport: "شناسه FCM در حساب کاربری ذخیره نشد.",
    },
  });
  return result.ok
    ? { ok: true }
    : result.error !== undefined
      ? { ok: false, error: result.error }
      : { ok: false };
}

export async function removeBrowserPushSubscription(
  endpoint: string,
): Promise<AuthActionResult<void>> {
  if (getActiveAuthBackend() !== "cloudflare") return backgroundPushRequiresCloudflare();
  const result = await requestWorkerJson({
    method: "DELETE",
    path: "/me/push-subscriptions",
    json: { platform: "web", endpoint },
    failure: {
      request: "لغو اشتراک اعلان مرورگر ناموفق بود.",
      transport: "اشتراک اعلان از حساب کاربری حذف نشد.",
    },
  });
  return result.ok
    ? { ok: true }
    : result.error !== undefined
      ? { ok: false, error: result.error }
      : { ok: false };
}

export async function removeAndroidPushToken(token: string): Promise<AuthActionResult<void>> {
  if (getActiveAuthBackend() !== "cloudflare") return backgroundPushRequiresCloudflare();
  const result = await requestWorkerJson({
    method: "DELETE",
    path: "/me/push-subscriptions",
    json: { platform: "android", token },
    failure: {
      request: "لغو اشتراک اعلان اندروید ناموفق بود.",
      transport: "توکن FCM از حساب کاربری حذف نشد.",
    },
  });
  return result.ok
    ? { ok: true }
    : result.error !== undefined
      ? { ok: false, error: result.error }
      : { ok: false };
}
