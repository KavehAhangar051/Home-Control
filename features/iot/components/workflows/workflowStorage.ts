import { scheduleIdleStorageWrite } from "@/lib/asyncScheduler";
import { STORAGE_KEYS } from "@/lib/contracts/storageContracts";
import { readKvSync } from "@/lib/localDb/indexedKv";
import type {
  WorkflowDefinition,
  WorkflowNode,
  WorkflowStudioState,
  WorkflowViewport,
} from "./workflowTypes";

const WORKFLOWS_STORAGE_KEY = STORAGE_KEYS.WORKFLOWS;
export const DEFAULT_WORKFLOW_VIEWPORT: WorkflowViewport = { x: 48, y: 48, zoom: 1 };

export function normalizeWorkflowNodeLabel(node: WorkflowNode): string {
  if (node.kind === "logic_and") return node.timeWindow ? "بازهٔ زمانی" : "AND";

  if (node.kind === "logic_or") return "OR";

  if (node.kind === "logic_not") return "NOT";

  if (node.kind === "trigger_manual" && node.label === "شستی فرمان دستی") return "شستی دستی";

  if (node.kind === "trigger_schedule" && node.label === "نوسان‌ساز زمان‌بندی") return "زمان‌بندی";

  if (node.kind === "timer" && node.label === "تایمر و تاخیر") return "تایمر";

  if (node.kind === "group" && node.isCustomGroup && node.label === "زیرمدار گروه سفارشی") {
    return "گروه سفارشی";
  }

  return node.label;
}

let memoryWorkflowState: WorkflowStudioState | null = null;

export function hydrateWorkflowDefinition(
  rawWorkflow: Partial<WorkflowDefinition>,
): WorkflowDefinition | null {
  if (
    !rawWorkflow?.id ||
    !rawWorkflow.name ||
    !Array.isArray(rawWorkflow.nodes) ||
    !Array.isArray(rawWorkflow.edges)
  ) {
    return null;
  }

  return {
    id: String(rawWorkflow.id),
    name: String(rawWorkflow.name),
    enabled: Boolean(rawWorkflow.enabled),
    ...(typeof rawWorkflow.copiedInputRuleId === "string"
      ? { copiedInputRuleId: rawWorkflow.copiedInputRuleId }
      : {}),
    nodes: rawWorkflow.nodes.map((node) => ({
      ...node,
      label: normalizeWorkflowNodeLabel(node),
    })),
    edges: rawWorkflow.edges,
    viewport: rawWorkflow.viewport ?? { ...DEFAULT_WORKFLOW_VIEWPORT },
    updatedAt: Number.isFinite(rawWorkflow.updatedAt) ? Number(rawWorkflow.updatedAt) : Date.now(),
  };
}

export function readStoredWorkflowState(): WorkflowStudioState {
  if (memoryWorkflowState) return memoryWorkflowState;

  if (globalThis.window === undefined) {
    return { workflows: [], activeWorkflowId: null };
  }

  try {
    const raw = readKvSync(WORKFLOWS_STORAGE_KEY);

    if (!raw) return { workflows: [], activeWorkflowId: null };

    // SAFETY: JSON payload is validated below before hydrating studio state
    const parsed = JSON.parse(raw) as Partial<WorkflowStudioState>;

    if (!Array.isArray(parsed.workflows)) {
      return { workflows: [], activeWorkflowId: null };
    }

    const validWorkflows: WorkflowDefinition[] = [];

    for (const rawWorkflow of parsed.workflows) {
      const hydrated = hydrateWorkflowDefinition(rawWorkflow);

      if (hydrated) validWorkflows.push(hydrated);
    }

    const activeId =
      parsed.activeWorkflowId && validWorkflows.some((w) => w.id === parsed.activeWorkflowId)
        ? parsed.activeWorkflowId
        : (validWorkflows[0]?.id ?? null);

    const resolved: WorkflowStudioState = {
      workflows: validWorkflows,
      activeWorkflowId: activeId,
    };

    memoryWorkflowState = resolved;

    return resolved;
  } catch {
    // Ignore storage read errors
    return { workflows: [], activeWorkflowId: null };
  }
}

export function writeStoredWorkflowState(state: WorkflowStudioState): void {
  const validWorkflows: WorkflowDefinition[] = [];

  for (const rawWorkflow of state.workflows) {
    const hydrated = hydrateWorkflowDefinition(rawWorkflow);

    if (hydrated) validWorkflows.push(hydrated);
  }

  const activeId =
    state.activeWorkflowId && validWorkflows.some((w) => w.id === state.activeWorkflowId)
      ? state.activeWorkflowId
      : (validWorkflows[0]?.id ?? null);

  const normalizedState: WorkflowStudioState = {
    workflows: validWorkflows,
    activeWorkflowId: activeId,
  };

  memoryWorkflowState = normalizedState;

  if (globalThis.window === undefined) return;

  scheduleIdleStorageWrite(WORKFLOWS_STORAGE_KEY, () => JSON.stringify(normalizedState));
}
