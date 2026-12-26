import * as v from "valibot";
import type { AuthSession } from "../types";

const AUTH_KEYS_DB_NAME = "home-control-auth-keys";
const AUTH_KEYS_DB_VERSION = 2;
const KEYS_STORE_NAME = "keys";
const TICKETS_STORE_NAME = "tickets";
const SESSION_KEY_ENTRY_ID = "home-control:tab-session-v1";
const PERSISTED_SESSION_KEY = "home-control:persisted-session-v1";
const LEGACY_TAB_SESSION_KEY = "home-control:tab-session-v1";
const IV_LENGTH = 12;
const encoder = new TextEncoder();

const nonEmptyStringSchema = v.pipe(v.string(), v.nonEmpty());

const ticketSchema = v.object({
  backend: v.picklist(["cloudflare", "local"]),
  accessToken: v.pipe(v.string(), v.nonEmpty(), v.maxLength(4096), v.regex(/^\S+$/)),
  expiresAt: v.pipe(v.number(), v.safeInteger()),
  userId: v.pipe(v.string(), v.nonEmpty()),
});

export type TabSession = v.InferOutput<typeof ticketSchema>;

export interface TabSessionRuntimeOverrides {
  indexedDbFactory?: IDBFactory | null;
  cryptoApi?: Crypto | null;
  legacyStorage?: Storage | null;
}

let ticketOperationChain: Promise<void> = Promise.resolve();

function resolveIndexedDb(overrides?: TabSessionRuntimeOverrides): IDBFactory | null {
  if (overrides?.indexedDbFactory !== undefined) return overrides.indexedDbFactory;

  try {
    return typeof window === "undefined" ? null : (window.indexedDB ?? null);
  } catch {
    return null;
  }
}

function resolveCrypto(overrides?: TabSessionRuntimeOverrides): Crypto | null {
  if (overrides?.cryptoApi !== undefined) return overrides.cryptoApi;

  try {
    return globalThis.crypto ?? null;
  } catch {
    return null;
  }
}

function resolveLegacyStorage(overrides?: TabSessionRuntimeOverrides): Storage | null {
  if (overrides?.legacyStorage !== undefined) return overrides.legacyStorage;

  try {
    return typeof window === "undefined" ? null : (window.sessionStorage ?? null);
  } catch {
    return null;
  }
}

function openAuthKeysDatabase(indexedDbFactory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDbFactory.open(AUTH_KEYS_DB_NAME, AUTH_KEYS_DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(KEYS_STORE_NAME)) {
        db.createObjectStore(KEYS_STORE_NAME);
      }

      if (!db.objectStoreNames.contains(TICKETS_STORE_NAME)) {
        db.createObjectStore(TICKETS_STORE_NAME);
      }
    };

    request.onerror = () => reject(request.error ?? new Error("Failed to open auth key storage"));
    request.onblocked = () => reject(new Error("Session key storage is blocked"));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

function readExistingSessionKey(db: IDBDatabase): Promise<CryptoKey | null> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(KEYS_STORE_NAME, "readonly");
    const store = tx.objectStore(KEYS_STORE_NAME);
    const read = store.get(SESSION_KEY_ENTRY_ID);
    // SAFETY: KEYS_STORE_NAME holds only non-exportable AES-GCM CryptoKey instances.
    let foundKey: CryptoKey | null = null;

    read.onsuccess = () => {
      // SAFETY: KEYS_STORE_NAME holds only non-exportable AES-GCM CryptoKey instances.
      foundKey = (read.result as CryptoKey | undefined) ?? null;
    };

    tx.oncomplete = () => {
      db.close();
      resolve(foundKey);
    };

    tx.onerror = () => {
      const error = tx.error ?? read.error ?? new Error("Failed to read session key");
      db.close();
      reject(error);
    };

    tx.onabort = () => {
      const error = tx.error ?? new Error("Session key read aborted");
      db.close();
      reject(error);
    };
  });
}

function persistOrReuseSessionKey(db: IDBDatabase, candidateKey: CryptoKey): Promise<CryptoKey> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(KEYS_STORE_NAME, "readwrite");
    const store = tx.objectStore(KEYS_STORE_NAME);
    const read = store.get(SESSION_KEY_ENTRY_ID);
    let resolvedKey = candidateKey;

    read.onsuccess = () => {
      // SAFETY: KEYS_STORE_NAME holds only non-exportable AES-GCM CryptoKey instances.
      const existing = read.result as CryptoKey | undefined;

      if (existing) {
        resolvedKey = existing;

        return;
      }

      store.put(candidateKey, SESSION_KEY_ENTRY_ID);
    };

    tx.oncomplete = () => {
      db.close();
      resolve(resolvedKey);
    };

    tx.onerror = () => {
      const error = tx.error ?? read.error ?? new Error("Failed to persist session key");
      db.close();
      reject(error);
    };

    tx.onabort = () => {
      const error = tx.error ?? new Error("Session key write aborted");
      db.close();
      reject(error);
    };
  });
}

/**
 * IndexedDB persists a non-exportable CryptoKey across reloads, browser restarts, and Capacitor launches.
 * Only ciphertext is stored in IndexedDB (`tickets`); the key itself is never serialized into JSON backups or KV.
 */
async function getSessionKey(indexedDbFactory: IDBFactory, cryptoApi: Crypto): Promise<CryptoKey> {
  const readDb = await openAuthKeysDatabase(indexedDbFactory);
  const existingKey = await readExistingSessionKey(readDb);

  if (existingKey) return existingKey;

  const candidateKey = await cryptoApi.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);

  const writeDb = await openAuthKeysDatabase(indexedDbFactory);

  return persistOrReuseSessionKey(writeDb, candidateKey);
}

function enqueueTicketWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = ticketOperationChain.then(task, task);
  ticketOperationChain = run.then(
    () => undefined,
    () => undefined,
  );

  return run;
}

function readStoredTicketRaw(indexedDbFactory: IDBFactory): Promise<string | null> {
  return openAuthKeysDatabase(indexedDbFactory).then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(TICKETS_STORE_NAME, "readonly");
        const read = tx.objectStore(TICKETS_STORE_NAME).get(PERSISTED_SESSION_KEY);
        let value: string | null = null;

        read.onsuccess = () => {
          const parsed = v.safeParse(nonEmptyStringSchema, read.result);
          value = parsed.success ? parsed.output : null;
        };

        tx.oncomplete = () => {
          db.close();
          resolve(value);
        };

        tx.onerror = () => {
          const error = tx.error ?? read.error ?? new Error("Failed to read session ticket");
          db.close();
          reject(error);
        };

        tx.onabort = () => {
          const error = tx.error ?? new Error("Session ticket read aborted");
          db.close();
          reject(error);
        };
      }),
  );
}

function writeStoredTicketRaw(indexedDbFactory: IDBFactory, sealed: string | null): Promise<void> {
  return openAuthKeysDatabase(indexedDbFactory).then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(TICKETS_STORE_NAME, "readwrite");
        const store = tx.objectStore(TICKETS_STORE_NAME);

        if (sealed) store.put(sealed, PERSISTED_SESSION_KEY);
        else store.delete(PERSISTED_SESSION_KEY);

        tx.oncomplete = () => {
          db.close();
          resolve();
        };

        tx.onerror = () => {
          const error = tx.error ?? new Error("Failed to update session ticket");
          db.close();
          reject(error);
        };

        tx.onabort = () => {
          const error = tx.error ?? new Error("Session ticket write aborted");
          db.close();
          reject(error);
        };
      }),
  );
}

function encodeBase64Bytes(bytes: Uint8Array): string {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary);
}

/** Bind Worker sessions to the exact endpoint; device-local sessions remain independent of it. */
export async function sealTabSession(
  session: AuthSession,
  workerUrl: string,
  overrides?: TabSessionRuntimeOverrides,
): Promise<string | null> {
  const indexedDbFactory = resolveIndexedDb(overrides);
  const cryptoApi = resolveCrypto(overrides);

  if (!indexedDbFactory || !cryptoApi?.subtle) return null;

  try {
    const ticket: TabSession = {
      backend: session.backend,
      accessToken: session.accessToken,
      expiresAt: session.expiresAt,
      userId: session.user.id,
    };

    const iv = cryptoApi.getRandomValues(new Uint8Array(IV_LENGTH));
    const key = await getSessionKey(indexedDbFactory, cryptoApi);

    const sessionBinding = session.backend === "local" && session.localOnly ? "" : workerUrl;

    const encrypted = await cryptoApi.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: encoder.encode(sessionBinding) },
      key,
      encoder.encode(JSON.stringify(ticket)),
    );

    const combined = new Uint8Array(IV_LENGTH + encrypted.byteLength);
    combined.set(iv, 0);
    combined.set(new Uint8Array(encrypted), IV_LENGTH);

    return encodeBase64Bytes(combined);
  } catch {
    // Keep login memory-only if the browser cannot seal the token.
    return null;
  }
}

export function saveTabSession(
  sealed: string | null,
  overrides?: TabSessionRuntimeOverrides,
): Promise<void> {
  const legacyStorage = resolveLegacyStorage(overrides);

  try {
    legacyStorage?.removeItem(LEGACY_TAB_SESSION_KEY);
  } catch {
    // Storage may be disabled by the browser or WebView.
  }

  const indexedDbFactory = resolveIndexedDb(overrides);

  if (!indexedDbFactory) return Promise.resolve();

  return enqueueTicketWrite(() => writeStoredTicketRaw(indexedDbFactory, sealed)).catch(() => {
    // IndexedDB may be disabled by the browser or WebView.
  });
}

export async function readTabSession(
  workerUrl: string,
  overrides?: TabSessionRuntimeOverrides,
): Promise<TabSession | null> {
  const indexedDbFactory = resolveIndexedDb(overrides);
  const cryptoApi = resolveCrypto(overrides);

  if (!indexedDbFactory || !cryptoApi?.subtle) return null;

  try {
    let sealed = await enqueueTicketWrite(() => readStoredTicketRaw(indexedDbFactory));

    if (!sealed) {
      const legacyStorage = resolveLegacyStorage(overrides);
      const legacySealed = legacyStorage?.getItem(LEGACY_TAB_SESSION_KEY) ?? null;

      if (legacySealed) {
        sealed = legacySealed;
        await saveTabSession(legacySealed, overrides);
      }
    }

    if (!sealed) return null;

    const bytes = Uint8Array.from(atob(sealed), (char) => char.charCodeAt(0));
    const key = await getSessionKey(indexedDbFactory, cryptoApi);
    const bindings = [...new Set([workerUrl, ""])];

    for (const binding of bindings) {
      try {
        const decrypted = await cryptoApi.subtle.decrypt(
          {
            name: "AES-GCM",
            iv: bytes.slice(0, IV_LENGTH),
            additionalData: encoder.encode(binding),
          },
          key,
          bytes.slice(IV_LENGTH),
        );

        const parsed = v.safeParse(ticketSchema, JSON.parse(new TextDecoder().decode(decrypted)));

        if (!parsed.success || parsed.output.expiresAt <= Date.now()) continue;

        if (binding === "" && parsed.output.backend !== "local") continue;

        return parsed.output;
      } catch {
        // A different endpoint binding is expected for local-only sessions; try the next one.
      }
    }

    return null;
  } catch {
    // A changed Worker, damaged data or unavailable storage must never unlock the workspace.
    return null;
  }
}
