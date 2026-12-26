import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  constantTimeEqualBytes,
  generateSecureToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from "../features/auth/core/crypto.ts";
import {
  canAccessWorkspaceView,
  canControlPinForUser,
  canExecuteMacroForUser,
  createOwnerPermissions,
  filterVisibleGroupsForUser,
  normalizeUserPermissions,
  validatePasswordStrength,
  validateUsername,
} from "../features/auth/core/permissions.ts";
import { LocalAuthVault } from "../features/auth/services/localAuthVault.ts";
import {
  readTabSession,
  saveTabSession,
  sealTabSession,
} from "../features/auth/services/tabSession.ts";
import { restoreAuthSession } from "../features/auth/services/authClient.ts";
import { setCloudflareWorkerUrl } from "../features/iot/services/cloudflare/config.ts";
import {
  canBridgeUserControlPin,
  canBridgeUserExecuteMacro,
  canBridgeUserView,
  filterVisibleBridgeGroups,
  getActiveAuthBackend,
  getActiveAuthUserSnapshot,
  getAuthBearerToken,
  notifyAuthSessionExpired,
  registerAuthSessionExpiredHandler,
  setActiveAuthBackend,
  setActiveAuthUserSnapshot,
  setAuthBearerToken,
} from "../lib/authSessionBridge.ts";

function createMemoryVaultStorage() {
  const store = new Map();

  return {
    getItem(key) {
      return store.get(key) ?? null;
    },
    setItem(key, value) {
      store.set(key, value);
    },
  };
}

const sampleSegments = [
  { id: "seg-lamp", pin: "12", title: "لامپ پذیرایی", group: "پذیرایی", type: "digital_output" },
  { id: "seg-door", pin: "13", title: "قفل در ورودی", group: "حیاط", type: "digital_output" },
  { id: "seg-fan", pin: "14", title: "فن آشپزخانه", group: "آشپزخانه", type: "digital_output" },
];

const sampleComposites = [
  {
    id: "cmp-front-door",
    title: "در هوشمند ورودی",
    group: "حیاط",
    kind: "smart_door",
    hideMemberSegments: false,
    smartDoor: {
      sensorSegmentId: "seg-door-sensor",
      controlSegmentId: "seg-door",
      activeMeansOpen: true,
      actionMode: "pulse",
    },
  },
];

describe("auth/core crypto primitives", () => {
  it("hashes and verifies passwords with PBKDF2-SHA256 and random salts", async () => {
    const hashA = await hashPassword("SmartHome123");
    const hashB = await hashPassword("SmartHome123");

    assert.equal(hashA.algorithm, "PBKDF2-SHA256");
    assert.equal(hashA.iterations, 100_000);
    assert.notEqual(hashA.saltHex, hashB.saltHex);
    assert.notEqual(hashA.hashHex, hashB.hashHex);
    assert.equal(await verifyPassword("SmartHome123", hashA), true);
    assert.equal(await verifyPassword("WrongPass999", hashA), false);
  });

  it("checks sha256Hex, tokens, and constant-time equality", async () => {
    const token = generateSecureToken(16);
    assert.equal(token.length, 32);
    const digest = await sha256Hex(token);
    assert.equal(digest.length, 64);

    assert.equal(
      constantTimeEqualBytes(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3])),
      true,
    );
    assert.equal(
      constantTimeEqualBytes(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4])),
      false,
    );
    assert.equal(constantTimeEqualBytes(new Uint8Array([1, 2]), new Uint8Array([1, 2, 3])), false);
  });
});

describe("auth/core permissions & RBAC evaluation", () => {
  it("validates usernames and passwords consistently", () => {
    assert.equal(validateUsername("Boss_01"), null);
    assert.ok(validateUsername("ab") !== null);
    assert.ok(validateUsername("invalid space") !== null);

    assert.equal(validatePasswordStrength("Pass1234"), null);
    assert.ok(validatePasswordStrength("short1") !== null);
    assert.ok(validatePasswordStrength("onlyletters") !== null);
    assert.ok(validatePasswordStrength("12345678") !== null);
  });

  it("keeps owner unrestricted even if restricted permissions are passed", () => {
    const normalized = normalizeUserPermissions(
      {
        allowedViews: ["home"],
        deviceAccess: {
          mode: "allowlist",
          groups: [],
          segmentIds: [],
          compositeDeviceIds: [],
        },
        canControlOutputs: false,
        canExecuteMacros: false,
        canUseVoiceCommands: false,
        canEditHardwareConfig: false,
      },
      "owner",
    );

    assert.deepEqual(normalized, createOwnerPermissions());
  });

  it("enforces denylist and allowlist policies on pins, groups, views, and macros", () => {
    const childUser = {
      id: "u-child",
      username: "ali",
      role: "member",
      status: "active",
      profile: {
        firstName: "علی",
        lastName: "",
        displayName: "علی",
        age: 11,
        gender: "male",
        avatarDataUrl: null,
      },
      permissions: normalizeUserPermissions(
        {
          allowedViews: ["lighting"],
          deviceAccess: {
            mode: "denylist",
            groups: [],
            segmentIds: ["seg-door"],
            compositeDeviceIds: ["cmp-front-door"],
          },
          canControlOutputs: true,
          canExecuteMacros: true,
          canUseVoiceCommands: false,
          canEditHardwareConfig: false,
        },
        "member",
      ),
      createdAt: 1,
      updatedAt: 1,
      lastLoginAt: null,
    };

    assert.equal(canAccessWorkspaceView(childUser, "home"), true);
    assert.equal(canAccessWorkspaceView(childUser, "lighting"), true);
    assert.equal(canAccessWorkspaceView(childUser, "profile"), true);
    assert.equal(canAccessWorkspaceView(childUser, "users"), false);
    assert.equal(canAccessWorkspaceView(childUser, "settings"), false);

    assert.equal(canControlPinForUser(childUser, "12", sampleSegments, sampleComposites), true);
    assert.equal(canControlPinForUser(childUser, "13", sampleSegments, sampleComposites), false);
    assert.deepEqual(
      filterVisibleGroupsForUser(
        childUser,
        ["پذیرایی", "حیاط", "آشپزخانه"],
        sampleSegments,
        sampleComposites,
      ),
      ["پذیرایی", "آشپزخانه"],
    );

    const safeMacro = {
      id: "m1",
      title: "چراغ پذیرایی",
      actions: [{ actionKind: "segment", targetPin: "12" }],
    };
    const doorMacro = {
      id: "m2",
      title: "باز کردن در",
      actions: [{ actionKind: "segment", targetPin: "13" }],
    };
    const httpMacro = {
      id: "m3",
      title: "درخواست HTTP",
      actions: [{ actionKind: "http", targetPin: "" }],
    };

    assert.equal(
      canExecuteMacroForUser(childUser, safeMacro, sampleSegments, sampleComposites),
      true,
    );
    assert.equal(
      canExecuteMacroForUser(childUser, doorMacro, sampleSegments, sampleComposites),
      false,
    );
    assert.equal(
      canExecuteMacroForUser(childUser, httpMacro, sampleSegments, sampleComposites),
      false,
    );
  });
});

describe("LocalAuthVault security & multi-user isolation", () => {
  it("restores unexpired sessions after recreating the vault without storing the raw bearer", async () => {
    const storage = createMemoryVaultStorage();
    const vault = new LocalAuthVault(storage);
    const login = await vault.bootstrapOwner({
      workspaceName: "خانه تست",
      displayName: "مدیر کل",
      username: "session-owner",
      password: "SessionPassword1",
    });
    assert.equal(login.ok, true);
    const bearer = login.data?.accessToken;
    assert.ok(bearer);

    const persisted = storage.getItem("home-control-auth-vault-v1");
    assert.ok(persisted);
    assert.equal(persisted.includes(bearer), false);
    assert.equal(persisted.includes('"accessToken"'), false);

    const restoredVault = new LocalAuthVault(storage);
    assert.equal((await restoredVault.getCurrentUser(bearer)).data?.id, login.data?.user.id);
    await restoredVault.logout(bearer);
    assert.equal((await new LocalAuthVault(storage).getCurrentUser(bearer)).ok, false);
  });

  it("bootstraps one immutable owner, blocks duplicate bootstrap, and prevents escalation", async () => {
    const vault = new LocalAuthVault(createMemoryVaultStorage());
    assert.equal(vault.getStatus().initialized, false);

    const bootRes = await vault.bootstrapOwner({
      workspaceName: "خانه تست",
      displayName: "مدیر کل",
      username: "boss",
      password: "BossPassword1",
    });

    assert.equal(bootRes.ok, true);
    assert.equal(bootRes.data?.user.role, "owner");

    const secondBoot = await vault.bootstrapOwner({
      workspaceName: "تقلبی",
      displayName: "هکر",
      username: "hacker",
      password: "HackerPass1",
    });

    assert.equal(secondBoot.ok, false);

    const ownerToken = bootRes.data?.accessToken;
    const forgedOwner = await vault.createUser(ownerToken, {
      displayName: "دومین رئیس",
      username: "secondboss",
      password: "SecondPass1",
      role: "owner",
    });
    assert.equal(forgedOwner.ok, false);

    const createChild = await vault.createUser(ownerToken, {
      displayName: "فرزند",
      username: "kid1",
      password: "KidPassword1",
      role: "member",
      permissions: {
        allowedViews: ["home", "lighting"],
        deviceAccess: {
          mode: "allowlist",
          groups: ["پذیرایی"],
          segmentIds: [],
          compositeDeviceIds: [],
        },
        canControlOutputs: true,
        canExecuteMacros: false,
        canUseVoiceCommands: false,
        canEditHardwareConfig: false,
      },
    });
    assert.equal(createChild.ok, true);
    const childId = createChild.data?.id;
    assert.ok(childId);

    const promoteChild = await vault.updateUser(ownerToken, childId, { role: "owner" });
    assert.equal(promoteChild.ok, false);

    const childLogin = await vault.login({
      username: "kid1",
      password: "KidPassword1",
    });
    assert.equal(childLogin.ok, true);
    const childToken = childLogin.data?.accessToken;
    assert.ok(childToken);

    const nonOwnerListUsers = await vault.listUsers(childToken);
    assert.equal(nonOwnerListUsers.ok, false);

    const auditLogs = await vault.getAuditLogs(ownerToken);
    assert.equal(auditLogs.ok, true);
    assert.ok(
      auditLogs.data?.some(
        (entry) => entry.action === "access.denied" && entry.actorUsername === "kid1",
      ),
    );
  });

  it("persists a device-local workspace choice and can explicitly clear it", async () => {
    const storage = createMemoryVaultStorage();
    const vault = new LocalAuthVault(storage);
    const bootstrap = await vault.bootstrapOwner(
      {
        workspaceName: "خانه محلی",
        displayName: "مدیر محلی",
        username: "local-owner",
        password: "LocalOwner123",
      },
      { localOnly: true },
    );

    assert.equal(bootstrap.ok, true);
    assert.equal(bootstrap.data?.localOnly, true);
    assert.equal(new LocalAuthVault(storage).getStatus().localOnly, true);

    await new LocalAuthVault(storage).setLocalOnlyMode(false);
    assert.equal(new LocalAuthVault(storage).getStatus().localOnly, false);
  });

  it("persists local-first mode before the first device owner exists", async () => {
    const storage = createMemoryVaultStorage();
    const vault = new LocalAuthVault(storage);

    assert.equal(vault.getStatus().initialized, false);
    assert.equal(vault.getStatus().localOnly, false);

    await vault.setLocalOnlyMode(true);

    assert.equal(new LocalAuthVault(storage).getStatus().initialized, false);
    assert.equal(new LocalAuthVault(storage).getStatus().localOnly, true);

    await new LocalAuthVault(storage).setLocalOnlyMode(false);
    assert.equal(new LocalAuthVault(storage).getStatus().localOnly, false);
  });

  it("rejects a local-first transition when the device storage refuses to persist it", async () => {
    const storage = {
      getItem: () => null,
      setItem: () => false,
    };
    const vault = new LocalAuthVault(storage);

    await assert.rejects(() => vault.setLocalOnlyMode(true));
    assert.equal(vault.getStatus().localOnly, false);
  });

  it("keeps a legacy device vault local-only unless the user explicitly selects Worker auth", async () => {
    const storage = createMemoryVaultStorage();
    const storageKey = "legacy-device-auth-vault";
    const legacyVault = new LocalAuthVault(storage, storageKey);
    const bootstrap = await legacyVault.bootstrapOwner({
      workspaceName: "خانه قدیمی",
      displayName: "مدیر خانه",
      username: "legacy-owner",
      password: "LegacyOwner123",
    });
    assert.equal(bootstrap.ok, true);

    const legacyDocument = JSON.parse(storage.getItem(storageKey));
    delete legacyDocument.localOnly;
    storage.setItem(storageKey, JSON.stringify(legacyDocument));

    const deviceVault = new LocalAuthVault(storage, storageKey, true);
    assert.equal(deviceVault.getStatus().localOnly, true);

    await deviceVault.setLocalOnlyMode(false);
    assert.equal(new LocalAuthVault(storage, storageKey, true).getStatus().localOnly, false);
  });

  it("enforces login brute-force lockout, account suspension, and per-user preferences isolation", async () => {
    const vault = new LocalAuthVault(createMemoryVaultStorage());
    const bootRes = await vault.bootstrapOwner({
      workspaceName: "شرکت آلفا",
      displayName: "مدیرعامل",
      username: "ceo",
      password: "CeoPassword1",
    });
    const ownerToken = bootRes.data?.accessToken;

    const staffRes = await vault.createUser(ownerToken, {
      displayName: "همکار",
      username: "staff1",
      password: "StaffPassword1",
      role: "manager",
    });
    const staffId = staffRes.data?.id;
    assert.ok(staffId);

    for (let i = 0; i < 4; i += 1) {
      const badTry = await vault.login({ username: "staff1", password: "WrongPassword9" });
      assert.equal(badTry.ok, false);
      assert.equal(badTry.retryAfterSeconds, undefined);
    }

    const fifthBadTry = await vault.login({ username: "staff1", password: "WrongPassword9" });
    assert.equal(fifthBadTry.ok, false);
    assert.ok((fifthBadTry.retryAfterSeconds ?? 0) >= 25);

    const blockedGoodTry = await vault.login({ username: "staff1", password: "StaffPassword1" });
    assert.equal(blockedGoodTry.ok, false);
    assert.ok((blockedGoodTry.retryAfterSeconds ?? 0) > 0);

    // Owner saves own preferences separately from another user
    const ownerPrefs = {
      version: 1,
      updatedAt: Date.now(),
      groupsOrder: ["پذیرایی", "حیاط"],
      segmentOrderByGroup: {},
      groupConfigs: {},
      groupsCols: 2,
      workspaceDisplayMode: "grid",
      themePreset: "midnight",
      themeOverrides: {},
      isDark: true,
      accent3: "#111111",
      accent4: "#222222",
      accent4Secondary: "#333333",
      accent4CycleEnabled: false,
      darkBlackness: 70,
      lightWhiteness: 70,
      animationsEnabled: true,
      showSegmentSettingsMenus: true,
      segmentPersonalizations: {},
      groupPersonalizations: {},
      themeTransitionVariant: "circle",
      headerTitle: "داشبورد مدیرعامل",
      selectedFont: "kalameh",
      isSidebarCollapsed: false,
      manualSaveMode: false,
      hapticsEnabled: true,
      wakeLockEnabled: false,
      sliderStyle: "default",
      savedTrellisLayouts: [],
    };
    assert.equal((await vault.saveUserPreferences(ownerToken, ownerPrefs)).ok, true);

    const suspendRes = await vault.updateUser(ownerToken, staffId, { status: "suspended" });
    assert.equal(suspendRes.ok, true);
    assert.equal(suspendRes.data?.status, "suspended");

    const ownerFetchedPrefs = await vault.getUserPreferences(ownerToken);
    assert.equal(ownerFetchedPrefs.data?.headerTitle, "داشبورد مدیرعامل");
  });
});

describe("Cloudflare auth ticket recovery", () => {
  it("keeps a Worker ticket when auth status fell back because the Worker was unavailable", async () => {
    const workerUrl = "https://home-control-auth-test.example.workers.dev";
    setCloudflareWorkerUrl(workerUrl);

    const restored = await restoreAuthSession(
      {
        backend: "cloudflare",
        accessToken: "valid-looking-worker-ticket",
        expiresAt: Date.now() + 60_000,
        userId: "worker-user-1",
      },
      {
        backend: "local",
        authEnabled: false,
        initialized: false,
        workspaceName: "خانه هوشمند",
        requiresSetupKey: false,
        localOnly: true,
        offlineReason: "server_unavailable",
      },
      workerUrl,
    );

    assert.equal(restored, "unavailable");
  });
});

describe("offline Cloudflare account cache", () => {
  it("stores a salted local credential and allows same-device offline login", async () => {
    const storage = createMemoryVaultStorage();
    const vault = new LocalAuthVault(storage);
    const password = "RemoteLegacyPassword";
    const remoteOwner = {
      id: "remote-owner-01",
      username: "remoteowner",
      role: "owner",
      status: "active",
      profile: {
        firstName: "مدیر",
        lastName: "سامانه",
        displayName: "مدیر سامانه",
        age: null,
        gender: "",
        avatarDataUrl: null,
      },
      permissions: createOwnerPermissions(),
      createdAt: 100,
      updatedAt: 200,
      lastLoginAt: null,
    };

    await vault.cacheRemoteAccount(
      { username: "RemoteOwner", password },
      remoteOwner,
      "خانه آفلاین",
    );

    const storedVault = storage.getItem("home-control-auth-vault-v1");
    assert.ok(storedVault);
    assert.equal(storedVault.includes(password), false);
    assert.equal(storedVault.includes("accessToken"), false);

    const offlineLogin = await vault.login({ username: "remoteowner", password });
    assert.equal(offlineLogin.ok, true);
    assert.equal(offlineLogin.data?.backend, "local");
    assert.equal(offlineLogin.data?.user.id, remoteOwner.id);
    assert.equal(offlineLogin.data?.user.role, "owner");
    assert.equal(offlineLogin.data?.user.permissions.canControlOutputs, true);

    await vault.updateCachedRemotePassword(remoteOwner.id, "ChangedLegacyPassword");
    assert.equal(
      (
        await vault.login({
          username: "remoteowner",
          password: "ChangedLegacyPassword",
        })
      ).ok,
      true,
    );
    assert.equal((await vault.login({ username: "remoteowner", password })).ok, false);

    const wrongPassword = await vault.login({
      username: "remoteowner",
      password: "WrongPassword123",
    });
    assert.equal(wrongPassword.ok, false);
  });

  it("keeps offline credentials isolated between different Worker vaults", async () => {
    const storage = createMemoryVaultStorage();
    const workerA = new LocalAuthVault(storage, "home-control-auth-vault-v1:worker-a");
    const workerB = new LocalAuthVault(storage, "home-control-auth-vault-v1:worker-b");
    const makeRemoteUser = (id, username) => ({
      id,
      username,
      role: "member",
      status: "active",
      profile: {
        firstName: username,
        lastName: "",
        displayName: username,
        age: null,
        gender: "",
        avatarDataUrl: null,
      },
      permissions: normalizeUserPermissions(undefined, "member"),
      createdAt: 100,
      updatedAt: 100,
      lastLoginAt: null,
    });

    await workerA.cacheRemoteAccount(
      { username: "workerusera", password: "WorkerPassA1" },
      makeRemoteUser("worker-a-user", "workerusera"),
      "خانه A",
    );
    await workerB.cacheRemoteAccount(
      { username: "workeruserb", password: "WorkerPassB1" },
      makeRemoteUser("worker-b-user", "workeruserb"),
      "خانه B",
    );

    assert.equal(
      (await workerA.login({ username: "workerusera", password: "WorkerPassA1" })).ok,
      true,
    );
    assert.equal(
      (await workerA.login({ username: "workeruserb", password: "WorkerPassB1" })).ok,
      false,
    );
    assert.equal(
      (await workerB.login({ username: "workeruserb", password: "WorkerPassB1" })).ok,
      true,
    );
  });

  it("removes a cached account after an authoritative Worker snapshot suspends it", async () => {
    const vault = new LocalAuthVault(createMemoryVaultStorage());
    const remoteOwner = {
      id: "remote-owner-02",
      username: "remoteowner2",
      role: "owner",
      status: "active",
      profile: {
        firstName: "مدیر",
        lastName: "",
        displayName: "مدیر",
        age: null,
        gender: "",
        avatarDataUrl: null,
      },
      permissions: createOwnerPermissions(),
      createdAt: 100,
      updatedAt: 100,
      lastLoginAt: null,
    };

    await vault.cacheRemoteAccount(
      { username: remoteOwner.username, password: "RemoteOwner123" },
      remoteOwner,
      "خانه تست",
    );
    vault.syncCachedRemoteUsers([{ ...remoteOwner, status: "suspended" }]);

    const suspendedLogin = await vault.login({
      username: remoteOwner.username,
      password: "RemoteOwner123",
    });
    assert.equal(suspendedLogin.ok, false);
    assert.equal(vault.getStatus().initialized, false);
  });
});

describe("authSessionBridge helpers", () => {
  it("tracks active bridge snapshot, bearer token, expiry hook, and RBAC checks", () => {
    let expiredCalls = 0;
    registerAuthSessionExpiredHandler(() => {
      expiredCalls += 1;
    });

    setAuthBearerToken("token-abc");
    setActiveAuthBackend("local");
    assert.equal(getAuthBearerToken(), "token-abc");
    assert.equal(getActiveAuthBackend(), "local");
    notifyAuthSessionExpired();
    assert.equal(expiredCalls, 1);

    setActiveAuthUserSnapshot({
      id: "u1",
      username: "member1",
      displayName: "عضو اول",
      role: "member",
      status: "active",
      permissions: {
        allowedViews: ["home", "lighting"],
        deviceAccess: {
          mode: "allowlist",
          groups: ["پذیرایی"],
          segmentIds: [],
          compositeDeviceIds: [],
        },
        canControlOutputs: true,
        canExecuteMacros: true,
        canUseVoiceCommands: false,
        canEditHardwareConfig: false,
      },
    });

    const snap = getActiveAuthUserSnapshot();
    assert.equal(canBridgeUserView(snap, "lighting"), true);
    assert.equal(canBridgeUserView(snap, "users"), false);
    assert.equal(canBridgeUserControlPin(snap, "12", sampleSegments, sampleComposites), true);
    assert.equal(canBridgeUserControlPin(snap, "13", sampleSegments, sampleComposites), false);
    assert.equal(
      canBridgeUserExecuteMacro(
        snap,
        { actions: [{ actionKind: "segment", targetPin: "13" }] },
        sampleSegments,
        sampleComposites,
      ),
      false,
    );
    assert.deepEqual(
      filterVisibleBridgeGroups(
        snap,
        ["پذیرایی", "حیاط", "آشپزخانه"],
        sampleSegments,
        sampleComposites,
      ),
      ["پذیرایی"],
    );

    // Cleanup global singleton state so other tests stay isolated
    registerAuthSessionExpiredHandler(null);
    setAuthBearerToken(null);
    setActiveAuthBackend(null);
    setActiveAuthUserSnapshot(null);
  });
});

function createMemorySessionStorage(initial = {}) {
  const data = new Map(Object.entries(initial));

  return {
    get length() {
      return data.size;
    },
    key: (index) => Array.from(data.keys())[index] ?? null,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => {
      data.set(key, String(value));
    },
    removeItem: (key) => {
      data.delete(key);
    },
    clear: () => {
      data.clear();
    },
  };
}

function createFakeAuthKeyIdbFactory() {
  const stores = new Map();
  let version = 0;

  const db = {
    objectStoreNames: {
      contains: (name) => stores.has(name),
    },
    onversionchange: null,
    close: () => {},
    createObjectStore: (name) => {
      const storeMap = new Map();
      stores.set(name, storeMap);

      return storeMap;
    },
    transaction: (storeName) => {
      const targetStore = stores.get(storeName);
      let hasExplicitRequest = false;

      const tx = {
        error: null,
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore: () => ({
          get: (key) => {
            hasExplicitRequest = true;
            const req = {
              result: undefined,
              error: null,
              onsuccess: null,
              onerror: null,
            };

            queueMicrotask(() => {
              req.result = targetStore.get(key);
              req.onsuccess?.();
              queueMicrotask(() => tx.oncomplete?.());
            });

            return req;
          },
          put: (value, key) => {
            targetStore.set(key, value);
          },
          delete: (key) => {
            targetStore.delete(key);
          },
        }),
      };

      queueMicrotask(() => {
        if (!hasExplicitRequest) {
          tx.oncomplete?.();
        }
      });

      return tx;
    },
  };

  return {
    stores,
    factory: {
      open: (_name, requestedVersion = 1) => {
        const req = {
          result: db,
          error: null,
          onupgradeneeded: null,
          onsuccess: null,
          onerror: null,
          onblocked: null,
        };

        queueMicrotask(() => {
          if (requestedVersion > version) {
            version = requestedVersion;
            req.onupgradeneeded?.();
          }

          req.onsuccess?.();
        });

        return req;
      },
    },
  };
}

describe("persistent encrypted auth session ticket (IndexedDB)", () => {
  it("persists sealed session across sessionStorage clears, rejects wrong Worker URL or expiry, migrates legacy sessionStorage, and clears on logout", async () => {
    const idb = createFakeAuthKeyIdbFactory();
    const sessionStorage = createMemorySessionStorage();
    const overrides = {
      indexedDbFactory: idb.factory,
      cryptoApi: globalThis.crypto,
      legacyStorage: sessionStorage,
    };

    const workerA = "https://worker-a.example.workers.dev";
    const workerB = "https://worker-b.example.workers.dev";
    const sampleUser = {
      id: "usr-persist-1",
      username: "persistent",
      role: "owner",
      status: "active",
      profile: {
        firstName: "کاربر",
        lastName: "ثابت",
        displayName: "کاربر ثابت",
        age: null,
        gender: "",
        avatarDataUrl: null,
      },
      permissions: createOwnerPermissions(),
      createdAt: 100,
      updatedAt: 100,
      lastLoginAt: 100,
    };
    const session = {
      backend: "cloudflare",
      accessToken: "bearer-persistent-token-123456",
      expiresAt: Date.now() + 365 * 24 * 60 * 60 * 1000,
      user: sampleUser,
    };

    const sealed = await sealTabSession(session, workerA, overrides);
    assert.ok(sealed);
    await saveTabSession(sealed, overrides);

    // Ensure sessionStorage does NOT hold the ticket (only IndexedDB holds ciphertext + non-exportable CryptoKey).
    assert.equal(sessionStorage.length, 0);
    assert.equal(idb.stores.get("tickets")?.size, 1);
    assert.equal(idb.stores.get("keys")?.size, 1);

    // Simulate closing the browser / app and clearing ephemeral sessionStorage.
    sessionStorage.clear();
    const restored = await readTabSession(workerA, overrides);
    assert.deepEqual(restored, {
      backend: "cloudflare",
      accessToken: session.accessToken,
      expiresAt: session.expiresAt,
      userId: sampleUser.id,
    });

    // Changed Worker URL fails AES-GCM AAD verification.
    assert.equal(await readTabSession(workerB, overrides), null);

    // Logout removes the persisted ticket cleanly.
    await saveTabSession(null, overrides);
    assert.equal(idb.stores.get("tickets")?.size, 0);
    assert.equal(await readTabSession(workerA, overrides), null);

    // Legacy sessionStorage ticket migrates into IndexedDB and is deleted from sessionStorage.
    sessionStorage.setItem("home-control:tab-session-v1", sealed);
    const migrated = await readTabSession(workerA, overrides);
    assert.equal(migrated?.accessToken, session.accessToken);
    assert.equal(sessionStorage.getItem("home-control:tab-session-v1"), null);
    assert.equal(idb.stores.get("tickets")?.size, 1);

    // Expired ticket is rejected.
    const expiredSealed = await sealTabSession(
      { ...session, expiresAt: Date.now() - 1000 },
      workerA,
      overrides,
    );
    assert.ok(expiredSealed);
    await saveTabSession(expiredSealed, overrides);
    assert.equal(await readTabSession(workerA, overrides), null);

    const localOnlySession = { ...session, backend: "local", localOnly: true };
    const localOnlySealed = await sealTabSession(localOnlySession, workerA, overrides);
    assert.ok(localOnlySealed);
    await saveTabSession(localOnlySealed, overrides);
    assert.deepEqual(await readTabSession(workerB, overrides), {
      backend: "local",
      accessToken: localOnlySession.accessToken,
      expiresAt: localOnlySession.expiresAt,
      userId: sampleUser.id,
    });
  });
});

describe("LocalAuthVault sliding renewal and offline cached restoration", () => {
  it("renews expiring sessions past half-life and restores active cached accounts without exposing revoked ones", async () => {
    const storage = createMemoryVaultStorage();
    const storageKey = "home-control-auth-vault-v1";
    const vault = new LocalAuthVault(storage, storageKey);
    const boot = await vault.bootstrapOwner({
      workspaceName: "خانه تست",
      displayName: "مدیر",
      username: "slidingowner",
      password: "SlidingPassword1",
    });
    assert.equal(boot.ok, true);
    const token = boot.data?.accessToken;
    assert.ok(token);

    // Fast-forward stored expiry into the second half of the 365-day window to trigger sliding renewal.
    const parsedDoc = JSON.parse(storage.getItem(storageKey));
    const originalDeadline = parsedDoc.users[0].sessions[0].expiresAt;
    assert.ok(originalDeadline - Date.now() > 360 * 24 * 60 * 60 * 1000);
    const nearExpiry = Date.now() + 30 * 24 * 60 * 60 * 1000;
    parsedDoc.users[0].sessions[0].expiresAt = nearExpiry;
    storage.setItem(storageKey, JSON.stringify(parsedDoc));

    const restored = await vault.restoreSession(token);
    assert.equal(restored.ok, true);
    assert.ok((restored.data?.expiresAt ?? 0) > nearExpiry);
    assert.ok((restored.data?.expiresAt ?? 0) - Date.now() > 360 * 24 * 60 * 60 * 1000);

    // Cached Cloudflare account can restore an offline local session while active, and stops once suspended.
    const remoteStorage = createMemoryVaultStorage();
    const remoteVault = new LocalAuthVault(remoteStorage);
    const cachedUser = {
      id: "remote-cached-1",
      username: "cachedmember",
      role: "member",
      status: "active",
      profile: {
        firstName: "کاربر",
        lastName: "آفلاین",
        displayName: "کاربر آفلاین",
        age: null,
        gender: "",
        avatarDataUrl: null,
      },
      permissions: normalizeUserPermissions(undefined, "member"),
      createdAt: 100,
      updatedAt: 100,
      lastLoginAt: null,
    };

    await remoteVault.cacheRemoteAccount(
      { username: "cachedmember", password: "CachedPassword1" },
      cachedUser,
      "خانه آفلاین",
    );

    const offlineSession = await remoteVault.restoreCachedSession(cachedUser.id);
    assert.ok(offlineSession);
    assert.equal(offlineSession.backend, "local");
    assert.equal(offlineSession.user.id, cachedUser.id);
    assert.equal(await remoteVault.restoreCachedSession("unknown-user-id"), null);

    remoteVault.updateCachedRemoteUser({ ...cachedUser, status: "suspended" });
    assert.equal(await remoteVault.restoreCachedSession(cachedUser.id), null);
  });
});
