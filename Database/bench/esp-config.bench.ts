import { test } from "vitest";
import { buildEspConfigText } from "../src/utils/esp-config";
import { createFakeEnv, createHomeConfig } from "./fixtures";

const env = createFakeEnv();
const rawConfig = JSON.stringify(createHomeConfig());

// Local references skip the module runner's export getters on every call.
const _buildEspConfigText = buildEspConfigText;

test("esp-config", async ({ bench }) => {
	await bench("buildEspConfigText (50 segments, rules, aux nodes)", async () => {
		await _buildEspConfigText(env, rawConfig);
	}).run();
});
