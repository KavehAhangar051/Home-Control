// PreToolUse safety hook for Claude Code (Node 24 ESM, dependency-free).
// Blocks writes/edits to local env files, signing keystores, and package-lock.json,
// and blocks npm install/ci or npx commands that would generate a lockfile.
// Fails open (exit 0) on malformed stdin so unexpected payloads never break the loop.

import { readFileSync } from "node:fs";

let raw = "";
try {
  raw = readFileSync(0, "utf8");
} catch {
  process.exit(0);
}

if (!raw.trim()) {
  process.exit(0);
}

let payload;
try {
  payload = JSON.parse(raw);
} catch {
  process.exit(0);
}

const toolName = String(payload?.tool_name ?? "");
const toolInput = payload?.tool_input ?? {};

function block(message) {
  process.stderr.write(`${message}\n`);
  process.exit(2);
}

function normalizePath(value) {
  return String(value ?? "").replaceAll("\\", "/");
}

function isBlockedFile(rawPath) {
  const path = normalizePath(rawPath).trim();
  if (!path) return null;
  const base = path.split("/").pop() ?? path;

  if (base === ".env.example") return null;

  if (base === ".env" || base === ".env.local" || /^\.env\..+\.local$/.test(base)) {
    return `Blocked ${toolName} on secret env file "${path}". Only .env.example may be edited.`;
  }

  if (/\.(keystore|jks|p12)$/i.test(base)) {
    return `Blocked ${toolName} on signing keystore "${path}".`;
  }

  if (base === "package-lock.json") {
    return `Blocked ${toolName} on "${path}". This repo uses Bun (bun.lock); do not add or edit package-lock.json.`;
  }

  return null;
}

if (toolName === "Edit" || toolName === "Write" || toolName === "MultiEdit") {
  const candidate = toolInput.file_path ?? toolInput.path ?? "";
  const reason = isBlockedFile(candidate);
  if (reason) block(reason);
  process.exit(0);
}

if (toolName === "Bash") {
  const cmd = String(toolInput.command ?? "");
  if (/(^|[;&|]\s*|\s)npm\s+(install|ci|i)(\s|$)/.test(cmd)) {
    block("Blocked Bash command running npm install/ci. Use Bun 1.5.0 (bun ci) per AGENTS.md.");
  }
  if (/(^|[;&|]\s*|\s)npx\b.*package-lock/i.test(cmd)) {
    block("Blocked Bash command using npx with package-lock.json. Use bun.lock per AGENTS.md.");
  }
  process.exit(0);
}

process.exit(0);
