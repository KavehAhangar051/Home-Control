/**
 * @file utils/auth-crypto.ts
 * Web Crypto PBKDF2-SHA256 (100,000 iterations), SHA-256 token hashing,
 * constant-time comparisons, and dashboard-matched credential validators.
 */

export const PBKDF2_ITERATIONS = 100_000;
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours (43_200_000 ms)
const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;

export interface StoredPasswordHash {
	algorithm: "PBKDF2-SHA256";
	iterations: number;
	salt: string;
	hash: string;
}

function bytesToHex(bytes: Uint8Array): string {
	let hex = "";
	for (let i = 0; i < bytes.length; i++) {
		hex += bytes[i].toString(16).padStart(2, "0");
	}
	return hex;
}

function hexToBytes(hex: string): Uint8Array {
	if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
		return new Uint8Array(0);
	}
	const out = new Uint8Array(hex.length / 2);
	for (let i = 0; i < out.length; i++) {
		out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
	}
	return out;
}

export function constantTimeEqualBytes(left: Uint8Array, right: Uint8Array): boolean {
	if (left.length !== right.length) {
		return false;
	}
	let diff = 0;
	for (let i = 0; i < left.length; i++) {
		diff |= left[i] ^ right[i];
	}
	return diff === 0;
}

export function constantTimeEqualStrings(left: string, right: string): boolean {
	const encoder = new TextEncoder();
	const leftBytes = encoder.encode(left);
	const rightBytes = encoder.encode(right);
	if (leftBytes.length !== rightBytes.length) {
		// Run dummy loop over leftBytes to avoid short-circuiting immediately
		let dummy = leftBytes.length ^ rightBytes.length;
		for (let i = 0; i < leftBytes.length; i++) {
			dummy |= leftBytes[i] ^ leftBytes[i];
		}
		return dummy === 0 && false;
	}
	return constantTimeEqualBytes(leftBytes, rightBytes);
}

async function derivePbkdf2Bytes(
	password: string,
	salt: Uint8Array,
	iterations: number
): Promise<Uint8Array> {
	const encoder = new TextEncoder();
	const keyMaterial = await crypto.subtle.importKey(
		"raw",
		encoder.encode(password),
		{ name: "PBKDF2" },
		false,
		["deriveBits"]
	);
	const saltBuffer = new Uint8Array(salt).buffer;
	const bits = await crypto.subtle.deriveBits(
		{
			name: "PBKDF2",
			salt: saltBuffer,
			iterations,
			hash: "SHA-256",
		},
		keyMaterial,
		256
	);
	return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<StoredPasswordHash> {
	const salt = new Uint8Array(16);
	crypto.getRandomValues(salt);
	const derived = await derivePbkdf2Bytes(password, salt, PBKDF2_ITERATIONS);
	return {
		algorithm: "PBKDF2-SHA256",
		iterations: PBKDF2_ITERATIONS,
		salt: bytesToHex(salt),
		hash: bytesToHex(derived),
	};
}

export async function verifyPassword(
	password: string,
	stored: StoredPasswordHash
): Promise<boolean> {
	if (
		!stored ||
		stored.algorithm !== "PBKDF2-SHA256" ||
		typeof stored.salt !== "string" ||
		typeof stored.hash !== "string" ||
		!Number.isInteger(stored.iterations) ||
		stored.iterations < 1
	) {
		return false;
	}
	const salt = hexToBytes(stored.salt);
	const expected = hexToBytes(stored.hash);
	if (salt.length === 0 || expected.length === 0) return false;
	const derived = await derivePbkdf2Bytes(password, salt, stored.iterations);
	return constantTimeEqualBytes(derived, expected);
}

export function generateAccessToken(): string {
	const bytes = new Uint8Array(32);
	crypto.getRandomValues(bytes);
	return bytesToHex(bytes);
}

export async function sha256Hex(value: string): Promise<string> {
	const data = new TextEncoder().encode(value);
	const digest = await crypto.subtle.digest("SHA-256", data);
	return bytesToHex(new Uint8Array(digest));
}

export function normalizeUsername(raw: unknown): string {
	return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

export function validateUsername(raw: unknown): string | null {
	const normalized = normalizeUsername(raw);
	if (!normalized) {
		return "نام کاربری را وارد کنید.";
	}
	if (!USERNAME_PATTERN.test(normalized)) {
		return "نام کاربری باید ۳ تا ۳۲ کاراکتر شامل حروف انگلیسی، عدد، نقطه، خط تیره یا زیرخط باشد.";
	}
	return null;
}

export function validatePasswordStrength(password: unknown): string | null {
	if (typeof password !== "string" || password.length < 8) {
		return "رمز عبور باید حداقل ۸ کاراکتر باشد.";
	}
	if (password.length > 128) {
		return "رمز عبور نباید بیشتر از ۱۲۸ کاراکتر باشد.";
	}
	const hasLetter = /[A-Za-z\u0600-\u06FF]/.test(password);
	const hasDigit = /\d/.test(password);
	if (!hasLetter || !hasDigit) {
		return "رمز عبور باید حداقل شامل یک حرف و یک عدد باشد.";
	}
	return null;
}
