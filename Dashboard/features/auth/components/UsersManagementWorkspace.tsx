"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Activity, ShieldCheck } from "@/components/ui/hugeicons-groups/controls";
import {
  CheckCircle,
  ChevronLeft,
  Lock,
  Plus,
  RefreshCw,
  XCircle,
} from "@/components/ui/hugeicons-groups/shell";
import { AutoHeight, Effect } from "@/components/animate-ui/primitives/effects";
import { HoldConfirmButton } from "@/components/microinteractions/hold-confirm";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Container } from "@/components/ui/grid";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { resolveSegmentGroup, useIoTStore } from "@/features/iot";
import {
  ALL_WORKSPACE_ACCESS_VIEWS,
  createDefaultPermissionsForRole,
  getRoleDisplayLabel,
  getUserDisplayName,
  isOwnerUser,
  normalizeUsername,
  validatePasswordStrength,
  validateUsername,
} from "../core/permissions";
import { useAuthStore } from "../hooks/useAuthStore";
import type {
  AuditEventAction,
  AuditLogEntry,
  AuthUser,
  DeviceAccessMode,
  UserAccountStatus,
  UserPermissions,
  UserRole,
  WorkspaceAccessView,
} from "../types";

type UsersTabId = "users" | "audit";

const VIEW_LABELS: Record<WorkspaceAccessView, string> = {
  home: "داشبورد خانه (همیشه فعال)",
  analytics: "تحلیل سنسورها",
  modules: "ماژول‌ها و قطعات",
  lighting: "تجهیزات روشنایی",
  automations: "اتوماسیون و گردش کار",
  settings: "تنظیمات داشبورد",
};

const AUDIT_ACTION_LABELS: Record<AuditEventAction, string> = {
  "auth.bootstrap": "ثبت رئیس سامانه",
  "auth.login_success": "ورود موفق",
  "auth.login_failed": "تلاش ورود ناموفق",
  "auth.logout": "خروج از حساب",
  "auth.password_changed": "تغییر رمز عبور شخصی",
  "user.created": "ایجاد کاربر جدید",
  "user.updated": "ویرایش دسترسی کاربر",
  "user.deleted": "حذف کاربر",
  "user.password_reset": "بازنشانی رمز کاربر",
  "device.pin_updated": "تغییر وضعیت خروجی",
  "device.macro_executed": "اجرای دکمه سفارشی",
  "access.denied": "مسدودسازی دسترسی غیرمجاز",
};

const AUDIT_DATE_FORMATTER = new Intl.DateTimeFormat("fa-IR", {
  dateStyle: "short",
  timeStyle: "medium",
});

function formatAuditTime(timestamp: number): string {
  try {
    return AUDIT_DATE_FORMATTER.format(new Date(timestamp));
  } catch {
    return String(timestamp);
  }
}

function toggleStringItem<T extends string>(list: readonly T[], item: T, checked: boolean): T[] {
  if (checked) {
    return list.includes(item) ? [...list] : [...list, item];
  }

  return list.filter((entry) => entry !== item);
}

interface UserDraftState {
  displayName: string;
  role: Exclude<UserRole, "owner">;
  status: UserAccountStatus;
  permissions: UserPermissions;
}

function toDraftState(user: AuthUser): UserDraftState {
  return {
    displayName: user.profile.displayName || getUserDisplayName(user),
    role: user.role === "manager" ? "manager" : "member",
    status: user.status,
    permissions: {
      allowedViews: [...user.permissions.allowedViews],
      deviceAccess: {
        mode: user.permissions.deviceAccess.mode,
        groups: [...user.permissions.deviceAccess.groups],
        segmentIds: [...user.permissions.deviceAccess.segmentIds],
        compositeDeviceIds: [...user.permissions.deviceAccess.compositeDeviceIds],
      },
      canControlOutputs: user.permissions.canControlOutputs,
      canExecuteMacros: user.permissions.canExecuteMacros,
      canUseVoiceCommands: user.permissions.canUseVoiceCommands,
      canEditHardwareConfig: user.permissions.canEditHardwareConfig,
    },
  };
}

export function UsersManagementWorkspace() {
  const session = useAuthStore((s) => s.session);
  const users = useAuthStore((s) => s.users);
  const auditLogs = useAuthStore((s) => s.auditLogs);
  const isLoadingUsers = useAuthStore((s) => s.isLoadingUsers);
  const isLoadingAudit = useAuthStore((s) => s.isLoadingAudit);
  const loadUsers = useAuthStore((s) => s.loadUsers);
  const createUser = useAuthStore((s) => s.createUser);
  const updateUser = useAuthStore((s) => s.updateUser);
  const deleteUser = useAuthStore((s) => s.deleteUser);
  const resetUserPassword = useAuthStore((s) => s.resetUserPassword);
  const loadAuditLogs = useAuthStore((s) => s.loadAuditLogs);

  const groupsOrder = useIoTStore((s) => s.groupsOrder);
  const segments = useIoTStore((s) => s.segments);
  const compositeDevices = useIoTStore((s) => s.compositeDevices);
  const showToast = useIoTStore((s) => s.showToast);
  const setActiveWorkspaceView = useIoTStore((s) => s.setActiveWorkspaceView);

  const formId = useId();
  const [activeTab, setActiveTab] = useState<UsersTabId>("users");
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [mobileUsersView, setMobileUsersView] = useState<"list" | "detail">("list");
  const userListHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const userDetailHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const pendingMobileFocusRef = useRef<"list" | "detail" | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const [newDisplayName, setNewDisplayName] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<Exclude<UserRole, "owner">>("member");
  const [createError, setCreateError] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const [draft, setDraft] = useState<UserDraftState | null>(null);
  const [isSavingUser, setIsSavingUser] = useState(false);
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetPasswordValue, setResetPasswordValue] = useState("");
  const [resetPasswordError, setResetPasswordError] = useState("");
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  const [auditOutcomeFilter, setAuditOutcomeFilter] = useState<"all" | "allowed" | "denied">("all");
  const [auditActorFilter, setAuditActorFilter] = useState<string>("all");

  const ownerAllowed = isOwnerUser(session?.user);

  useEffect(() => {
    if (!ownerAllowed) return;

    void loadUsers();
    void loadAuditLogs();
  }, [ownerAllowed, loadUsers, loadAuditLogs]);

  const resolvedSelectedUser = useMemo(() => {
    if (users.length === 0) return null;

    if (selectedUserId) {
      const matched = users.find((u) => u.id === selectedUserId);

      if (matched) return matched;
    }

    return users.find((u) => u.role !== "owner") ?? users[0];
  }, [selectedUserId, users]);

  useEffect(() => {
    const target = pendingMobileFocusRef.current;
    if (!target) return;

    if (target === "list" && mobileUsersView !== "list") return;
    if (
      target === "detail" &&
      (mobileUsersView !== "detail" ||
        !selectedUserId ||
        resolvedSelectedUser?.id !== selectedUserId)
    ) {
      return;
    }

    pendingMobileFocusRef.current = null;
    (target === "list" ? userListHeadingRef.current : userDetailHeadingRef.current)?.focus();
  }, [mobileUsersView, selectedUserId, resolvedSelectedUser?.id]);

  useEffect(() => {
    if (!resolvedSelectedUser || resolvedSelectedUser.role === "owner") {
      setDraft(null);
      setShowResetPassword(false);
      setResetPasswordValue("");
      setResetPasswordError("");

      return;
    }

    setDraft(toDraftState(resolvedSelectedUser));
    setShowResetPassword(false);
    setResetPasswordValue("");
    setResetPasswordError("");
  }, [resolvedSelectedUser]);

  const availableGroups = useMemo(() => {
    const set = new Set<string>(groupsOrder);

    for (const seg of segments) {
      set.add(resolveSegmentGroup(seg.group));
    }

    for (const device of compositeDevices) {
      set.add(resolveSegmentGroup(device.group));
    }

    return Array.from(set);
  }, [compositeDevices, groupsOrder, segments]);

  const selectableSegments = useMemo(
    () => segments.filter((seg) => seg.type !== "placeholder"),
    [segments],
  );

  const handleSelectUser = useCallback((userId: string) => {
    pendingMobileFocusRef.current = "detail";
    setSelectedUserId(userId);
    setMobileUsersView("detail");
  }, []);

  const handleBackToUsers = useCallback(() => {
    pendingMobileFocusRef.current = "list";
    setMobileUsersView("list");
  }, []);

  const handleTabChange = useCallback(
    (nextTab: string) => {
      if (nextTab === "audit") {
        setActiveTab("audit");
        void loadAuditLogs();

        return;
      }

      setActiveTab("users");
    },
    [loadAuditLogs],
  );

  const handleCreateUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreateError("");

    const cleanDisplayName = newDisplayName.trim();
    const cleanUsername = normalizeUsername(newUsername);

    if (!cleanDisplayName) {
      setCreateError("نام نمایشی کاربر را وارد کنید.");

      return;
    }

    const userErr = validateUsername(cleanUsername);

    if (userErr) {
      setCreateError(userErr);

      return;
    }

    const passErr = validatePasswordStrength(newPassword);

    if (passErr) {
      setCreateError(passErr);

      return;
    }

    setIsCreating(true);

    const result = await createUser({
      displayName: cleanDisplayName,
      username: cleanUsername,
      password: newPassword,
      role: newRole,
      permissions: createDefaultPermissionsForRole(newRole),
    });

    setIsCreating(false);

    if (!result.ok || !result.data) {
      setCreateError(result.error || "ایجاد کاربر جدید ناموفق بود.");

      return;
    }

    setNewDisplayName("");
    setNewUsername("");
    setNewPassword("");
    setNewRole("member");
    setShowCreateForm(false);
    pendingMobileFocusRef.current = "detail";
    setSelectedUserId(result.data.id);
    setMobileUsersView("detail");
    showToast(`حساب «${result.data.profile.displayName}» ساخته شد.`, "success");
    void loadAuditLogs();
  };

  const handleSaveDraft = async () => {
    if (!resolvedSelectedUser || resolvedSelectedUser.role === "owner" || !draft) return;

    const cleanDisplayName = draft.displayName.trim();

    if (!cleanDisplayName) {
      showToast("نام نمایشی نمی‌تواند خالی باشد.", "error");

      return;
    }

    setIsSavingUser(true);

    const result = await updateUser(resolvedSelectedUser.id, {
      displayName: cleanDisplayName,
      role: draft.role,
      status: draft.status,
      permissions: draft.permissions,
    });

    setIsSavingUser(false);

    if (!result.ok) {
      showToast(result.error || "ذخیره دسترسی‌ها ناموفق بود.", "error");

      return;
    }

    showToast(`دسترسی‌های «${cleanDisplayName}» ذخیره شد.`, "success");
    void loadAuditLogs();
  };

  const handleResetPassword = async () => {
    if (!resolvedSelectedUser || resolvedSelectedUser.role === "owner") return;

    setResetPasswordError("");
    const passErr = validatePasswordStrength(resetPasswordValue);

    if (passErr) {
      setResetPasswordError(passErr);

      return;
    }

    setIsResettingPassword(true);
    const result = await resetUserPassword(resolvedSelectedUser.id, resetPasswordValue);
    setIsResettingPassword(false);

    if (!result.ok) {
      setResetPasswordError(result.error || "بازنشانی رمز عبور ناموفق بود.");

      return;
    }

    setResetPasswordValue("");
    setShowResetPassword(false);
    showToast("رمز عبور جدید برای کاربر ثبت شد.", "success");
    void loadAuditLogs();
  };

  const handleDeleteSelectedUser = async () => {
    if (!resolvedSelectedUser || resolvedSelectedUser.role === "owner") return;

    const deletedName = getUserDisplayName(resolvedSelectedUser);
    const result = await deleteUser(resolvedSelectedUser.id);

    if (!result.ok) {
      showToast(result.error || "حذف کاربر ناموفق بود.", "error");

      return;
    }

    setSelectedUserId(null);
    pendingMobileFocusRef.current = "list";
    setMobileUsersView("list");
    showToast(`کاربر «${deletedName}» حذف شد.`, "success");
    void loadAuditLogs();
  };

  const auditActors = useMemo(() => {
    const names = new Set<string>();

    for (const u of users) {
      names.add(u.username);
    }

    for (const entry of auditLogs) {
      if (entry.actorUsername && entry.actorUsername !== "anonymous") {
        names.add(entry.actorUsername);
      }
    }

    return Array.from(names);
  }, [auditLogs, users]);

  const filteredAuditLogs = useMemo<AuditLogEntry[]>(() => {
    return auditLogs.filter((entry) => {
      if (auditOutcomeFilter === "allowed" && !entry.allowed) return false;

      if (auditOutcomeFilter === "denied" && entry.allowed) return false;

      if (auditActorFilter !== "all" && entry.actorUsername !== auditActorFilter) return false;

      return true;
    });
  }, [auditActorFilter, auditLogs, auditOutcomeFilter]);

  if (!ownerAllowed) {
    return (
      <Container size="lg" dir="rtl" className="mx-auto max-w-3xl py-6 text-right">
        <div className="rounded-2xl border border-destructive/35 bg-card-bg p-6 text-center shadow-sm">
          <Lock className="mx-auto size-9 text-destructive" aria-hidden="true" />
          <h1 className="mt-3 text-base font-bold text-text-primary">
            دسترسی محدود به رئیس سامانه
          </h1>
          <p className="mt-1.5 text-xs leading-5 text-text-secondary">
            تنها رئیس سامانه اجازه مشاهده و ویرایش حساب‌های کاربری، مجوزها و گزارش‌های نظارتی را دارد.
          </p>
          <Button type="button" className="mt-4" onClick={() => setActiveWorkspaceView("home")}>
            بازگشت به داشبورد خانه
          </Button>
        </div>
      </Container>
    );
  }

  return (
    <Container
      size="lg"
      dir="rtl"
      className="@container/workspace mx-auto max-w-5xl space-y-4 px-0 pt-1 pb-6 text-right sm:space-y-6 sm:px-4 sm:py-6 lg:px-6"
    >
      <header className="space-y-3 border-b border-border-color px-4 pb-3 pt-2 sm:flex sm:items-center sm:justify-between sm:gap-3 sm:space-y-0 sm:px-0 sm:pb-4 sm:pt-0">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border-color bg-card-bg text-accent3 sm:size-11">
            <ShieldCheck className="size-5" aria-hidden="true" />
          </div>
          <h1 className="min-w-0 text-base font-bold leading-6 text-text-primary sm:text-2xl">
            مدیریت کاربران و دسترسی‌ها
          </h1>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={handleTabChange}
          variant="pill"
          sound
          className="w-full sm:w-auto"
        >
          <TabsList
            aria-label="بخش‌های مدیریت کاربران"
            wrapperClassName="w-full sm:w-auto"
            className="grid w-full grid-cols-2 sm:w-max"
          >
            <TabsTrigger
              value="users"
              className="min-h-11 w-full justify-center px-2 text-xs font-semibold sm:min-h-10 sm:px-3"
            >
              کاربران ({users.length})
            </TabsTrigger>
            <TabsTrigger
              value="audit"
              icon={<Activity className="size-3.5 shrink-0" aria-hidden="true" />}
              className="min-h-11 w-full justify-center px-2 text-xs font-semibold sm:min-h-10 sm:px-3"
            >
              گزارش فعالیت‌ها
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </header>

      {activeTab === "users" ? (
        <Effect fade className="space-y-4">
          <div
            className={`space-y-4 ${mobileUsersView === "detail" ? "hidden @4xl/workspace:block" : ""}`}
          >
            <div className="flex flex-col gap-3 rounded-2xl border border-border-color bg-card-bg p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4">
              <div className="flex items-center gap-2 text-xs text-text-secondary tabular-nums">
                <span>حساب‌ها</span>
                <strong className="text-text-primary">{users.length}</strong>
                <span aria-hidden="true">·</span>
                <span>فعال</span>
                <strong className="text-text-primary">
                  {users.filter((u) => u.status === "active").length}
                </strong>
              </div>
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="به‌روزرسانی فهرست کاربران"
                  disabled={isLoadingUsers}
                  onClick={() => void loadUsers()}
                  className="min-h-11 w-11 px-0 sm:min-h-8 sm:w-auto sm:px-3"
                >
                  <RefreshCw
                    className={`size-3.5 ${isLoadingUsers ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  <span className="sr-only sm:not-sr-only">بروزرسانی</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setShowCreateForm((prev) => !prev);
                    setCreateError("");
                  }}
                  className="min-h-11 flex-1 sm:min-h-8 sm:flex-none"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  {showCreateForm ? "بستن فرم ساخت کاربر" : "افزودن کاربر"}
                </Button>
              </div>
            </div>

            <AutoHeight deps={[showCreateForm]}>
              {showCreateForm && (
                <form
                  onSubmit={handleCreateUser}
                  noValidate
                  className="space-y-4 rounded-2xl border border-accent3/35 bg-card-bg p-4 shadow-sm sm:p-5"
                >
                  <h2 className="text-sm font-bold text-text-primary">ساخت حساب کاربری جدید</h2>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1.5">
                      <Label htmlFor={`${formId}-new-display`}>نام نمایشی</Label>
                      <Input
                        id={`${formId}-new-display`}
                        value={newDisplayName}
                        onChange={(e) => {
                          setNewDisplayName(e.target.value);
                          setCreateError("");
                        }}
                        placeholder="مثلاً علی یا اتاق کنترل"
                        maxLength={80}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`${formId}-new-user`}>نام کاربری</Label>
                      <Input
                        id={`${formId}-new-user`}
                        dir="ltr"
                        value={newUsername}
                        onChange={(e) => {
                          setNewUsername(e.target.value);
                          setCreateError("");
                        }}
                        placeholder="ali.home"
                        maxLength={32}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`${formId}-new-pass`}>رمز عبور اولیه</Label>
                      <Input
                        id={`${formId}-new-pass`}
                        dir="ltr"
                        type="password"
                        value={newPassword}
                        onChange={(e) => {
                          setNewPassword(e.target.value);
                          setCreateError("");
                        }}
                        placeholder="حداقل ۸ کاراکتر + عدد"
                        maxLength={128}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`${formId}-new-role`}>نقش</Label>
                      <Select
                        id={`${formId}-new-role`}
                        dir="rtl"
                        size="md"
                        value={newRole}
                        className="min-h-11"
                        onChange={(e) => {
                          setNewRole(e.target.value === "manager" ? "manager" : "member");
                        }}
                      >
                        <option value="member">عضو (محدود / فرزند یا کارمند)</option>
                        <option value="manager">ناظر (مدیر میانی)</option>
                      </Select>
                    </div>
                  </div>

                  {createError && (
                    <p
                      role="alert"
                      className="rounded-xl border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                    >
                      {createError}
                    </p>
                  )}

                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowCreateForm(false)}
                      className="min-h-11 sm:min-h-8"
                    >
                      انصراف
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={isCreating}
                      className="min-h-11 sm:min-h-8"
                    >
                      {isCreating ? "در حال ساخت..." : "ثبت کاربر جدید"}
                    </Button>
                  </div>
                </form>
              )}
            </AutoHeight>
          </div>

          <div className="grid grid-cols-1 gap-4 @4xl/workspace:grid-cols-12">
            <aside
              aria-label="فهرست کاربران"
              className={`space-y-3 @4xl/workspace:col-span-4 ${mobileUsersView === "detail" ? "hidden @4xl/workspace:block" : ""}`}
            >
              <h2
                ref={userListHeadingRef}
                tabIndex={-1}
                className="px-1 text-sm font-bold text-text-primary focus-visible:outline-2 focus-visible:outline-accent3"
              >
                حساب‌های کاربری
              </h2>
              {users.length === 0 ? (
                <div
                  role={isLoadingUsers ? "status" : undefined}
                  className="rounded-xl border border-dashed border-border-color bg-card-bg p-4 text-sm text-text-secondary"
                >
                  {isLoadingUsers ? "در حال دریافت کاربران…" : "هنوز حساب کاربری‌ای ساخته نشده است."}
                </div>
              ) : (
                <div className="space-y-2">
                  {users.map((user) => {
                    const isSelected = resolvedSelectedUser?.id === user.id;
                    const display = getUserDisplayName(user);

                    return (
                      <button
                        key={user.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => handleSelectUser(user.id)}
                        className={`flex min-h-16 w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl border p-3 text-right transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 ${
                          isSelected
                            ? "border-accent3 bg-accent3/10"
                            : "border-border-color bg-card-bg hover:border-accent3/50"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            aria-hidden="true"
                            className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent3/10 text-sm font-bold text-accent3"
                          >
                            {display.trim().slice(0, 1) || "؟"}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="truncate text-sm font-semibold text-text-primary">
                                {display}
                              </span>
                              <span
                                className={`rounded-md px-1.5 py-0.5 text-xs font-semibold ${
                                  user.status === "active"
                                    ? "bg-success/10 text-success"
                                    : "bg-destructive/10 text-destructive"
                                }`}
                              >
                                {user.status === "active" ? "فعال" : "مسدود"}
                              </span>
                            </span>
                            <span
                              dir="ltr"
                              className="mt-0.5 block truncate text-start font-mono text-xs text-text-muted"
                            >
                              @{user.username}
                            </span>
                          </span>
                        </div>
                        <span className="flex shrink-0 items-center gap-2">
                          <span
                            className={`rounded-lg border px-2 py-1 text-xs font-semibold ${
                              user.role === "owner"
                                ? "border-accent3/40 bg-accent3-transparent text-accent3"
                                : "border-border-color bg-bg-main text-text-secondary"
                            }`}
                          >
                            {getRoleDisplayLabel(user.role)}
                          </span>
                          <ChevronLeft className="size-4 text-text-muted" aria-hidden="true" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </aside>

            <section
              className={`@4xl/workspace:col-span-8 ${mobileUsersView === "detail" ? "" : "hidden @4xl/workspace:block"}`}
            >
              <div className="mb-3 @4xl/workspace:hidden">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleBackToUsers}
                  className="min-h-11 px-2"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  بازگشت به فهرست کاربران
                </Button>
              </div>
              {!resolvedSelectedUser ? (
                <div className="rounded-2xl border border-dashed border-border-color p-6 text-center text-xs text-text-muted">
                  کاربری برای ویرایش انتخاب نشده است.
                </div>
              ) : resolvedSelectedUser.role === "owner" ? (
                <div className="rounded-2xl border border-border-color bg-card-bg p-5 space-y-2">
                  <div className="flex items-center gap-2 text-accent3">
                    <ShieldCheck className="size-5" aria-hidden="true" />
                    <h2
                      ref={userDetailHeadingRef}
                      tabIndex={-1}
                      className="text-sm font-bold text-text-primary focus-visible:outline-2 focus-visible:outline-accent3"
                    >
                      {getUserDisplayName(resolvedSelectedUser)} (@{resolvedSelectedUser.username})
                    </h2>
                  </div>
                  <p className="text-xs leading-5 text-text-secondary">
                    این حساب متعلق به رئیس سامانه است. رئیس به‌صورت دائمی به تمام بخش‌ها، سخت‌افزار،
                    تنظیمات، مدیریت کاربران و گزارش‌های نظارتی دسترسی کامل دارد و توسط هیچ حساب دیگری
                    قابل مسدودسازی یا حذف نیست.
                  </p>
                </div>
              ) : draft ? (
                <div className="space-y-5 rounded-2xl border border-border-color bg-card-bg p-4 shadow-sm sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-color pb-3">
                    <div>
                      <h2
                        ref={userDetailHeadingRef}
                        tabIndex={-1}
                        className="text-sm font-bold text-text-primary focus-visible:outline-2 focus-visible:outline-accent3"
                      >
                        دسترسی‌های {resolvedSelectedUser.profile.displayName}
                      </h2>
                      <p dir="ltr" className="font-mono text-xs text-text-muted">
                        @{resolvedSelectedUser.username}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11 w-full whitespace-normal text-right sm:w-auto"
                      onClick={() =>
                        setDraft((prev) =>
                          prev
                            ? { ...prev, permissions: createDefaultPermissionsForRole(prev.role) }
                            : prev,
                        )
                      }
                    >
                      اعمال الگوی پیش‌فرض نقش
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor={`${formId}-edit-display`}>نام نمایشی</Label>
                      <Input
                        id={`${formId}-edit-display`}
                        value={draft.displayName}
                        onChange={(e) =>
                          setDraft((prev) =>
                            prev ? { ...prev, displayName: e.target.value } : prev,
                          )
                        }
                        maxLength={80}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`${formId}-edit-role`}>نقش کاربری</Label>
                      <Select
                        id={`${formId}-edit-role`}
                        dir="rtl"
                        size="md"
                        value={draft.role}
                        className="min-h-11"
                        onChange={(e) => {
                          const nextRole = e.target.value === "manager" ? "manager" : "member";
                          setDraft((prev) => (prev ? { ...prev, role: nextRole } : prev));
                        }}
                      >
                        <option value="member">عضو</option>
                        <option value="manager">ناظر</option>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`${formId}-edit-status`}>وضعیت حساب</Label>
                      <Select
                        id={`${formId}-edit-status`}
                        dir="rtl"
                        size="md"
                        value={draft.status}
                        className="min-h-11"
                        onChange={(e) => {
                          const nextStatus =
                            e.target.value === "suspended" ? "suspended" : "active";
                          setDraft((prev) => (prev ? { ...prev, status: nextStatus } : prev));
                        }}
                      >
                        <option value="active">فعال</option>
                        <option value="suspended">مسدود شده (ممنوعیت ورود)</option>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-2.5 border-t border-border-color pt-4">
                    <h3 className="text-xs font-bold text-text-primary">صفحات مجاز داشبورد</h3>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {ALL_WORKSPACE_ACCESS_VIEWS.map((view) => {
                        const isHome = view === "home";
                        const checked = isHome || draft.permissions.allowedViews.includes(view);
                        const checkboxId = `${formId}-view-${view}`;

                        return (
                          <label
                            key={view}
                            htmlFor={checkboxId}
                            className={`flex min-h-11 items-center gap-2.5 rounded-xl border border-border-color bg-bg-main/60 px-3 py-2 text-xs ${
                              isHome ? "opacity-75" : "cursor-pointer hover:border-accent3/50"
                            }`}
                          >
                            <Checkbox
                              id={checkboxId}
                              checked={checked}
                              disabled={isHome}
                              onCheckedChange={(next) => {
                                if (isHome) return;

                                setDraft((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        permissions: {
                                          ...prev.permissions,
                                          allowedViews: toggleStringItem(
                                            prev.permissions.allowedViews,
                                            view,
                                            next,
                                          ),
                                        },
                                      }
                                    : prev,
                                );
                              }}
                            />
                            <span className="text-text-primary">{VIEW_LABELS[view]}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2.5 border-t border-border-color pt-4">
                    <h3 className="text-xs font-bold text-text-primary">اختیارات عملیاتی</h3>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {(
                        [
                          {
                            key: "canControlOutputs",
                            label: "کنترل خروجی‌ها و فرمان به دستگاه‌ها",
                          },
                          {
                            key: "canExecuteMacros",
                            label: "اجرای دکمه‌های سفارشی و سناریوها",
                          },
                          {
                            key: "canUseVoiceCommands",
                            label: "استفاده از فرمان صوتی",
                          },
                          {
                            key: "canEditHardwareConfig",
                            label: "افزودن/حذف قطعات و تغییر تنظیمات سخت‌افزار",
                          },
                        ] as const
                      ).map((cap) => {
                        const checkboxId = `${formId}-cap-${cap.key}`;

                        return (
                          <label
                            key={cap.key}
                            htmlFor={checkboxId}
                            className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-border-color bg-bg-main/60 px-3 py-2 text-xs hover:border-accent3/50"
                          >
                            <Checkbox
                              id={checkboxId}
                              checked={draft.permissions[cap.key]}
                              onCheckedChange={(next) =>
                                setDraft((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        permissions: {
                                          ...prev.permissions,
                                          [cap.key]: next,
                                        },
                                      }
                                    : prev,
                                )
                              }
                            />
                            <span className="text-text-primary">{cap.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-3 border-t border-border-color pt-4">
                    <div className="space-y-1.5">
                      <Label htmlFor={`${formId}-device-mode`}>
                        سیاست دسترسی به گروه‌ها و دستگاه‌ها
                      </Label>
                      <Select
                        id={`${formId}-device-mode`}
                        dir="rtl"
                        size="md"
                        value={draft.permissions.deviceAccess.mode}
                        className="min-h-11"
                        onChange={(e) => {
                          const rawMode = e.target.value;
                          const mode: DeviceAccessMode =
                            rawMode === "allowlist" || rawMode === "denylist" ? rawMode : "all";

                          setDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  permissions: {
                                    ...prev.permissions,
                                    deviceAccess: {
                                      ...prev.permissions.deviceAccess,
                                      mode,
                                    },
                                  },
                                }
                              : prev,
                          );
                        }}
                      >
                        <option value="all">دسترسی به همه گروه‌ها و دستگاه‌ها</option>
                        <option value="allowlist">
                          فقط موارد انتخاب‌شده مجاز باشند (لیست سفید)
                        </option>
                        <option value="denylist">
                          همه آزاد بجز موارد مسدودشده (لیست سیاه — مثلاً مسدود کردن در ورودی)
                        </option>
                      </Select>
                    </div>

                    <AutoHeight deps={[draft.permissions.deviceAccess.mode]}>
                      {draft.permissions.deviceAccess.mode !== "all" && (
                        <div className="space-y-3 rounded-xl border border-border-color bg-bg-main/60 p-3.5">
                          <p className="text-xs text-text-secondary">
                            {draft.permissions.deviceAccess.mode === "allowlist"
                              ? "مواردی که تیک بخورند برای این کاربر نمایش داده شده و قابل کنترل خواهند بود."
                              : "مواردی که تیک بخورند از دید و کنترل این کاربر پنهان و مسدود می‌شوند."}
                          </p>

                          {availableGroups.length > 0 && (
                            <div className="space-y-1.5">
                              <span className="block text-[11px] font-bold text-text-muted">
                                گروه‌ها
                              </span>
                              <div className="flex flex-wrap gap-2">
                                {availableGroups.map((group) => {
                                  const checked =
                                    draft.permissions.deviceAccess.groups.includes(group);

                                  const gid = `${formId}-grp-${group}`;

                                  return (
                                    <label
                                      key={group}
                                      htmlFor={gid}
                                      className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border-color bg-card-bg px-2.5 py-2 text-xs"
                                    >
                                      <Checkbox
                                        id={gid}
                                        size="sm"
                                        checked={checked}
                                        onCheckedChange={(next) =>
                                          setDraft((prev) =>
                                            prev
                                              ? {
                                                  ...prev,
                                                  permissions: {
                                                    ...prev.permissions,
                                                    deviceAccess: {
                                                      ...prev.permissions.deviceAccess,
                                                      groups: toggleStringItem(
                                                        prev.permissions.deviceAccess.groups,
                                                        group,
                                                        next,
                                                      ),
                                                    },
                                                  },
                                                }
                                              : prev,
                                          )
                                        }
                                      />
                                      <span>{group}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {compositeDevices.length > 0 && (
                            <div className="space-y-1.5">
                              <span className="block text-[11px] font-bold text-text-muted">
                                تجهیزات ترکیبی (درب، ترموستات، RGB و ...)
                              </span>
                              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                {compositeDevices.map((device) => {
                                  const checked =
                                    draft.permissions.deviceAccess.compositeDeviceIds.includes(
                                      device.id,
                                    );

                                  const cid = `${formId}-cmp-${device.id}`;

                                  return (
                                    <label
                                      key={device.id}
                                      htmlFor={cid}
                                      className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border-color bg-card-bg px-2.5 py-2 text-xs"
                                    >
                                      <Checkbox
                                        id={cid}
                                        size="sm"
                                        checked={checked}
                                        onCheckedChange={(next) =>
                                          setDraft((prev) =>
                                            prev
                                              ? {
                                                  ...prev,
                                                  permissions: {
                                                    ...prev.permissions,
                                                    deviceAccess: {
                                                      ...prev.permissions.deviceAccess,
                                                      compositeDeviceIds: toggleStringItem(
                                                        prev.permissions.deviceAccess
                                                          .compositeDeviceIds,
                                                        device.id,
                                                        next,
                                                      ),
                                                    },
                                                  },
                                                }
                                              : prev,
                                          )
                                        }
                                      />
                                      <span className="truncate">{device.title}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {selectableSegments.length > 0 && (
                            <div className="space-y-1.5">
                              <span className="block text-[11px] font-bold text-text-muted">
                                قطعات منفرد
                              </span>
                              <div className="custom-scrollbar grid max-h-[min(50dvh,28rem)] grid-cols-1 gap-1.5 overflow-y-auto overscroll-contain sm:grid-cols-2">
                                {selectableSegments.map((seg) => {
                                  const checked =
                                    draft.permissions.deviceAccess.segmentIds.includes(seg.id);

                                  const sid = `${formId}-seg-${seg.id}`;

                                  return (
                                    <label
                                      key={seg.id}
                                      htmlFor={sid}
                                      className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg border border-border-color bg-card-bg px-2.5 py-2 text-xs"
                                    >
                                      <span className="flex min-w-0 items-center gap-2">
                                        <Checkbox
                                          id={sid}
                                          size="sm"
                                          checked={checked}
                                          onCheckedChange={(next) =>
                                            setDraft((prev) =>
                                              prev
                                                ? {
                                                    ...prev,
                                                    permissions: {
                                                      ...prev.permissions,
                                                      deviceAccess: {
                                                        ...prev.permissions.deviceAccess,
                                                        segmentIds: toggleStringItem(
                                                          prev.permissions.deviceAccess.segmentIds,
                                                          seg.id,
                                                          next,
                                                        ),
                                                      },
                                                    },
                                                  }
                                                : prev,
                                            )
                                          }
                                        />
                                        <span className="truncate">{seg.title}</span>
                                      </span>
                                      <span
                                        dir="ltr"
                                        className="shrink-0 font-mono text-[10px] text-text-muted"
                                      >
                                        {resolveSegmentGroup(seg.group)} · {seg.pin}
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </AutoHeight>
                  </div>

                  <AutoHeight deps={[showResetPassword]}>
                    {showResetPassword && (
                      <div className="space-y-2.5 rounded-xl border border-border-color bg-bg-main/70 p-3.5">
                        <Label htmlFor={`${formId}-reset-pass`}>رمز عبور جدید کاربر</Label>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                          <Input
                            id={`${formId}-reset-pass`}
                            dir="ltr"
                            type="password"
                            value={resetPasswordValue}
                            onChange={(e) => {
                              setResetPasswordValue(e.target.value);
                              setResetPasswordError("");
                            }}
                            placeholder="حداقل ۸ کاراکتر و یک عدد"
                            className="w-full sm:max-w-xs"
                          />
                          <Button
                            type="button"
                            size="sm"
                            disabled={isResettingPassword}
                            onClick={() => void handleResetPassword()}
                            className="min-h-11 w-full sm:min-h-8 sm:w-auto"
                          >
                            {isResettingPassword ? "در حال ثبت..." : "ثبت رمز جدید"}
                          </Button>
                        </div>
                        {resetPasswordError && (
                          <p role="alert" className="text-xs text-destructive">
                            {resetPasswordError}
                          </p>
                        )}
                      </div>
                    )}
                  </AutoHeight>

                  <div className="flex flex-col gap-3 border-t border-border-color pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <Button
                      type="button"
                      disabled={isSavingUser}
                      onClick={() => void handleSaveDraft()}
                      className="min-h-11 w-full sm:w-auto"
                    >
                      {isSavingUser ? "در حال ذخیره..." : "ذخیره دسترسی‌ها"}
                    </Button>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setShowResetPassword((prev) => !prev)}
                        className="min-h-11 sm:min-h-8"
                      >
                        <Lock className="size-3.5" aria-hidden="true" />
                        بازنشانی رمز عبور
                      </Button>
                      <HoldConfirmButton
                        tone="destructive"
                        label="حذف حساب کاربر"
                        holdingLabel="نگه دارید برای حذف..."
                        confirmedLabel="در حال حذف..."
                        onConfirm={() => void handleDeleteSelectedUser()}
                        buttonClassName="min-h-11 w-full px-3 text-xs sm:w-auto"
                        dialog={{
                          label: "تأیید حذف کاربر",
                          question: `آیا از حذف کامل حساب «${getUserDisplayName(resolvedSelectedUser)}» اطمینان دارید؟`,
                          cancel: "انصراف",
                          confirm: "حذف کامل",
                        }}
                      />
                    </div>
                  </div>
                </div>
              ) : null}
            </section>
          </div>
        </Effect>
      ) : (
        <Effect fade className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-border-color bg-card-bg p-3.5 sm:p-4">
            <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor={`${formId}-audit-outcome`}>وضعیت رویداد</Label>
                <Select
                  id={`${formId}-audit-outcome`}
                  dir="rtl"
                  size="sm"
                  value={auditOutcomeFilter}
                  onChange={(e) => {
                    const val = e.target.value;
                    setAuditOutcomeFilter(val === "allowed" || val === "denied" ? val : "all");
                  }}
                  className="min-h-11"
                >
                  <option value="all">همه رویدادها</option>
                  <option value="allowed">عملیات مجاز و موفق</option>
                  <option value="denied">تلاش‌های مسدودشده / ناموفق</option>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor={`${formId}-audit-actor`}>کاربر</Label>
                <Select
                  id={`${formId}-audit-actor`}
                  dir="rtl"
                  size="sm"
                  value={auditActorFilter}
                  onChange={(e) => setAuditActorFilter(e.target.value)}
                  className="min-h-11"
                >
                  <option value="all">همه کاربران</option>
                  {auditActors.map((actor) => (
                    <option key={actor} value={actor}>
                      @{actor}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLoadingAudit}
              onClick={() => void loadAuditLogs()}
              className="min-h-11 w-full sm:w-auto"
            >
              <RefreshCw
                className={`size-3.5 ${isLoadingAudit ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              بروزرسانی گزارش
            </Button>
          </div>

          <div className="space-y-2">
            {filteredAuditLogs.length === 0 ? (
              <div
                role={isLoadingAudit ? "status" : undefined}
                className="rounded-2xl border border-dashed border-border-color bg-card-bg p-6 text-center text-sm text-text-muted"
              >
                {isLoadingAudit
                  ? "در حال دریافت گزارش فعالیت‌ها…"
                  : "رویدادی با این فیلترها یافت نشد."}
              </div>
            ) : (
              filteredAuditLogs.map((entry) => (
                <article
                  key={entry.id}
                  className="flex min-w-0 flex-col gap-2 rounded-xl border border-border-color bg-card-bg p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {entry.allowed ? (
                        <CheckCircle className="size-4 shrink-0 text-success" aria-hidden="true" />
                      ) : (
                        <XCircle className="size-4 shrink-0 text-destructive" aria-hidden="true" />
                      )}
                      <span className="text-xs font-bold text-text-primary">
                        {AUDIT_ACTION_LABELS[entry.action] ?? entry.action}
                      </span>
                      <span className="max-w-full break-words rounded-md border border-border-color bg-bg-main px-1.5 py-1 text-xs font-medium text-text-secondary">
                        <bdi dir="auto">{entry.actorDisplayName}</bdi> (
                        <bdi dir="ltr" className="break-all">
                          @{entry.actorUsername}
                        </bdi>
                        )
                      </span>
                      <bdi
                        dir="auto"
                        className="max-w-full break-all rounded bg-secondary px-1.5 py-1 font-mono text-xs text-text-muted"
                      >
                        {entry.target}
                      </bdi>
                    </div>
                    <p className="text-xs leading-5 text-text-secondary">{entry.detail}</p>
                  </div>

                  <time
                    dateTime={new Date(entry.timestamp).toISOString()}
                    className="shrink-0 text-xs font-medium tabular-nums text-text-muted"
                  >
                    {formatAuditTime(entry.timestamp)}
                  </time>
                </article>
              ))
            )}
          </div>
        </Effect>
      )}
    </Container>
  );
}
