/**
 * Augment global Worker Env with optional Wrangler secrets so `npx wrangler types`
 * can regenerate worker-configuration.d.ts without stripping secret typings.
 */
interface Env {
	ADMIN_SETUP_KEY?: string;
	ESP_DEVICE_KEY?: string;
	VAPID_PUBLIC_KEY?: string;
	VAPID_PRIVATE_KEY?: string;
	VAPID_SUBJECT?: string;
	FCM_PROJECT_ID?: string;
	FCM_CLIENT_EMAIL?: string;
	FCM_PRIVATE_KEY?: string;
}
