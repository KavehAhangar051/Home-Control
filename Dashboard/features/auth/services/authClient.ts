import {
  getCloudflareWorkerUrl,
  isCloudflareEnabled,
  isMixedContentWorkerUrl,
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

function buildAuthHeaders(
  includeJsonContentType = false,
  token = getActiveAuthBackend() === "cloudflare" ? getAuthBearerToken() : null,
): { Accept: string; "Content-Type"?: string; Authorization?: string } {
  const headers: { Accept: string; "Content-Type"?: string; Authorization?: string } = {
    Accept: "application/json",
  };

  if (includeJsonContentType) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  return headers;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = AUTH_REQUEST_TIMEOUT_MS,
  detachedBearer = false,
): Promise<Response> {
  const activeWorkerUrl = getCloudflareWorkerUrl();
  const headers = init.headers;
  const authorization =
    headers && !(headers instanceof Headers) && !Array.isArray(headers)
      ? (headers as Record<string, string>).Authorization
      : undefined;
  const requestToken = authorization?.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : null;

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
    // SAFETY: error payload from Worker is checked before accessing error strings
    const json = (await res.json()) as JsonValue;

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

    // SAFETY: response status 200 JSON checked explicitly via isAuthStatusResponse guard
    const json = (await res.json()) as JsonValue;

    if (!isAuthStatusResponse(json)) {
      offlineFallbackWorkerUrls.delete(baseUrl);
      resolvedBackendCache.set(baseUrl, "local");

      return {
        ok: true,
        data: { backend: "local", status: getActiveLocalAuthVault().getStatus() },
      };
    }

    offlineFallbackWorkerUrls.delete(baseUrl);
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
  const token = getAuthBearerToken();

  if (getActiveBackendKind() === "local") {
    return getActiveLocalAuthVault().listUsers(token);
  }

  const baseUrl = getCloudflareWorkerUrl();

  try {
    const res = await fetchWithTimeout(`${baseUrl}/users`, {
      method: "GET",
      headers: buildAuthHeaders(false),
    });

    if (!res.ok) {
      const err = await readWorkerError(res, "دریافت فهرست کاربران ناموفق بود.");

      return { ok: false, error: err.error };
    }

    // SAFETY: /users returns `{ users: AuthUser[] }`
    const payload = (await res.json()) as WorkerUsersListResponse;
    const users = Array.isArray(payload.users) ? payload.users : [];
    getRemoteOfflineAuthVault(baseUrl).syncCachedRemoteUsers(users);

    return { ok: true, data: users };
  } catch {
    return { ok: false, error: "خطا در دریافت فهرست کاربران از سرور." };
  }
}

export async function createUserAccount(
  input: CreateUserInput,
): Promise<AuthActionResult<AuthUser>> {
  const token = getAuthBearerToken();

  if (getActiveBackendKind() === "local") {
    return getActiveLocalAuthVault().createUser(token, input);
  }

  const baseUrl = getCloudflareWorkerUrl();

  try {
    const res = await fetchWithTimeout(`${baseUrl}/users`, {
      method: "POST",
      headers: buildAuthHeaders(true),
      body: JSON.stringify(input),
    });

    if (!res.ok) {
      const err = await readWorkerError(res, "ایجاد کاربر جدید ناموفق بود.");

      return { ok: false, error: err.error };
    }

    // SAFETY: POST /users returns `{ user: AuthUser }`
    const payload = (await res.json()) as { user?: AuthUser };

    if (!payload.user) {
      return { ok: false, error: "پاسخ سرور برای کاربر جدید ناقص است." };
    }

    return { ok: true, data: payload.user };
  } catch {
    return { ok: false, error: "خطا در ایجاد کاربر جدید در سرور." };
  }
}

export async function updateUserAccount(
  userId: string,
  input: UpdateUserInput,
): Promise<AuthActionResult<AuthUser>> {
  const token = getAuthBearerToken();

  if (getActiveBackendKind() === "local") {
    return getActiveLocalAuthVault().updateUser(token, userId, input);
  }

  const baseUrl = getCloudflareWorkerUrl();

  try {
    const res = await fetchWithTimeout(`${baseUrl}/users/${encodeURIComponent(userId)}`, {
      method: "PATCH",
      headers: buildAuthHeaders(true),
      body: JSON.stringify(input),
    });

    if (!res.ok) {
      const err = await readWorkerError(res, "به‌روزرسانی اطلاعات کاربر ناموفق بود.");

      return { ok: false, error: err.error };
    }

    // SAFETY: PATCH /users/:id returns `{ user: AuthUser }`
    const payload = (await res.json()) as { user?: AuthUser };

    if (!payload.user) {
      return { ok: false, error: "پاسخ سرور برای ویرایش کاربر ناقص است." };
    }

    getRemoteOfflineAuthVault(baseUrl).updateCachedRemoteUser(payload.user);

    return { ok: true, data: payload.user };
  } catch {
    return { ok: false, error: "خطا در ذخیره تغییرات کاربر در سرور." };
  }
}

export async function deleteUserAccount(userId: string): Promise<AuthActionResult<void>> {
  const token = getAuthBearerToken();

  if (getActiveBackendKind() === "local") {
    return getActiveLocalAuthVault().deleteUser(token, userId);
  }

  const baseUrl = getCloudflareWorkerUrl();

  try {
    const res = await fetchWithTimeout(`${baseUrl}/users/${encodeURIComponent(userId)}`, {
      method: "DELETE",
      headers: buildAuthHeaders(false),
    });

    if (!res.ok) {
      const err = await readWorkerError(res, "حذف کاربر ناموفق بود.");

      return { ok: false, error: err.error };
    }

    getRemoteOfflineAuthVault(baseUrl).removeCachedRemoteUser(userId);

    return { ok: true };
  } catch {
    return { ok: false, error: "خطا در حذف کاربر از سرور." };
  }
}

export async function resetUserAccountPassword(
  userId: string,
  newPassword: string,
): Promise<AuthActionResult<void>> {
  const token = getAuthBearerToken();

  if (getActiveBackendKind() === "local") {
    return getActiveLocalAuthVault().resetUserPassword(token, userId, newPassword);
  }

  const baseUrl = getCloudflareWorkerUrl();

  try {
    const res = await fetchWithTimeout(
      `${baseUrl}/users/${encodeURIComponent(userId)}/reset-password`,
      {
        method: "POST",
        headers: buildAuthHeaders(true),
        body: JSON.stringify({ newPassword }),
      },
    );

    if (!res.ok) {
      const err = await readWorkerError(res, "بازنشانی رمز عبور ناموفق بود.");

      return { ok: false, error: err.error };
    }

    // Do not keep an administrator-entered replacement password as another user’s offline credential.
    getRemoteOfflineAuthVault(baseUrl).removeCachedRemoteUser(userId);

    return { ok: true };
  } catch {
    return { ok: false, error: "خطا در بازنشانی رمز عبور در سرور." };
  }
}

export async function changeOwnAccountPassword(
  currentPassword: string,
  newPassword: string,
): Promise<AuthActionResult<void>> {
  const token = getAuthBearerToken();

  if (getActiveBackendKind() === "local") {
    return getActiveLocalAuthVault().changeOwnPassword(token, currentPassword, newPassword);
  }

  const baseUrl = getCloudflareWorkerUrl();

  try {
    const res = await fetchWithTimeout(`${baseUrl}/auth/password`, {
      method: "POST",
      headers: buildAuthHeaders(true),
      body: JSON.stringify({ currentPassword, newPassword }),
    });

    if (!res.ok) {
      const err = await readWorkerError(res, "تغییر رمز عبور ناموفق بود.");

      return { ok: false, error: err.error };
    }

    const activeUser = getActiveAuthUserSnapshot();
    if (activeUser) {
      await getRemoteOfflineAuthVault(baseUrl).updateCachedRemotePassword(
        activeUser.id,
        newPassword,
      );
    }

    return { ok: true };
  } catch {
    return { ok: false, error: "خطا در تغییر رمز عبور در سرور." };
  }
}

export async function updateOwnAccountProfile(
  input: UpdateOwnProfileInput,
): Promise<AuthActionResult<AuthUser>> {
  const token = getAuthBearerToken();

  if (getActiveBackendKind() === "local") {
    return getActiveLocalAuthVault().updateOwnProfile(token, input);
  }

  const baseUrl = getCloudflareWorkerUrl();

  try {
    const res = await fetchWithTimeout(`${baseUrl}/me/profile`, {
      method: "PUT",
      headers: buildAuthHeaders(true),
      body: JSON.stringify(input),
    });

    if (!res.ok) {
      const err = await readWorkerError(res, "ذخیره پروفایل در سرور ناموفق بود.");

      return { ok: false, error: err.error };
    }

    // SAFETY: PUT /me/profile returns `{ user: AuthUser }`
    const payload = (await res.json()) as { user?: AuthUser };

    if (!payload.user) {
      return { ok: false, error: "پاسخ سرور برای پروفایل ناقص است." };
    }

    getRemoteOfflineAuthVault(baseUrl).updateCachedRemoteUser(payload.user);

    return { ok: true, data: payload.user };
  } catch {
    return { ok: false, error: "خطا در ذخیره پروفایل کاربری در سرور." };
  }
}

export async function fetchOwnUserPreferences(): Promise<
  AuthActionResult<UserPreferencesSnapshot | null>
> {
  const token = getAuthBearerToken();

  if (getActiveBackendKind() === "local") {
    return getActiveLocalAuthVault().getUserPreferences(token);
  }

  const baseUrl = getCloudflareWorkerUrl();

  try {
    const res = await fetchWithTimeout(`${baseUrl}/me/preferences`, {
      method: "GET",
      headers: buildAuthHeaders(false),
    });

    if (!res.ok) {
      const err = await readWorkerError(res, "دریافت تنظیمات شخصی کاربر ناموفق بود.");

      return { ok: false, error: err.error };
    }

    // SAFETY: GET /me/preferences returns `{ preferences: UserPreferencesSnapshot | null }`
    const payload = (await res.json()) as WorkerPreferencesResponse;

    return { ok: true, data: payload.preferences ?? null };
  } catch {
    return { ok: false, error: "خطا در دریافت چیدمان و تم شخصی کاربر." };
  }
}

export async function saveOwnUserPreferences(
  snapshot: UserPreferencesSnapshot,
): Promise<AuthActionResult<void>> {
  const token = getAuthBearerToken();

  if (getActiveBackendKind() === "local") {
    return getActiveLocalAuthVault().saveUserPreferences(token, snapshot);
  }

  const baseUrl = getCloudflareWorkerUrl();

  try {
    const res = await fetchWithTimeout(`${baseUrl}/me/preferences`, {
      method: "PUT",
      headers: buildAuthHeaders(true),
      body: JSON.stringify(snapshot),
    });

    if (!res.ok) {
      const err = await readWorkerError(res, "ذخیره تنظیمات شخصی کاربر ناموفق بود.");

      return { ok: false, error: err.error };
    }

    return { ok: true };
  } catch {
    return { ok: false, error: "خطا در ذخیره تنظیمات شخصی در سرور." };
  }
}

/** List published appearance/layout presets visible to authenticated workspace members. */
export async function listSharedPersonalizations(): Promise<
  AuthActionResult<SharedPersonalizationSummary[]>
> {
  if (getActiveBackendKind() === "local") return sharedPersonalizationsRequireCloudflare();

  try {
    const res = await fetchWithTimeout(
      getCloudflareWorkerUrl() + SHARED_PERSONALIZATIONS_ENDPOINT,
      { method: "GET", headers: buildAuthHeaders(false) },
    );

    if (!res.ok) {
      const err = await readWorkerError(res, "دریافت فهرست تنظیمات اشتراکی ناموفق بود.");
      return { ok: false, error: err.error };
    }

    const payload = (await res.json()) as JsonValue;
    if (!isJsonObject(payload) || !Array.isArray(payload.personalizations)) {
      return { ok: false, error: "پاسخ فهرست تنظیمات اشتراکی معتبر نیست." };
    }

    const personalizations = (payload.personalizations as JsonValue[])
      .map(parseSharedPersonalizationSummary)
      .filter((item): item is SharedPersonalizationSummary => item !== null);

    return { ok: true, data: personalizations };
  } catch {
    return { ok: false, error: "خطا در دریافت فهرست تنظیمات اشتراکی از سرور." };
  }
}

/** Publish a portable subset of the current user's local preferences. */
export async function createSharedPersonalization(
  title: string,
  snapshot: SharedPersonalizationSnapshot,
): Promise<AuthActionResult<SharedPersonalizationSummary>> {
  if (getActiveBackendKind() === "local") return sharedPersonalizationsRequireCloudflare();

  let serialized: string;
  try {
    serialized = JSON.stringify({ title, snapshot });
  } catch {
    return { ok: false, error: "ساختار تنظیمات برای انتشار قابل تبدیل به JSON نیست." };
  }

  if (new TextEncoder().encode(serialized).byteLength > SHARED_PERSONALIZATION_MAX_BYTES) {
    return { ok: false, error: "حجم تنظیمات برای اشتراک‌گذاری بیش از ۱۲۸ کیلوبایت است." };
  }

  try {
    const res = await fetchWithTimeout(
      getCloudflareWorkerUrl() + SHARED_PERSONALIZATIONS_ENDPOINT,
      {
        method: "POST",
        headers: buildAuthHeaders(true),
        body: serialized,
      },
    );

    if (!res.ok) {
      const err = await readWorkerError(res, "انتشار تنظیمات اشتراکی ناموفق بود.");
      return { ok: false, error: err.error };
    }

    const payload = (await res.json()) as JsonValue;
    if (!isJsonObject(payload) || !isJsonObject(payload.personalization)) {
      return { ok: false, error: "پاسخ انتشار تنظیمات اشتراکی معتبر نیست." };
    }

    const personalization = parseSharedPersonalizationSummary(payload.personalization);
    if (!personalization) {
      return { ok: false, error: "اطلاعات تنظیمات منتشرشده ناقص است." };
    }

    return { ok: true, data: personalization };
  } catch {
    return { ok: false, error: "خطا در انتشار تنظیمات اشتراکی روی سرور." };
  }
}

/** Retrieve one shared snapshot; it is applied only after explicit user action. */
export async function fetchSharedPersonalization(
  id: string,
): Promise<AuthActionResult<SharedPersonalizationRecord>> {
  if (getActiveBackendKind() === "local") return sharedPersonalizationsRequireCloudflare();

  try {
    const res = await fetchWithTimeout(
      getCloudflareWorkerUrl() + SHARED_PERSONALIZATIONS_ENDPOINT + "/" + encodeURIComponent(id),
      { method: "GET", headers: buildAuthHeaders(false) },
    );

    if (!res.ok) {
      const err = await readWorkerError(res, "دریافت تنظیمات انتخاب‌شده ناموفق بود.");
      return { ok: false, error: err.error };
    }

    const payload = (await res.json()) as JsonValue;
    if (!isJsonObject(payload) || !isJsonObject(payload.personalization)) {
      return { ok: false, error: "پاسخ تنظیمات اشتراکی معتبر نیست." };
    }

    const summary = parseSharedPersonalizationSummary(payload.personalization);
    const snapshot = payload.personalization.snapshot;
    if (!summary || !isJsonObject(snapshot) || snapshot.version !== 1) {
      return { ok: false, error: "محتوای تنظیمات اشتراکی معتبر نیست." };
    }

    return {
      ok: true,
      data: {
        ...summary,
        snapshot: snapshot as unknown as SharedPersonalizationSnapshot,
      },
    };
  } catch {
    return { ok: false, error: "خطا در دریافت تنظیمات اشتراکی از سرور." };
  }
}

/** The Worker independently verifies ownership before deleting a published preset. */
export async function deleteSharedPersonalization(id: string): Promise<AuthActionResult<void>> {
  if (getActiveBackendKind() === "local") return sharedPersonalizationsRequireCloudflare();

  try {
    const res = await fetchWithTimeout(
      getCloudflareWorkerUrl() + SHARED_PERSONALIZATIONS_ENDPOINT + "/" + encodeURIComponent(id),
      { method: "DELETE", headers: buildAuthHeaders(false) },
    );

    if (!res.ok) {
      const err = await readWorkerError(res, "حذف تنظیمات اشتراکی ناموفق بود.");
      return { ok: false, error: err.error };
    }

    return { ok: true };
  } catch {
    return { ok: false, error: "خطا در حذف تنظیمات اشتراکی از سرور." };
  }
}

export async function fetchAuthAuditLogs(): Promise<AuthActionResult<AuditLogEntry[]>> {
  const token = getAuthBearerToken();

  if (getActiveBackendKind() === "local") {
    return getActiveLocalAuthVault().getAuditLogs(token);
  }

  const baseUrl = getCloudflareWorkerUrl();

  try {
    const res = await fetchWithTimeout(`${baseUrl}/audit?limit=150`, {
      method: "GET",
      headers: buildAuthHeaders(false),
    });

    if (!res.ok) {
      const err = await readWorkerError(res, "دریافت گزارش فعالیت‌ها ناموفق بود.");

      return { ok: false, error: err.error };
    }

    // SAFETY: GET /audit returns `{ entries: AuditLogEntry[] }`
    const payload = (await res.json()) as WorkerAuditResponse;

    return { ok: true, data: Array.isArray(payload.entries) ? payload.entries : [] };
  } catch {
    return { ok: false, error: "خطا در دریافت گزارش فعالیت‌ها از سرور." };
  }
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
