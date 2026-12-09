/**
 * Augment global Worker Env with optional Wrangler secrets so `npx wrangler types`
 * can regenerate worker-configuration.d.ts without stripping secret typings.
 */
interface Env {
	ADMIN_SETUP_KEY?: string;
	ESP_DEVICE_KEY?: string;
}
