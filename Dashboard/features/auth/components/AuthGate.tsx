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
} from "lucide-react";
import { useEffect, useId, useState, useSyncExternalStore, type FormEvent } from "react";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  getCloudflareWorkerUrl,
  isMixedContentWorkerUrl,
  subscribeCloudflareWorkerUrl,
  isValidCloudflareWorkerUrl,
  setCloudflareWorkerUrl,
} from "@/features/iot";
import { normalizeUsername, validatePasswordStrength, validateUsername } from "../core/permissions";
import { useAuthStore } from "../hooks/useAuthStore";

const PANEL_SLIDE = { direction: "up", offset: 8 } as const;
const getServerWorkerUrlSnapshot = () => "";

export function AuthGate() {
  const status = useAuthStore((s) => s.status);
  const isCheckingStatus = useAuthStore((s) => s.isCheckingStatus);
  const isSubmitting = useAuthStore((s) => s.isSubmitting);
  const authError = useAuthStore((s) => s.authError);
  const initializeAuthStatus = useAuthStore((s) => s.initializeAuthStatus);
  const refreshAfterWorkerChange = useAuthStore((s) => s.refreshAfterWorkerChange);
  const bootstrapOwner = useAuthStore((s) => s.bootstrapOwner);
  const login = useAuthStore((s) => s.login);
  const clearAuthError = useAuthStore((s) => s.clearAuthError);

  const formId = useId();
  const savedWorkerUrl = useSyncExternalStore(
    subscribeCloudflareWorkerUrl,
    getCloudflareWorkerUrl,
    getServerWorkerUrlSnapshot,
  );
  const [showWorkerPanel, setShowWorkerPanel] = useState(false);
  const [workerUrlInput, setWorkerUrlInput] = useState(() => getCloudflareWorkerUrl());
  const [workerError, setWorkerError] = useState("");
  const [isTestingWorker, setIsTestingWorker] = useState(false);

  const [workspaceName, setWorkspaceName] = useState("خانه هوشمند");
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [setupKey, setSetupKey] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
      setLocalError("نام کاربری و رمز عبور را وارد کنید.");

      return;
    }

    const result = await login({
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
      setLocalError("نام رئیس سامانه (مثلاً نام مدیر یا سرپرست) را وارد کنید.");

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

    await bootstrapOwner({
      workspaceName: cleanWorkspace,
      displayName: cleanDisplayName,
      username: normalizedUser,
      password,
      setupKey: setupKey.trim() || undefined,
    });
  };

  const isBootstrapMode = Boolean(status && !status.initialized);

  return (
    <main
      dir="rtl"
      className="relative flex min-h-dvh w-full flex-col items-center justify-center bg-bg-main px-fluid-md py-fluid-xl text-start text-text-primary"
    >
      <div className="w-full max-w-md space-y-fluid-md">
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
                    ? "راه‌اندازی نخستین حساب رئیس سامانه"
                    : status?.workspaceName || "سامانه کنترل هوشمند IoT"}
                </h1>
                <p className="mt-fluid-unit text-xs leading-5 text-text-secondary">
                  {isBootstrapMode
                    ? "این حساب تنها یک‌بار ساخته می‌شود و اختیار کامل مدیریت کاربران، محدودیت دسترسی‌ها و سخت‌افزار را دارد."
                    : "برای دسترسی به داشبورد شخصی و کنترل تجهیزات مجاز وارد حساب خود شوید."}
                </p>
              </div>
            </header>

            {status?.offlineFallback && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-warning/35 bg-warning-soft px-3 py-2.5 text-xs leading-5 text-warning"
              >
                <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <p>
                  اتصال اینترنت برقرار نیست؛ ورود از حساب ذخیره‌شده روی همین دستگاه انجام می‌شود.
                  وضعیت حساب و مجوزها مربوط به آخرین همگام‌سازی آنلاین هستند و پس از اتصال مجدد
                  دوباره بررسی می‌شوند.
                </p>
              </div>
            )}

            {isCheckingStatus ? (
              <div
                role="status"
                className="space-y-fluid-sm"
                aria-busy="true"
                aria-label="در حال بررسی وضعیت سامانه"
              >
                <div className="h-10 w-full animate-pulse rounded-xl bg-secondary" />
                <div className="h-10 w-full animate-pulse rounded-xl bg-secondary" />
                <div className="h-10 w-full animate-pulse rounded-xl bg-secondary/70" />
              </div>
            ) : (
              <Effect fade slide={PANEL_SLIDE}>
                {isBootstrapMode ? (
                  <form onSubmit={handleBootstrapSubmit} noValidate className="space-y-fluid-sm">
                    <div className="space-y-fluid-xs">
                      <Label htmlFor={`${formId}-workspace`}>نام خانه یا سازمان</Label>
                      <Input
                        id={`${formId}-workspace`}
                        value={workspaceName}
                        onChange={(e) => {
                          setWorkspaceName(e.target.value);
                          setLocalError("");
                        }}
                        placeholder="مثلاً منزل آرا یا دفتر مرکزی"
                        maxLength={60}
                      />
                    </div>

                    <div className="space-y-fluid-xs">
                      <Label htmlFor={`${formId}-owner-display`}>نام نمایشی رئیس سامانه</Label>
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
                      />
                    </div>

                    <div className="space-y-fluid-xs">
                      <Label htmlFor={`${formId}-owner-user`}>نام کاربری (انگلیسی)</Label>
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
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-fluid-sm sm:grid-cols-2">
                      <div className="space-y-fluid-xs">
                        <Label htmlFor={`${formId}-owner-pass`}>رمز عبور</Label>
                        <div className="relative">
                          <Input
                            id={`${formId}-owner-pass`}
                            dir="ltr"
                            type={showPassword ? "text" : "password"}
                            value={password}
                            onChange={(e) => {
                              setPassword(e.target.value);
                              setLocalError("");
                            }}
                            placeholder="حداقل ۸ کاراکتر + عدد"
                            maxLength={128}
                            autoComplete="new-password"
                            className="pl-9"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}
                            className="absolute inset-y-0 left-2 inline-flex cursor-pointer items-center text-text-muted hover:text-text-primary"
                          >
                            {showPassword ? (
                              <EyeOff className="size-4" aria-hidden="true" />
                            ) : (
                              <Eye className="size-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-fluid-xs">
                        <Label htmlFor={`${formId}-owner-confirm`}>تکرار رمز عبور</Label>
                        <Input
                          id={`${formId}-owner-confirm`}
                          dir="ltr"
                          type={showPassword ? "text" : "password"}
                          value={confirmPassword}
                          onChange={(e) => {
                            setConfirmPassword(e.target.value);
                            setLocalError("");
                          }}
                          placeholder="تکرار رمز"
                          maxLength={128}
                          autoComplete="new-password"
                        />
                      </div>
                    </div>

                    {status?.requiresSetupKey && (
                      <div className="space-y-fluid-xs">
                        <Label htmlFor={`${formId}-setup-key`}>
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

                    <Button type="submit" disabled={isSubmitting} className="w-full justify-center">
                      <KeyRound className="size-4" aria-hidden="true" />
                      {isSubmitting ? "در حال ثبت حساب رئیس..." : "ثبت رئیس سامانه و ورود"}
                    </Button>
                  </form>
                ) : (
                  <form onSubmit={handleLoginSubmit} noValidate className="space-y-fluid-sm">
                    <div className="space-y-fluid-xs">
                      <Label htmlFor={`${formId}-login-user`}>نام کاربری</Label>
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
                      />
                    </div>

                    <div className="space-y-fluid-xs">
                      <Label htmlFor={`${formId}-login-pass`}>رمز عبور</Label>
                      <div className="relative">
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
                          className="pl-9"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}
                          className="absolute inset-y-0 left-2 inline-flex cursor-pointer items-center text-text-muted hover:text-text-primary"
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
                        به دلیل تلاش‌های ناموفق متوالی، لطفاً {retryCountdown} ثانیه صبر کنید.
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
                      className="w-full justify-center"
                    >
                      <Lock className="size-4" aria-hidden="true" />
                      {isSubmitting ? "در حال بررسی..." : "ورود به داشبورد"}
                    </Button>
                  </form>
                )}
              </Effect>
            )}

            <div className="border-t border-border-color/80 pt-fluid-sm">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowWorkerPanel((prev) => !prev)}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3"
                >
                  <Server className="size-3.5 text-accent3" aria-hidden="true" />
                  <span>
                    {status?.offlineFallback
                      ? "حالت آفلاین — حساب ذخیره‌شده روی دستگاه"
                      : status?.backend === "cloudflare"
                        ? "متصل به Cloudflare Worker"
                        : "اتصال به سرور Cloudflare (اختیاری)"}
                  </span>
                  <ChevronDown
                    className={`size-3.5 transition-transform duration-150 ${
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
                  className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg border border-border-color bg-bg-main text-text-muted hover:text-text-primary disabled:opacity-50"
                >
                  <RefreshCw
                    className={`size-3.5 ${isCheckingStatus ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                </button>
              </div>

              <AutoHeight deps={[showWorkerPanel]}>
                {showWorkerPanel && (
                  <div className="mt-fluid-sm space-y-fluid-xs rounded-xl border border-border-color bg-bg-main/70 p-fluid-sm">
                    <div className="space-y-1">
                      <Label htmlFor={`${formId}-worker-url`}>نشانی Cloudflare Worker</Label>
                      <Input
                        id={`${formId}-worker-url`}
                        dir="ltr"
                        value={workerUrlInput}
                        onChange={(e) => {
                          setWorkerUrlInput(e.target.value);
                          setWorkerError("");
                        }}
                        placeholder="https://home-control-db.example.workers.dev"
                      />
                    </div>
                    {workerError && (
                      <p role="alert" className="text-xs text-destructive">
                        {workerError}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={isTestingWorker || isSubmitting || isCheckingStatus}
                        onClick={() => void handleWorkerSave()}
                      >
                        {isTestingWorker ? "در حال اتصال..." : "ذخیره و بررسی سرور"}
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
                        >
                          حذف نشانی
                        </Button>
                      )}
                    </div>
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
