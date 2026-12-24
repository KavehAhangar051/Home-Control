"use client";

import {
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  Server,
  ShieldCheck,
  UserPlus,
  WifiOff,
} from "@/components/ui/dashboard-direct-icons";
import { type FormEvent, useEffect, useId, useState, useSyncExternalStore } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  getCloudflareWorkerUrl,
  isMixedContentWorkerUrl,
  isValidCloudflareWorkerUrl,
  setCloudflareWorkerUrl,
  subscribeCloudflareWorkerUrl,
  useMediaQuery,
} from "@/features/iot";
import { Globe, Monitor } from "@/components/ui/dashboard-direct-icons";
import { Smartphone } from "@/components/ui/hugeicons-groups/media";
import { isCapacitorNativePlatform } from "@/lib/capacitor/runtime";
import {
  getPlatformBehaviorGuide,
  resolveConnectivitySnapshot,
} from "@/lib/connectivity/networkPolicy";
import { useOnlineStatus } from "@/lib/hooks/use-pwa";
import { normalizeUsername, validatePasswordStrength, validateUsername } from "../core/permissions";
import { useAuthStore } from "../hooks/useAuthStore";
import type { AuthOfflineReason } from "../types";

const PANEL_SLIDE = { direction: "up", offset: 8 } as const;
const getServerWorkerUrlSnapshot = () => "";

function getOfflineReasonNotice(reason?: AuthOfflineReason): string | null {
  switch (reason) {
    case "captive_portal":
      return "این شبکه Wi-Fi احتمالاً نیاز به ورود مرورگر (Captive Portal) دارد؛ حالت محلی فعال شد تا بدون معطلی ادامه دهی.";
    case "timeout":
      return "سرور در زمان کوتاه پاسخ نداد؛ برای جلوگیری از انتظار، حالت محلی فعال شد.";
    case "offline":
      return "اتصال اینترنت برقرار نیست؛ حالت محلی فعال شد تا بدون نیاز به اینترنت کار کنی.";
    case "server_unavailable":
      return "دسترسی به سرور ممکن نشد؛ حالت محلی فعال شد تا کنترل محلی ادامه یابد.";
    default:
      return null;
  }
}

export function AuthGate() {
  const status = useAuthStore((s) => s.status);
  const isCheckingStatus = useAuthStore((s) => s.isCheckingStatus);
  const isSubmitting = useAuthStore((s) => s.isSubmitting);
  const authError = useAuthStore((s) => s.authError);
  const initializeAuthStatus = useAuthStore((s) => s.initializeAuthStatus);
  const refreshAfterWorkerChange = useAuthStore((s) => s.refreshAfterWorkerChange);
  const signIn = useAuthStore((s) => s.signIn);
  const quickStartLocal = useAuthStore((s) => s.quickStartLocal);
  const continueLocalNow = useAuthStore((s) => s.continueLocalNow);
  const enterDeviceGuestMode = useAuthStore((s) => s.enterDeviceGuestMode);
  const switchToCloudflareAuth = useAuthStore((s) => s.switchToCloudflareAuth);
  const clearAuthError = useAuthStore((s) => s.clearAuthError);

  const formId = useId();

  const savedWorkerUrl = useSyncExternalStore(
    subscribeCloudflareWorkerUrl,
    getCloudflareWorkerUrl,
    getServerWorkerUrlSnapshot,
  );

  const [showWorkerPanel, setShowWorkerPanel] = useState(false);
  const [showPlatformGuide, setShowPlatformGuide] = useState(false);
  const [workerUrlInput, setWorkerUrlInput] = useState(() => getCloudflareWorkerUrl());
  const [workerError, setWorkerError] = useState("");
  const [isTestingWorker, setIsTestingWorker] = useState(false);
  const isOnline = useOnlineStatus();
  const isMobileViewport = useMediaQuery("(max-width: 767px)");
  const isMobile = isCapacitorNativePlatform() || isMobileViewport;

  const [workspaceName, setWorkspaceName] = useState("خانه هوشمند");
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [setupKey, setSetupKey] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [localError, setLocalError] = useState("");
  const [retryCountdown, setRetryCountdown] = useState(0);

  useEffect(() => {
    // Hydration may load the saved Worker after the gate first rendered. Preserve manual edits.
    setWorkerUrlInput((current) => (current.trim() ? current : savedWorkerUrl));
  }, [savedWorkerUrl]);

  useEffect(() => {
    if (status?.workspaceName && !workspaceName.trim()) {
      setWorkspaceName(status.workspaceName);
    }
  }, [status?.workspaceName, workspaceName]);

  useEffect(() => {
    if (retryCountdown <= 0) return;

    const timer = window.setInterval(() => {
      setRetryCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [retryCountdown]);

  const activeError = localError || authError;

  const handleDeviceGuestStart = async () => {
    setLocalError("");
    clearAuthError();
    const result = await enterDeviceGuestMode();

    if (!result.ok) {
      setLocalError(result.error || "ورود مهمان محلی انجام نشد.");
    }
  };

  const handleWorkerSave = async () => {
    const trimmed = workerUrlInput.trim();
    setWorkerError("");

    if (!trimmed) {
      setIsTestingWorker(true);
      setCloudflareWorkerUrl("");
      await refreshAfterWorkerChange("");
      setIsTestingWorker(false);
      setShowWorkerPanel(false);

      return;
    }

    if (!isValidCloudflareWorkerUrl(trimmed)) {
      setWorkerError("نشانی Worker معتبر نیست؛ مثال: https://home-control.example.workers.dev");

      return;
    }

    if (isMixedContentWorkerUrl(trimmed)) {
      setWorkerError("روی صفحه HTTPS، نشانی سرور باید با https:// آغاز شود.");

      return;
    }

    setIsTestingWorker(true);
    const savedUrl = setCloudflareWorkerUrl(trimmed);
    setWorkerUrlInput(savedUrl);
    await refreshAfterWorkerChange(savedUrl);
    setIsTestingWorker(false);
  };

  const handleLoginSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLocalError("");
    clearAuthError();

    if (retryCountdown > 0) return;

    const normalizedUser = normalizeUsername(username);

    if (!normalizedUser || !password) {
      setLocalError("نام کاربری و رمز عبور را وارد کن.");

      return;
    }

    const result = await signIn({
      username: normalizedUser,
      password,
    });

    if (!result.ok && result.retryAfterSeconds && result.retryAfterSeconds > 0) {
      setRetryCountdown(result.retryAfterSeconds);
    }
  };

  const handleBootstrapSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLocalError("");
    clearAuthError();

    const cleanDisplayName = displayName.trim();
    const cleanWorkspace = workspaceName.trim() || "خانه هوشمند";
    const normalizedUser = normalizeUsername(username);

    if (!cleanDisplayName) {
      setLocalError("نام رئیس سامانه (مثلاً نام مدیر یا سرپرست) را وارد کن.");

      return;
    }

    const usernameErr = validateUsername(normalizedUser);

    if (usernameErr) {
      setLocalError(usernameErr);

      return;
    }

    const passwordErr = validatePasswordStrength(password);

    if (passwordErr) {
      setLocalError(passwordErr);

      return;
    }

    if (password !== confirmPassword) {
      setLocalError("تکرار رمز عبور با رمز عبور اصلی مطابقت ندارد.");

      return;
    }

    if (status?.requiresSetupKey && !setupKey.trim()) {
      setLocalError("سرور برای ثبت نخستین رئیس سامانه، کلید راه‌اندازی (Setup Key) می‌طلبد.");

      return;
    }

    await signIn({
      workspaceName: cleanWorkspace,
      displayName: cleanDisplayName,
      username: normalizedUser,
      password,
      setupKey: setupKey.trim() || undefined,
    });
  };

  const isBootstrapMode = Boolean(status && !status.initialized);
  const offlineReasonNotice = getOfflineReasonNotice(status?.offlineReason);
  const connectivity = resolveConnectivitySnapshot({
    isOnline,
    hasWorkerUrl: Boolean(savedWorkerUrl.trim()),
    isMobile,
    isLocalOnly: Boolean(status?.localOnly),
    isOfflineFallback: Boolean(status?.offlineFallback),
    workerReachable: status?.backend === "cloudflare" ? true : null,
  });
  const platformGuideRows = getPlatformBehaviorGuide();

  return (
    <main
      dir="rtl"
      className="relative flex min-h-dvh w-full flex-col items-center justify-center bg-bg-main px-2 py-fluid-xl text-start text-text-primary min-[375px]:px-fluid-md"
    >
      <div className="w-full min-w-0 max-w-md space-y-fluid-md">
        <div className="bezel-shell rounded-[22px]">
          <section className="bezel-core space-y-fluid-md rounded-[20px] p-fluid-md">
            <header className="flex items-start gap-fluid-sm border-b border-border-color pb-fluid-sm">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-accent3/35 bg-accent3-transparent text-accent3">
                {isBootstrapMode ? (
                  <UserPlus className="size-5" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="size-5" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="heading-hero wrap-anywhere">
                  {isBootstrapMode
                    ? status?.localOnly
                      ? "راه‌اندازی محلی حساب رئیس سامانه"
                      : "راه‌اندازی نخستین حساب رئیس سامانه"
                    : status?.workspaceName || "سامانه کنترل هوشمند IoT"}
                </h1>
                <p className="mt-fluid-unit text-xs leading-6 text-text-primary/85 sm:text-[13px]">
                  {isBootstrapMode
                    ? status?.localOnly
                      ? "همین‌جا حساب محلی را بساز یا با یک کلیک وارد داشبورد شو تا سگمنت‌هایت را ببینی."
                      : "این حساب تنها یک‌بار ساخته می‌شود و اختیار کامل مدیریت کاربران، محدودیت دسترسی‌ها و سخت‌افزار را دارد."
                    : "برای دسترسی به داشبورد شخصی و کنترل تجهیزات مجاز وارد حساب خود شو."}
                </p>
              </div>
            </header>

            <div
              role="status"
              className={`rounded-xl border px-3 py-2.5 text-xs leading-6 ${
                connectivity.isWarningTone
                  ? "border-warning/35 bg-warning-soft text-warning"
                  : "border-accent3/30 bg-accent3-transparent text-text-primary/90"
              }`}
            >
              <div className="flex items-start gap-2.5">
                {connectivity.isWarningTone ? (
                  <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Globe className="mt-0.5 size-4 shrink-0 text-accent3" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-text-primary">
                    {connectivity.badgeLabel} · {connectivity.platformLabel}
                  </p>
                  <p className="mt-0.5 text-micro leading-5 opacity-90">
                    {offlineReasonNotice ? `${offlineReasonNotice} ` : ""}
                    {connectivity.description}
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-expanded={showPlatformGuide}
                onClick={() => setShowPlatformGuide((prev) => !prev)}
                className="mt-2 inline-flex min-h-8 items-center gap-1 rounded-lg border border-border-color/80 bg-bg-main/70 px-2.5 py-1 text-micro font-medium text-text-primary hover:bg-card-hover-bg"
              >
                <span>تفاوت موبایل/کامپیوتر و آفلاین/آنلاین</span>
                <ChevronDown
                  className={`size-3.5 transition-transform ${showPlatformGuide ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>

              {showPlatformGuide && (
                <div className="mt-2.5 grid grid-cols-1 gap-2 border-t border-border-color/60 pt-2.5">
                  {platformGuideRows.map((row) => {
                    const Icon = row.platform === "mobile" ? Smartphone : Monitor;
                    const isCurrent = row.platform === connectivity.platform;
                    return (
                      <div
                        key={row.platform}
                        className={`rounded-lg border p-2 text-micro leading-5 ${
                          isCurrent
                            ? "border-accent3/40 bg-bg-main/90 text-text-primary"
                            : "border-border-color/70 bg-bg-main/50 text-text-secondary"
                        }`}
                      >
                        <div className="mb-0.5 flex items-center gap-1.5 font-semibold text-text-primary">
                          <Icon className="size-3.5 text-accent3" aria-hidden="true" />
                          <span>{row.title}</span>
                          {isCurrent && (
                            <span className="ms-auto text-nano font-normal text-accent3">
                              همین دستگاه
                            </span>
                          )}
                        </div>
                        <p>
                          <strong>آفلاین:</strong> {row.offlineBehavior}
                        </p>
                        <p>
                          <strong>پس از اتصال اینترنت:</strong> {row.reconnectBehavior}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {isCheckingStatus ? (
              <div
                role="status"
                className="space-y-fluid-sm"
                aria-busy="true"
                aria-label="در حال بررسی وضعیت سامانه"
              >
                <div className="h-11 w-full animate-pulse rounded-xl bg-foreground/14" />
                <div className="h-11 w-full animate-pulse rounded-xl bg-foreground/14" />
                <div className="h-11 w-full animate-pulse rounded-xl bg-foreground/10" />
                <p className="text-center text-xs text-text-secondary">
                  در حال بررسی وضعیت حساب و محیط محلی…
                </p>
              </div>
            ) : (
              <Effect fade slide={PANEL_SLIDE}>
                {isBootstrapMode ? (
                  <div className="space-y-fluid-sm">
                    {status?.localOnly && (
                      <div className="space-y-2 rounded-xl border border-accent3/35 bg-accent3-transparent p-3">
                        <Button
                          type="button"
                          variant="accent"
                          disabled={isSubmitting}
                          onClick={() => void quickStartLocal(workspaceName)}
                          className="min-h-11 w-full justify-center rounded-xl text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                        >
                          <ShieldCheck className="size-4" aria-hidden="true" />
                          {isSubmitting
                            ? "در حال آماده‌سازی حساب محلی…"
                            : "شروع سریع محلی (بدون نیاز به اینترنت)"}
                        </Button>
                        <p className="text-xs leading-5 text-text-primary/85">
                          این روش یک شناسه محلی بدون رمزِ قابل‌ورود مجدد می‌سازد و نشست را روی همین
                          دستگاه نگه می‌دارد. برای ورود قابل‌تکرار پس از خروج، حساب محلیِ نام‌کاربری و
                          رمزدار را از فرم پایین بساز.
                        </p>
                      </div>
                    )}

                    {status?.localOnly && (
                      <div className="flex items-center gap-2 text-xs text-text-secondary">
                        <span className="h-px flex-1 bg-border-color" aria-hidden="true" />
                        <span>یا ساخت حساب محلی با نام کاربری و رمز عبور</span>
                        <span className="h-px flex-1 bg-border-color" aria-hidden="true" />
                      </div>
                    )}

                    <form onSubmit={handleBootstrapSubmit} noValidate className="space-y-fluid-sm">
                      <div className="space-y-fluid-xs">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <Label
                            htmlFor={`${formId}-workspace`}
                            className="text-sm font-semibold text-text-primary"
                          >
                            نام خانه یا سازمان
                          </Label>
                          <span
                            id={`${formId}-workspace-default`}
                            className="text-xs font-medium text-text-primary/80"
                          >
                            پیش‌فرض، قابل ویرایش
                          </span>
                        </div>
                        <Input
                          id={`${formId}-workspace`}
                          value={workspaceName}
                          onChange={(e) => {
                            setWorkspaceName(e.target.value);
                            setLocalError("");
                          }}
                          aria-describedby={`${formId}-workspace-default`}
                          placeholder="مثلاً منزل آرا یا دفتر مرکزی"
                          maxLength={60}
                          className="h-11 text-base sm:text-sm"
                        />
                      </div>

                      <div className="space-y-fluid-xs">
                        <Label
                          htmlFor={`${formId}-owner-display`}
                          className="text-sm font-semibold text-text-primary"
                        >
                          نام نمایشی رئیس سامانه
                        </Label>
                        <Input
                          id={`${formId}-owner-display`}
                          value={displayName}
                          onChange={(e) => {
                            setDisplayName(e.target.value);
                            setLocalError("");
                          }}
                          placeholder="مثلاً کاوه آهنگر"
                          maxLength={80}
                          autoComplete="name"
                          className="h-11 text-base sm:text-sm"
                        />
                      </div>

                      <div className="space-y-fluid-xs">
                        <Label
                          htmlFor={`${formId}-owner-user`}
                          className="text-sm font-semibold text-text-primary"
                        >
                          نام کاربری (انگلیسی)
                        </Label>
                        <Input
                          id={`${formId}-owner-user`}
                          dir="ltr"
                          value={username}
                          onChange={(e) => {
                            setUsername(e.target.value);
                            setLocalError("");
                          }}
                          placeholder="admin"
                          maxLength={32}
                          autoComplete="username"
                          className="h-11 text-base sm:text-sm"
                        />
                      </div>

                      <div className="grid grid-cols-1 items-start gap-fluid-sm sm:grid-cols-2">
                        <div className="space-y-fluid-xs">
                          <Label
                            htmlFor={`${formId}-owner-pass`}
                            className="text-sm font-semibold text-text-primary"
                          >
                            رمز عبور
                          </Label>
                          <div className="relative" dir="ltr">
                            <Input
                              id={`${formId}-owner-pass`}
                              dir="ltr"
                              type={showPassword ? "text" : "password"}
                              value={password}
                              onChange={(e) => {
                                setPassword(e.target.value);
                                setLocalError("");
                              }}
                              aria-describedby={`${formId}-owner-pass-hint`}
                              maxLength={128}
                              autoComplete="new-password"
                              autoCapitalize="none"
                              spellCheck={false}
                              className="h-11 pe-12 text-base sm:text-sm"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((prev) => !prev)}
                              aria-label={showPassword ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}
                              aria-pressed={showPassword}
                              className="absolute inset-y-0 end-0 inline-flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-e-xl text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                            >
                              {showPassword ? (
                                <EyeOff className="size-4" aria-hidden="true" />
                              ) : (
                                <Eye className="size-4" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                          <p
                            id={`${formId}-owner-pass-hint`}
                            className="text-xs leading-5 text-text-primary/85"
                          >
                            حداقل 8 کاراکتر شامل عدد و حرف
                          </p>
                        </div>

                        <div className="space-y-fluid-xs">
                          <Label
                            htmlFor={`${formId}-owner-confirm`}
                            className="text-sm font-semibold text-text-primary"
                          >
                            تکرار رمز عبور
                          </Label>
                          <div className="relative" dir="ltr">
                            <Input
                              id={`${formId}-owner-confirm`}
                              dir="ltr"
                              type={showConfirmPassword ? "text" : "password"}
                              value={confirmPassword}
                              onChange={(e) => {
                                setConfirmPassword(e.target.value);
                                setLocalError("");
                              }}
                              placeholder="تکرار رمز"
                              maxLength={128}
                              autoComplete="new-password"
                              autoCapitalize="none"
                              spellCheck={false}
                              className="h-11 pe-12 text-base sm:text-sm"
                            />
                            <button
                              type="button"
                              onClick={() => setShowConfirmPassword((prev) => !prev)}
                              aria-label={
                                showConfirmPassword
                                  ? "پنهان کردن تکرار رمز عبور"
                                  : "نمایش تکرار رمز عبور"
                              }
                              aria-pressed={showConfirmPassword}
                              className="absolute inset-y-0 end-0 inline-flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-e-xl text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                            >
                              {showConfirmPassword ? (
                                <EyeOff className="size-4" aria-hidden="true" />
                              ) : (
                                <Eye className="size-4" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      {status?.requiresSetupKey && (
                        <div className="space-y-fluid-xs">
                          <Label
                            htmlFor={`${formId}-setup-key`}
                            className="text-sm font-semibold text-text-primary"
                          >
                            کلید راه‌اندازی سرور (ADMIN_SETUP_KEY)
                          </Label>
                          <Input
                            id={`${formId}-setup-key`}
                            dir="ltr"
                            type="password"
                            value={setupKey}
                            onChange={(e) => {
                              setSetupKey(e.target.value);
                              setLocalError("");
                            }}
                            placeholder="کلید ثبت‌شده روی Worker"
                            className="h-11 text-base sm:text-sm"
                          />
                        </div>
                      )}

                      {activeError && (
                        <p
                          role="alert"
                          className="rounded-xl border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs leading-5 text-destructive"
                        >
                          {activeError}
                        </p>
                      )}

                      <Button
                        type="submit"
                        disabled={isSubmitting}
                        className="min-h-11 w-full justify-center rounded-xl text-sm font-semibold"
                      >
                        <KeyRound className="size-4" aria-hidden="true" />
                        {isSubmitting ? "در حال ثبت حساب رئیس…" : "ثبت رئیس سامانه و ورود"}
                      </Button>
                    </form>
                  </div>
                ) : (
                  <form onSubmit={handleLoginSubmit} noValidate className="space-y-fluid-sm">
                    <div className="space-y-fluid-xs">
                      <Label
                        htmlFor={`${formId}-login-user`}
                        className="text-sm font-semibold text-text-primary"
                      >
                        نام کاربری
                      </Label>
                      <Input
                        id={`${formId}-login-user`}
                        dir="ltr"
                        value={username}
                        onChange={(e) => {
                          setUsername(e.target.value);
                          setLocalError("");
                          clearAuthError();
                        }}
                        placeholder="username"
                        maxLength={32}
                        autoComplete="username"
                        className="h-11 text-base sm:text-sm"
                      />
                    </div>

                    <div className="space-y-fluid-xs">
                      <Label
                        htmlFor={`${formId}-login-pass`}
                        className="text-sm font-semibold text-text-primary"
                      >
                        رمز عبور
                      </Label>
                      <div className="relative" dir="ltr">
                        <Input
                          id={`${formId}-login-pass`}
                          dir="ltr"
                          type={showPassword ? "text" : "password"}
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            setLocalError("");
                            clearAuthError();
                          }}
                          placeholder="••••••••"
                          maxLength={128}
                          autoComplete="current-password"
                          autoCapitalize="none"
                          spellCheck={false}
                          className="h-11 pe-12 text-base sm:text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}
                          aria-pressed={showPassword}
                          className="absolute inset-y-0 end-0 inline-flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-e-xl text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                        >
                          {showPassword ? (
                            <EyeOff className="size-4" aria-hidden="true" />
                          ) : (
                            <Eye className="size-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    {retryCountdown > 0 && (
                      <div
                        role="status"
                        className="rounded-xl border border-warning/35 bg-warning-soft px-3 py-2 text-xs leading-5 text-warning tabular-nums"
                      >
                        به دلیل تلاش‌های ناموفق متوالی، {retryCountdown} ثانیه صبر کن.
                      </div>
                    )}

                    {activeError && (
                      <p
                        role="alert"
                        className="rounded-xl border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs leading-5 text-destructive"
                      >
                        {activeError}
                      </p>
                    )}

                    <Button
                      type="submit"
                      disabled={isSubmitting || retryCountdown > 0}
                      className="min-h-11 w-full justify-center rounded-xl text-sm font-semibold"
                    >
                      <Lock className="size-4" aria-hidden="true" />
                      {isSubmitting ? "در حال بررسی…" : "ورود به داشبورد"}
                    </Button>
                  </form>
                )}
              </Effect>
            )}

            {!isCheckingStatus && status && !status.initialized && (
              <div className="space-y-2 rounded-xl border border-warning/30 bg-warning-soft p-3">
                <Button
                  type="button"
                  variant="accent"
                  disabled={isSubmitting || isTestingWorker}
                  onClick={() => void handleDeviceGuestStart()}
                  className="min-h-11 w-full justify-center rounded-xl text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                >
                  <WifiOff className="size-4" aria-hidden="true" />
                  ورود مهمان محلی بدون ساخت حساب
                </Button>
                <p className="text-xs leading-5 text-text-secondary">
                  بدون نام کاربری، رمز یا حساب سرور؛ فقط مجوز کنترل و پیکربندی محلی روی همین دستگاه.
                  مدیریت کاربران، پروفایل حساب، اشتراک‌گذاری و همگام‌سازی ابری فعال نیست.
                </p>
                <p className="text-xs leading-5 text-warning">
                  هشدار: هر فردی که به این برنامه روی دستگاه دسترسی داشته باشد می‌تواند تجهیزات خانه
                  را کنترل کند. برای دستگاه مشترک، حساب محلیِ رمزدار امن‌تر است.
                </p>
              </div>
            )}

            {!isCheckingStatus && status && !status.localOnly && !status.initialized && (
              <div className="space-y-2 rounded-xl border border-accent3/25 bg-accent3-transparent p-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmitting || isTestingWorker}
                  onClick={() => {
                    setLocalError("");
                    clearAuthError();
                    void continueLocalNow();
                  }}
                  className="min-h-11 w-full justify-center rounded-xl text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                >
                  <WifiOff className="size-4" aria-hidden="true" />
                  ساخت حساب محلی روی این دستگاه
                </Button>
                <p className="text-xs leading-5 text-text-secondary">
                  این مسیر یک حساب محلی با نام کاربری و رمز می‌سازد. Local WebSocket به شبکه محلی
                  خانه نیاز دارد و BLE بدون اینترنت کار می‌کند؛ همگام‌سازی ابری غیرفعال است.
                </p>
              </div>
            )}

            <div className="border-t border-border-color/80 pt-fluid-sm">
              <div className="flex min-w-0 items-center justify-between gap-2">
                <button
                  type="button"
                  aria-expanded={showWorkerPanel}
                  aria-controls={showWorkerPanel ? `${formId}-worker-panel` : undefined}
                  onClick={() => setShowWorkerPanel((prev) => !prev)}
                  className="inline-flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-lg px-1 text-start text-xs font-medium text-text-primary/85 hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                >
                  <Server className="size-3.5 shrink-0 text-accent3" aria-hidden="true" />
                  <span className="min-w-0 break-words">
                    {status?.offlineFallback
                      ? "حالت آفلاین — حساب ذخیره‌شده روی دستگاه"
                      : status?.localOnly
                        ? "حساب محلی — ذخیره روی همین دستگاه"
                        : status?.backend === "cloudflare"
                          ? "متصل به Cloudflare Worker"
                          : "اتصال به سرور Cloudflare (اختیاری)"}
                  </span>
                  <ChevronDown
                    className={`size-3.5 shrink-0 transition-transform duration-150 ${
                      showWorkerPanel ? "rotate-180" : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => void initializeAuthStatus()}
                  disabled={isCheckingStatus || isSubmitting}
                  aria-label="بررسی مجدد وضعیت سرور"
                  className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-bg-main text-text-secondary hover:text-text-primary disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                >
                  <RefreshCw
                    className={`size-4 ${isCheckingStatus ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                </button>
              </div>

              <AutoHeight deps={[showWorkerPanel]}>
                {showWorkerPanel && (
                  <div
                    id={`${formId}-worker-panel`}
                    className="mt-fluid-sm space-y-fluid-xs rounded-xl border border-border-color bg-bg-main/70 p-fluid-sm"
                  >
                    <div className="space-y-1.5">
                      <Label
                        htmlFor={`${formId}-worker-url`}
                        className="text-sm font-semibold text-text-primary"
                      >
                        نشانی Cloudflare Worker
                      </Label>
                      <Input
                        id={`${formId}-worker-url`}
                        dir="ltr"
                        value={workerUrlInput}
                        aria-invalid={Boolean(workerError) || undefined}
                        aria-describedby={workerError ? `${formId}-worker-error` : undefined}
                        onChange={(e) => {
                          setWorkerUrlInput(e.target.value);
                          setWorkerError("");
                        }}
                        placeholder="https://home-control-db.example.workers.dev"
                        className="h-11 text-base sm:text-sm"
                      />
                    </div>
                    {workerError && (
                      <p
                        id={`${formId}-worker-error`}
                        role="alert"
                        className="text-xs leading-5 text-destructive"
                      >
                        {workerError}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={isTestingWorker || isSubmitting || isCheckingStatus}
                        onClick={() => void handleWorkerSave()}
                        className="min-h-11 px-4"
                      >
                        {isTestingWorker ? "در حال اتصال…" : "ذخیره و بررسی سرور"}
                      </Button>
                      {getCloudflareWorkerUrl() && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isTestingWorker || isSubmitting || isCheckingStatus}
                          onClick={() => {
                            setWorkerUrlInput("");
                            setCloudflareWorkerUrl("");
                            void refreshAfterWorkerChange("");
                          }}
                          className="min-h-11 px-4"
                        >
                          حذف نشانی
                        </Button>
                      )}
                    </div>
                    {status?.localOnly && savedWorkerUrl && (
                      <div className="space-y-2 border-t border-border-color/80 pt-2">
                        <p className="text-xs leading-5 text-text-secondary">
                          تنظیمات محلی خانه پیش از تعویض حساب در حافظه مهاجرت جداگانه نگه داشته
                          می‌شوند و پس از ورود موفق کلادفلر می‌توانی آن‌ها را با یک دکمه روی سرور آپلود
                          کنی. در صورت نیاز می‌توانی پیش از ورود یک پشتیبان نیز بگیری.
                        </p>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={isCheckingStatus || isSubmitting || isTestingWorker}
                          onClick={() => void switchToCloudflareAuth()}
                          className="min-h-11 w-full"
                        >
                          ورود با حساب Cloudflare Worker
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </AutoHeight>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
