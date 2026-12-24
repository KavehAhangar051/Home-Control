#!/usr/bin/env node
/**
 * PreToolUse (Bash) hook: harness-enforced guard for the non-negotiable Git rules
 * in the repository-root AGENTS.md. Blocks history rewrites, git pull, and release
 * tag deletion before the command runs; all other commands pass through untouched.
 */
const FORBIDDEN = [
  {
    pattern: /\bgit\s+pull\b/,
    reason: "git pull is forbidden by AGENTS.md; use git fetch and reconcile explicitly.",
  },
  {
    pattern: /\bgit\s+push\b[^\n;&|]*(?:--force(?:-with-lease)?|-f)(?:\s|$)/,
    reason: "Force-push is forbidden by AGENTS.md.",
  },
  {
    pattern: /\bgit\s+tag\b[^\n;&|]*(?:-d|--delete)\b/,
    reason: "Deleting release tags is forbidden by AGENTS.md; tags are immutable.",
  },
  {
    pattern: /\bgit\s+reset\s+--hard\b|\bgit\s+filter-branch\b|\bgit\s+rebase\b/,
    reason: "History rewriting is forbidden by AGENTS.md.",
  },
];

let payload = "";
try {
  payload = await new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data));
  });
  const command = JSON.parse(payload)?.tool_input?.command;

  if (typeof command !== "string" || !command) process.exit(0);

  for (const { pattern, reason } of FORBIDDEN) {
    if (pattern.test(command)) {
      process.stdout.write(JSON.stringify({ decision: "block", reason }) + "\n");
      process.exit(0);
    }
  }
} catch {
  // Malformed input never blocks a command; canonical policy still applies.
}
