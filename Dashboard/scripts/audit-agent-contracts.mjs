import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];

function readText(relPath) {
  const full = resolve(root, relPath);
  if (!existsSync(full) || !statSync(full).isFile()) {
    failures.push(`Missing required file: ${relPath}`);
    return null;
  }
  return readFileSync(full, "utf8");
}

// Layer 1 & 5: Prevent rule duplication / drift between AGENTS.md and GEMINI.md.
const agentsMd = readText("AGENTS.md");
const geminiMd = readText("GEMINI.md");
if (geminiMd !== null) {
  if (!geminiMd.includes("AGENTS.md")) {
    failures.push("GEMINI.md must reference canonical AGENTS.md");
  }
  if (geminiMd.length > 1024) {
    failures.push(`GEMINI.md exceeds thin-pointer limit (${geminiMd.length} > 1024 bytes); keep rules in AGENTS.md`);
  }
  if (geminiMd.includes("BEGIN:nextjs-agent-rules")) {
    failures.push("GEMINI.md must not duplicate nextjs-agent-rules; keep generated block in AGENTS.md only");
  }
}

// Layer 1, 10 & 11: Verify AI workflow references an existing prompt and escapes its exact untrusted boundary tag.
const workflowPath = ".github/workflows/ai-actions-failure-review.yml";
const workflow = readText(workflowPath);
if (workflow !== null) {
  const promptMatch = workflow.match(/prompt-file:\s*\.\/([^\s]+)/);
  if (!promptMatch) {
    failures.push(`${workflowPath}: missing prompt-file declaration`);
  } else {
    const promptPath = promptMatch[1];
    const prompt = readText(promptPath);
    if (prompt !== null) {
      if (!prompt.includes("UNTRUSTED_FAILURE_LOGS")) {
        failures.push(`${promptPath}: must declare <UNTRUSTED_FAILURE_LOGS> passive-data boundary`);
      }
      if (!prompt.includes("{{failure_context}}")) {
        failures.push(`${promptPath}: must reference {{failure_context}} placeholder`);
      }
    }
  }

  // Ensure the exact boundary tag wrapped in the workflow is also escaped before wrapping.
  if (workflow.includes("<UNTRUSTED_FAILURE_LOGS>") && !/UNTRUSTED_FAILURE_LOGS/.test(workflow.split("<UNTRUSTED_FAILURE_LOGS>")[0])) {
    failures.push(`${workflowPath}: logs must escape UNTRUSTED_FAILURE_LOGS before wrapping`);
  }

  // Layer 11: Inference step must be gated on CLI install succeeding.
  if (!workflow.includes("steps.copilot-install.outcome == 'success'")) {
    failures.push(`${workflowPath}: AI inference step must be gated on copilot-install outcome`);
  }

  // Layer 9 & 10: AI output must verify required contract sections before summary publishing.
  if (!workflow.includes("required_sections")) {
    failures.push(`${workflowPath}: AI output must validate required_sections before publishing`);
  }
}

// Layer 1: Verify AGENTS.md keeps generated Next.js rules intact.
if (agentsMd !== null && !agentsMd.includes("BEGIN:nextjs-agent-rules")) {
  failures.push("AGENTS.md must retain BEGIN:nextjs-agent-rules generated block");
}

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(`✗ [agent-contract] ${failure}`);
  }
  process.exitCode = 1;
} else {
  console.log("Agent architecture contracts verified (rule deduplication, prompt refs, boundary escaping, output gating).");
}
