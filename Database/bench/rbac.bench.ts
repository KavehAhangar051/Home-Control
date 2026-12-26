import { test } from "vitest";
import { canControlPinForUser, extractConfigSegmentsAndDevices, sanitizeConfigForUser } from "../src/utils/rbac";
import { createHomeConfig, createMemberUser } from "./fixtures";

const config = createHomeConfig();
const member = createMemberUser();
const { segments, compositeDevices } = extractConfigSegmentsAndDevices(config);
const batchPins = Array.from({ length: 32 }, (_, i) => String(i));

// Local references skip the module runner's export getters on every call.
const _canControlPinForUser = canControlPinForUser;
const _sanitizeConfigForUser = sanitizeConfigForUser;

test("rbac", async ({ bench }) => {
	await bench("sanitizeConfigForUser (member, allowlist)", () => {
		_sanitizeConfigForUser(config, member);
	}).run();

	await bench("canControlPinForUser (32-pin batch, member)", () => {
		let allowed = 0;
		for (const pin of batchPins) {
			if (_canControlPinForUser(member, pin, segments, compositeDevices)) allowed++;
		}
		return allowed;
	}).run();
});
