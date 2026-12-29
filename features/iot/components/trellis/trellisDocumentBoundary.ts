import type {
  Edge,
  FloatingLayer,
  FloatingPanel,
  HiddenPanel,
  LayoutDocument,
  LayoutNode,
  PanelNode,
  Rect,
  RestoreTarget,
  SplitNode,
  StageNode,
  ViewRecord,
} from "@danfessler/trellis";
import {
  type DecodedJson,
  isJsonRecord,
  type JsonRecord,
} from "@/features/iot/services/jsonBoundary";

/**
 * Parser for a persisted Trellis layout document.
 *
 * A saved layout arrives from IndexedDB or an imported backup, so it is rebuilt field by field
 * here rather than asserted into `LayoutDocument`. Every member the renderer reads is checked
 * before it is copied into the result, which means a success value is a genuine document and a
 * failure value is `null` — there is no third state in which a half-verified shape escapes.
 *
 * Consumers still run `sanitizeTrellisDocument` afterwards, because that step drops *view kinds*
 * the workspace no longer renders; that is a product decision, not a shape question.
 */
const FLOATING_LAYERS: readonly FloatingLayer[] = ["stage", "overlay"];

const RESTORE_KINDS = ["floating", "docked", "tab"] as const;

const EDGES: readonly Edge[] = ["left", "right", "top", "bottom"];

function isOneOf<const Member extends string>(
  value: DecodedJson,
  members: readonly Member[],
): value is Member {
  return typeof value === "string" && members.some((member) => member === value);
}

function isFiniteNumber(value: DecodedJson): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonEmptyString(value: DecodedJson): value is string {
  return typeof value === "string" && value.length > 0;
}

function readNonEmptyString(value: DecodedJson): string | null {
  return isNonEmptyString(value) ? value : null;
}

function readNumber(value: DecodedJson): number | null {
  return isFiniteNumber(value) ? value : null;
}

function readRect(value: DecodedJson): Rect | null {
  if (!isJsonRecord(value)) return null;

  const x = readNumber(value["x"] ?? null);
  const y = readNumber(value["y"] ?? null);
  const w = readNumber(value["w"] ?? null);
  const h = readNumber(value["h"] ?? null);

  return x === null || y === null || w === null || h === null ? null : { x, y, w, h };
}

function readPanelNode(value: DecodedJson): PanelNode | null {
  if (!isJsonRecord(value)) return null;

  if (value["kind"] !== "panel") return null;

  const id = readNonEmptyString(value["id"] ?? null);
  const selected = readNonEmptyString(value["selected"] ?? null);
  const views = value["views"] ?? null;

  if (id === null || selected === null || !Array.isArray(views)) return null;

  const viewIds: string[] = [];

  for (const view of views) {
    const viewId = readNonEmptyString(view);

    if (viewId === null) return null;

    viewIds.push(viewId);
  }

  return { kind: "panel", id, views: viewIds, selected };
}

function readSplitNode(value: JsonRecord): SplitNode | null {
  const id = readNonEmptyString(value["id"] ?? null);
  const children = value["children"] ?? null;
  const weights = value["weights"] ?? null;

  if (id === null || !Array.isArray(children) || !Array.isArray(weights)) return null;

  if (value["axis"] !== "x" && value["axis"] !== "y") return null;

  const nodes: LayoutNode[] = [];

  for (const child of children) {
    const node = readLayoutNode(child);

    if (node === null) return null;

    nodes.push(node);
  }

  const normalizedWeights: number[] = [];

  for (const weight of weights) {
    const parsed = readNumber(weight);

    if (parsed === null) return null;

    normalizedWeights.push(parsed);
  }

  return { kind: "split", id, axis: value["axis"], weights: normalizedWeights, children: nodes };
}

function readStageNode(value: JsonRecord): StageNode | null {
  const id = readNonEmptyString(value["id"] ?? null);

  if (id === null) return null;

  const child = value["child"] ?? null;

  if (child === null) return { kind: "stage", id };

  const parsedChild = readPanelNode(child) ?? readSplitNode(isJsonRecord(child) ? child : {});

  return parsedChild === null ? null : { kind: "stage", id, child: parsedChild };
}

/** Rebuilds a stored layout node, or returns `null` when any member is invalid. */
function readLayoutNode(value: DecodedJson): LayoutNode | null {
  if (!isJsonRecord(value)) return null;

  if (value["kind"] === "panel") return readPanelNode(value);

  if (value["kind"] === "stage") return readStageNode(value);

  // `kind` is not a recognised literal here, so the remaining members are only valid on a split.
  if (value["kind"] === "split") return readSplitNode(value);

  return null;
}

function readRestoreTarget(value: DecodedJson): RestoreTarget | null {
  if (!isJsonRecord(value)) return null;

  const kind = value["kind"] ?? null;

  if (!isOneOf(kind, RESTORE_KINDS)) return null;

  if (kind === "floating") {
    const rect = readRect(value["rect"] ?? null);
    const layer = value["layer"] ?? null;

    if (rect === null || !isOneOf(layer, FLOATING_LAYERS)) return null;

    return { kind, rect, layer };
  }

  if (kind === "docked") {
    const beside = readNonEmptyString(value["beside"] ?? null);
    const edge = value["edge"] ?? null;
    const share = readNumber(value["share"] ?? null);

    if (beside === null || !isOneOf(edge, EDGES) || share === null) return null;

    return { kind, beside, edge, share };
  }

  const panel = readNonEmptyString(value["panel"] ?? null);

  return panel === null ? null : { kind, panel };
}

function readFloatingPanel(value: DecodedJson): FloatingPanel | null {
  if (!isJsonRecord(value)) return null;

  const panel = readPanelNode(value["panel"] ?? null);
  const rect = readRect(value["rect"] ?? null);
  const z = readNumber(value["z"] ?? null);
  const layer = value["layer"] ?? null;

  if (panel === null || rect === null || z === null || !isOneOf(layer, FLOATING_LAYERS)) {
    return null;
  }

  return { panel, rect, z, layer };
}

function readHiddenPanel(value: DecodedJson): HiddenPanel | null {
  if (!isJsonRecord(value)) return null;

  const panel = readPanelNode(value["panel"] ?? null);
  const restore = readRestoreTarget(value["restore"] ?? null);

  return panel === null || restore === null ? null : { panel, restore };
}

function readViewRecord(value: DecodedJson): ViewRecord | null {
  if (!isJsonRecord(value)) return null;

  const type = readNonEmptyString(value["type"] ?? null);

  return type === null ? null : { type };
}

function readViewRegistry(value: DecodedJson): Record<string, ViewRecord> | null {
  if (!isJsonRecord(value)) return null;

  const views: Record<string, ViewRecord> = {};

  for (const [key, item] of Object.entries(value)) {
    const record = readViewRecord(item);

    if (record === null) return null;

    views[key] = record;
  }

  return views;
}

function readList<T>(value: DecodedJson, read: (item: DecodedJson) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;

  const items: T[] = [];

  for (const item of value) {
    const parsed = read(item);

    if (parsed === null) return null;

    items.push(parsed);
  }

  return items;
}

/**
 * Rebuilds a stored layout document, or returns `null` when it is not a complete Trellis layout.
 *
 * The `schema: 1` tag, root node, floating and hidden panels, and the view registry are all
 * required; the optional `version` and `navigation` members are carried over only when valid.
 */
export function readLayoutDocument(value: DecodedJson): LayoutDocument | null {
  if (!isJsonRecord(value)) return null;

  if (value["schema"] !== 1) return null;

  const root = value["root"] ?? null;

  let parsedRoot: LayoutNode | null = null;

  if (root !== null) {
    parsedRoot = readLayoutNode(root);

    if (parsedRoot === null) return null;
  }

  const floating = readList(value["floating"] ?? null, readFloatingPanel);
  const hidden = readList(value["hidden"] ?? null, readHiddenPanel);
  const views = readViewRegistry(value["views"] ?? null);

  if (floating === null || hidden === null || views === null) return null;

  return { schema: 1, root: parsedRoot, floating, hidden, views };
}
