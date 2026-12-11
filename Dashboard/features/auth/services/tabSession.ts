import * as v from "valibot";
import type { AuthSession } from "../types";

const TAB_SESSION_KEY = "home-control:tab-session-v1";
const IV_LENGTH = 12;
const encoder = new TextEncoder();
const ticketSchema = v.object({
  backend: v.picklist(["cloudflare", "local"]),
  accessToken: v.pipe(v.string(), v.nonEmpty(), v.maxLength(4096), v.regex(/^\S+$/)),
  expiresAt: v.pipe(v.number(), v.safeInteger()),
  userId: v.pipe(v.string(), v.nonEmpty()),
});

export type TabSession = v.InferOutput<typeof ticketSchema>;

/**
 * IndexedDB can clone a non-exportable CryptoKey, unlike the JSON KV / backup paths.
 * Only the tab holds the ciphertext. This does not protect against same-origin script execution.
 */
async function getSessionKey(): Promise<CryptoKey> {
  const initialKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);

  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open("home-control-auth-keys", 1);
    // The upgrade transaction is exclusive, including when two tabs sign in at once.
    request.onupgradeneeded = () => {
      request.result.createObjectStore("keys").add(initialKey, TAB_SESSION_KEY);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Session key storage is blocked"));
    request.onsuccess = () => {
      const db = request.result;
      try {
        const read = db.transaction("keys").objectStore("keys").get(TAB_SESSION_KEY);
        read.onsuccess = () => resolve(read.result);
        read.onerror = () => reject(read.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

/** Bind the original token and deadline to the exact normalized endpoint, never to a cached role. */
export async function sealTabSession(
  session: AuthSession,
  workerUrl: string,
): Promise<string | null> {
  try {
    const ticket: TabSession = {
      backend: session.backend,
      accessToken: session.accessToken,
      expiresAt: session.expiresAt,
      userId: session.user.id,
    };
    const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
    const encrypted = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: encoder.encode(workerUrl) },
      await getSessionKey(),
      encoder.encode(JSON.stringify(ticket)),
    );

    return btoa(String.fromCharCode(...iv, ...new Uint8Array(encrypted)));
  } catch {
    // Keep login memory-only if the browser cannot seal the token.
    return null;
  }
}

export function saveTabSession(sealed: string | null): void {
  try {
    window.sessionStorage.removeItem(TAB_SESSION_KEY);
    if (sealed) window.sessionStorage.setItem(TAB_SESSION_KEY, sealed);
  } catch {
    // Storage may be disabled by the browser or WebView.
  }
}

export async function readTabSession(workerUrl: string): Promise<TabSession | null> {
  try {
    const sealed = window.sessionStorage.getItem(TAB_SESSION_KEY);
    if (!sealed) return null;

    const bytes = Uint8Array.from(atob(sealed), (char) => char.charCodeAt(0));
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes.slice(0, IV_LENGTH), additionalData: encoder.encode(workerUrl) },
      await getSessionKey(),
      bytes.slice(IV_LENGTH),
    );
    const parsed = v.safeParse(ticketSchema, JSON.parse(new TextDecoder().decode(decrypted)));

    return parsed.success && parsed.output.expiresAt > Date.now() ? parsed.output : null;
  } catch {
    // A changed Worker, damaged data or unavailable storage must never unlock the workspace.
    return null;
  }
}
