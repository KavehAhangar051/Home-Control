import * as v from "valibot";
import { getActiveAuthUserSnapshot } from "@/lib/authSessionBridge";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import type { VoiceCommand } from "../hooks/store/types";
import { getCloudflareWorkerUrl } from "./cloudflare/config";

const commandList = v.array(
  v.object({
    id: v.pipe(v.string(), v.nonEmpty()),
    phrase: v.string(),
    matchingMode: v.optional(v.picklist(["semantic", "exact"])),
    actions: v.array(
      v.object({
        targetPin: v.optional(v.string()),
        targetMacro: v.optional(v.string()),
        actionOn: v.optional(v.boolean()),
      }),
    ),
  }),
);

const journalSchema = v.object({ commands: commandList, pending: v.array(v.string()) });

type Journal = v.InferOutput<typeof journalSchema>;

function workerScope(localOnly = getActiveAuthUserSnapshot()?.localOnly === true) {
  const endpointScope = localOnly ? "device-local" : encodeURIComponent(getCloudflareWorkerUrl());

  return `${STORAGE_KEYS.VOICE_COMMANDS}:${endpointScope}:`;
}

export function voiceScope() {
  const user = getActiveAuthUserSnapshot();

  return workerScope(user?.localOnly === true) + (user ? encodeURIComponent(user.id) : ":local");
}

// Storage failures must not let a refresh replace local edits, even during auth hydration.
const volatileCopies = new Map<string, Journal>();

export function readVoiceJournal(): Journal | null {
  return readScope(voiceScope());
}

function readScope(key: string): Journal | null {
  const copy = volatileCopies.get(key);

  if (copy) return copy;

  try {
    const raw = window.localStorage.getItem(key);

    if (!raw) return null;
    const result = v.safeParse(journalSchema, JSON.parse(raw));

    return result.success ? result.output : null;
  } catch {
    return null;
  }
}

function write(journal: Journal): boolean {
  const key = voiceScope();

  try {
    window.localStorage.setItem(key, JSON.stringify(journal));
    volatileCopies.delete(key);

    return true;
  } catch {
    volatileCopies.set(key, journal);

    return false;
  }
}

/** Claim only this Worker's pre-auth edits. Account switches never copy another user's commands. */
export function hydrateVoiceScope(previousKey: string, current: VoiceCommand[]): VoiceCommand[] {
  const target = readVoiceJournal();
  const localKey = `${workerScope()}:local`;

  if (previousKey !== localKey || !getActiveAuthUserSnapshot()) return target?.commands ?? [];

  const local = readScope(localKey);
  const edits = new Map(local?.commands.map((command) => [command.id, command]));
  const changed = new Set(local?.pending);

  if (!target) {
    // Preserve live-only commands, but never resurrect an explicit local deletion.
    for (const command of current) {
      if (!changed.has(command.id)) edits.set(command.id, command);
    }

    for (const id of edits.keys()) changed.add(id);
  }

  if (!changed.size) return target?.commands ?? [];

  const merged = new Map(target?.commands.map((c) => [c.id, c]));
  const pending = new Set(target?.pending);

  for (const id of changed) {
    const command = edits.get(id);

    if (command) merged.set(id, command);
    else merged.delete(id);
    pending.add(id);
  }

  const commands = [...merged.values()];

  const saved = write({ commands, pending: [...pending] });

  if (local && !saved) {
    // Keep the disk copy for recovery, but a second sign-in must not claim it in this session.
    volatileCopies.set(localKey, { commands: [], pending: [] });
  } else if (local) {
    volatileCopies.delete(localKey);

    try {
      window.localStorage.removeItem(localKey);
    } catch {
      // The destination is durable. Do not reapply the same edits on a later login.
      volatileCopies.set(localKey, { commands: [], pending: [] });
    }
  }

  return commands;
}

/** Persist before notifying Zustand subscribers, including explicit deletions. */
export function saveVoiceEdits(previous: VoiceCommand[], commands: VoiceCommand[]) {
  const pending = new Set(readVoiceJournal()?.pending);
  const before = new Map(previous.map((command) => [command.id, command]));

  for (const command of commands) {
    if (JSON.stringify(before.get(command.id)) !== JSON.stringify(command)) pending.add(command.id);
    before.delete(command.id);
  }

  for (const id of before.keys()) pending.add(id);

  return write({ commands, pending: [...pending] });
}

/** Only a fresh Worker read echoing an edit retires it. A cache hit or delayed write ACK cannot. */
export function reconcileVoiceCommands(incoming: VoiceCommand[] | undefined): VoiceCommand[] {
  const local = readVoiceJournal();
  const parsed = v.safeParse(commandList, incoming);

  if (!parsed.success) return local?.commands ?? [];

  const remote = new Map(parsed.output.map((command) => [command.id, command]));
  const edits = new Map(local?.commands.map((command) => [command.id, command]));
  const pending: string[] = [];

  for (const id of local?.pending ?? []) {
    const edited = edits.get(id);

    if (JSON.stringify(remote.get(id)) === JSON.stringify(edited)) continue;
    pending.push(id);

    if (edited) remote.set(id, edited);
    else remote.delete(id);
  }

  const commands = [...remote.values()];
  write({ commands, pending });

  return commands;
}
