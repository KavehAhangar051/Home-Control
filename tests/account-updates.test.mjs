import assert from "node:assert/strict";
import { it } from "node:test";
import { useAuthStore } from "../features/auth/hooks/useAuthStore.ts";
import { createOwnerPermissions } from "../features/auth/core/permissions.ts";
import { setCloudflareWorkerUrl } from "../features/iot/services/cloudflare/config.ts";
import {
  getActiveAuthUserSnapshot,
  setActiveAuthBackend,
  setActiveAuthUserSnapshot,
  setAuthBearerToken,
} from "../lib/authSessionBridge.ts";

it("routes profile and admin updates separately and publishes only successful account changes", async (t) => {
  const root = "https://example.workers.dev";
  const initial = useAuthStore.getState();
  const owner = {
    id: "owner",
    username: "owner",
    status: "active",
    role: "owner",
    permissions: createOwnerPermissions(),
    profile: { displayName: "Owner" },
  };
  const other = { ...owner, id: "other/user", username: "other" };
  const changed = { ...owner, profile: { displayName: "Updated" } };
  const calls = [];
  const responses = [{ user: changed }, { user: { ...other, status: "suspended" } }, {}];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, init.method, JSON.parse(init.body)]);
    return Response.json(responses.shift());
  });
  t.after(() => {
    useAuthStore.setState(initial, true);
    setActiveAuthBackend(null);
    setActiveAuthUserSnapshot(null);
    setAuthBearerToken(null);
    setCloudflareWorkerUrl("");
  });
  setCloudflareWorkerUrl(root);
  setActiveAuthBackend("cloudflare");
  setAuthBearerToken("session");
  useAuthStore.setState({
    users: [owner, other],
    session: {
      user: owner,
      backend: "cloudflare",
      accessToken: "session",
      expiresAt: Date.now() + 60000,
    },
  });
  const profile = { target: "profile", input: { firstName: "Updated", lastName: "" } };
  const admin = { target: "user", userId: other.id, input: { status: "suspended" } };
  assert.equal((await initial.updateUser(profile)).ok, true);
  assert.equal((await initial.updateUser(admin)).ok, true);
  const saved = useAuthStore.getState();
  assert.deepEqual(saved.session.user, changed);
  assert.equal(saved.users[1].status, "suspended");
  assert.equal(getActiveAuthUserSnapshot().displayName, "Updated");
  assert.equal((await initial.updateUser(profile)).ok, false);
  assert.equal(useAuthStore.getState(), saved);
  assert.deepEqual(calls, [
    [`${root}/me/profile`, "PUT", profile.input],
    [`${root}/users/other%2Fuser`, "PATCH", admin.input],
    [`${root}/me/profile`, "PUT", profile.input],
  ]);
});
