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
const STATUS_PROBE_TIMEOUT_MS = 4000;

interface BackendResolution {
  backend: AuthBackendKind;
  status: AuthStatusSnapshot;
}

const resolvedBackendCache = new Map<string, AuthBackendKind>();
const offlineFallbackWorkerUrls = new Set<string>();

interface WorkerErrorPayload {
  error?: string;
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
    !isJsonString(value.id) ||
    !isJsonString(value.title) ||
    !isJsonString(value.authorDisplayName) ||
    !isJsonNumber(value.createdAt) ||
    !isJsonNumber(value.updatedAt) ||
    !isJsonBoolean(value.isOwner)
  ) {
    return null;
  }

  return {
    id: value.id,
    title: value.title,
    authorDisplayName: value.authorDisplayName,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
    isOwner: value.isOwner,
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

  const authorization = headers.Authorization;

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
      error: isJsonString(json.error) && json.error.trim() ? json.error : fallback,
      retryAfterSeconds: isJsonNumber(json.retryAfterSeconds) ? json.retryAfterSeconds : undefined,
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

  return isJsonBoolean(json.initialized) && isJsonBoolean(json.authEnabled);
}

function resolveAuthStatusResponse(
  baseUrl: string,
  json: JsonValue,
): AuthActionResult<BackendResolution> {
  offlineFallbackWorkerUrls.delete(baseUrl);

  if (!isAuthStatusResponse(json)) {
    resolvedBackendCache.set(baseUrl, "local");

    return {
      ok: true,
      data: { backend: "local", status: getActiveLocalAuthVault().getStatus() },
    };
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

function resolveOfflineAuthFallback(baseUrl: string): AuthActionResult<BackendResolution> | null {
  const vault = getRemoteOfflineAuthVault(baseUrl);
  const status = vault.getStatus();

  if (!status.initialized) return null;

  offlineFallbackWorkerUrls.add(baseUrl);
  resolvedBackendCache.set(baseUrl, "local");

  return {
    ok: true,
    data: {
      backend: "local",
      status: { ...status, backend: "local", offlineFallback: true },
    },
  };
}

function offlineAuthUnavailableError(): AuthActionResult<BackendResolution> {
  return {
    ok: false,
    error:
      "اتصال به سرور برقرار نیست و هنوز حسابی برای ورود آفلاین روی این دستگاه ذخیره نشده است؛ برای فعال‌سازی، ابتدا یک‌بار با اینترنت وارد حساب شوید.",
  };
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
        body,
      },
      request.timeoutMs,
      request.anonymous ?? false,
    );

    if (!res.ok) {
      const err = await readWorkerError(res, request.failure.request, !request.anonymous);

      return { ok: false, error: err.error, retryAfterSeconds: err.retryAfterSeconds };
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
  local: () => Promise<AuthActionResult<T>> | AuthActionResult<T>,
  worker: () => Promise<AuthActionResult<T>>,
): Promise<AuthActionResult<T>> {
  return getActiveBackendKind() === "local" ? Promise.resolve(local()) : worker();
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
  if (!isCloudflareEnabled()) {
    const localStatus = getActiveLocalAuthVault().getStatus();

    return {
      ok: true,
      data: { backend: "local", status: localStatus },
    };
  }

  const baseUrl = getCloudflareWorkerUrl();

  if (globalThis.navigator?.onLine === false) {
    return resolveOfflineAuthFallback(baseUrl) ?? offlineAuthUnavailableError();
  }

  if (isMixedContentWorkerUrl(baseUrl)) {
    return {
      ok: false,
      error: "نشانی Cloudflare Worker روی صفحه HTTPS باید با https:// ثبت شود.",
    };
  }

  try {
    const res = await fetchWithTimeout(
      `${baseUrl}/auth/status`,
      {
        method: "GET",
        headers: buildAuthHeaders(false, null),
      },
      STATUS_PROBE_TIMEOUT_MS,
    );

    if (res.status === 404 || res.status === 501) {
      offlineFallbackWorkerUrls.delete(baseUrl);
      resolvedBackendCache.set(baseUrl, "local");
      const localStatus = getActiveLocalAuthVault().getStatus();

      return {
        ok: true,
        data: { backend: "local", status: localStatus },
      };
    }

    if (!res.ok) {
      if (res.status === 408 || res.status >= 500) {
        const offlineFallback = resolveOfflineAuthFallback(baseUrl);

        if (offlineFallback) return offlineFallback;
      }

      const err = await readWorkerError(res, "خطا در بررسی وضعیت احراز هویت سرور.");

      return { ok: false, error: err.error };
    }

    // SAFETY: the Worker payload is validated before it becomes the backend status.
    const json = (await res.json()) as JsonValue;

    return resolveAuthStatusResponse(baseUrl, json);
  } catch {
    return (
      resolveOfflineAuthFallback(baseUrl) ?? {
        ok: false,
        error: "ارتباط با سرور احراز هویت برقرار نشد؛ نشانی Worker یا اتصال اینترنت را بررسی کنید.",
      }
    );
  }
}

function getActiveBackendKind(): AuthBackendKind {
  if (!isCloudflareEnabled()) return "local";

  const baseUrl = getCloudflareWorkerUrl();

  return getActiveAuthBackend() ?? resolvedBackendCache.get(baseUrl) ?? "local";
}

/** Validate the original token (or restore offline access for an enrolled cached user when unreachable). */
export async function restoreAuthSession(
  ticket: TabSession,
  status: AuthStatusSnapshot,
  baseUrl: string,
): Promise<AuthSession | "unavailable" | null> {
  const { backend, accessToken, expiresAt, userId } = ticket;

  if (expiresAt <= Date.now() || !status.initialized || !status.authEnabled) return null;

  if (baseUrl !== getCloudflareWorkerUrl()) return null;

  if (backend === "cloudflare" && status.offlineFallback) {
    return (await getRemoteOfflineAuthVault(baseUrl).restoreCachedSession(userId)) ?? "unavailable";
  }

  if (backend !== status.backend) return null;

  let user: AuthUser | null = null;
  let nextExpiresAt = expiresAt;

  if (backend === "local") {
    const vault = status.offlineFallback
      ? getRemoteOfflineAuthVault(baseUrl)
      : defaultLocalAuthVault;

    const result = await vault.restoreSession(accessToken);

    if (result.ok && result.data) {
      user = result.data.user;
      nextExpiresAt = result.data.expiresAt;
    }
  } else {
    if (!baseUrl || isMixedContentWorkerUrl(baseUrl)) return null;

    try {
      const response = await fetchWithTimeout(
        `${baseUrl}/me`,
        { method: "GET", headers: buildAuthHeaders(false, accessToken), redirect: "error" },
        STATUS_PROBE_TIMEOUT_MS,
        true,
      );

      if (response.status === 408 || response.status === 429 || response.status >= 500) {
        return "unavailable";
      }

      if (!response.ok) return null;

      const principal = await readWorkerPrincipal(response);

      if (!principal) return null;

      user = principal.user;
      nextExpiresAt =
        principal.expiresAt && principal.expiresAt > expiresAt ? principal.expiresAt : expiresAt;
    } catch {
      // A network failure is not a successful login or a revocation. Allow offline fallback or retry.
      return "unavailable";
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

  return { backend, accessToken, expiresAt: nextExpiresAt, user };
}

export async function signInAccount(
  input: LoginInput | BootstrapOwnerInput,
): Promise<AuthActionResult<AuthSession>> {
  const baseUrl = getCloudflareWorkerUrl();
  const probe = await probeAuthStatus();
  const bootstrap = "workspaceName" in input;

  if (!probe.ok || !probe.data) {
    return { ok: false, error: probe.error || "خطا در بررسی وضعیت سامانه." };
  }

  if (baseUrl !== getCloudflareWorkerUrl()) {
    return { ok: false, error: "نشانی سرور تغییر کرد؛ دوباره وارد شوید." };
  }

  if (probe.data.backend === "local") {
    if (bootstrap && probe.data.status.offlineFallback) {
      return { ok: false, error: "در حالت آفلاین امکان ایجاد حساب سرور وجود ندارد." };
    }

    const vault = probe.data.status.offlineFallback
      ? getRemoteOfflineAuthVault(baseUrl)
      : getActiveLocalAuthVault();

    return bootstrap ? vault.bootstrapOwner(input) : vault.login(input);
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

      return { ok: false, error: err.error, retryAfterSeconds: err.retryAfterSeconds };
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
    () => getActiveLocalAuthVault().listUsers(getAuthBearerToken()),
    async () => {
      const result = await requestWorkerJson({
        method: "GET",
        path: "/users",
        failure: {
          request: "دریافت فهرست کاربران ناموفق بود.",
          transport: "خطا در دریافت فهرست کاربران از سرور.",
        },
      });

      if (!result.ok) return { ok: false, error: result.error };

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
    () => getActiveLocalAuthVault().createUser(getAuthBearerToken(), input),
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

      if (!result.ok) return { ok: false, error: result.error };

      // SAFETY: POST /users returns `{ user: AuthUser }`; the envelope check below rejects anything else.
      const payload = result.data as { user?: AuthUser };

      return payload?.user
        ? { ok: true, data: payload.user }
        : { ok: false, error: "پاسخ سرور برای کاربر جدید ناقص است." };
    },
  );
}

export async function updateUserAccount(
  userId: string,
  input: UpdateUserInput,
): Promise<AuthActionResult<AuthUser>> {
  return withBackend(
    () => getActiveLocalAuthVault().updateUser(getAuthBearerToken(), userId, input),
    async () => {
      const result = await requestWorkerJson({
        method: "PATCH",
        path: `/users/${encodeURIComponent(userId)}`,
        json: input,
        failure: {
          request: "به‌روزرسانی اطلاعات کاربر ناموفق بود.",
          transport: "تغییرات کاربر ذخیره نشد. اتصال به سرور را بررسی کنید و دوباره تلاش کنید.",
        },
      });

      if (!result.ok) return { ok: false, error: result.error };

      // SAFETY: PATCH /users/:id returns `{ user: AuthUser }`; the envelope check below rejects anything else.
      const payload = result.data as { user?: AuthUser };

      if (!payload?.user) return { ok: false, error: "پاسخ سرور برای ویرایش کاربر ناقص است." };

      getRemoteOfflineAuthVault(getCloudflareWorkerUrl()).updateCachedRemoteUser(payload.user);

      return { ok: true, data: payload.user };
    },
  );
}

export async function deleteUserAccount(userId: string): Promise<AuthActionResult<void>> {
  return withBackend(
    () => getActiveLocalAuthVault().deleteUser(getAuthBearerToken(), userId),
    async () => {
      const result = await requestWorkerJson({
        method: "DELETE",
        path: `/users/${encodeURIComponent(userId)}`,
        failure: { request: "حذف کاربر ناموفق بود.", transport: "خطا در حذف کاربر از سرور." },
      });

      if (!result.ok) return { ok: false, error: result.error };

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
    () => getActiveLocalAuthVault().resetUserPassword(getAuthBearerToken(), userId, newPassword),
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

      if (!result.ok) return { ok: false, error: result.error };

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
    () =>
      getActiveLocalAuthVault().changeOwnPassword(
        getAuthBearerToken(),
        currentPassword,
        newPassword,
      ),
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

  if (!result.ok) return { ok: false, error: result.error };

  const activeUser = getActiveAuthUserSnapshot();

  if (activeUser) {
    await getRemoteOfflineAuthVault(getCloudflareWorkerUrl()).updateCachedRemotePassword(
      activeUser.id,
      newPassword,
    );
  }

  return { ok: true };
}

export async function updateOwnAccountProfile(
  input: UpdateOwnProfileInput,
): Promise<AuthActionResult<AuthUser>> {
  return withBackend(
    () => getActiveLocalAuthVault().updateOwnProfile(getAuthBearerToken(), input),
    async () => {
      const result = await requestWorkerJson({
        method: "PUT",
        path: "/me/profile",
        json: input,
        failure: {
          request: "ذخیره پروفایل در سرور ناموفق بود.",
          transport: "خطا در ذخیره پروفایل کاربری در سرور.",
        },
      });

      if (!result.ok) return { ok: false, error: result.error };

      // SAFETY: PUT /me/profile returns `{ user: AuthUser }`; the envelope check below rejects anything else.
      const payload = result.data as { user?: AuthUser };

      if (!payload?.user) return { ok: false, error: "پاسخ سرور برای پروفایل ناقص است." };

      getRemoteOfflineAuthVault(getCloudflareWorkerUrl()).updateCachedRemoteUser(payload.user);

      return { ok: true, data: payload.user };
    },
  );
}

export async function fetchOwnUserPreferences(): Promise<
  AuthActionResult<UserPreferencesSnapshot | null>
> {
  return withBackend(
    () => getActiveLocalAuthVault().getUserPreferences(getAuthBearerToken()),
    async () => {
      const result = await requestWorkerJson({
        method: "GET",
        path: "/me/preferences",
        failure: {
          request: "دریافت تنظیمات شخصی کاربر ناموفق بود.",
          transport: "خطا در دریافت چیدمان و تم شخصی کاربر.",
        },
      });

      if (!result.ok) return { ok: false, error: result.error };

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
    () => getActiveLocalAuthVault().saveUserPreferences(getAuthBearerToken(), snapshot),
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

      return result.ok ? { ok: true } : { ok: false, error: result.error };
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

  if (!result.ok) return { ok: false, error: result.error };

  if (!isJsonObject(result.data) || !Array.isArray(result.data.personalizations)) {
    return { ok: false, error: "پاسخ فهرست تنظیمات اشتراکی معتبر نیست." };
  }

  const personalizations = result.data.personalizations.flatMap((item) => {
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
    return { ok: false, error: "حجم تنظیمات برای اشتراک‌گذاری بیش از ۱۲۸ کیلوبایت است." };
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

  if (!result.ok) return { ok: false, error: result.error };

  if (!isJsonObject(result.data) || !isJsonObject(result.data.personalization)) {
    return { ok: false, error: "پاسخ انتشار تنظیمات اشتراکی معتبر نیست." };
  }

  const personalization = parseSharedPersonalizationSummary(result.data.personalization);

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

  if (!result.ok) return { ok: false, error: result.error };

  if (!isJsonObject(result.data) || !isJsonObject(result.data.personalization)) {
    return { ok: false, error: "پاسخ تنظیمات اشتراکی معتبر نیست." };
  }

  const summary = parseSharedPersonalizationSummary(result.data.personalization);
  const snapshot = result.data.personalization.snapshot;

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

  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

export async function fetchAuthAuditLogs(): Promise<AuthActionResult<AuditLogEntry[]>> {
  return withBackend(
    () => getActiveLocalAuthVault().getAuditLogs(getAuthBearerToken()),
    async () => {
      const result = await requestWorkerJson({
        method: "GET",
        path: "/audit?limit=150",
        failure: {
          request: "دریافت گزارش فعالیت‌ها ناموفق بود.",
          transport: "خطا در دریافت گزارش فعالیت‌ها از سرور.",
        },
      });

      if (!result.ok) return { ok: false, error: result.error };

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
