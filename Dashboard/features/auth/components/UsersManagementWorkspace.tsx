"use client";

import { type FormEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Effect } from "@/components/animate-ui/primitives/effects";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/ui/grid";
import { Activity, ShieldCheck } from "@/components/ui/hugeicons-groups/controls";
import { ChevronLeft, Lock, Plus, RefreshCw } from "@/components/ui/hugeicons-groups/shell";
import { resolveSegmentGroup, useIoTStore } from "@/features/iot";
import {
  createDefaultPermissionsForRole,
  isOwnerUser,
  normalizeUsername,
  validatePasswordStrength,
  validateUsername,
} from "../core/permissions";
import { useAuthStore } from "../hooks/useAuthStore";
import type { UserRole } from "../types";
import { UsersManagementAuditPanel } from "./UsersManagementAuditPanel";
import { UsersManagementCreateForm } from "./UsersManagementCreateForm";
import { UsersManagementUserEditor } from "./UsersManagementUserEditor";
import { UsersManagementUserList } from "./UsersManagementUserList";
import { useUsersManagementEditor } from "./useUsersManagementEditor";

type UsersTabId = "users" | "audit";

export function UsersManagementWorkspace() {
  const session = useAuthStore((s) => s.session);
  const users = useAuthStore((s) => s.users);
  const auditLogs = useAuthStore((s) => s.auditLogs);
  const isLoadingUsers = useAuthStore((s) => s.isLoadingUsers);
  const isLoadingAudit = useAuthStore((s) => s.isLoadingAudit);
  const loadUsers = useAuthStore((s) => s.loadUsers);
  const createUser = useAuthStore((s) => s.createUser);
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
  const [auditOutcomeFilter, setAuditOutcomeFilter] = useState<"all" | "allowed" | "denied">("all");
  const [auditActorFilter, setAuditActorFilter] = useState("all");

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

  const handleDeletedUser = (deletedName: string) => {
    setSelectedUserId(null);
    pendingMobileFocusRef.current = "list";
    setMobileUsersView("list");
    showToast(`کاربر «${deletedName}» حذف شد.`, "success");
    void loadAuditLogs();
  };

  const editorState = useUsersManagementEditor({
    user: resolvedSelectedUser,
    onDeleted: handleDeletedUser,
  });

  if (!ownerAllowed) {
    return (
      <Container size="lg" dir="rtl" className="mx-auto max-w-3xl py-6 text-right">
        <div className="rounded-2xl border border-destructive/35 bg-card-bg p-6 text-center shadow-sm">
          <Lock className="mx-auto size-9 text-destructive" aria-hidden="true" />
          <h1 className="heading-hero mt-3">دسترسی محدود به رئیس سامانه</h1>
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
          <h1 className="heading-page min-w-0">مدیریت کاربران و دسترسی‌ها</h1>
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

            <UsersManagementCreateForm
              formId={formId}
              isOpen={showCreateForm}
              displayName={newDisplayName}
              username={newUsername}
              password={newPassword}
              role={newRole}
              error={createError}
              isCreating={isCreating}
              onSubmit={handleCreateUser}
              onDisplayNameChange={(value) => {
                setNewDisplayName(value);
                setCreateError("");
              }}
              onUsernameChange={(value) => {
                setNewUsername(value);
                setCreateError("");
              }}
              onPasswordChange={(value) => {
                setNewPassword(value);
                setCreateError("");
              }}
              onRoleChange={setNewRole}
              onCancel={() => setShowCreateForm(false)}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 @4xl/workspace:grid-cols-12">
            <UsersManagementUserList
              users={users}
              selectedUserId={resolvedSelectedUser?.id}
              isLoading={isLoadingUsers}
              mobileUsersView={mobileUsersView}
              headingRef={userListHeadingRef}
              onSelectUser={handleSelectUser}
            />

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
              <UsersManagementUserEditor
                user={resolvedSelectedUser}
                formId={formId}
                headingRef={userDetailHeadingRef}
                availableGroups={availableGroups}
                compositeDevices={compositeDevices}
                selectableSegments={selectableSegments}
                editor={editorState}
              />
            </section>
          </div>
        </Effect>
      ) : (
        <UsersManagementAuditPanel
          formId={formId}
          users={users}
          auditLogs={auditLogs}
          isLoading={isLoadingAudit}
          outcomeFilter={auditOutcomeFilter}
          actorFilter={auditActorFilter}
          onOutcomeFilterChange={setAuditOutcomeFilter}
          onActorFilterChange={setAuditActorFilter}
          onRefresh={() => void loadAuditLogs()}
        />
      )}
    </Container>
  );
}
