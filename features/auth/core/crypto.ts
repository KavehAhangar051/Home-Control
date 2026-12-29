const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTE_LENGTH = 16;
const DERIVED_KEY_BITS = 256;

export interface PasswordHashRecord {
  algorithm: "PBKDF2-SHA256";
  iterations: number;
  saltHex: string;
  hashHex: string;
}

function getCryptoApi(): Crypto {
  const api = globalThis.crypto;

  if (!api || !api.subtle) {
    throw new Error("Web Crypto API is unavailable in this runtime environment.");
  }

  return api;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";

  for (let i = 0; i < bytes.length; i += 1) {
    out += (bytes[i] ?? 0).toString(16).padStart(2, "0");
  }

  return out;
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim();

  if (clean.length === 0 || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    return new Uint8Array(new ArrayBuffer(0));
  }

  const buffer = new ArrayBuffer(clean.length / 2);
  const bytes = new Uint8Array(buffer);

  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }

  return bytes;
}

/**
 * Constant-time equality comparison for equal-length byte arrays.
 * Avoids early exits that could leak hash bytes via timing side channels.
 */
export function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length === 0 || a.length !== b.length) return false;

  let diff = 0;

  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i]! ^ b[i]!;
  }

  return diff === 0;
}

export function generateSecureToken(byteLength = 32): string {
  const api = getCryptoApi();
  const bytes = new Uint8Array(byteLength);
  api.getRandomValues(bytes);

  return bytesToHex(bytes);
}

export async function sha256Hex(value: string): Promise<string> {
  const api = getCryptoApi();
  const data = new TextEncoder().encode(value);
  const digest = await api.subtle.digest("SHA-256", data);

  return bytesToHex(new Uint8Array(digest));
}

export async function hashPassword(
  password: string,
  saltHex?: string,
  iterations = PBKDF2_ITERATIONS,
): Promise<PasswordHashRecord> {
  const api = getCryptoApi();
  let salt: Uint8Array<ArrayBuffer>;

  if (saltHex) {
    salt = hexToBytes(saltHex);
  } else {
    salt = new Uint8Array(new ArrayBuffer(SALT_BYTE_LENGTH));
    api.getRandomValues(salt);
  }

  const keyMaterial = await api.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );

  const derivedBits = await api.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    DERIVED_KEY_BITS,
  );

  return {
    algorithm: "PBKDF2-SHA256",
    iterations,
    saltHex: bytesToHex(salt),
    hashHex: bytesToHex(new Uint8Array(derivedBits)),
  };
}

export async function verifyPassword(
  password: string,
  record: PasswordHashRecord,
): Promise<boolean> {
  if (
    record.algorithm !== "PBKDF2-SHA256" ||
    !Number.isInteger(record.iterations) ||
    record.iterations < 10_000
  ) {
    return false;
  }

  const expected = hexToBytes(record.hashHex);

  if (expected.length === 0) return false;

  const candidate = await hashPassword(password, record.saltHex, record.iterations);
  const candidateBytes = hexToBytes(candidate.hashHex);

  return constantTimeEqualBytes(expected, candidateBytes);
}
