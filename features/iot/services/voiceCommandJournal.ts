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

export function voiceScope() {
  const user = getActiveAuthUserSnapshot();

  const worker = encodeURIComponent(getCloudflareWorkerUrl());

  // A literal colon cannot occur in an encoded user ID. Never assign anonymous edits to a different account.
  return `${STORAGE_KEYS.VOICE_COMMANDS}:${worker}:${user ? encodeURIComponent(user.id) : ":local"}`;
}

// A denied/quota-limited WebView must still protect edits from an in-flight refresh.
let volatileCopy: { key: string; journal: Journal } | null = null;

export function readVoiceJournal(): Journal | null {
  const key = voiceScope();

  if (volatileCopy?.key === key) return volatileCopy.journal;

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
    volatileCopy = null;

    return true;
  } catch {
    volatileCopy = { key, journal };

    return false;
  }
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
